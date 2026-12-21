<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ArrowLeft } from 'lucide-vue-next'
import { formatCallOffset } from './translation-log'
import type { CallRecord, TranslationLog } from './translation-log'

const props = defineProps<{
  call: CallRecord
  load: (id: number, signal: AbortSignal) => Promise<TranslationLog>
  languageName: (code: string) => string
}>()
const emit = defineEmits<{ back: [] }>()
const transcript = ref<TranslationLog | null>(null)
const loading = ref(false)
const error = ref('')
let request: AbortController | undefined

async function fetchLog() {
  request?.abort()
  const pending = new AbortController()
  request = pending
  transcript.value = null
  loading.value = true
  error.value = ''
  try {
    const saved = await props.load(props.call.id, pending.signal)
    if (!pending.signal.aborted) transcript.value = saved
  } catch (cause) {
    if (!pending.signal.aborted) error.value = cause instanceof Error ? cause.message : 'Could not load the translation log.'
  } finally {
    if (!pending.signal.aborted) loading.value = false
  }
}

watch(() => props.call.id, fetchLog, { immediate: true })
onBeforeUnmount(() => request?.abort())
</script>

<template>
  <section class="translation-log-view" aria-labelledby="translation-log-title">
    <button class="button button-quiet translation-log-back" type="button" @click="emit('back')">
      <ArrowLeft :size="16" aria-hidden="true" /> Back to call history
    </button>
    <header class="page-heading-row translation-log-heading">
      <div>
        <h1 id="translation-log-title">Translation log</h1>
        <p class="page-subtitle">{{ call.name }} · {{ call.date }} · {{ call.duration }}</p>
      </div>
      <span v-if="transcript" class="translation-log-language">{{ languageName(transcript.targetLanguage) }}</span>
    </header>

    <p v-if="loading" role="status">Loading translation log…</p>
    <div v-else-if="error" class="panel translation-log-error">
      <p role="alert">{{ error }}</p>
      <button class="button button-quiet" type="button" @click="fetchLog">Try again</button>
    </div>
    <section v-else-if="transcript" class="panel translation-log-panel" aria-labelledby="transcript-heading">
      <header class="translation-log-panel-heading">
        <h2 id="transcript-heading">Transcript</h2>
        <p v-if="transcript.sourceLanguage === transcript.targetLanguage">{{ languageName(transcript.targetLanguage) }} · Original speech</p>
        <p v-else>Translated text · {{ languageName(transcript.sourceLanguage) }} → {{ languageName(transcript.targetLanguage) }}</p>
      </header>
      <ol class="translation-log-entries">
        <li v-for="(entry, index) in transcript.entries" :key="index" class="translation-log-entry">
          <time :datetime="`PT${entry.offsetSeconds}S`">{{ formatCallOffset(entry.offsetSeconds) }}</time>
          <div>
            <strong>{{ entry.speaker === 'self' ? 'You' : call.name }}</strong>
            <p :lang="entry.language" dir="auto">{{ entry.text }}</p>
            <details v-if="entry.original && entry.status === 'translated'">
              <summary>Show original</summary>
              <p :lang="transcript.sourceLanguage" dir="auto">{{ entry.original }}</p>
            </details>
            <p v-if="entry.status === 'unavailable'" class="translation-log-fallback">Original speech · Translation unavailable</p>
          </div>
        </li>
      </ol>
      <p v-if="!transcript.entries.length" class="translation-log-panel-heading">No subtitles were captured during this call.</p>
    </section>
  </section>
</template>
