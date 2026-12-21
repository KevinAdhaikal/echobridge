<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import CustomSelect from './CustomSelect.vue'
import ThemeToggle from './components/ThemeToggle.vue'
import type { SetupInput, SetupStatus } from './features/setup/SetupPage.vue'
import ProfileSettings from './features/profile/ProfileSettings.vue'
import { editableProfile, initialsFor } from './features/profile/profile'
import type { LanguageOption, PasswordChange, Profile, ProfileImage, ProfileResponse } from './features/profile/profile'
import CallHistory from './features/calls/CallHistory.vue'
import CallLogButton from './features/calls/CallLogButton.vue'
import CallTranslationLog from './features/calls/CallTranslationLog.vue'
import { callTypeLabel } from './features/calls/translation-log'
import type { CallRecord, TranslationLog } from './features/calls/translation-log'
import WorkspaceSidebar from './features/workspace/WorkspaceSidebar.vue'
import WorkspaceTopBar from './features/workspace/WorkspaceTopBar.vue'
import { useGreeting } from './features/workspace/greeting'
import { listenForWorkspaceEvents } from './features/workspace/events'
import { contactPresence, isAvailable, presenceLabel } from './features/workspace/presence'
import type { ContactPresence, PresenceSettings } from './features/workspace/presence'
import {
  AudioLines, Check, ChevronRight,
  Globe2,
  MoreHorizontal, Phone,
  PhoneCall, PhoneIncoming, PhoneMissed, PhoneOutgoing, PhoneOff,
  Plus, Search,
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
  status: ContactPresence
  statusMessage: string
  initials: string
  color: string
  requestId?: number
  avatarData?: string
}
type ContactResponse = {
  id: number; display_name?: string; displayName?: string; username: string; country: string
  region_code?: string; regionCode?: string; preferred_language?: string; preferredLanguage?: string
  presence?: string; request_id?: number; avatar_data?: string; avatarData?: string
  status_message?: string; statusMessage?: string
}
type CallResponse = ContactResponse & {
  direction: CallRecord['status']; duration_seconds: number; created_at: string; has_transcript?: number
}
type VoiceCallResponse = {
  id: string
  direction: 'incoming' | 'outgoing'
  accepted: boolean
  startedAt: number | null
  peer: ContactResponse
}

const SetupPage = defineAsyncComponent(() => import('./features/setup/SetupPage.vue'))
const VoiceCall = defineAsyncComponent(() => import('./features/calls/VoiceCall.vue'))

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
const selectedLog = ref<CallRecord | null>(null)
const availability = ref<PresenceSettings>({ presence: 'online', statusMessage: '' })
let contactRequest = 0
let friendRequest = 0
let historyRequest = 0
let accountRequest = 0
let fallbackTimer: number | undefined
let workspaceStream: AbortController | undefined
let streamReady = false
let workspaceRefreshFailed = false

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
const sidebarAccount = computed(() => ({ ...currentUser.value, ...availability.value }))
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
const voiceCall = ref<VoiceCallResponse | null>(null)
const callBusy = ref(false)
const callError = ref('')
let voiceRevision = 0
let pollingCall = false
let pendingVoicePoll = false
let voiceRefreshFailed = false
let voiceTimer: number | undefined
const callPeer = computed(() => {
  const peer = voiceCall.value?.peer
  return peer ? contacts.value.find((contact) => contact.id === peer.id) ?? toContact(peer) : null
})
const incomingCall = computed(() => voiceCall.value?.direction === 'incoming' && !voiceCall.value.accepted ? callPeer.value : null)
const API_URL = import.meta.env.VITE_API_URL || ''
const isAuthenticated = ref(false)
const authReady = ref(false)
const setupStatus = ref<SetupStatus | null>(null)
const setupError = ref('')
const setupRequested = ref(window.location.pathname === '/setup')
const showSetup = computed(() => Boolean(setupError.value || setupStatus.value?.required ||
  (setupRequested.value && setupStatus.value && !setupStatus.value.geminiAvailable)))
const authMode = ref<'login' | 'register'>('register')
const authBusy = ref(false)
const authError = ref('')
const authSuccess = ref('')
const authForm = ref({ displayName: '', username: '', email: '', password: '' })
const authRegion = ref('id')
const authLanguage = ref('id')
const narrowWorkspace = window.matchMedia('(max-width: 820px)')
const sidebarCollapsed = ref(narrowWorkspace.matches)
const greeting = useGreeting()
const theme = ref<'light' | 'dark'>(sessionStorage.getItem('echobridge-theme') === 'dark' ? 'dark' : 'light')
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
  if (response.status === 401 && token) sessionExpired(token)
  if (!response.ok) throw new Error(payload.error ?? `Request failed (${response.status})`)
  return payload as T
}

function toContact(user: ContactResponse): Contact {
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
    status: contactPresence(user.presence),
    statusMessage: user.status_message ?? user.statusMessage ?? '',
    initials: initialsFor(name),
    color: colors[index]!,
    requestId: user.request_id,
    avatarData: user.avatar_data ?? user.avatarData ?? '',
  }
}

async function refreshContacts() {
  const request = ++contactRequest
  const session = sessionStorage.getItem('echobridge-token')
  const result = await apiRequest<{ friends: ContactResponse[] }>('/api/friends')
  if (request === contactRequest && session === sessionStorage.getItem('echobridge-token')) {
    contacts.value = result.friends.map(toContact)
  }
}

function durationLabel(seconds: number) {
  return seconds >= 60 ? `${Math.floor(seconds / 60)} min` : seconds ? `${seconds} sec` : '—'
}

async function refreshFriendRequests() {
  const request = ++friendRequest
  const session = sessionStorage.getItem('echobridge-token')
  const result = await apiRequest<{ incoming: ContactResponse[]; outgoing: ContactResponse[] }>('/api/friend-requests')
  if (request !== friendRequest || session !== sessionStorage.getItem('echobridge-token')) return
  requests.value = result.incoming.map(toContact)
  outgoingRequests.value = result.outgoing.map(toContact)
  sentRequests.value = outgoingRequests.value.map((request) => request.username.toLowerCase())
}

async function refreshHistory() {
  const request = ++historyRequest
  const session = sessionStorage.getItem('echobridge-token')
  const result = await apiRequest<{ calls: CallResponse[] }>('/api/calls')
  if (request !== historyRequest || session !== sessionStorage.getItem('echobridge-token')) return
  callHistory.value = result.calls.map((call) => ({
    ...toContact(call),
    status: call.direction,
    date: new Date(call.created_at.replace(' ', 'T') + 'Z').toLocaleString(),
    duration: durationLabel(call.duration_seconds),
    hasTranscript: Boolean(call.has_transcript),
  }))
}

function refreshFriends() {
  return Promise.all([refreshContacts(), refreshFriendRequests()])
}

function refreshWorkspace() {
  return Promise.all([refreshFriends(), refreshHistory()])
}

async function refreshAccount() {
  const request = ++accountRequest
  const session = sessionStorage.getItem('echobridge-token')
  const { user } = await apiRequest<{ user: ProfileResponse }>('/api/profile')
  if (request !== accountRequest || session !== sessionStorage.getItem('echobridge-token')) return
  availability.value = { presence: user.presence ?? 'online', statusMessage: user.statusMessage ?? '' }
}

function sessionExpired(token: string) {
  if (!isAuthenticated.value || token !== sessionStorage.getItem('echobridge-token')) return
  clearSession()
  authError.value = 'Your session has ended. Sign in again to continue.'
}

function refreshFromEvent(...updates: Promise<unknown>[]) {
  void Promise.all(updates).catch(() => { workspaceRefreshFailed = true })
}

function startWorkspaceStream() {
  const token = sessionStorage.getItem('echobridge-token')
  if (!isAuthenticated.value || !token || workspaceStream) return
  const controller = new AbortController()
  workspaceStream = controller
  void listenForWorkspaceEvents({
    url: API_URL + '/api/events',
    token,
    signal: controller.signal,
    receive(event) {
      switch (event) {
        case 'ready':
          streamReady = true
          workspaceRefreshFailed = false
          refreshFromEvent(refreshWorkspace(), refreshAccount())
          void pollVoiceCall()
          break
        case 'account':
          refreshFromEvent(refreshAccount())
          break
        case 'contacts':
          refreshFromEvent(refreshContacts())
          break
        case 'friends':
          refreshFromEvent(refreshFriends())
          break
        case 'history':
          refreshFromEvent(refreshHistory())
          break
        case 'voice':
          void pollVoiceCall()
          break
      }
    },
    disconnected() { streamReady = false },
    unauthorized() { sessionExpired(token) },
  })
}

function stopWorkspaceStream() {
  workspaceStream?.abort()
  workspaceStream = undefined
  streamReady = false
}

function beginSession(user: ProfileResponse) {
  availability.value = { presence: user.presence ?? 'online', statusMessage: user.statusMessage ?? '' }
  applyUser(user)
  isAuthenticated.value = true
  startWorkspaceStream()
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
    const result = await apiRequest<{ token: string; user: ProfileResponse }>(path, {
      method: 'POST',
      body: JSON.stringify(body),
    })
    sessionStorage.setItem('echobridge-token', result.token)
    authForm.value.password = ''
    beginSession(result.user)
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
  try { await apiRequest('/api/auth/logout', { method: 'POST' }) } catch { /* Clear the local session if the API is unreachable. */ }
  clearSession()
}

function clearSession() {
  stopWorkspaceStream()
  sessionStorage.removeItem('echobridge-token')
  closeConfirmation()
  addFriendOpen.value = false
  voiceRevision++
  pendingVoicePoll = false
  voiceRefreshFailed = false
  workspaceRefreshFailed = false
  voiceCall.value = null
  callBusy.value = false
  callError.value = ''
  selectedLog.value = null
  contacts.value = []
  requests.value = []
  outgoingRequests.value = []
  sentRequests.value = []
  friendSearchResult.value = null
  callHistory.value = []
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

async function loadInstallation() {
  setupError.value = ''
  try {
    setupStatus.value = await apiRequest<SetupStatus>('/api/setup', { signal: AbortSignal.timeout(10_000) })
  } catch {
    setupError.value = 'Could not reach the EchoBridge API. Check that the server is running and try again.'
    return
  }
  if (setupStatus.value.required) return
  if (setupRequested.value) {
    if (!setupStatus.value.geminiAvailable) return
    window.history.replaceState(null, '', '/')
    setupRequested.value = false
  }
  const token = sessionStorage.getItem('echobridge-token')
  if (!token) {
    authReady.value = true
    return
  }
  try {
    const result = await apiRequest<{ user: ProfileResponse }>('/api/auth/me')
    beginSession(result.user)
    await refreshWorkspace().catch(() => notify('Could not load workspace', 'Refresh the page to try again.', 'error'))
  } catch {
    sessionStorage.removeItem('echobridge-token')
  } finally {
    authReady.value = true
  }
}

async function completeInstallation(input: SetupInput) {
  const path = setupStatus.value?.required === false ? '/api/setup/gemini' : '/api/setup'
  await apiRequest(path, { method: 'POST', body: JSON.stringify(input) })
  await loadInstallation()
}

function openCaptionSocket(callId: string) {
  const token = sessionStorage.getItem('echobridge-token')
  if (!token) throw new Error('Sign in to use live captions.')
  const url = new URL(`${API_URL}/api/voice-calls/${encodeURIComponent(callId)}/captions`, window.location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const socket = new WebSocket(url)
  socket.addEventListener('open', () => socket.send(JSON.stringify({ token })), { once: true })
  return socket
}

onMounted(() => {
  narrowWorkspace.addEventListener('change', updateSidebarLayout)
  window.addEventListener('focus', refreshWithoutStream)
  window.addEventListener('pageshow', startWorkspaceStream)
  window.addEventListener('pagehide', leaveCallOnPageHide)
  voiceTimer = window.setInterval(() => {
    if (!streamReady || voiceRefreshFailed) void pollVoiceCall()
  }, 1500)
  fallbackTimer = window.setInterval(refreshWithoutStream, 15_000)
  sweetAlertAvailable.value = Boolean(window.Swal)
  void loadInstallation()
})
onBeforeUnmount(() => {
  narrowWorkspace.removeEventListener('change', updateSidebarLayout)
  window.removeEventListener('focus', refreshWithoutStream)
  window.removeEventListener('pageshow', startWorkspaceStream)
  window.removeEventListener('pagehide', leaveCallOnPageHide)
  window.clearInterval(voiceTimer)
  window.clearInterval(fallbackTimer)
  stopWorkspaceStream()
})

const profileDirty = computed(() =>
  profileDraft.value.name !== currentUser.value.name ||
  profileDraft.value.username !== currentUser.value.username.replace(/^@/, '') ||
  profileDraft.value.bio !== currentUser.value.bio ||
  profileDraft.value.regionCode !== currentUser.value.regionCode ||
  profileDraft.value.languageCode !== currentUser.value.languageCode,
)
const filteredContacts = computed(() => contacts.value.filter((contact) =>
  `${contact.name} ${contact.username} ${contact.country}`.toLowerCase().includes(searchQuery.value.toLowerCase()),
))
const visibleFriends = computed(() => filteredContacts.value.filter((contact) => friendViewFilter.value === 'all' || (friendViewFilter.value === 'online' && isAvailable(contact.status))))
const visibleFriendRequests = computed(() => friendRequestView.value === 'incoming' ? requests.value : outgoingRequests.value)

function go(page: string) {
  activePage.value = page
  searchQuery.value = ''
  selectedLog.value = null
  if (narrowWorkspace.matches) sidebarCollapsed.value = true
}

function refreshWithoutStream() {
  if ((!streamReady || workspaceRefreshFailed) && isAuthenticated.value && document.visibilityState === 'visible') {
    workspaceRefreshFailed = false
    refreshFromEvent(refreshWorkspace(), refreshAccount())
  }
}

async function savePresence(changes: Partial<PresenceSettings>) {
  const request = ++accountRequest
  const session = sessionStorage.getItem('echobridge-token')
  const result = await apiRequest<PresenceSettings>('/api/presence', {
    method: 'PATCH', body: JSON.stringify(changes),
  })
  if (request === accountRequest && session === sessionStorage.getItem('echobridge-token')) {
    availability.value = { presence: result.presence, statusMessage: result.statusMessage }
  }
}

function voiceRequest<T>(path: string, body?: object, keepalive = false) {
  return apiRequest<T>('/api/voice-calls' + path, {
    method: 'POST', body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000), keepalive,
  })
}

async function pollVoiceCall() {
  if (!isAuthenticated.value) return
  if (pollingCall || callBusy.value) {
    pendingVoicePoll = true
    return
  }
  pendingVoicePoll = false
  const revision = voiceRevision
  const previous = voiceCall.value
  pollingCall = true
  try {
    const { call } = await voiceRequest<{ call: VoiceCallResponse | null }>('/poll')
    if (revision !== voiceRevision) return
    voiceRefreshFailed = false
    voiceCall.value = call
    if (previous?.id !== call?.id) callError.value = ''
    if (previous && previous.id !== call?.id) {
      if (previous.direction === 'outgoing' || previous.accepted) {
        notify('Call ended', previous.startedAt === null ? 'The call ended before audio connected.' : 'The voice call has ended.')
      }
      void refreshHistory().catch(() => {})
    }
  } catch {
    if (revision === voiceRevision) voiceRefreshFailed = true
  } finally {
    pollingCall = false
    if (pendingVoicePoll && !callBusy.value) void pollVoiceCall()
  }
}

async function changeVoiceCall(action: () => Promise<void>, failure: string) {
  if (callBusy.value) return
  const revision = ++voiceRevision
  callBusy.value = true
  callError.value = ''
  try {
    await action()
  } catch (error) {
    if (revision !== voiceRevision) return
    callError.value = error instanceof Error ? error.message : 'Please try again.'
    if (!voiceCall.value) notify(failure, callError.value, 'error')
  } finally {
    if (revision === voiceRevision) {
      callBusy.value = false
      if (pendingVoicePoll) void pollVoiceCall()
    }
  }
}

function startCall(contact: Contact) {
  if (voiceCall.value || !isAvailable(contact.status)) return
  void changeVoiceCall(async () => {
    const revision = voiceRevision
    const { call } = await voiceRequest<{ call: VoiceCallResponse }>('', { recipientId: contact.id })
    if (revision === voiceRevision) voiceCall.value = call
  }, 'Could not place call')
}

function acceptIncomingCall() {
  const invitation = voiceCall.value
  if (!invitation || !incomingCall.value) return
  void changeVoiceCall(async () => {
    const revision = voiceRevision
    const { call } = await voiceRequest<{ call: VoiceCallResponse }>(`/${invitation.id}/accept`)
    if (revision === voiceRevision) voiceCall.value = call
  }, 'Could not accept call')
}

function endCall(message?: string) {
  const call = voiceCall.value
  if (!call) return
  void changeVoiceCall(async () => {
    const revision = voiceRevision
    await voiceRequest(`/${call.id}/end`)
    if (revision !== voiceRevision) return
    voiceCall.value = null
    void refreshHistory().catch(() => {})
    if (message) notify('Call ended', message, 'error')
  }, 'Could not end call')
}

function leaveCallOnPageHide() {
  stopWorkspaceStream()
  const call = voiceCall.value
  if (call && (call.direction === 'outgoing' || call.accepted)) {
    void voiceRequest(`/${call.id}/end`, undefined, true).catch(() => {})
  }
}

async function loadCallToken(id: string) {
  const result = await voiceRequest<{ url: string; token: string; signalProxy?: string }>(`/${id}/token`)
  if (!result.signalProxy) return result
  const signal = new URL(API_URL + result.signalProxy, window.location.href)
  signal.protocol = signal.protocol === 'https:' ? 'wss:' : 'ws:'
  return { url: signal.href, token: result.token }
}

async function markCallReady(id: string) {
  await voiceRequest(`/${id}/ready`)
}

function languageName(code: string) {
  return languages.find((language) => language.code === code)?.name ?? code
}

function openLog(call: CallRecord) {
  go('calls')
  selectedLog.value = call
}

async function loadTranslationLog(id: number, signal: AbortSignal) {
  const saved = await apiRequest<{ transcript: TranslationLog }>(`/api/calls/${id}/transcript`, { signal })
  return saved.transcript
}

function contactForCall(call: CallRecord) {
  return contacts.value.find((contact) => contact.username === call.username)
}

function canRedial(call: CallRecord) {
  const contact = contactForCall(call)
  return Boolean(contact && isAvailable(contact.status))
}

function redial(call: CallRecord) {
  const contact = contactForCall(call)
  if (contact) startCall(contact)
}

async function acceptRequest(person: Contact) {
  if (!person.requestId) return
  try {
    await apiRequest(`/api/friend-requests/${person.requestId}/accept`, { method: 'POST' })
    await refreshFriends()
    notify('Friend request accepted', `${person.name} is now in your friends list.`)
  } catch (error) {
    notify('Could not accept request', error instanceof Error ? error.message : 'Please try again.', 'error')
  }
}
async function declineRequest(person: Contact) {
  if (!person.requestId) return
  try {
    await apiRequest(`/api/friend-requests/${person.requestId}`, { method: 'DELETE' })
    await refreshFriends()
    notify('Request declined', `The request from ${person.name} was removed.`)
  } catch (error) {
    notify('Could not decline request', error instanceof Error ? error.message : 'Please try again.', 'error')
  }
}
async function cancelOutgoingRequest(person: Contact) {
  if (!person.requestId) return
  try {
    await apiRequest(`/api/friend-requests/${person.requestId}`, { method: 'DELETE' })
    await refreshFriends()
    notify('Request cancelled', `Your request to ${person.name} was cancelled.`)
  } catch (error) {
    notify('Could not cancel request', error instanceof Error ? error.message : 'Please try again.', 'error')
  }
}
async function removeFriend(person: Contact) {
  askConfirmation('Remove friend?', `${person.name} will be removed from your friends list.`, async () => {
    try {
      await apiRequest(`/api/friends/${person.id}`, { method: 'DELETE' })
      await refreshFriends()
      notify('Friend removed', `${person.name} is no longer in your friends list.`)
    } catch (error) {
      notify('Could not remove friend', error instanceof Error ? error.message : 'Please try again.', 'error')
    }
  }, 'Remove friend', true)
}
async function deleteCall(call: CallRecord) {
  askConfirmation('Delete call record?', `The call record with ${call.name} and your translation log for it will be removed from your history.`, async () => {
    try {
      await apiRequest(`/api/calls/${call.id}`, { method: 'DELETE' })
      await refreshHistory()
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
    await refreshFriends()
    addFriendOpen.value = false
    addFriendQuery.value = ''
    addFriendNotice.value = ''
    notify('Friend request sent', `Your request to ${person.name} is on its way.`)
  } catch (error) {
    addFriendNotice.value = error instanceof Error ? error.message : 'Could not send friend request.'
  }
}

async function changePassword(change: PasswordChange) {
  const session = sessionStorage.getItem('echobridge-token')
  await apiRequest('/api/auth/password', { method: 'PATCH', body: JSON.stringify(change) })
  if (session === sessionStorage.getItem('echobridge-token')) {
    notify('Password changed', change.signOutOthers ? 'You’ve been signed out on other devices.' : 'Use your new password the next time you sign in.')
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
</script>

<template>
  <SetupPage v-if="showSetup" :theme="theme" :status="setupStatus"
    :status-error="setupError" :complete="completeInstallation" @retry="loadInstallation" @toggle-theme="toggleTheme" />
  <div v-else-if="authReady && isAuthenticated" :class="['app-shell', { 'sidebar-collapsed': sidebarCollapsed, 'theme-dark': theme === 'dark' }]">
    <WorkspaceSidebar :collapsed="sidebarCollapsed" :page="activePage" :account="sidebarAccount"
      :save-presence="savePresence" @toggle="sidebarCollapsed = !sidebarCollapsed" @navigate="go" @signout="confirmSignOut" />

    <main class="main-area">
      <WorkspaceTopBar :page="activePage" :translation-log="activePage === 'calls' && Boolean(selectedLog)"
        :dark="theme === 'dark'" @navigate="go" @toggle-theme="toggleTheme" />

      <div class="page-content">
        <template v-if="activePage === 'home'">
          <section class="welcome-row">
            <div>
              <h1>{{ greeting }}, {{ currentUser.name.split(' ')[0] }}</h1>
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
                <div><h3>Recent calls</h3><p>Open a translation log from a recent call.</p></div>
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
                  <CallLogButton v-if="call.hasTranscript" :contact="call.name" compact @open="openLog(call)" />
                  <span v-else class="call-duration">{{ call.duration }}</span>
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
                  <button class="round-call-button" type="button" :disabled="!isAvailable(person.status)" :aria-label="`Call ${person.name}`" @click="startCall(person)"><Phone :size="15" /></button>
                </div>
              </div>
            </div>
          </section>
        </template>

        <template v-else-if="activePage === 'contacts'">
          <section class="friends-page" aria-labelledby="workspace-page-title">
            <div class="friends-heading">
              <p class="page-subtitle">Your people, all in one place.</p>
              <button class="button button-primary effect-goo add-friend-button" type="button" aria-label="Add friend" title="Add friend" @click="addFriendOpen = true"><span class="goo-liquid" aria-hidden="true"></span><Plus :size="19" aria-hidden="true" /><span class="add-friend-label">Add friend</span></button>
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
              <div class="friends-list-heading"><span>{{ friendViewFilter === 'online' ? 'Online' : 'All friends' }}</span><span>{{ visibleFriends.length }}</span></div>
              <div v-for="person in visibleFriends" :key="person.id" class="friend-list-row">
                <span :class="['avatar friend-list-avatar', `avatar-${person.color}`]">
                  <img v-if="person.avatarData" :src="person.avatarData" alt="" />
                  <span v-else>{{ person.initials }}</span>
                  <i :class="['presence', `presence-${person.status}`]" role="img" :aria-label="presenceLabel(person.status)" :title="presenceLabel(person.status)"></i>
                </span>
                <div class="friend-list-person"><strong>{{ person.name }}</strong><small>{{ person.username }} <span>·</span> {{ person.flag }} {{ person.country }}</small>
                </div>
                <button class="friend-call-action" type="button" :disabled="!isAvailable(person.status)" :aria-label="`Call ${person.name}`" title="Start voice call" @click="startCall(person)"><Phone :size="17" /></button>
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
          <CallTranslationLog v-if="selectedLog" :call="selectedLog" :load="loadTranslationLog"
            :language-name="languageName" @back="selectedLog = null" />
          <CallHistory v-else :calls="callHistory" :can-call="canRedial"
            @open="openLog" @call="redial" @remove="deleteCall" />
        </template>

        <template v-else-if="activePage === 'profile'">
          <ProfileSettings v-model:draft="profileDraft" :profile="currentUser" :languages="languages" :dirty="profileDirty"
            :form-saving="profileSaving" :media-saving="profileMediaSaving" :error="profileSaveError"
            :save-media="saveProfileMedia" :change-password="changePassword" @save="saveProfile" @reset="cancelProfileChanges" />
          <a v-if="!setupStatus?.geminiAvailable" class="button button-quiet" href="/setup">Set up live captions</a>
        </template>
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
          <button class="incoming-decline" type="button" :disabled="callBusy" @click="endCall()"><PhoneOff :size="19" /> Decline</button>
          <button class="incoming-accept" type="button" :disabled="callBusy" @click="acceptIncomingCall"><Phone :size="19" /> Accept</button>
        </div>
        <p v-if="callError" class="dialog-copy" role="alert">{{ callError }}</p>
      </section>
    </div>

    <VoiceCall v-if="voiceCall && callPeer && !incomingCall" :key="voiceCall.id" :call-id="voiceCall.id"
      :participant="callPeer" :accepted="voiceCall.accepted"
      :captions-available="Boolean(setupStatus?.geminiAvailable)" :open-caption-socket="openCaptionSocket"
      :ending="callBusy" :error="callError" :load-token="loadCallToken" :mark-ready="markCallReady" @end="endCall" />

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

