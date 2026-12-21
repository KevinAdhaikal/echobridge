<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowReactive, watch } from 'vue'
import { AudioLines, Captions, Mic, MicOff, PhoneOff, Volume2, VolumeX } from 'lucide-vue-next'
import { ConnectionState, createLocalAudioTrack, Room, RoomEvent, Track } from 'livekit-client'
import type { LocalAudioTrack, RemoteTrack } from 'livekit-client'
import { formatCallOffset } from './translation-log'
import { useLiveCaptions } from './live-captions'

const props = defineProps<{
  callId: string
  participant: { name: string; initials: string; avatarData?: string }
  accepted: boolean
  ending: boolean
  error: string
  captionsAvailable: boolean
  openCaptionSocket: (id: string) => WebSocket
  loadToken: (id: string) => Promise<{ url: string; token: string }>
  markReady: (id: string) => Promise<void>
}>()
const emit = defineEmits<{ end: [message?: string] }>()
const dialog = ref<HTMLDialogElement>()
const remoteAudio = ref<HTMLDivElement>()
const elapsed = ref(0)
const muted = ref(false)
const speaker = ref(true)
const autoplayBlocked = ref(false)
const roomState = ref(ConnectionState.Disconnected)
const subscribedAudio = shallowReactive(new Set<RemoteTrack>())
const captionTrack = computed(() => subscribedAudio.values().next().value?.mediaStreamTrack)
const captionLog = ref<HTMLElement>()
const {
  enabled: captionsEnabled, ready: captionsReady, error: captionError,
  entries: captions, toggle: toggleCaptions, stop: stopCaptions,
} = useLiveCaptions(captionTrack, () => props.openCaptionSocket(props.callId))
const microphonePublished = ref(false)
const changingMic = ref(false)
const mediaError = ref('')
const stopped = ref(false)
let room: Room | undefined
let microphone: LocalAudioTrack | undefined
let connectedAt: number | undefined
let timer: number | undefined
let dialogObserver: ResizeObserver | undefined

const connected = computed(() =>
  subscribedAudio.size > 0 && (roomState.value === ConnectionState.Connected ||
    roomState.value === ConnectionState.SignalReconnecting),
)

const status = computed(() => {
  if (props.ending) return 'Ending call…'
  if (stopped.value) return 'Disconnected'
  if (!props.accepted) return 'Calling…'
  if (connected.value) return 'Connected · ' + formatCallOffset(elapsed.value)
  if (roomState.value === ConnectionState.Reconnecting || roomState.value === ConnectionState.SignalReconnecting) {
    return 'Reconnecting…'
  }
  return 'Connecting audio…'
})

function stopMedia() {
  stopCaptions()
  stopped.value = true
  const current = room
  room = undefined
  roomState.value = ConnectionState.Disconnected
  subscribedAudio.clear()
  microphonePublished.value = false
  microphone?.stop()
  microphone = undefined
  remoteAudio.value?.replaceChildren()
  void current?.disconnect()
}

function end(message?: string) {
  if (props.ending) return
  stopMedia()
  emit('end', message)
}

async function connect() {
  if (stopped.value || room) return
  const current = new Room({ webAudioMix: false })
  let joined = false
  room = current
  current
    .on(RoomEvent.ConnectionStateChanged, (state) => {
      if (room === current) roomState.value = state
    })
    .on(RoomEvent.TrackSubscribed, (track) => {
      if (room !== current || track.kind !== Track.Kind.Audio) return
      const audio = track.attach()
      audio.muted = !speaker.value
      remoteAudio.value?.append(audio)
      subscribedAudio.add(track)
    })
    .on(RoomEvent.TrackUnsubscribed, (track) => {
      track.detach().forEach((element) => element.remove())
      if (room === current) subscribedAudio.delete(track)
    })
    .on(RoomEvent.AudioPlaybackStatusChanged, (playing) => { autoplayBlocked.value = !playing })
    .on(RoomEvent.ParticipantDisconnected, () => {
      // A full reconnect clears participants before the SDK changes the room state.
      queueMicrotask(() => {
        if (room === current && current.state === ConnectionState.Connected && !current.remoteParticipants.size) end()
      })
    })
    .on(RoomEvent.Disconnected, () => {
      if (room === current && joined) end()
    })
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access requires HTTPS or localhost.')
    const { token, url } = await props.loadToken(props.callId)
    if (room !== current) return
    await current.connect(url, token)
    if (room !== current) return
    joined = true
    const track = await createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true, autoGainControl: true })
    if (room !== current) {
      track.stop()
      return
    }
    microphone = track
    await current.localParticipant.publishTrack(track, { source: Track.Source.Microphone })
    if (room === current) {
      microphonePublished.value = true
      await props.markReady(props.callId)
    }
  } catch (error) {
    if (room !== current) return
    const message = error instanceof Error && error.name === 'NotAllowedError'
      ? 'Allow microphone access in your browser and call again.'
      : error instanceof Error && error.name === 'NotFoundError'
        ? 'Connect a microphone and call again.'
        : error instanceof Error ? error.message : 'Could not start audio.'
    end(message)
  }
}

async function toggleMicrophone() {
  const track = microphone
  if (!track || changingMic.value) return
  changingMic.value = true
  mediaError.value = ''
  try {
    await (muted.value ? track.unmute() : track.mute())
    muted.value = track.isMuted
  } catch {
    mediaError.value = 'Could not change microphone state.'
  } finally {
    changingMic.value = false
  }
}

async function toggleSpeaker() {
  speaker.value = !speaker.value
  remoteAudio.value?.querySelectorAll('audio').forEach((audio) => { audio.muted = !speaker.value })
  if (speaker.value && autoplayBlocked.value) await enableAudio()
}

async function enableAudio() {
  mediaError.value = ''
  try {
    await room?.startAudio()
  } catch {
    mediaError.value = 'Could not start speaker playback.'
  }
}

function updateElapsed() {
  if (connectedAt !== undefined) elapsed.value = Math.max(0, Math.floor((Date.now() - connectedAt) / 1000))
}

function centerDialog() {
  const panel = dialog.value
  const viewport = window.visualViewport
  if (!panel || !viewport) return

  // Follow the visible area when zoomed, but allow panning across an oversized dialog.
  const layout = document.documentElement
  const x = viewport.width >= panel.offsetWidth
    ? viewport.offsetLeft + (viewport.width - layout.clientWidth) / 2 : 0
  const y = viewport.height >= panel.offsetHeight
    ? viewport.offsetTop + (viewport.height - layout.clientHeight) / 2 : 0
  panel.style.translate = `${x}px ${y}px`
}

watch(() => props.accepted, (accepted) => { if (accepted) void connect() })
watch(captions, () => {
  void nextTick(() => {
    if (captionLog.value) captionLog.value.scrollTop = captionLog.value.scrollHeight
  })
})
watch(connected, (hasAudio) => {
  if (!hasAudio) return
  connectedAt ??= Date.now()
  updateElapsed()
})
onMounted(() => {
  dialog.value?.showModal()
  if (dialog.value && window.visualViewport) {
    dialogObserver = new ResizeObserver(centerDialog)
    dialogObserver.observe(dialog.value)
    window.visualViewport.addEventListener('resize', centerDialog)
    window.visualViewport.addEventListener('scroll', centerDialog)
  }
  timer = window.setInterval(updateElapsed, 1000)
  document.addEventListener('visibilitychange', updateElapsed)
  if (props.accepted) void connect()
})
onBeforeUnmount(() => {
  dialogObserver?.disconnect()
  window.visualViewport?.removeEventListener('resize', centerDialog)
  window.visualViewport?.removeEventListener('scroll', centerDialog)
  window.clearInterval(timer)
  document.removeEventListener('visibilitychange', updateElapsed)
  stopMedia()
})
</script>

<template>
  <dialog ref="dialog" class="voice-call" aria-labelledby="voice-call-title" @cancel.prevent="end()">
    <header class="voice-call-header">
      <div class="voice-call-brand">
        <span class="brand-mark"><AudioLines :size="18" aria-hidden="true" /></span>
        <strong>echobridge</strong>
      </div>
      <span class="voice-call-meta">Voice call</span>
    </header>
    <div class="voice-call-body">
      <section class="voice-participant">
        <div class="avatar voice-avatar">
          <img v-if="participant.avatarData" :src="participant.avatarData" alt="" />
          <span v-else>{{ participant.initials }}</span>
        </div>
        <h2 id="voice-call-title">{{ participant.name }}</h2>
        <p class="voice-connection" :class="{ connected: connected && !ending }" role="status">{{ status }}</p>
        <p v-if="error || mediaError" class="voice-error" role="alert">{{ error || mediaError }}</p>
        <button v-if="autoplayBlocked && speaker && !ending" class="button button-primary" type="button" @click="enableAudio">
          Enable audio
        </button>
      </section>
      <div ref="remoteAudio" hidden></div>
    </div>
    <section v-if="captionsEnabled" class="voice-captions" aria-labelledby="voice-captions-title">
      <div class="voice-captions-header">
        <h3 id="voice-captions-title">Live transcription & translation</h3>
        <p>Audio for captions is sent to Google Gemini.</p>
      </div>
      <p v-if="captionError" class="voice-captions-error" role="alert">{{ captionError }}</p>
      <p v-else-if="!captions.length" class="voice-captions-status" role="status">
        {{ captionsReady ? `Listening to ${participant.name}…` : 'Starting live captions…' }}
      </p>
      <ol v-if="captions.length" ref="captionLog" class="voice-captions-log" role="log" aria-live="polite">
        <li v-for="caption in captions" :key="caption.id">
          <small>Original</small>
          <p dir="auto">{{ caption.transcript }}</p>
          <small>{{ caption.language || 'Translation' }}</small>
          <p class="voice-caption-translation" dir="auto">{{ caption.translation }}</p>
        </li>
      </ol>
    </section>
    <footer class="voice-call-controls" aria-label="Call controls">
      <button class="call-action" type="button" :aria-pressed="muted" :disabled="!microphonePublished || ending || changingMic" @click="toggleMicrophone">
        <span><MicOff v-if="muted" :size="19" aria-hidden="true" /><Mic v-else :size="19" aria-hidden="true" /></span>
        {{ muted ? 'Unmute mic' : 'Mute mic' }}
      </button>
      <button class="call-action" type="button" :aria-pressed="speaker" :disabled="!accepted || ending" @click="toggleSpeaker">
        <span><Volume2 v-if="speaker" :size="19" aria-hidden="true" /><VolumeX v-else :size="19" aria-hidden="true" /></span>
        Speaker
      </button>
      <button v-if="captionsAvailable" class="call-action" type="button" :aria-pressed="captionsEnabled"
        :disabled="(!connected && !captionsEnabled) || ending" @click="toggleCaptions">
        <span><Captions :size="19" aria-hidden="true" /></span> {{ captionsEnabled ? 'Hide captions' : 'Show captions' }}
      </button>
      <button class="call-action call-action-end" type="button" :disabled="ending" @click="end()">
        <span><PhoneOff :size="19" aria-hidden="true" /></span> {{ accepted ? 'End call' : 'Cancel' }}
      </button>
    </footer>
  </dialog>
</template>
