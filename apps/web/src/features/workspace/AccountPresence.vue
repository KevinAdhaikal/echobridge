<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { Check, ChevronUp, LogOut, UserRound } from 'lucide-vue-next'
import { initialsFor } from '../profile/profile'
import { availabilityOptions, presenceLabel } from './presence'
import type { Presence, PresenceSettings } from './presence'

const props = defineProps<{
  account: PresenceSettings & { name: string; username: string; avatarData: string }
  save: (changes: Partial<PresenceSettings>) => Promise<void>
}>()
const emit = defineEmits<{ profile: []; signout: [] }>()
const open = ref(false)
const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const busy = ref(false)
const error = ref('')

function close(restoreFocus = false) {
  open.value = false
  error.value = ''
  if (restoreFocus) trigger.value?.focus()
}

function toggle() {
  if (open.value) close()
  else open.value = true
}

function dismissOutside(event: PointerEvent) {
  if (root.value && event.target instanceof Node && !root.value.contains(event.target)) close()
}

function dismissOnEscape(event: KeyboardEvent) {
  if (!open.value || event.key !== 'Escape' || event.defaultPrevented) return
  event.preventDefault()
  close(true)
}

async function update(changes: Partial<PresenceSettings>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  let saved = false
  try {
    await props.save(changes)
    saved = true
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not save your availability.'
  } finally {
    busy.value = false
  }
  if (saved && open.value) {
    await nextTick()
    root.value?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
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
      :aria-expanded="open" :aria-label="`Account and presence, ${presenceLabel(account.presence)}`" @click="toggle">
      <span class="avatar workspace-account-avatar">
        <img v-if="account.avatarData" :src="account.avatarData" alt="" />
        <span v-else>{{ initialsFor(account.name) }}</span>
        <i class="workspace-presence-dot" :data-presence="account.presence" aria-hidden="true"></i>
      </span>
      <span class="workspace-account-identity">
        <strong>{{ account.name }}</strong>
        <small>{{ account.username }}</small>
      </span>
      <ChevronUp class="workspace-account-chevron" :size="15" aria-hidden="true" />
    </button>

    <section v-if="open" id="workspace-account-menu" class="workspace-account-menu" aria-label="Account menu">
      <header class="workspace-account-menu-header">
        <span class="avatar workspace-account-avatar">
          <img v-if="account.avatarData" :src="account.avatarData" alt="" />
          <span v-else>{{ initialsFor(account.name) }}</span>
        </span>
        <div><strong>{{ account.name }}</strong><small>{{ account.username }}</small></div>
      </header>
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
        <button class="workspace-menu-action" type="button" @click="close(); emit('profile')">
          <UserRound :size="16" aria-hidden="true" /><span>Profile settings</span>
        </button>
        <button class="workspace-menu-action workspace-menu-signout" type="button" @click="close(); emit('signout')">
          <LogOut :size="16" aria-hidden="true" /><span>Sign out</span>
        </button>
      </div>
      <p v-if="error" class="workspace-menu-error" role="alert">{{ error }}</p>
    </section>
  </div>
</template>
