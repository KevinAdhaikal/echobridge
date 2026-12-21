import { ref, watch } from 'vue'
import type { Ref } from 'vue'
import workletUrl from './caption-audio-processor.js?url&no-inline'

type Caption = { id: number; language: string; transcript: string; translation: string }
type CaptionMessage =
  | { type: 'ready'; language: string }
  | { type: 'caption'; transcript: string; translation: string }
  | { type: 'error'; message: string }

export function useLiveCaptions(
  remoteTrack: Readonly<Ref<MediaStreamTrack | undefined>>,
  openSocket: () => WebSocket,
) {
  const enabled = ref(false)
  const ready = ref(false)
  const language = ref('')
  const error = ref('')
  const entries = ref<Caption[]>([])
  let audio: AudioContext | undefined
  let prepared: Promise<void> | undefined
  let nextId = 0

  function stop() {
    enabled.value = false
    const context = audio
    audio = undefined
    prepared = undefined
    if (context && context.state !== 'closed') void context.close().catch(() => {})
  }

  function toggle() {
    if (enabled.value) {
      stop()
      return
    }
    error.value = ''
    ready.value = false
    language.value = ''
    entries.value = []
    enabled.value = true
    try {
      audio = new AudioContext()
      prepared = Promise.all([audio.resume(), audio.audioWorklet.addModule(workletUrl)]).then(() => {})
      void prepared.catch(() => { if (enabled.value) error.value = 'Could not prepare audio for live captions.' })
    } catch {
      error.value = 'Live captions are unavailable in this browser.'
    }
  }

  watch([enabled, remoteTrack], ([active, track], _, onCleanup) => {
    ready.value = false
    const context = audio
    if (!active || !track || !context || !prepared) return

    const abort = new AbortController()
    let socket: WebSocket | undefined
    let retry: number | undefined
    let retries = 0
    let source: MediaStreamAudioSourceNode | undefined
    let encoder: AudioWorkletNode | undefined
    let silence: GainNode | undefined

    onCleanup(() => {
      abort.abort()
      window.clearTimeout(retry)
      socket?.close()
      source?.disconnect()
      encoder?.port.close()
      encoder?.disconnect()
      silence?.disconnect()
    })

    function connect() {
      if (abort.signal.aborted) return
      let current: WebSocket
      try {
        current = openSocket()
      } catch {
        error.value = 'Could not open live captions.'
        return
      }
      socket = current
      current.onmessage = ({ data }) => {
        if (abort.signal.aborted || socket !== current || typeof data !== 'string') return
        let message: CaptionMessage
        try {
          message = JSON.parse(data) as CaptionMessage
        } catch {
          return
        }
        if (!message) return
        if (message.type === 'ready') {
          ready.value = true
          language.value = message.language
          error.value = ''
          retries = 0
        } else if (message.type === 'caption') {
          entries.value = [...entries.value.slice(-49), {
            id: ++nextId, language: language.value, transcript: message.transcript, translation: message.translation,
          }]
        } else if (message.type === 'error') {
          error.value = message.message
        }
      }
      current.onclose = ({ code }) => {
        if (abort.signal.aborted || socket !== current) return
        ready.value = false
        if ((code === 1012 || code === 1006) && retries < 3) {
          retry = window.setTimeout(connect, 300 * 2 ** retries++)
        } else if (code !== 1000 && !error.value) {
          error.value = 'Live captions disconnected. Turn them off and on to try again.'
        }
      }
    }

    void prepared.then(() => {
      if (abort.signal.aborted) return
      source = context.createMediaStreamSource(new MediaStream([track]))
      encoder = new AudioWorkletNode(context, 'caption-audio', { channelCount: 1, channelCountMode: 'explicit' })
      silence = context.createGain()
      silence.gain.value = 0
      encoder.port.onmessage = ({ data }) => {
        if (socket?.readyState === WebSocket.OPEN && ready.value && socket.bufferedAmount < 32_000) socket.send(data)
      }
      source.connect(encoder).connect(silence).connect(context.destination)
      connect()
    }).catch(() => {
      if (!abort.signal.aborted) error.value = 'Could not capture audio for live captions.'
    })
  })

  return { enabled, ready, error, entries, toggle, stop }
}
