<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import CustomSelect from './CustomSelect.vue'
import {
  AudioLines, Camera, Check, ChevronRight, Menu, Moon, Sun,
  Globe2, Languages,
  LayoutDashboard, LogOut, Mic, MicOff, MoreHorizontal, Phone,
  PhoneCall, PhoneIncoming, PhoneMissed, PhoneOutgoing, PhoneOff,
  Plus, Search, ShieldCheck, Trash2,
  UserRoundPlus, Users, Volume2, X,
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

type LanguageOption = { code: string; name: string; region: string; flag: string }
type Contact = {
  id: number
  name: string
  username: string
  country: string
  flag: string
  language: string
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

const currentUser = ref({
  name: '',
  username: '',
  country: '',
  regionCode: 'id',
  languageCode: 'id',
  bio: '',
  avatarData: '',
  bannerData: '',
})
const profileDraft = ref({
  name: '',
  bio: '',
  regionCode: 'id',
  languageCode: 'id',
  avatarData: '',
  bannerData: '',
})
const avatarPicker = ref<HTMLInputElement | null>(null)
const bannerPicker = ref<HTMLInputElement | null>(null)
const friendViewFilter = ref<'all' | 'online' | 'requests'>('all')
const friendRequestView = ref<'incoming' | 'outgoing'>('incoming')
const settingsSection = ref<'account' | 'language'>('account')
const profileSaving = ref(false)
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
const microphoneMuted = ref(false)
const speakerEnabled = ref(true)
const callStarted = ref(false)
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
const sidebarCollapsed = ref(false)
const theme = ref<'light' | 'dark'>(sessionStorage.getItem('echobridge-theme') === 'dark' ? 'dark' : 'light')
const userInitials = computed(() => currentUser.value.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'EB')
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
    status: user.presence === 'busy' || user.presence === 'offline' ? user.presence : 'online',
    initials: name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'EB',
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
      duration: call.duration_seconds ? `${Math.floor(call.duration_seconds / 60)} min` : '—',
    }
  })
}

function applyUser(user: { displayName: string; username: string; country: string; regionCode: string; preferredLanguage: string; bio?: string; avatarData?: string; bannerData?: string }) {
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
  profileDraft.value = {
    name: user.displayName,
    bio: user.bio ?? '',
    regionCode: user.regionCode,
    languageCode: user.preferredLanguage,
    avatarData: user.avatarData ?? '',
    bannerData: user.bannerData ?? '',
  }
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
function selectProfileImage(kind: 'avatar' | 'banner') {
  if (kind === 'avatar') avatarPicker.value?.click()
  else bannerPicker.value?.click()
}
function handleProfileImage(event: Event, kind: 'avatar' | 'banner') {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    notify('Unsupported image', 'Choose a PNG, JPEG, or WebP image.', 'error')
    return
  }
  if (file.size > 2 * 1024 * 1024) {
    notify('Image is too large', 'Use an image smaller than 2 MB.', 'error')
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result !== 'string') return
    if (kind === 'avatar') profileDraft.value.avatarData = reader.result
    else profileDraft.value.bannerData = reader.result
    profileSaveError.value = ''
    notify(kind === 'avatar' ? 'Profile photo ready' : 'Profile background ready', 'Save your changes to apply it to your profile.')
  }
  reader.onerror = () => notify('Image could not be read', 'Try selecting another image.', 'error')
  reader.readAsDataURL(file)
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
  isAuthenticated.value = false
  authForm.value.password = ''
  changeAuthMode('login')
}

function toggleTheme() {
  theme.value = theme.value === 'light' ? 'dark' : 'light'
  sessionStorage.setItem('echobridge-theme', theme.value)
}

onMounted(async () => {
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

const profileDraftRegion = computed(() => languages.find((item) => item.code === profileDraft.value.regionCode) ?? languages[0]!)
const profileDraftLanguage = computed(() => languages.find((item) => item.code === profileDraft.value.languageCode) ?? languages[0]!)
const profileDraftInitials = computed(() => profileDraft.value.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'EB')
const profileDirty = computed(() =>
  profileDraft.value.name !== currentUser.value.name ||
  profileDraft.value.bio !== currentUser.value.bio ||
  profileDraft.value.regionCode !== currentUser.value.regionCode ||
  profileDraft.value.languageCode !== currentUser.value.languageCode ||
  profileDraft.value.avatarData !== currentUser.value.avatarData ||
  profileDraft.value.bannerData !== currentUser.value.bannerData,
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
}
function updatePresence(presence: 'online' | 'busy' | 'offline') {
  return apiRequest('/api/presence', {
    method: 'PATCH',
    body: JSON.stringify({ presence }),
  }).then(() => refreshWorkspace()).catch((error) => {
    authError.value = error instanceof Error ? error.message : 'Could not update presence.'
  })
}
function startCall(contact: Contact) {
  if (contact.status !== 'online') return
  activeCall.value = contact
  callStarted.value = false
  microphoneMuted.value = false
  incomingCall.value = null
  void updatePresence('busy')
}
function acceptIncomingCall() {
  const caller = incomingCall.value
  if (!caller) return
  startCall(caller)
  connectCall('incoming')
}
function declineIncomingCall() {
  incomingCall.value = null
}
async function connectCall(direction: CallRecord['status'] = 'outgoing') {
  if (!activeCall.value) return
  callStarted.value = true
  try {
    await apiRequest('/api/calls', {
      method: 'POST',
      body: JSON.stringify({ recipientId: activeCall.value.id, direction, durationSeconds: 0 }),
    })
    await refreshWorkspace()
  } catch (error) {
    authError.value = error instanceof Error ? error.message : 'Call metadata could not be saved.'
  }
}
function endCall() {
  activeCall.value = null
  callStarted.value = false
  void updatePresence('online')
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
async function saveProfile() {
  if (profileSaving.value || !profileDirty.value) return
  const displayName = profileDraft.value.name.trim()
  if (!displayName) {
    profileSaveError.value = 'Display name cannot be empty.'
    return
  }

  profileSaving.value = true
  profileSaveError.value = ''
  try {
    const result = await apiRequest<{ user: { displayName: string; username: string; country: string; regionCode: string; preferredLanguage: string; bio?: string; avatarData?: string; bannerData?: string } }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        displayName,
        country: profileDraftRegion.value.region,
        regionCode: profileDraft.value.regionCode,
        preferredLanguage: profileDraft.value.languageCode,
        bio: profileDraft.value.bio.trim(),
        avatarData: profileDraft.value.avatarData,
        bannerData: profileDraft.value.bannerData,
      }),
    })
    applyUser(result.user)
    notify('Profile saved', 'Your profile and translation preferences have been updated.')
  } catch (error) {
    profileSaveError.value = error instanceof Error ? error.message : 'Could not save profile.'
    notify('Could not save profile', profileSaveError.value, 'error')
  } finally {
    profileSaving.value = false
  }
}
function cancelProfileChanges() {
  profileDraft.value = {
    name: currentUser.value.name,
    bio: currentUser.value.bio,
    regionCode: currentUser.value.regionCode,
    languageCode: currentUser.value.languageCode,
    avatarData: currentUser.value.avatarData,
    bannerData: currentUser.value.bannerData,
  }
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
        <button :class="['nav-item', { active: activePage === 'home' }]" @click="go('home')">
          <LayoutDashboard :size="18" /><span>Overview</span>
        </button>
        <button :class="['nav-item', { active: activePage === 'contacts' }]" @click="go('contacts')">
          <Users :size="18" /><span>Friends</span>
        </button>
        <button :class="['nav-item', { active: activePage === 'calls' }]" @click="go('calls')">
          <Phone :size="18" /><span>Call history</span>
        </button>
      </nav>

      <div class="sidebar-spacer"></div>
      <div class="account-card">
        <div class="account-profile-row">
          <button class="account-profile" type="button" @click="go('profile')" :class="{ active: activePage === 'profile' }">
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
          <button class="icon-button theme-toggle" type="button" :aria-label="theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'" :title="theme === 'dark' ? 'Light mode' : 'Dark mode'" @click="toggleTheme">
            <Sun v-if="theme === 'dark'" :size="17" />
            <Moon v-else :size="17" />
            <span>{{ theme === 'dark' ? 'Light mode' : 'Dark mode' }}</span>
          </button>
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
              <button class="button button-primary" type="button" @click="addFriendOpen = true"><Plus :size="17" /> Add friend</button>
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

        <template v-else-if="activePage === 'profile'">
          <section class="page-heading-row profile-page-heading">
            <div><h1>User Settings</h1><p class="page-subtitle">Manage your account and language preferences.</p></div>
          </section>
          <div class="user-settings-layout">
            <nav class="user-settings-nav" aria-label="User settings sections">
              <div class="user-settings-nav-label">USER SETTINGS</div>
              <button :class="{ active: settingsSection === 'account' }" type="button" @click="settingsSection = 'account'"><Users :size="16" /> My Account</button>
              <button :class="{ active: settingsSection === 'language' }" type="button" @click="settingsSection = 'language'"><Languages :size="16" /> Language & Region</button>
            </nav>

            <div class="user-settings-content">
              <template v-if="settingsSection === 'account'">
                <section class="panel profile-preview-card" aria-label="Profile preview">
                  <button class="profile-cover profile-cover-click" type="button" aria-label="Change profile background" title="Change background" :style="profileDraft.bannerData ? { backgroundImage: `linear-gradient(90deg, #141a2a55, #141a2a10), url(${profileDraft.bannerData})` } : undefined" @click="selectProfileImage('banner')">
                    <span class="cover-orbit cover-orbit-one"></span><span class="cover-orbit cover-orbit-two"></span>
                    <span class="profile-cover-hint"><Camera :size="14" /> Change background</span>
                  </button>
                  <div class="profile-avatar-wrap">
                    <button class="avatar profile-avatar profile-avatar-click" type="button" aria-label="Change profile picture" title="Change profile picture" @click="selectProfileImage('avatar')">
                      <img v-if="profileDraft.avatarData" :src="profileDraft.avatarData" alt="" />
                      <span v-else>{{ profileDraftInitials }}</span>
                      <span class="profile-avatar-hover"><Camera :size="17" /></span>
                    </button>
                  </div>
                  <div class="profile-identity">
                    <h2>{{ profileDraft.name || 'Your name' }}</h2>
                    <p>{{ currentUser.username }}</p>
                    <p class="profile-preview-bio">{{ profileDraft.bio || 'Add a short introduction about yourself.' }}</p>
                    <div class="profile-preview-meta">
                      <span><Globe2 :size="14" /> {{ profileDraftRegion.flag }} {{ profileDraftRegion.region }}</span>
                      <span><Languages :size="14" /> {{ profileDraftLanguage.name }}</span>
                    </div>
                  </div>
                  <input ref="avatarPicker" class="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" @change="handleProfileImage($event, 'avatar')" />
                  <input ref="bannerPicker" class="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" @change="handleProfileImage($event, 'banner')" />
                  <div class="profile-image-actions">
                    <button v-if="profileDraft.avatarData" class="profile-remove-image" type="button" @click="profileDraft.avatarData = ''">Remove photo</button>
                    <button v-if="profileDraft.bannerData" class="profile-remove-image" type="button" @click="profileDraft.bannerData = ''">Remove background</button>
                  </div>
                </section>

                <section class="panel profile-edit-panel">
                  <div class="profile-section-heading">
                    <div><h3>Profile information</h3><p>Choose how other people see you on EchoBridge.</p></div>
                  </div>
                  <label class="field-label">Display name<input v-model="profileDraft.name" class="text-input" maxlength="40" autocomplete="name" /></label>
                  <label class="field-label">Username<div class="input-prefix"><span>@</span><input :value="currentUser.username.replace('@', '')" disabled /></div></label>
                  <label class="field-label">About<textarea v-model="profileDraft.bio" class="text-input textarea-input" rows="3" maxlength="120"></textarea></label>
                </section>
              </template>

              <template v-else>
                <section class="panel profile-edit-panel language-settings-panel">
                  <div class="profile-section-heading">
                    <div><h3>Language & Region</h3><p>These settings define your translation experience.</p></div>
                  </div>
                  <label class="field-label">Country / Region<CustomSelect v-model="profileDraft.regionCode" :options="regionSelectOptions" /></label>
                  <label class="field-label">Preferred language<CustomSelect v-model="profileDraft.languageCode" :options="languageSelectOptions" /></label>
                  <p class="field-hint profile-language-hint">Incoming speech will be translated into this language during calls.</p>
                </section>
              </template>
            </div>
          </div>
        </template>
      </div>
      <Transition name="profile-save">
        <div v-if="activePage === 'profile' && profileDirty" class="profile-save-bar" role="status" aria-live="polite">
          <div class="profile-save-message">
            <strong>Unsaved changes</strong>
            <span>Do you want to save your changes?</span>
            <small v-if="profileSaveError" class="profile-save-error" role="alert">{{ profileSaveError }}</small>
          </div>
          <div class="profile-save-actions">
            <button class="button button-quiet" type="button" :disabled="profileSaving" @click="cancelProfileChanges">Cancel</button>
            <button class="button button-primary" type="button" :disabled="profileSaving" @click="saveProfile">
              <Check :size="16" /> {{ profileSaving ? 'Saving…' : 'Save Changes' }}
            </button>
          </div>
        </div>
      </Transition>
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

    <div v-if="activeCall" class="call-overlay">
      <div class="call-window">
        <header class="call-topbar"><button class="call-brand" type="button" @click="endCall"><span class="brand-mark"><AudioLines :size="18" /></span> echo<span>bridge</span></button><span class="call-encrypted"><ShieldCheck :size="14" /> Private call</span><button class="icon-button call-close" type="button" aria-label="Close call" @click="endCall"><X :size="19" /></button></header>
        <div class="call-body">
          <div class="call-participant">
            <div :class="['avatar call-avatar', `avatar-${activeCall.color}`]">
              <img v-if="activeCall.avatarData" :src="activeCall.avatarData" alt="" />
              <span v-else>{{ activeCall.initials }}</span>
              <span class="avatar-ring"></span>
            </div>
            <div class="call-name">{{ activeCall.name }}</div><div class="call-country">{{ activeCall.flag }} {{ activeCall.country }}</div>
            <div class="call-state"><i :class="{ live: callStarted }"></i>{{ callStarted ? 'Connected · 00:18' : 'Calling...' }}</div>
          </div>
          <div class="translation-card">
            <div class="translation-heading"><span><AudioLines :size="16" /> LIVE INTERPRETATION</span><span class="translation-live"><i></i> {{ callStarted ? 'DEMO LIVE' : 'PREVIEW' }}</span></div>
            <div class="translation-language-row"><span>{{ activeCall.language.toUpperCase() }}</span><span class="language-arrow">→</span><span>{{ preferredLanguage.name.toUpperCase() }}</span></div>
            <div class="caption-block"><small>ORIGINAL SPEECH</small><p>Hey! It's really nice to finally meet you. How has your day been?</p></div>
            <div class="caption-block translated"><small>TRANSLATION · {{ preferredLanguage.name.toUpperCase() }}</small><p>Halo! Senang akhirnya bisa bertemu denganmu. Bagaimana harimu?</p></div>
            <div class="translation-footnote"><Languages :size="13" /> Example subtitles · Translation engine not connected</div>
          </div>
        </div>
        <footer class="call-controls">
          <button :class="['call-control', { selected: microphoneMuted }]" type="button" @click="microphoneMuted = !microphoneMuted"><span><MicOff v-if="microphoneMuted" :size="20" /><Mic v-else :size="20" /></span><small>{{ microphoneMuted ? 'Unmute' : 'Mute' }}</small></button>
          <button :class="['call-control', { selected: !speakerEnabled }]" type="button" @click="speakerEnabled = !speakerEnabled"><span><Volume2 :size="20" /></span><small>Speaker</small></button>
          <button class="end-call-button" type="button" @click="endCall"><PhoneOff :size="21" /></button>
          <button class="call-control" type="button" @click="activeCall = null; go('contacts')"><span><Users :size="20" /></span><small>Friends</small></button>
        </footer>
        <div v-if="!callStarted" class="call-connect-bar"><span>This is a visual call demo. No microphone or network connection is started.</span><button class="button button-primary" type="button" @click="connectCall"><PhoneCall :size="15" /> Simulate connected call</button></div>
      </div>
    </div>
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
          <button class="button button-primary button-full auth-submit" type="submit" :disabled="authBusy">{{ authBusy ? 'Please wait…' : authMode === 'register' ? 'Create account' : 'Sign in' }} <ChevronRight :size="17" /></button>
        </form>
        <p class="auth-legal">By continuing, you agree to use EchoBridge respectfully and responsibly.</p>
        <p class="auth-reset-note">Development mode · Accounts and data reset when the API server stops.</p>
      </div>
    </section>
  </main>
  <main v-else :class="['auth-boot-screen', { 'theme-dark': theme === 'dark' }]" aria-label="Loading EchoBridge"><span class="brand-mark"><AudioLines :size="22" /></span></main>
</template>

