<script setup lang="ts">
import { Moon, Sun } from 'lucide-vue-next'

defineProps<{ dark: boolean }>()
defineEmits<{ toggle: [] }>()
</script>

<template>
  <button class="icon-button theme-toggle" type="button"
    :aria-label="dark ? 'Switch to light mode' : 'Switch to dark mode'"
    :title="dark ? 'Light mode' : 'Dark mode'" @click="$emit('toggle')">
    <Sun v-if="dark" :size="18" aria-hidden="true" />
    <Moon v-else :size="18" aria-hidden="true" />
  </button>
</template>
