<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { AudioLines, Captions, Mic, MicOff, PhoneCall, PhoneOff, Volume2, VolumeX } from 'lucide-vue-next'
import ThemeToggle from '../../components/ThemeToggle.vue'
import { sampleFor, updateCaption } from './captions'
import type { Caption, CaptionRows, Speaker } from './captions'
import { collectCaption, formatCallOffset } from './translation-log'
import type { TranslationEntry, TranslationLog } from './translation-log'

const props = defineProps<{
  participant: { name: string; initials: string; language: string; languageCode: string; avatarData?: string }
  language: { name: string; code: string }
  connectedAt: number | null
  dark: boolean
}>()
const emit = defineEmits<{ connect: []; end: [transcript: TranslationLog | null]; toggleTheme: [] }>()
const dialog = ref<HTMLDialogElement>()
const mute = ref(false)
const speaker = ref(true)
const subtitles = ref(true)
const scenario = ref<'overlap' | 'friend' | 'delayed' | 'failed' | 'waiting'>('overlap')
const captions = ref<CaptionRows>({})
const captured = new Map<string, TranslationEntry>()
const elapsed = ref(0)
let generation = 0
let delivery: number | undefined
let timer: number | undefined

const connected = computed(() => props.connectedAt !== null)
const duration = computed(() => formatCallOffset(elapsed.value))
const labels = { original: 'Original speech', translated: 'Translated', translating: 'Translating…', unavailable: 'Translation unavailable' }

function receive(caption: Caption, session: number) {
  if (session !== generation || props.connectedAt === null || !subtitles.value) return
  const rows = updateCaption(captions.value, caption)
  if (rows === captions.value) return
  captions.value = rows
  collectCaption(captured, caption, Math.max(0, Math.floor((Date.now() - props.connectedAt) / 1000)))
}

function end() {
  emit('end', captured.size ? {
    sourceLanguage: props.participant.languageCode,
    targetLanguage: props.language.code,
    entries: [...captured.values()],
  } : null)
}

function runDemo() {
  const session = ++generation
  window.clearTimeout(delivery)
  captions.value = {}
  if (!connected.value || !subtitles.value || scenario.value === 'waiting') return

  const ownLanguage = props.language.code
  const theirLanguage = props.participant.languageCode
  const original = sampleFor(theirLanguage)[0]
  const translated = {
    speaker: 'friend',
    sequence: session,
    revision: 1,
    status: 'translated',
    language: ownLanguage,
    text: sampleFor(ownLanguage)[0],
    original,
  } as const
  let initial: Caption = translated
  if (theirLanguage === ownLanguage) {
    initial = { ...translated, status: 'original', original: undefined }
  } else if (scenario.value === 'delayed' || scenario.value === 'failed') {
    initial = { ...translated, revision: 0, language: theirLanguage, text: original, original: undefined,
      status: scenario.value === 'delayed' ? 'translating' : 'unavailable' }
  }
  receive(initial, session)
  if (!mute.value && scenario.value !== 'friend') {
    receive({ speaker: 'self', sequence: session, revision: 0, language: ownLanguage,
      text: sampleFor(ownLanguage)[1], status: 'original' }, session)
  }
  if (initial.status === 'translating') delivery = window.setTimeout(() => receive(translated, session), 1600)
}

const speakers: Speaker[] = ['friend', 'self']
const rows = computed(() => speakers.flatMap((key) => captions.value[key] && (key !== 'self' || !mute.value) ? [captions.value[key]] : []))
const status = computed(() => !subtitles.value ? 'Subtitles off.'
  : !connected.value ? 'Subtitles start when the call connects.' : 'Waiting for speech…')

function updateDuration() {
  elapsed.value = props.connectedAt === null ? 0 : Math.max(0, Math.floor((Date.now() - props.connectedAt) / 1000))
}

watch(() => props.connectedAt, updateDuration)
watch([connected, subtitles, scenario], runDemo, { immediate: true })
onMounted(() => {
  dialog.value?.showModal()
  timer = window.setInterval(updateDuration, 1000)
})
onBeforeUnmount(() => {
  window.clearTimeout(delivery)
  window.clearInterval(timer)
})
</script>

<template>
  <dialog ref="dialog" class="voice-call" aria-labelledby="voice-call-title" @cancel.prevent="end">
    <header class="voice-call-header">
      <div class="voice-call-brand">
        <span class="brand-mark"><AudioLines :size="18" aria-hidden="true" /></span>
        <strong>echobridge</strong>
      </div>
      <div class="voice-call-theme"><span>Voice call · Demo</span><ThemeToggle :dark="dark" @toggle="emit('toggleTheme')" /></div>
    </header>
    <div class="voice-call-body">
      <section class="voice-participant">
        <div class="avatar voice-avatar">
          <img v-if="participant.avatarData" :src="participant.avatarData" alt="" />
          <span v-else>{{ participant.initials }}</span>
        </div>
        <div>
          <h2 id="voice-call-title">{{ participant.name }}</h2>
          <p>{{ participant.language }}</p>
          <p class="voice-connection" :class="{ connected }">{{ connected ? `Connected · ${duration}` : 'Calling…' }}</p>
        </div>
      </section>
      <section class="voice-subtitles" aria-labelledby="call-subtitle-title">
        <header class="voice-subtitle-heading">
          <h3 id="call-subtitle-title"><Captions :size="17" aria-hidden="true" /> Live subtitles</h3>
          <span v-if="connected && subtitles">{{ language.name }}</span>
        </header>
        <div class="voice-caption-list" aria-live="polite">
          <article v-for="line in rows" :key="line.speaker" class="voice-caption" :class="{ 'voice-caption-friend': line.speaker === 'friend' }">
            <div><strong>{{ line.speaker === 'friend' ? participant.name : 'You' }}</strong>
              <span>{{ line.speaker === 'self' ? 'Your speech' : labels[line.status] }}</span></div>
            <p :lang="line.language" dir="auto">{{ line.text }}</p>
            <details v-if="line.original"><summary>Show original</summary><p :lang="participant.languageCode" dir="auto">{{ line.original }}</p></details>
          </article>
          <p v-if="!rows.length" class="voice-caption-empty">{{ status }}</p>
        </div>
      </section>
    </div>
    <footer class="voice-call-controls" aria-label="Call controls">
      <button class="call-action" type="button" :aria-pressed="mute" :disabled="!connected" @click="mute = !mute">
        <span><MicOff v-if="mute" :size="19" aria-hidden="true" /><Mic v-else :size="19" aria-hidden="true" /></span>
        {{ mute ? 'Unmute mic' : 'Mute mic' }}
      </button>
      <button class="call-action" type="button" :aria-pressed="speaker" :disabled="!connected" @click="speaker = !speaker">
        <span><Volume2 v-if="speaker" :size="19" aria-hidden="true" /><VolumeX v-else :size="19" aria-hidden="true" /></span>
        Speaker
      </button>
      <button class="call-action" type="button" :aria-pressed="subtitles" @click="subtitles = !subtitles">
        <span><Captions :size="19" aria-hidden="true" /></span> Subtitles
      </button>
      <button class="call-action call-action-end" type="button" @click="end">
        <span><PhoneOff :size="19" aria-hidden="true" /></span> {{ connected ? 'End call' : 'Cancel' }}
      </button>
    </footer>
    <div class="voice-call-demo">
      <p>Demo subtitles. Captured text is saved as a translation log when the call ends.</p>
      <button v-if="!connected" class="button button-primary effect-fill" type="button" @click="emit('connect')">
        <PhoneCall :size="16" aria-hidden="true" /> Simulate connection
      </button>
      <label v-else class="voice-scenario">Subtitle scenario
        <select v-model="scenario">
          <option value="overlap">Both speaking</option><option value="friend">Friend speaking</option>
          <option value="delayed">Delayed translation</option><option value="failed">Translation unavailable</option>
          <option value="waiting">Waiting for speech</option>
        </select>
      </label>
    </div>
  </dialog>
</template>
