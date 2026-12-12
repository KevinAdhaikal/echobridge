<script setup lang="ts">
import { ChevronRight, PanelLeftClose, PanelLeftOpen } from 'lucide-vue-next'
import ThemeToggle from '../../components/ThemeToggle.vue'

defineProps<{ page: string; translationLog: boolean; sidebarHidden: boolean; dark: boolean }>()
const emit = defineEmits<{ toggleSidebar: []; navigate: [page: string]; toggleTheme: [] }>()
const pageNames: Record<string, string> = { home: 'Overview', contacts: 'Friends', calls: 'Call history', profile: 'User Settings' }
</script>

<template>
  <header class="topbar workspace-topbar">
    <button class="icon-button workspace-visibility-toggle" type="button" aria-controls="workspace-sidebar"
      :aria-expanded="!sidebarHidden" :aria-label="sidebarHidden ? 'Show sidebar' : 'Hide sidebar'"
      :title="sidebarHidden ? 'Show sidebar' : 'Hide sidebar'" @click="emit('toggleSidebar')">
      <PanelLeftOpen v-if="sidebarHidden" :size="19" aria-hidden="true" />
      <PanelLeftClose v-else :size="19" aria-hidden="true" />
    </button>
    <nav class="workspace-breadcrumb" aria-label="Breadcrumb">
      <button v-if="translationLog" type="button" @click="emit('navigate', 'calls')">Call history</button>
      <span v-else aria-current="page">{{ pageNames[page] }}</span>
      <template v-if="translationLog">
        <ChevronRight :size="14" aria-hidden="true" />
        <span aria-current="page">Translation log</span>
      </template>
    </nav>
    <div class="topbar-actions">
      <ThemeToggle :dark="dark" @toggle="emit('toggleTheme')" />
    </div>
  </header>
</template>
