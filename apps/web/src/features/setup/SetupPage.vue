<script lang="ts">
export type SetupStatus = {
  required: boolean
  database: 'sqlite'
  localAvailable: boolean
  localDownload: boolean
  geminiAvailable: boolean
}

export type SetupInput = {
  code: string
  mode: 'local' | 'remote'
  url?: string
  apiKey?: string
  apiSecret?: string
  geminiApiKey?: string
}
</script>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowRight, AudioLines, CheckCircle2, Database, Globe2, Server } from 'lucide-vue-next'
import ThemeToggle from '../../components/ThemeToggle.vue'

const props = defineProps<{
  theme: 'light' | 'dark'
  status: SetupStatus | null
  statusError: string
  complete: (input: SetupInput) => Promise<void>
}>()
const emit = defineEmits<{ retry: []; 'toggle-theme': [] }>()

const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
const canRunLocally = computed(() => isLoopback && Boolean(props.status?.localAvailable))
const mode = ref<'local' | 'remote'>('remote')
const code = ref('')
const url = ref('')
const apiKey = ref('')
const apiSecret = ref('')
const geminiApiKey = ref('')
const geminiOnly = computed(() => props.status?.required === false)
const saving = ref(false)
const error = ref('')
watch(canRunLocally, (local) => { mode.value = local ? 'local' : 'remote' }, { immediate: true })

async function submit() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    const input = { code: code.value.trim(), mode: mode.value, geminiApiKey: geminiApiKey.value.trim() }
    await props.complete(geminiOnly.value || mode.value === 'local' ? input : {
      ...input, url: url.value.trim(), apiKey: apiKey.value.trim(), apiSecret: apiSecret.value.trim(),
    })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not complete setup. Try again.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main :class="['auth-screen setup-screen', theme === 'dark' ? 'theme-dark' : 'theme-light']">
    <section class="auth-brand-panel setup-brand">
      <div class="auth-brand-lockup">
        <span class="brand-mark"><AudioLines :size="23" aria-hidden="true" /></span>
        <span class="brand-name">echo<span>bridge</span></span>
      </div>
      <div class="auth-brand-copy">
        <h1>Set up EchoBridge</h1>
        <p>Set up voice calls with LiveKit and live captions with Gemini.</p>
      </div>
    </section>

    <section class="auth-form-panel" aria-labelledby="setup-heading">
      <div class="auth-theme-row"><ThemeToggle :dark="theme === 'dark'" @toggle="emit('toggle-theme')" /></div>
      <div class="auth-form-wrap">
        <h2 id="setup-heading">{{ geminiOnly ? 'Set up Gemini' : 'Installation setup' }}</h2>
        <template v-if="statusError">
          <p class="setup-error" role="alert">{{ statusError }}</p>
          <button class="button button-primary" type="button" @click="emit('retry')">Try again</button>
        </template>
        <p v-else-if="!status" class="setup-helper" role="status">Checking the EchoBridge server…</p>
        <form v-else class="auth-form setup-form" :aria-busy="saving" @submit.prevent="submit">
          <div v-if="!geminiOnly" class="setup-database">
            <Database :size="18" aria-hidden="true" />
            <strong>SQLite database</strong>
            <span><CheckCircle2 :size="15" aria-hidden="true" /> Ready</span>
          </div>

          <fieldset v-if="!geminiOnly" class="setup-modes" :disabled="saving">
            <legend>LiveKit server</legend>
            <label v-if="canRunLocally" class="setup-option" :class="{ 'setup-option-selected': mode === 'local' }">
              <input v-model="mode" name="livekit-mode" type="radio" value="local" />
              <Server :size="18" aria-hidden="true" />
              <span>
                <strong>Run on this computer</strong>
                <small>{{ status.localDownload ? 'Install and start LiveKit with EchoBridge.' : 'Start the installed LiveKit server with EchoBridge.' }}</small>
              </span>
            </label>
            <label class="setup-option" :class="{ 'setup-option-selected': mode === 'remote' }">
              <input v-model="mode" name="livekit-mode" type="radio" value="remote" />
              <Globe2 :size="18" aria-hidden="true" />
              <span><strong>Connect to a LiveKit server</strong><small>Use LiveKit Cloud or a server you already run.</small></span>
            </label>
          </fieldset>

          <template v-if="!geminiOnly && mode === 'remote'">
            <label class="field-label">LiveKit WebSocket URL
              <input v-model="url" class="text-input" type="url" placeholder="wss://rtc.example.com" maxlength="2048" :disabled="saving" required />
            </label>
            <div class="auth-field-grid">
              <label class="field-label">API key
                <input v-model="apiKey" class="text-input" autocomplete="off" maxlength="256" :disabled="saving" required />
              </label>
              <label class="field-label">API secret
                <input v-model="apiSecret" class="text-input" type="password" autocomplete="new-password" maxlength="512" :disabled="saving" required />
              </label>
            </div>
          </template>

          <template v-if="!status.geminiAvailable">
            <label class="field-label">Gemini API key{{ geminiOnly ? '' : ' (optional)' }}
              <input v-model="geminiApiKey" class="text-input" type="password" autocomplete="new-password"
                maxlength="512" aria-describedby="gemini-key-help" :disabled="saving" :required="geminiOnly" />
            </label>
            <p id="gemini-key-help" class="setup-helper">
              Enables transcription and translation in Gemini 4 Live.
              <a href="https://aistudio.google.com/api-keys" target="_blank" rel="noopener">Get a key in Google AI Studio</a>
            </p>
          </template>

          <label class="field-label">Setup code
            <input v-model="code" class="text-input" type="password" autocomplete="off" aria-describedby="setup-code-help" :disabled="saving" required />
          </label>
          <p id="setup-code-help" class="setup-helper">Copy the code printed in the terminal where EchoBridge is running.</p>
          <p v-if="error" class="setup-error" role="alert">{{ error }}</p>
          <button class="button button-primary button-full auth-submit effect-fill" type="submit" :disabled="saving">
            {{ saving ? 'Checking connections…' : geminiOnly ? 'Save Gemini key' : 'Connect and finish setup' }}
            <ArrowRight :size="17" aria-hidden="true" />
          </button>
        </form>
      </div>
    </section>
  </main>
</template>

<style scoped>
.setup-brand .auth-brand-copy { margin-block: auto; }
.setup-form { margin-top: 20px; }
.setup-database, .setup-option {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 13px;
  border: 1px solid var(--ui-border);
  border-radius: 11px;
  background: var(--ui-surface);
  color: var(--ui-text);
  font-size: 13px;
}
.setup-database > span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
  color: #087458;
}
.theme-dark .setup-database > span { color: #80d8b7; }
.setup-modes { display: grid; gap: 8px; min-width: 0; border: 0; padding: 0; margin: 14px 0 2px; }
.setup-modes legend { padding: 0 0 8px; color: var(--ui-secondary); font-size: 12px; font-weight: 700; }
.setup-option { cursor: pointer; }
.setup-option-selected { border-color: #7668ea; background: var(--ui-hover); }
.setup-option input { accent-color: #6558e8; }
.setup-option span { display: grid; gap: 3px; }
.setup-option small, .setup-helper { color: var(--ui-secondary); font-size: 12px; line-height: 1.45; }
.setup-helper { margin: 0 0 6px; }
.setup-error { color: var(--ui-danger); font-size: 13px; line-height: 1.5; }
@media (max-width: 820px) {
  .setup-screen {
    grid-template-rows: auto 1fr;
    height: auto;
    min-height: 100dvh;
    overflow: visible;
  }
  .setup-screen .setup-brand { height: auto; min-height: 170px; }
  .setup-brand .auth-brand-copy { margin-top: 20px; }
  .setup-screen .auth-form-panel {
    height: auto;
    overflow: visible;
    place-items: start center;
    padding-top: 62px;
  }
  .setup-screen .auth-theme-row { top: 12px; right: 18px; }
}
</style>
