<script setup lang="ts">
import { Captions } from 'lucide-vue-next'

defineProps<{ contact: string; compact?: boolean }>()
const emit = defineEmits<{ open: [] }>()
</script>

<template>
  <button class="button button-quiet translation-log-button" type="button"
    :aria-label="`View translation log with ${contact}`" @click="emit('open')">
    <Captions :size="15" aria-hidden="true" /><span>{{ compact ? 'Log' : 'View translation log' }}</span>
  </button>
</template>
