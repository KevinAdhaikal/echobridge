<script setup lang="ts">
import { AudioLines, LayoutDashboard, Phone, Users } from 'lucide-vue-next'
import AccountPresence from './AccountPresence.vue'
import type { PresenceSettings } from './presence'

defineProps<{
  collapsed: boolean
  page: string
  account: PresenceSettings & { name: string; username: string; avatarData: string }
  savePresence: (changes: Partial<PresenceSettings>) => Promise<void>
}>()
const emit = defineEmits<{ toggle: []; navigate: [page: string]; signout: [] }>()
const links = [
  { page: 'home', label: 'Overview', icon: LayoutDashboard },
  { page: 'contacts', label: 'Friends', icon: Users },
  { page: 'calls', label: 'Call history', icon: Phone },
]
</script>

<template>
  <aside id="workspace-sidebar" class="sidebar workspace-sidebar" :class="{ collapsed }" aria-label="Sidebar">
    <button class="brand workspace-brand-toggle" type="button" :aria-expanded="!collapsed"
      :aria-label="collapsed ? 'Expand sidebar' : 'Collapse sidebar'" :title="collapsed ? 'Expand sidebar' : 'Collapse sidebar'"
      @click="emit('toggle')">
      <span class="brand-mark"><AudioLines :size="22" :stroke-width="2.4" aria-hidden="true" /></span>
      <span class="brand-name">echo<span>bridge</span></span>
    </button>
    <nav class="primary-nav" aria-label="Main navigation">
      <button v-for="link in links" :key="link.page" class="nav-item" :class="{ active: page === link.page }" type="button"
        :aria-label="link.label" :aria-current="page === link.page ? 'page' : undefined" @click="emit('navigate', link.page)">
        <component :is="link.icon" :size="18" aria-hidden="true" /><span>{{ link.label }}</span>
      </button>
    </nav>
    <AccountPresence :account="account" :save="savePresence" @profile="emit('navigate', 'profile')" @signout="emit('signout')" />
  </aside>
</template>
