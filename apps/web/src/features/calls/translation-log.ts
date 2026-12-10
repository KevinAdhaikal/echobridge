import type { Caption, Speaker } from './captions'

export type CallRecord = {
  id: number
  name: string
  username: string
  country: string
  flag: string
  status: 'incoming' | 'outgoing' | 'missed'
  date: string
  duration: string
  initials: string
  color: string
  avatarData?: string
  hasTranscript: boolean
}

export type TranslationEntry = {
  speaker: Speaker
  offsetSeconds: number
  language: string
  text: string
  original?: string
  status: Exclude<Caption['status'], 'translating'>
}

export type TranslationLog = {
  sourceLanguage: string
  targetLanguage: string
  entries: TranslationEntry[]
}

export function collectCaption(log: Map<string, TranslationEntry>, caption: Caption, elapsed: number) {
  const { speaker, sequence, status, language, text, original } = caption
  const key = `${speaker}:${sequence}`
  const previous = log.get(key)
  if (!previous && log.size >= 1000) return
  log.set(key, { speaker, language, text, original,
    offsetSeconds: previous?.offsetSeconds ?? elapsed,
    status: status === 'translating' ? 'unavailable' : status })
}

export function formatCallOffset(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

export function callTypeLabel(status: CallRecord['status']) {
  return status === 'missed' ? 'Missed call' : status === 'incoming' ? 'Incoming call' : 'Outgoing call'
}
