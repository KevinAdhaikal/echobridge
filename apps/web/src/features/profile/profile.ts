import type { Presence } from '../workspace/presence'

export type Profile = {
  name: string
  username: string
  country: string
  regionCode: string
  languageCode: string
  bio: string
  avatarData: string
  bannerData: string
}

export type ProfileDraft = Pick<Profile, 'name' | 'username' | 'regionCode' | 'languageCode' | 'bio'>
export type ProfileImage = 'avatar' | 'banner'

export type PasswordChange = {
  currentPassword: string
  newPassword: string
  signOutOthers: boolean
}

export type ProfileResponse = {
  displayName: string
  username: string
  country: string
  regionCode: string
  preferredLanguage: string
  bio?: string
  avatarData?: string
  bannerData?: string
  presence?: Presence
  statusMessage?: string
}

export type LanguageOption = { code: string; name: string; region: string; flag: string }

export function editableProfile({ name, username, regionCode, languageCode, bio }: Profile): ProfileDraft {
  return { name, username: username.replace(/^@/, ''), regionCode, languageCode, bio }
}

export function initialsFor(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'EB'
}
