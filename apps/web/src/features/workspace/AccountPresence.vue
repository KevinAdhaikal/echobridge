<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowLeft, Check, ChevronRight, ChevronUp, LogOut, Pencil, UserRound } from 'lucide-vue-next'
import { initialsFor } from '../profile/profile'
import { availabilityOptions, presenceLabel } from './presence'
import type { Presence, PresenceSettings } from './presence'

const props = defineProps<{
  account: PresenceSettings & { name: string; username: string; avatarData: string }
  save: (changes: Partial<PresenceSettings>) => Promise<void>
}>()
const emit = defineEmits<{ profile: []; signout: [] }>()
const section = ref<'presence' | 'status' | null>(null)
const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const editor = ref<HTMLInputElement>()
const busy = ref(false)
const message = ref('')
const error = ref('')

function close(restoreFocus = false) {
  section.value = null
  error.value = ''
  if (restoreFocus) trigger.value?.focus()
}

function toggle() {
  if (section.value) close()
  else section.value = 'presence'
}

function dismissOutside(event: PointerEvent) {
  if (root.value && event.target instanceof Node && !root.value.contains(event.target)) close()
}

function dismissOnEscape(event: KeyboardEvent) {
  if (!section.value || event.key !== 'Escape' || event.defaultPrevented) return
  event.preventDefault()
  close(true)
}

async function editStatus() {
  if (busy.value) return
  message.value = props.account.statusMessage
  error.value = ''
  section.value = 'status'
  await nextTick()
  editor.value?.focus()
}

async function update(changes: Partial<PresenceSettings>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  let saved = false
  try {
    await props.save(changes)
    saved = true
    if ('statusMessage' in changes && section.value === 'status') {
      section.value = 'presence'
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not save your status.'
  } finally {
    busy.value = false
  }
  if (saved && section.value === 'presence') {
    await nextTick()
    const selector = 'statusMessage' in changes ? '[data-status-edit]' : '[aria-pressed="true"]'
    root.value?.querySelector<HTMLButtonElement>(selector)?.focus()
  }
}

function choose(value: Presence) {
  if (value !== props.account.presence) void update({ presence: value })
}

onMounted(() => {
  document.addEventListener('pointerdown', dismissOutside)
  document.addEventListener('keydown', dismissOnEscape)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', dismissOutside)
  document.removeEventListener('keydown', dismissOnEscape)
})
</script>

<template>
  <div ref="root" class="workspace-account">
    <button ref="trigger" class="workspace-account-trigger" type="button" aria-controls="workspace-account-menu"
      :aria-expanded="Boolean(section)" :aria-label="`Account and presence, ${presenceLabel(account.presence)}`" @click="toggle">
      <span class="avatar workspace-account-avatar">
        <img v-if="account.avatarData" :src="account.avatarData" alt="" />
        <span v-else>{{ initialsFor(account.name) }}</span>
        <i class="workspace-presence-dot" :data-presence="account.presence" aria-hidden="true"></i>
      </span>
      <span class="workspace-account-identity">
        <strong>{{ account.name }}</strong>
        <small>{{ account.username }}</small>
        <span class="workspace-account-status" :data-presence="account.presence">{{ presenceLabel(account.presence) }}</span>
      </span>
      <ChevronUp class="workspace-account-chevron" :size="15" aria-hidden="true" />
    </button>

    <section v-if="section" id="workspace-account-menu" class="workspace-account-menu" aria-label="Account menu">
      <template v-if="section === 'presence'">
        <header class="workspace-account-menu-header">
          <span class="avatar workspace-account-avatar">
            <img v-if="account.avatarData" :src="account.avatarData" alt="" />
            <span v-else>{{ initialsFor(account.name) }}</span>
          </span>
          <div><strong>{{ account.name }}</strong><small>{{ account.username }}</small></div>
        </header>
        <p v-if="account.statusMessage" class="workspace-custom-status">{{ account.statusMessage }}</p>
        <div class="workspace-menu-group" role="group" aria-label="Availability" :aria-busy="busy">
          <p>Availability</p>
          <button v-for="option in availabilityOptions" :key="option.value" class="workspace-menu-action" type="button"
            :aria-pressed="option.value === account.presence" :disabled="busy" @click="choose(option.value)">
            <i class="workspace-presence-dot" :data-presence="option.value" aria-hidden="true"></i>
            <span>{{ option.label }}</span>
            <Check v-if="option.value === account.presence" :size="15" aria-hidden="true" />
          </button>
        </div>
        <div class="workspace-menu-group">
          <button class="workspace-menu-action" type="button" data-status-edit :disabled="busy" @click="editStatus">
            <Pencil :size="16" aria-hidden="true" /><span>{{ account.statusMessage ? 'Edit status' : 'Set status' }}</span><ChevronRight :size="15" aria-hidden="true" />
          </button>
          <button class="workspace-menu-action" type="button" @click="close(); emit('profile')">
            <UserRound :size="16" aria-hidden="true" /><span>Profile settings</span>
          </button>
          <button class="workspace-menu-action workspace-menu-signout" type="button" @click="close(); emit('signout')">
            <LogOut :size="16" aria-hidden="true" /><span>Sign out</span>
          </button>
        </div>
      </template>
      <form v-else class="workspace-status-form" @submit.prevent="update({ statusMessage: message.trim() })">
        <div class="workspace-status-heading">
          <button class="icon-button" type="button" aria-label="Back to account menu" @click="section = 'presence'; error = ''">
            <ArrowLeft :size="16" aria-hidden="true" />
          </button>
          <div><strong>Set status</strong><small>Let friends know what you’re up to.</small></div>
        </div>
        <label for="workspace-status-message">Status message</label>
        <input id="workspace-status-message" ref="editor" v-model="message" class="text-input" maxlength="80"
          placeholder="What are you up to?" :disabled="busy" />
        <div class="workspace-status-actions">
          <button class="button button-quiet" type="button" :disabled="busy || !account.statusMessage" @click="update({ statusMessage: '' })">Clear</button>
          <button class="button button-primary effect-fill" type="submit" :disabled="busy">Save status</button>
        </div>
      </form>
      <p v-if="error" class="workspace-menu-error" role="alert">{{ error }}</p>
    </section>
  </div>
</template>
