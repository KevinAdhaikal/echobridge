<script lang="ts">
export type SetupStatus = {
  required: boolean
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
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, AudioLines } from 'lucide-vue-next'
import ThemeToggle from '../../components/ThemeToggle.vue'
import CustomSelect from '../../CustomSelect.vue'

const props = defineProps<{
  theme: 'light' | 'dark'
  status: SetupStatus | null
  statusError: string
  complete: (input: SetupInput) => Promise<void>
}>()
const emit = defineEmits<{ retry: []; 'toggle-theme': [] }>()

const canRunLocally = computed(() => window.isSecureContext && Boolean(props.status?.localAvailable))
const mode = ref<'local' | 'remote'>('remote')
const code = ref('')
const url = ref('')
const apiKey = ref('')
const apiSecret = ref('')
const geminiApiKey = ref('')
const geminiOnly = computed(() => props.status?.required === false)
const saving = ref(false)
const error = ref('')
const steps = computed(() => [
  ...(geminiOnly.value ? [] : [{ id: 'livekit', title: 'LiveKit server' }]),
  ...(props.status?.geminiAvailable ? [] : [{ id: 'gemini', title: 'Gemini API' }]),
  { id: 'confirm', title: 'Confirm setup' },
])
const liveKitModes = [
  { value: 'local', label: 'Run on this computer' },
  { value: 'remote', label: 'Connect to an existing server' },
]
const stepIndex = ref(0)
const currentStep = computed(() => steps.value[stepIndex.value]!)
const lastStep = computed(() => stepIndex.value === steps.value.length - 1)
const stepHeading = ref<HTMLHeadingElement>()

watch(canRunLocally, (local) => { mode.value = local ? 'local' : 'remote' }, { immediate: true })

function goToStep(index: number) {
  error.value = ''
  stepIndex.value = index
  void nextTick(() => stepHeading.value?.focus())
}

async function submit() {
  if (saving.value) return
  if (!lastStep.value) {
    goToStep(stepIndex.value + 1)
    return
  }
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
          <p class="setup-progress">Step {{ stepIndex + 1 }} of {{ steps.length }}</p>
          <h3 ref="stepHeading" class="setup-step-heading" tabindex="-1">{{ currentStep.title }}</h3>

          <section v-if="currentStep.id === 'livekit'" class="setup-step">
            <div v-if="canRunLocally" class="field-label">
              <span id="livekit-connection-label">Connection</span>
              <CustomSelect :model-value="mode" :options="liveKitModes" labelled-by="livekit-connection-label"
                @update:model-value="mode = $event === 'local' ? 'local' : 'remote'" />
            </div>
            <p v-if="mode === 'local'" class="setup-helper">
              {{ status.localDownload ? 'EchoBridge will install and start LiveKit on this server.' : 'EchoBridge will start LiveKit on this server.' }}
            </p>
            <template v-else>
              <label class="field-label">LiveKit WebSocket URL
                <input v-model="url" class="text-input" type="url" placeholder="wss://rtc.example.com" maxlength="2048" required />
              </label>
              <div class="auth-field-grid">
                <label class="field-label">API key
                  <input v-model="apiKey" class="text-input" autocomplete="off" maxlength="256" required />
                </label>
                <label class="field-label">API secret
                  <input v-model="apiSecret" class="text-input" type="password" autocomplete="new-password" maxlength="512" required />
                </label>
              </div>
            </template>
          </section>

          <section v-else-if="currentStep.id === 'gemini'" class="setup-step">
            <label class="field-label">Gemini API key{{ geminiOnly ? '' : ' (optional)' }}
              <input v-model="geminiApiKey" class="text-input" type="password" autocomplete="new-password"
                maxlength="512" aria-describedby="gemini-key-help" :required="geminiOnly" />
            </label>
            <p id="gemini-key-help" class="setup-helper">
              Enables transcription and translation in Gemini 4 Live.
              <a href="https://aistudio.google.com/api-keys" target="_blank" rel="noopener">Get a key in Google AI Studio</a>
            </p>
          </section>

          <section v-else class="setup-step">
            <label class="field-label">Setup code
              <input v-model="code" class="text-input" type="password" autocomplete="off" aria-describedby="setup-code-help" :disabled="saving" required />
            </label>
            <p id="setup-code-help" class="setup-helper">Copy the code printed in the terminal where EchoBridge is running.</p>
            <p v-if="error" class="setup-error" role="alert">{{ error }}</p>
          </section>

          <div class="setup-actions">
            <button v-if="stepIndex > 0" class="button button-quiet" type="button" :disabled="saving" @click="goToStep(stepIndex - 1)">
              <ArrowLeft :size="16" aria-hidden="true" /> Previous
            </button>
            <button class="button button-primary setup-next effect-fill" type="submit" :disabled="saving">
              {{ saving ? 'Checking connections…' : lastStep ? (geminiOnly ? 'Save Gemini key' : 'Finish setup') : 'Next' }}
              <ArrowRight :size="17" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </section>
  </main>
</template>

<style scoped>
.setup-brand .auth-brand-copy { margin-block: auto; }
.setup-form { margin-top: 20px; }
.setup-progress { margin: 0; color: var(--ui-secondary); font-size: 12px; font-weight: 700; }
.setup-step-heading { margin: 4px 0 6px; color: var(--ui-text); font: 800 19px/1.3 Manrope, sans-serif; }
.setup-step { min-width: 0; }
.setup-helper { margin: 0 0 6px; color: var(--ui-secondary); font-size: 12px; line-height: 1.45; }
.setup-error { color: var(--ui-danger); font-size: 13px; line-height: 1.5; }
.setup-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 16px; }
.setup-actions .button { min-height: 44px; }
.setup-next { min-width: 110px; margin-left: auto; }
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
    align-content: start;
    place-items: start center;
    padding-top: 62px;
  }
  .setup-screen .auth-theme-row { top: 12px; right: 18px; }
}
</style>
