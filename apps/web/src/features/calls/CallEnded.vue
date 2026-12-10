<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Captions, Check } from 'lucide-vue-next'

defineProps<{ contact: string; duration: string; language: string; saving: boolean; error: string; hasTranscript: boolean }>()
const emit = defineEmits<{ close: []; retry: []; open: [] }>()
const modal = ref<HTMLDialogElement>()
onMounted(() => modal.value?.showModal())
</script>

<template>
  <dialog ref="modal" class="call-ended-dialog" aria-labelledby="call-ended-title" @cancel.prevent="!saving && emit('close')">
    <span v-if="!saving && !error" class="call-ended-success"><Check :size="22" aria-hidden="true" /></span>
    <h2 id="call-ended-title">Call ended</h2>
    <p class="call-ended-meta">{{ contact }} · {{ duration }}</p>
    <p v-if="saving" role="status">Saving call history…</p>
    <p v-else-if="error" class="call-ended-error" role="alert">{{ error }}</p>
    <div v-else-if="hasTranscript">
      <strong>Translation log saved</strong>
      <p class="call-ended-meta">{{ language }} · Available in Call history</p>
    </div>
    <p v-else>Call saved. No subtitles were captured.</p>
    <footer>
      <button class="button button-quiet" type="button" :disabled="saving" @click="emit('close')">{{ error ? 'Close' : 'Done' }}</button>
      <button v-if="error" class="button button-primary effect-fill" type="button" @click="emit('retry')">Try again</button>
      <button v-else-if="hasTranscript" class="button button-primary effect-fill" type="button" @click="emit('open')">
        <Captions :size="16" aria-hidden="true" /> View translation log
      </button>
    </footer>
  </dialog>
</template>
