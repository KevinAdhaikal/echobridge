export const availabilityOptions = [
  { value: 'online', label: 'Online' },
  { value: 'idle', label: 'Idle' },
  { value: 'dnd', label: 'Do Not Disturb' },
  { value: 'offline', label: 'Offline' },
] as const

export type Presence = typeof availabilityOptions[number]['value']
export type ContactPresence = Presence | 'busy'
export type PresenceSettings = { presence: Presence; statusMessage: string }

export function presenceLabel(value: ContactPresence) {
  return value === 'busy' ? 'In a call' : availabilityOptions.find((option) => option.value === value)?.label ?? 'Offline'
}

export function contactPresence(value?: string): ContactPresence {
  if (value === 'busy' || value === 'idle' || value === 'dnd' || value === 'offline') return value
  return 'online'
}

export function isAvailable(value: ContactPresence) {
  return value === 'online' || value === 'idle'
}
