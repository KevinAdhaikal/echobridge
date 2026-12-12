<script setup lang="ts">
import { ChevronRight } from 'lucide-vue-next'
import ThemeToggle from '../../components/ThemeToggle.vue'

defineProps<{ page: string; translationLog: boolean; dark: boolean }>()
const emit = defineEmits<{ navigate: [page: string]; toggleTheme: [] }>()
const pageNames: Record<string, string> = { home: 'Overview', contacts: 'Friends', calls: 'Call history', profile: 'User Settings' }
</script>

<template>
  <header class="topbar workspace-topbar">
    <nav v-if="translationLog" class="workspace-breadcrumb" aria-label="Breadcrumb">
      <button type="button" @click="emit('navigate', 'calls')">{{ pageNames.calls }}</button>
      <ChevronRight :size="14" aria-hidden="true" />
      <span aria-current="page">Translation log</span>
    </nav>
    <h1 v-else-if="page === 'contacts' || page === 'calls'" id="workspace-page-title" class="workspace-title">{{ pageNames[page] }}</h1>
    <span v-else class="workspace-title">{{ pageNames[page] }}</span>
    <div class="topbar-actions">
      <ThemeToggle :dark="dark" @toggle="emit('toggleTheme')" />
    </div>
  </header>
</template>
