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
  speaker: 'friend' | 'self'
  offsetSeconds: number
  language: string
  text: string
  original?: string
  status: 'translated' | 'original' | 'unavailable'
}

export type TranslationLog = {
  sourceLanguage: string
  targetLanguage: string
  entries: TranslationEntry[]
}

export function formatCallOffset(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

export function callTypeLabel(status: CallRecord['status']) {
  return status === 'missed' ? 'Missed call' : status === 'incoming' ? 'Incoming call' : 'Outgoing call'
}
