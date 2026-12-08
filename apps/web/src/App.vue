<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import CustomSelect from './CustomSelect.vue'
import ThemeToggle from './components/ThemeToggle.vue'
import ProfileSettings from './features/profile/ProfileSettings.vue'
import { editableProfile, initialsFor } from './features/profile/profile'
import type { LanguageOption, Profile, ProfileImage, ProfileResponse } from './features/profile/profile'
import VoiceCall from './features/calls/VoiceCall.vue'
import {
  AudioLines, Check, ChevronRight, Menu,
  Globe2,
  LayoutDashboard, LogOut, MoreHorizontal, Phone,
  PhoneCall, PhoneIncoming, PhoneMissed, PhoneOutgoing, PhoneOff,
  Plus, Search, ShieldCheck, Trash2,
  UserRoundPlus, Users, X,
} from 'lucide-vue-next'

declare global {
  interface Window {
    Swal?: {
      fire(options: {
        toast?: boolean
        position?: 'top-end' | 'top' | 'bottom-end'
        icon?: 'success' | 'error' | 'warning' | 'info'
        title: string
        text?: string
        showConfirmButton?: boolean
        timer?: number
        timerProgressBar?: boolean
        customClass?: { popup?: string; title?: string; htmlContainer?: string }
      }): Promise<unknown>
    }
  }
}

type Contact = {
  id: number
  name: string
  username: string
  country: string
  flag: string
  language: string
  languageCode: string
  status: 'online' | 'busy' | 'offline'
  initials: string
  color: string
  requestId?: number
  avatarData?: string
}
type CallRecord = {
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
}

const languages: LanguageOption[] = [
  { code: 'id', name: 'Indonesian', region: 'Indonesia', flag: '🇮🇩' },
  { code: 'en', name: 'English', region: 'United States', flag: '🇺🇸' },
  { code: 'ja', name: 'Japanese', region: 'Japan', flag: '🇯🇵' },
  { code: 'ko', name: 'Korean', region: 'South Korea', flag: '🇰🇷' },
  { code: 'zh', name: 'Mandarin Chinese', region: 'China', flag: '🇨🇳' },
  { code: 'es', name: 'Spanish', region: 'Spain', flag: '🇪🇸' },
  { code: 'fr', name: 'French', region: 'France', flag: '🇫🇷' },
  { code: 'de', name: 'German', region: 'Germany', flag: '🇩🇪' },
  { code: 'pt', name: 'Portuguese', region: 'Brazil', flag: '🇧🇷' },
  { code: 'ar', name: 'Arabic', region: 'Saudi Arabia', flag: '🇸🇦' },
  { code: 'hi', name: 'Hindi', region: 'India', flag: '🇮🇳' },
  { code: 'ms', name: 'Malay', region: 'Malaysia', flag: '🇲🇾' },
]

const contacts = ref<Contact[]>([])

const requests = ref<Contact[]>([])
const outgoingRequests = ref<Contact[]>([])
const sentRequests = ref<string[]>([])
const friendSearchResult = ref<Contact | null>(null)
const callHistory = ref<CallRecord[]>([])

const activePage = ref('home')

const currentUser = ref<Profile>({
  name: '',
  username: '',
  country: '',
  regionCode: 'id',
  languageCode: 'id',
  bio: '',
  avatarData: '',
  bannerData: '',
})
const profileDraft = ref(editableProfile(currentUser.value))
const friendViewFilter = ref<'all' | 'online' | 'requests'>('all')
const friendRequestView = ref<'incoming' | 'outgoing'>('incoming')
const profileSaving = ref(false)
const profileMediaSaving = ref(false)
const profileSaveError = ref('')
const toast = ref<{ title: string; message: string; kind: 'success' | 'error' } | null>(null)
const sweetAlertAvailable = ref(false)
const customAlert = ref({ open: false, title: '', message: '', confirmLabel: 'Confirm', danger: false })
const customAlertAction = ref<null | (() => void)>(null)
let toastTimer: ReturnType<typeof setTimeout> | undefined

const addFriendOpen = ref(false)
const addFriendQuery = ref('')
const addFriendNotice = ref('')
const searchQuery = ref('')
const activeCall = ref<Contact | null>(null)
const incomingCall = ref<Contact | null>(null)
const callStartedAt = ref<number | null>(null)
let callDirection: 'incoming' | 'outgoing' = 'outgoing'
const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001'
const isAuthenticated = ref(false)
const authReady = ref(false)
const authMode = ref<'login' | 'register'>('register')
const authBusy = ref(false)
const authError = ref('')
const authSuccess = ref('')
const authForm = ref({ displayName: '', username: '', email: '', password: '' })
const authRegion = ref('id')
const authLanguage = ref('id')
const narrowWorkspace = window.matchMedia('(max-width: 820px)')
const sidebarCollapsed = ref(narrowWorkspace.matches)
const theme = ref<'light' | 'dark'>(sessionStorage.getItem('echobridge-theme') === 'dark' ? 'dark' : 'light')
const userInitials = computed(() => initialsFor(currentUser.value.name))
const authRegionInfo = computed(() => languages.find((item) => item.code === authRegion.value) ?? languages[0]!)
const regionSelectOptions = computed(() => languages.map((item) => ({ value: item.code, label: `${item.flag}  ${item.region}` })))
const languageSelectOptions = computed(() => languages.map((item) => ({ value: item.code, label: item.name })))

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = sessionStorage.getItem('echobridge-token')
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error ?? `Request failed (${response.status})`)
  return payload as T
}

function toContact(user: { id: number; display_name?: string; displayName?: string; username: string; country: string; region_code?: string; regionCode?: string; preferred_language?: string; preferredLanguage?: string; presence?: string; request_id?: number; avatar_data?: string; avatarData?: string }): Contact {
  const name = user.display_name ?? user.displayName ?? user.username
  const languageCode = user.preferred_language ?? user.preferredLanguage ?? 'en'
  const regionCode = user.region_code ?? user.regionCode ?? 'en'
  const language = languages.find((item) => item.code === languageCode)?.name ?? languageCode
  const regionOption = languages.find((item) => item.code === regionCode)
  const colors = ['blue', 'peach', 'lilac', 'mint', 'yellow']
  const index = Math.abs(user.id) % colors.length
  return {
    id: user.id,
    name,
    username: user.username.startsWith('@') ? user.username : `@${user.username}`,
    country: user.country,
    flag: regionOption?.flag ?? '🌍',
    language,
    languageCode,
    status: user.presence === 'busy' || user.presence === 'offline' ? user.presence : 'online',
    initials: initialsFor(name),
    color: colors[index]!,
    requestId: user.request_id,
    avatarData: user.avatar_data ?? user.avatarData ?? '',
  }
}

async function refreshWorkspace() {
  const [friendsResult, requestsResult, callsResult] = await Promise.all([
    apiRequest<{ friends: Array<{ id: number; display_name: string; username: string; country: string; region_code: string; preferred_language: string; presence: string; avatar_data?: string }> }>('/api/friends'),
    apiRequest<{ incoming: Array<{ request_id: number; id: number; display_name: string; username: string; country: string; region_code: string; preferred_language: string; presence: string; avatar_data?: string }>; outgoing: Array<{ request_id: number; id: number; display_name: string; username: string; country: string; region_code: string; preferred_language: string; presence: string; avatar_data?: string }> }>('/api/friend-requests'),
    apiRequest<{ calls: Array<{ id: number; direction: 'incoming' | 'outgoing' | 'missed'; duration_seconds: number; created_at: string; display_name: string; username: string; country: string; region_code: string; presence: string; avatar_data?: string }> }>('/api/calls'),
  ])
  contacts.value = friendsResult.friends.map(toContact)
  requests.value = requestsResult.incoming.map((request) => toContact({ ...request, request_id: request.request_id }))
  outgoingRequests.value = requestsResult.outgoing.map((request) => toContact({ ...request, request_id: request.request_id }))
  sentRequests.value = requestsResult.outgoing.map((request) => request.username.startsWith('@') ? request.username.toLowerCase() : `@${request.username.toLowerCase()}`)
  callHistory.value = callsResult.calls.map((call) => {
    const person = toContact({ id: call.id, display_name: call.display_name, username: call.username, country: call.country, region_code: call.region_code, avatar_data: call.avatar_data })
    return {
      ...person,
      id: call.id,
      status: call.direction,
      date: new Date(call.created_at).toLocaleString(),
      duration: call.duration_seconds >= 60 ? `${Math.floor(call.duration_seconds / 60)} min` : call.duration_seconds ? `${call.duration_seconds} sec` : '—',
    }
  })
}

function applyUser(user: ProfileResponse, resetDraft = true) {
  currentUser.value = {
    name: user.displayName,
    username: user.username.startsWith('@') ? user.username : `@${user.username}`,
    country: user.country,
    regionCode: user.regionCode,
    languageCode: user.preferredLanguage,
    bio: user.bio ?? '',
    avatarData: user.avatarData ?? '',
    bannerData: user.bannerData ?? '',
  }
  if (resetDraft) profileDraft.value = editableProfile(currentUser.value)
  isAuthenticated.value = true
}

function changeAuthMode(mode: 'login' | 'register') {
  authMode.value = mode
  authError.value = ''
  authSuccess.value = ''
}

function onAuthRegionChange() {
  authLanguage.value = authRegionInfo.value.code
}
async function submitAuth() {
  authBusy.value = true
  authError.value = ''
  authSuccess.value = ''
  try {
    const path = authMode.value === 'register' ? '/api/auth/register' : '/api/auth/login'
    const body = authMode.value === 'register'
      ? {
          ...authForm.value,
          country: authRegionInfo.value.region,
          regionCode: authRegion.value,
          preferredLanguage: authLanguage.value,
        }
      : { email: authForm.value.email, password: authForm.value.password }
    const result = await apiRequest<{ token: string; user: { displayName: string; username: string; country: string; regionCode: string; preferredLanguage: string; bio?: string; avatarData?: string; bannerData?: string } }>(path, {
      method: 'POST',
      body: JSON.stringify(body),
    })
    sessionStorage.setItem('echobridge-token', result.token)
    applyUser(result.user)
    await refreshWorkspace()
    activePage.value = 'home'
  } catch (error) {
    authError.value = error instanceof Error ? error.message : 'Unable to authenticate.'
  } finally {
    authBusy.value = false
  }
}

function notify(title: string, message: string, kind: 'success' | 'error' = 'success') {
  if (window.Swal) {
    sweetAlertAvailable.value = true
    window.Swal.fire({
      toast: true,
      position: 'top-end',
      icon: kind,
      title,
      text: message,
      showConfirmButton: false,
      timer: 3200,
      timerProgressBar: true,
      customClass: { popup: 'echobridge-swal-toast' },
    })
    return
  }

  toast.value = { title, message, kind }
  if (toastTimer) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => { toast.value = null }, 3200)
}
function askConfirmation(title: string, message: string, action: () => void, confirmLabel = 'Continue', danger = false) {
  customAlert.value = { open: true, title, message, confirmLabel, danger }
  customAlertAction.value = action
}
function closeConfirmation() {
  customAlert.value.open = false
  customAlertAction.value = null
}
function runConfirmation() {
  const action = customAlertAction.value
  closeConfirmation()
  action?.()
}
function confirmSignOut() {
  askConfirmation('Sign out of EchoBridge?', 'You will need to sign in again to access your conversations.', () => void signOut(), 'Sign out', true)
}

async function signOut() {
  try { await apiRequest('/api/auth/logout', { method: 'POST' }) } catch { /* Temporary API may already be stopped. */ }
  sessionStorage.removeItem('echobridge-token')
  activeCall.value = null
  callStartedAt.value = null
  isAuthenticated.value = false
  authForm.value.password = ''
  changeAuthMode('login')
}

function toggleTheme() {
  theme.value = theme.value === 'light' ? 'dark' : 'light'
  sessionStorage.setItem('echobridge-theme', theme.value)
}

function updateSidebarLayout(event: MediaQueryListEvent) {
  sidebarCollapsed.value = event.matches
}

onMounted(async () => {
  narrowWorkspace.addEventListener('change', updateSidebarLayout)
  sweetAlertAvailable.value = Boolean(window.Swal)
  const token = sessionStorage.getItem('echobridge-token')
  if (!token) {
    authReady.value = true
    return
  }
  try {
    const result = await apiRequest<{ user: { displayName: string; username: string; country: string; regionCode: string; preferredLanguage: string; bio?: string; avatarData?: string; bannerData?: string } }>('/api/auth/me')
    applyUser(result.user)
    await updatePresence('online')
  } catch {
    sessionStorage.removeItem('echobridge-token')
  } finally {
    authReady.value = true
  }
})
onBeforeUnmount(() => narrowWorkspace.removeEventListener('change', updateSidebarLayout))

const profileDirty = computed(() =>
  profileDraft.value.name !== currentUser.value.name ||
  profileDraft.value.username !== currentUser.value.username.replace(/^@/, '') ||
  profileDraft.value.bio !== currentUser.value.bio ||
  profileDraft.value.regionCode !== currentUser.value.regionCode ||
  profileDraft.value.languageCode !== currentUser.value.languageCode,
)
const preferredLanguage = computed(() => languages.find((item) => item.code === currentUser.value.languageCode) ?? languages[0]!)
const filteredContacts = computed(() => contacts.value.filter((contact) =>
  `${contact.name} ${contact.username} ${contact.country}`.toLowerCase().includes(searchQuery.value.toLowerCase()),
))
const visibleFriends = computed(() => filteredContacts.value.filter((contact) => friendViewFilter.value === 'all' || (friendViewFilter.value === 'online' && contact.status === 'online')))
const visibleFriendRequests = computed(() => friendRequestView.value === 'incoming' ? requests.value : outgoingRequests.value)

function go(page: string) {
  activePage.value = page
  searchQuery.value = ''
  if (narrowWorkspace.matches) sidebarCollapsed.value = true
}
function updatePresence(presence: 'online' | 'busy' | 'offline') {
  return apiRequest('/api/presence', {
    method: 'PATCH',
    body: JSON.stringify({ presence }),
  }).then(() => refreshWorkspace()).catch((error) => {
    authError.value = error instanceof Error ? error.message : 'Could not update presence.'
  })
}
function startCall(contact: Contact, direction: 'incoming' | 'outgoing' = 'outgoing') {
  if (activeCall.value || (direction === 'outgoing' && contact.status !== 'online')) return
  activeCall.value = contact
  callStartedAt.value = null
  callDirection = direction
  incomingCall.value = null
  void updatePresence('busy')
}
function acceptIncomingCall() {
  const caller = incomingCall.value
  if (!caller) return
  startCall(caller, 'incoming')
  connectCall()
}
function declineIncomingCall() {
  incomingCall.value = null
}
function connectCall() {
  if (activeCall.value && callStartedAt.value === null) callStartedAt.value = Date.now()
}
async function endCall() {
  const participant = activeCall.value
  const startedAt = callStartedAt.value
  const direction = callDirection
  if (!participant) return
  activeCall.value = null
  callStartedAt.value = null
  void updatePresence('online')
  if (startedAt === null) return
  try {
    await apiRequest('/api/calls', {
      method: 'POST',
      body: JSON.stringify({ recipientId: participant.id, direction, durationSeconds: Math.max(0, Math.round((Date.now() - startedAt) / 1000)) }),
    })
    await refreshWorkspace()
  } catch (error) {
    notify('Could not save call history', error instanceof Error ? error.message : 'Try again later.', 'error')
  }
}
async function acceptRequest(person: Contact) {
  if (!person.requestId) return
  try {
    await apiRequest(`/api/friend-requests/${person.requestId}/accept`, { method: 'POST' })
    await refreshWorkspace()
    notify('Friend request accepted', `${person.name} is now in your friends list.`)
  } catch (error) {
    notify('Could not accept request', error instanceof Error ? error.message : 'Please try again.', 'error')
  }
}
async function declineRequest(person: Contact) {
  if (!person.requestId) return
  try {
    await apiRequest(`/api/friend-requests/${person.requestId}`, { method: 'DELETE' })
    await refreshWorkspace()
    notify('Request declined', `The request from ${person.name} was removed.`)
  } catch (error) {
    notify('Could not decline request', error instanceof Error ? error.message : 'Please try again.', 'error')
  }
}
async function cancelOutgoingRequest(person: Contact) {
  if (!person.requestId) return
  try {
    await apiRequest(`/api/friend-requests/${person.requestId}`, { method: 'DELETE' })
    await refreshWorkspace()
    notify('Request cancelled', `Your request to ${person.name} was cancelled.`)
  } catch (error) {
    notify('Could not cancel request', error instanceof Error ? error.message : 'Please try again.', 'error')
  }
}
async function removeFriend(person: Contact) {
  askConfirmation('Remove friend?', `${person.name} will be removed from your friends list.`, async () => {
    try {
      await apiRequest(`/api/friends/${person.id}`, { method: 'DELETE' })
      await refreshWorkspace()
      notify('Friend removed', `${person.name} is no longer in your friends list.`)
    } catch (error) {
      notify('Could not remove friend', error instanceof Error ? error.message : 'Please try again.', 'error')
    }
  }, 'Remove friend', true)
}
async function deleteCall(call: CallRecord) {
  askConfirmation('Delete call record?', `The call record with ${call.name} will be permanently removed.`, async () => {
    try {
      await apiRequest(`/api/calls/${call.id}`, { method: 'DELETE' })
      await refreshWorkspace()
      notify('Call record deleted', 'The call history has been updated.')
    } catch (error) {
      notify('Could not delete call record', error instanceof Error ? error.message : 'Please try again.', 'error')
    }
  }, 'Delete record', true)
}
async function sendFriendRequest() {
  const query = addFriendQuery.value.trim().replace(/^@/, '')
  friendSearchResult.value = null
  addFriendNotice.value = ''
  if (!query) {
    addFriendNotice.value = 'Enter a username to search.'
    return
  }
  const username = `@${query.toLowerCase()}`
  if (contacts.value.some((contact) => contact.username.toLowerCase() === username)) {
    addFriendNotice.value = 'You are already connected with this person.'
    return
  }
  if (sentRequests.value.includes(username)) {
    addFriendNotice.value = 'A friend request to this user is already pending.'
    return
  }
  try {
    const result = await apiRequest<{ user: { id: number; display_name?: string; displayName?: string; username: string; country: string; region_code?: string; regionCode?: string; preferred_language?: string; preferredLanguage?: string; avatar_data?: string; avatarData?: string } }>(`/api/users/${encodeURIComponent(query)}`)
    friendSearchResult.value = toContact(result.user)
  } catch (error) {
    addFriendNotice.value = error instanceof Error ? error.message : 'No user found.'
  }
}
async function confirmFriendRequest() {
  const person = friendSearchResult.value
  if (!person) return
  try {
    await apiRequest('/api/friend-requests', { method: 'POST', body: JSON.stringify({ username: person.username }) })
    friendSearchResult.value = null
    await refreshWorkspace()
    addFriendOpen.value = false
    addFriendQuery.value = ''
    addFriendNotice.value = ''
    notify('Friend request sent', `Your request to ${person.name} is on its way.`)
  } catch (error) {
    addFriendNotice.value = error instanceof Error ? error.message : 'Could not send friend request.'
  }
}
function patchProfile(fields: Record<string, string>) {
  return apiRequest<{ user: ProfileResponse }>('/api/profile', { method: 'PATCH', body: JSON.stringify(fields) })
}

async function saveProfile() {
  if (profileSaving.value || profileMediaSaving.value || !profileDirty.value) return
  const { name, username, regionCode, languageCode, bio } = profileDraft.value
  const region = languages.find((item) => item.code === regionCode)
  if (!name.trim() || !/^[a-zA-Z0-9_.]{3,24}$/.test(username.trim()) || !region) {
    profileSaveError.value = 'Enter a display name, a valid username, and a country or region.'
    return
  }

  const session = sessionStorage.getItem('echobridge-token')
  profileSaving.value = true
  profileSaveError.value = ''
  try {
    const result = await patchProfile({
      displayName: name.trim(), username: username.trim(), country: region.region, regionCode,
      preferredLanguage: languageCode, bio: bio.trim(),
    })
    if (sessionStorage.getItem('echobridge-token') !== session) return
    applyUser(result.user)
    notify('Profile saved', 'Your profile and language preferences have been updated.')
  } catch (error) {
    profileSaveError.value = error instanceof Error ? error.message : 'Could not save profile.'
  } finally {
    profileSaving.value = false
  }
}

async function saveProfileMedia(kind: ProfileImage, data: string) {
  if (profileSaving.value || profileMediaSaving.value) throw new Error('Wait for the previous change to finish.')
  const session = sessionStorage.getItem('echobridge-token')
  profileMediaSaving.value = true
  try {
    const result = await patchProfile({ [kind === 'avatar' ? 'avatarData' : 'bannerData']: data })
    if (sessionStorage.getItem('echobridge-token') !== session) return
    applyUser(result.user, false)
    const image = kind === 'avatar' ? 'Profile photo' : 'Profile background'
    notify(image + (data ? ' saved' : ' removed'), 'Your profile images have been updated.')
  } finally {
    profileMediaSaving.value = false
  }
}

function cancelProfileChanges() {
  profileDraft.value = editableProfile(currentUser.value)
  profileSaveError.value = ''
}
function statusLabel(status: Contact['status']) {
  return status === 'busy' ? 'In a call' : status[0]!.toUpperCase() + status.slice(1)
}
function callTypeLabel(status: CallRecord['status']) {
  return status === 'missed' ? 'Missed call' : status === 'incoming' ? 'Incoming call' : 'Outgoing call'
}
</script>

<template>
  <div v-if="authReady && isAuthenticated" :class="['app-shell', { 'sidebar-collapsed': sidebarCollapsed, 'theme-dark': theme === 'dark' }]">
    <aside :class="['sidebar', { collapsed: sidebarCollapsed }]">
      <button class="brand" type="button" @click="go('home')" aria-label="EchoBridge home">
        <span class="brand-mark"><AudioLines :size="22" :stroke-width="2.4" /></span>
        <span class="brand-name">echo<span>bridge</span></span>
      </button>

      <div class="sidebar-label">WORKSPACE</div>
      <nav class="primary-nav" aria-label="Main navigation">
        <button :class="['nav-item', { active: activePage === 'home' }]" aria-label="Overview" @click="go('home')">
          <LayoutDashboard :size="18" /><span>Overview</span>
        </button>
        <button :class="['nav-item', { active: activePage === 'contacts' }]" aria-label="Friends" @click="go('contacts')">
          <Users :size="18" /><span>Friends</span>
        </button>
        <button :class="['nav-item', { active: activePage === 'calls' }]" aria-label="Call history" @click="go('calls')">
          <Phone :size="18" /><span>Call history</span>
        </button>
      </nav>

      <div class="sidebar-spacer"></div>
      <div class="account-card">
        <div class="account-profile-row">
          <button class="account-profile" type="button" aria-label="User settings" @click="go('profile')" :class="{ active: activePage === 'profile' }">
            <span class="avatar avatar-user account-avatar">
              <img v-if="currentUser.avatarData" :src="currentUser.avatarData" alt="" />
              <span v-else>{{ userInitials }}</span>
            </span>
            <span class="account-info"><strong>{{ currentUser.name }}</strong><small>{{ currentUser.username }}</small></span>
          </button>
          <button class="account-logout-icon" type="button" aria-label="Sign out" title="Sign out" @click="confirmSignOut"><LogOut :size="17" /></button>
        </div>
      </div>
    </aside>

    <main class="main-area">
      <header class="topbar">
        <div class="breadcrumb"><button class="icon-button sidebar-toggle" type="button" aria-label="Toggle sidebar" @click="sidebarCollapsed = !sidebarCollapsed"><Menu :size="19" /></button></div>
        <div class="topbar-actions">
          <ThemeToggle :dark="theme === 'dark'" @toggle="toggleTheme" />
        </div>
      </header>

      <div class="page-content">
        <template v-if="activePage === 'home'">
          <section class="welcome-row">
            <div>
              <h1>Good to see you, {{ currentUser.name.split(' ')[0] }}<span class="wave">✳</span></h1>
              <p class="page-subtitle">A little less distance. A lot more understanding.</p>
            </div>
          </section>

          <section class="hero-panel">
            <div class="hero-copy">
                <h2>Every voice has<br />a place here.</h2>
              <p>Connect with people around the world. We'll help bridge the language gap, one conversation at a time.</p>
              <button class="button button-light" type="button" @click="go('contacts')">Find someone to call <ChevronRight :size="16" /></button>
            </div>
            <div class="hero-art" aria-hidden="true">
              <div class="orbit orbit-one"></div><div class="orbit orbit-two"></div>
              <div class="globe-art"><Globe2 :size="104" :stroke-width="1.05" /></div>
              <div class="orbit-person person-one"><span>AM</span><i></i></div>
              <div class="orbit-person person-two"><span>YT</span><i></i></div>
              <div class="orbit-person person-three"><span>SR</span><i></i></div>
              <div class="orbit-spark spark-one">✦</div><div class="orbit-spark spark-two">✳</div>
              <div class="hero-wave hero-wave-one"></div><div class="hero-wave hero-wave-two"></div>
            </div>
          </section>

          <section class="stat-grid">
            <article class="stat-card">
              <div class="stat-icon stat-blue"><Users :size="19" /></div>
              <div class="stat-label">Your connections</div>
              <div class="stat-value">{{ contacts.length }}<small> people</small></div>
              <div class="stat-foot">Across {{ new Set(contacts.map((c) => c.country)).size }} countries</div>
            </article>
            <article class="stat-card">
              <div class="stat-icon stat-violet"><PhoneCall :size="19" /></div>
              <div class="stat-label">Call activity</div>
              <div class="stat-value">{{ callHistory.length }}<small> calls</small></div>
              <div class="stat-foot">Saved call records</div>
            </article>
          </section>

          <section class="content-grid">
            <div class="panel recent-panel">
              <div class="section-heading">
                <div><h3>Recent calls</h3><p>Your conversations, at a glance.</p></div>
                <button class="text-button" type="button" @click="go('calls')">View all <ChevronRight :size="15" /></button>
              </div>
              <div class="call-list">
                <div v-for="call in callHistory.slice(0, 3)" :key="call.id" class="call-row">
                  <span :class="['avatar', `avatar-${call.color}`]">
                    <img v-if="call.avatarData" :src="call.avatarData" alt="" />
                    <span v-else>{{ call.initials }}</span>
                  </span>
                  <div class="person-main"><strong>{{ call.name }}</strong><small>{{ call.flag }} {{ call.country }} · {{ call.date }}</small></div>
                  <div :class="['call-status', `call-${call.status}`]">
                    <PhoneIncoming v-if="call.status === 'incoming'" :size="14" />
                    <PhoneOutgoing v-else-if="call.status === 'outgoing'" :size="14" />
                    <PhoneMissed v-else :size="14" />
                    <span>{{ callTypeLabel(call.status) }}</span>
                  </div>
                  <span class="call-duration">{{ call.duration }}</span>
                </div>
                <div v-if="callHistory.length === 0" class="empty-inline">No calls yet. Your call activity will appear here.</div>
              </div>
            </div>

            <div class="panel contacts-panel">
              <div class="section-heading">
                <div><h3>People you know</h3><p>Pick up where you left off.</p></div>
              </div>
              <div class="mini-contact-list">
                <div v-if="contacts.length === 0" class="empty-inline">Add a friend to start your first voice call.</div>
                <div v-for="person in contacts.slice(0, 4)" :key="person.id" class="mini-contact">
                  <span :class="['avatar', `avatar-${person.color}`]">
                    <img v-if="person.avatarData" :src="person.avatarData" alt="" />
                    <span v-else>{{ person.initials }}</span>
                    <i :class="['presence', `presence-${person.status}`]"></i>
                  </span>
                  <div class="person-main"><strong>{{ person.name }}</strong><small>{{ person.flag }} {{ person.country }}</small></div>
                  <button class="round-call-button" type="button" :disabled="person.status !== 'online'" :aria-label="`Call ${person.name}`" @click="startCall(person)"><Phone :size="15" /></button>
                </div>
              </div>
            </div>
          </section>
          <div class="footer-note"><ShieldCheck :size="14" /> Your conversations are personal. EchoBridge doesn't store call transcripts in this prototype.</div>
        </template>

        <template v-else-if="activePage === 'contacts'">
          <section class="friends-page">
            <div class="friends-heading">
              <div><h1>Friends</h1><p class="page-subtitle">Your people, all in one place.</p></div>
              <button class="button button-primary effect-goo" type="button" @click="addFriendOpen = true"><span class="goo-liquid" aria-hidden="true"></span><Plus :size="17" /> Add friend</button>
            </div>
            <div class="friends-toolbar">
              <div class="friends-tabs" role="tablist" aria-label="Friends sections">
                <button :class="{ active: friendViewFilter === 'all' }" type="button" role="tab" :aria-selected="friendViewFilter === 'all'" @click="friendViewFilter = 'all'">All</button>
                <button :class="{ active: friendViewFilter === 'online' }" type="button" role="tab" :aria-selected="friendViewFilter === 'online'" @click="friendViewFilter = 'online'">Online</button>
                <button :class="{ active: friendViewFilter === 'requests' }" type="button" role="tab" :aria-selected="friendViewFilter === 'requests'" @click="friendViewFilter = 'requests'">Requests<span v-if="requests.length + outgoingRequests.length" class="friends-request-count">{{ requests.length + outgoingRequests.length }}</span></button>
              </div>
              <label v-if="friendViewFilter !== 'requests'" class="friends-search"><Search :size="16" /><input v-model="searchQuery" placeholder="Find a friend" aria-label="Find a friend" /></label>
            </div>

            <section v-if="friendViewFilter !== 'requests'" class="friends-list panel" aria-label="Friends list">
              <div class="friends-list-heading"><span>{{ friendViewFilter === 'online' ? 'ONLINE' : 'ALL FRIENDS' }}</span><span>{{ visibleFriends.length }}</span></div>
              <div v-for="person in visibleFriends" :key="person.id" class="friend-list-row">
                <span :class="['avatar friend-list-avatar', `avatar-${person.color}`]">
                  <img v-if="person.avatarData" :src="person.avatarData" alt="" />
                  <span v-else>{{ person.initials }}</span>
                  <i :class="['presence', `presence-${person.status}`]"></i>
                </span>
                <div class="friend-list-person"><strong>{{ person.name }}</strong><small>{{ person.username }} <span>·</span> {{ person.flag }} {{ person.country }}</small></div>
                <span :class="['friend-presence', `friend-presence-${person.status}`]"><i></i>{{ statusLabel(person.status) }}</span>
                <button class="friend-call-action" type="button" :disabled="person.status !== 'online'" :aria-label="`Call ${person.name}`" title="Start voice call" @click="startCall(person)"><Phone :size="17" /></button>
                <button class="friend-more-action" type="button" :aria-label="`Remove ${person.name}`" title="Remove friend" @click="removeFriend(person)"><MoreHorizontal :size="18" /></button>
              </div>
              <div v-if="visibleFriends.length === 0" class="friends-empty">
                <Users :size="25" />
                <strong>{{ searchQuery ? 'No friends found' : friendViewFilter === 'online' ? 'No friends online' : 'Your friends will appear here' }}</strong>
                <span>{{ searchQuery ? 'Try another name or username.' : friendViewFilter === 'online' ? 'When a friend comes online, they will show up here.' : 'Add someone to start your first conversation.' }}</span>
              </div>
            </section>

            <section v-else class="panel friend-requests-panel">
              <div class="friend-request-switch" role="tablist" aria-label="Friend request direction">
                <button :class="{ active: friendRequestView === 'incoming' }" type="button" role="tab" :aria-selected="friendRequestView === 'incoming'" @click="friendRequestView = 'incoming'">Received <span>{{ requests.length }}</span></button>
                <button :class="{ active: friendRequestView === 'outgoing' }" type="button" role="tab" :aria-selected="friendRequestView === 'outgoing'" @click="friendRequestView = 'outgoing'">Sent <span>{{ outgoingRequests.length }}</span></button>
              </div>
              <div v-for="person in visibleFriendRequests" :key="person.requestId" class="request-row friend-request-row">
                <span :class="['avatar avatar-medium', `avatar-${person.color}`]">
                  <img v-if="person.avatarData" :src="person.avatarData" alt="" />
                  <span v-else>{{ person.initials }}</span>
                </span>
                <div class="person-main"><strong>{{ person.name }}</strong><small>{{ person.username }} · {{ person.flag }} {{ person.country }} · {{ person.language }}</small></div>
                <div class="request-actions">
                  <template v-if="friendRequestView === 'incoming'">
                    <button class="button button-primary button-sm" type="button" @click="acceptRequest(person)"><Check :size="15" /> Accept</button>
                    <button class="button button-quiet button-sm" type="button" @click="declineRequest(person)">Decline</button>
                  </template>
                  <button v-else class="button button-quiet button-sm" type="button" @click="cancelOutgoingRequest(person)">Cancel request</button>
                </div>
              </div>
              <div v-if="visibleFriendRequests.length === 0" class="empty-state">
                <Users :size="24" />
                <strong>{{ friendRequestView === 'incoming' ? 'No pending requests' : 'No sent requests' }}</strong>
                <span>{{ friendRequestView === 'incoming' ? 'New friend requests will appear here.' : 'Requests you send will appear here.' }}</span>
              </div>
            </section>
          </section>
        </template>

        

        <template v-else-if="activePage === 'calls'">
          <section class="page-heading-row">
            <div><div class="eyebrow"><span class="eyebrow-line"></span> YOUR CONVERSATIONS</div><h1>Call history</h1><p class="page-subtitle">The people you've connected with recently.</p></div>
          </section>
          <div class="panel call-history-panel">
            <div class="section-heading"><div><h3>All calls</h3><p>Call details only. No audio or transcript recordings.</p></div><span class="toolbar-count">{{ callHistory.length }} records</span></div>
            <div v-if="callHistory.length === 0" class="empty-inline">No call activity yet. Calls you make will be listed here.</div>
            <div v-for="call in callHistory" :key="call.id" class="request-row history-request-row">
              <span :class="['avatar avatar-medium', `avatar-${call.color}`]">
                <img v-if="call.avatarData" :src="call.avatarData" alt="" />
                <span v-else>{{ call.initials }}</span>
              </span>
              <div class="person-main">
                <strong>{{ call.name }}</strong>
                <small>{{ call.flag }} {{ call.country }} · {{ call.date }} · {{ call.duration }}</small>
              </div>
              <div :class="['call-status', `call-${call.status}`]">
                <PhoneIncoming v-if="call.status === 'incoming'" :size="14" />
                <PhoneOutgoing v-else-if="call.status === 'outgoing'" :size="14" />
                <PhoneMissed v-else :size="14" />
                <span>{{ callTypeLabel(call.status) }}</span>
              </div>
              <div class="request-actions history-actions">
                <button class="icon-button small-button" type="button" :disabled="!contacts.some((contact) => contact.username === call.username)" :aria-label="`Call ${call.name}`" @click="startCall(contacts.find((contact) => contact.username === call.username)!)"><Phone :size="16" /></button>
                <button class="icon-button small-button" type="button" :aria-label="`Delete call with ${call.name}`" title="Delete call record" @click="deleteCall(call)"><Trash2 :size="15" /></button>
              </div>
            </div>
          </div>
        </template>

        <ProfileSettings v-else-if="activePage === 'profile'" v-model:draft="profileDraft"
          :profile="currentUser" :languages="languages" :dirty="profileDirty"
          :form-saving="profileSaving" :media-saving="profileMediaSaving" :error="profileSaveError"
          :save-media="saveProfileMedia" @save="saveProfile" @reset="cancelProfileChanges" />
      </div>
    </main>

    <Transition name="custom-alert">
      <div v-if="customAlert.open" class="custom-alert-backdrop" @click.self="closeConfirmation" @keydown.esc.window="closeConfirmation">
        <section class="custom-alert-dialog" role="alertdialog" aria-modal="true" aria-labelledby="custom-alert-title" aria-describedby="custom-alert-message">
          <span :class="['custom-alert-icon', { danger: customAlert.danger }]"><X v-if="customAlert.danger" :size="21" /><Check v-else :size="21" /></span>
          <h2 id="custom-alert-title">{{ customAlert.title }}</h2>
          <p id="custom-alert-message">{{ customAlert.message }}</p>
          <div class="custom-alert-actions">
            <button class="button button-quiet" type="button" @click="closeConfirmation">Cancel</button>
            <button :class="['button', customAlert.danger ? 'button-danger' : 'button-primary']" type="button" @click="runConfirmation">{{ customAlert.confirmLabel }}</button>
          </div>
        </section>
      </div>
    </Transition>

    <Transition name="app-toast">
      <div v-if="toast && !sweetAlertAvailable" :class="['app-toast', `app-toast-${toast.kind}`]" role="status" aria-live="polite">
        <span class="app-toast-icon"><Check v-if="toast.kind === 'success'" :size="17" /><X v-else :size="17" /></span>
        <span><strong>{{ toast.title }}</strong><small>{{ toast.message }}</small></span>
        <button type="button" aria-label="Dismiss notification" @click="toast = null"><X :size="15" /></button>
      </div>
    </Transition>

    <div v-if="addFriendOpen" class="modal-backdrop" @click.self="addFriendOpen = false">
      <section class="dialog friend-dialog" role="dialog" aria-modal="true" aria-labelledby="friend-dialog-title">
        <button class="dialog-close" type="button" aria-label="Close" @click="addFriendOpen = false"><X :size="19" /></button>
        <div class="dialog-icon"><UserRoundPlus :size="21" /></div>
        <h2 id="friend-dialog-title">Find your people.</h2>
        <p class="dialog-copy">Search for someone by their unique EchoBridge username.</p>
        <label class="field-label">Username<div class="input-prefix"><span>@</span><input v-model="addFriendQuery" placeholder="username" @keydown.enter="sendFriendRequest" /></div></label>
        <p v-if="addFriendNotice" class="inline-notice">{{ addFriendNotice }}</p>
        <button class="button button-primary button-full" type="button" @click="sendFriendRequest"><Search :size="16" /> Search username</button>
        <div v-if="friendSearchResult" class="friend-result">
          <span :class="['avatar', `avatar-${friendSearchResult.color}`]">
            <img v-if="friendSearchResult.avatarData" :src="friendSearchResult.avatarData" alt="" />
            <span v-else>{{ friendSearchResult.initials }}</span>
          </span>
          <div class="person-main"><strong>{{ friendSearchResult.name }}</strong><small>{{ friendSearchResult.username }} · {{ friendSearchResult.flag }} {{ friendSearchResult.country }}</small></div>
          <button class="button button-primary button-sm" type="button" @click="confirmFriendRequest">Send request</button>
        </div>
      </section>
    </div>

    <div v-if="incomingCall" class="modal-backdrop incoming-backdrop">
      <section class="dialog incoming-dialog" role="dialog" aria-modal="true" aria-labelledby="incoming-title">
        <div class="incoming-pulse"><PhoneIncoming :size="22" /></div>
        <h2 id="incoming-title">{{ incomingCall.name }}</h2>
        <p class="dialog-copy">{{ incomingCall.flag }} {{ incomingCall.country }} · {{ incomingCall.language }}</p>
        <div class="incoming-actions">
          <button class="incoming-decline" type="button" @click="declineIncomingCall"><PhoneOff :size="19" /> Decline</button>
          <button class="incoming-accept" type="button" @click="acceptIncomingCall"><Phone :size="19" /> Accept</button>
        </div>
        <p class="dialog-footnote"><ShieldCheck :size="14" /> Voice call only · No video or messaging</p>
      </section>
    </div>

    <VoiceCall v-if="activeCall" :key="activeCall.id" :participant="activeCall" :language="preferredLanguage"
      :connected-at="callStartedAt" :dark="theme === 'dark'" @connect="connectCall"
      @end="endCall" @toggle-theme="toggleTheme" />

    <svg class="button-filter" aria-hidden="true">
      <defs>
        <filter id="button-goo">
          <feGaussianBlur in="SourceGraphic" stdDeviation="3" result="blur" />
          <feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 15 -6" />
        </filter>
      </defs>
    </svg>
  </div>
  <main v-else-if="authReady" :class="['auth-screen', theme === 'dark' ? 'theme-dark' : 'theme-light']">
    <section class="auth-brand-panel">
      <div class="auth-brand-lockup"><span class="brand-mark"><AudioLines :size="23" /></span><span class="brand-name">echo<span>bridge</span></span></div>
      <div class="auth-brand-copy">
        <h1>Different languages.<br />One conversation.</h1>
        <p>Meet people across the world. Let every voice be understood.</p>
        <div class="auth-language-art"><div class="auth-orbit"></div><div class="auth-globe"><Globe2 :size="92" /></div><span class="auth-bubble bubble-one">Hello!</span><span class="auth-bubble bubble-two">Halo!</span><span class="auth-bubble bubble-three">こんにちは</span></div>
      </div>
      
    </section>
    <section class="auth-form-panel">
      <div class="auth-theme-row"><ThemeToggle :dark="theme === 'dark'" @toggle="toggleTheme" /></div>
      <div class="auth-form-wrap">
        <h2>{{ authMode === 'register' ? 'Create your account' : 'Sign in to EchoBridge' }}</h2>
        <p class="auth-subtitle">{{ authMode === 'register' ? 'Your next conversation could cross a border.' : 'Pick up where your conversations left off.' }}</p>
        <div class="auth-tabs"><button :class="{ active: authMode === 'register' }" type="button" @click="changeAuthMode('register')">Create account</button><button :class="{ active: authMode === 'login' }" type="button" @click="changeAuthMode('login')">Sign in</button></div>
        <form class="auth-form" @submit.prevent="submitAuth">
          <template v-if="authMode === 'register'">
            <label class="field-label">Full name<input v-model="authForm.displayName" class="text-input" autocomplete="name" placeholder="Your name" required /></label>
            <label class="field-label">Username<div class="input-prefix"><span>@</span><input v-model="authForm.username" placeholder="yourusername" autocomplete="username" minlength="3" maxlength="24" pattern="[A-Za-z0-9_.]+" required /></div></label>
          </template>
          <label class="field-label">Email address<input v-model="authForm.email" class="text-input" type="email" autocomplete="email" placeholder="you@example.com" required /></label>
          <label class="field-label">Password<input v-model="authForm.password" class="text-input" type="password" :autocomplete="authMode === 'register' ? 'new-password' : 'current-password'" placeholder="At least 8 characters" :minlength="authMode === 'register' ? 8 : 1" required /></label>
          <template v-if="authMode === 'register'">
            <div class="auth-field-grid">
              <label class="field-label">Country / Region<CustomSelect v-model="authRegion" :options="regionSelectOptions" @update:model-value="onAuthRegionChange" /></label>
              <label class="field-label">Preferred language<CustomSelect v-model="authLanguage" :options="languageSelectOptions" /></label>
            </div>
          </template>
          <p v-if="authError" class="auth-error">{{ authError }}</p>
          <p v-if="authSuccess" class="auth-success">{{ authSuccess }}</p>
          <button class="button button-primary button-full auth-submit effect-fill" type="submit" :disabled="authBusy">{{ authBusy ? 'Please wait…' : authMode === 'register' ? 'Create account' : 'Sign in' }} <ChevronRight :size="17" /></button>
        </form>
        <p class="auth-legal">By continuing, you agree to use EchoBridge respectfully and responsibly.</p>
        <p class="auth-reset-note">Development mode · Accounts and data reset when the API server stops.</p>
      </div>
    </section>
  </main>
  <main v-else :class="['auth-boot-screen', { 'theme-dark': theme === 'dark' }]" aria-label="Loading EchoBridge"><span class="brand-mark"><AudioLines :size="22" /></span></main>
</template>

