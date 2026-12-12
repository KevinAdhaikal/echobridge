<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { Eye, EyeOff, X } from 'lucide-vue-next'
import type { PasswordChange } from './profile'

const props = defineProps<{ changePassword: (change: PasswordChange) => Promise<void> }>()
const emit = defineEmits<{ close: [] }>()
const fields = [
  { key: 'currentPassword', label: 'Current password', autocomplete: 'current-password' },
  { key: 'newPassword', label: 'New password', autocomplete: 'new-password' },
  { key: 'confirmPassword', label: 'Confirm new password', autocomplete: 'new-password' },
] as const
type Field = typeof fields[number]['key']
const values = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })
const visible = reactive(new Set<Field>())
const signOutOthers = ref(false)
const saving = ref(false)
const error = ref('')
const dialog = ref<HTMLDialogElement>()

onMounted(() => dialog.value?.showModal())

function cancel() {
  if (!saving.value) dialog.value?.close()
}

async function submit() {
  if (saving.value) return
  const { currentPassword, newPassword, confirmPassword } = values
  if (newPassword === currentPassword) {
    error.value = 'Choose a password different from your current one.'
    return
  }
  if (newPassword !== confirmPassword) {
    error.value = 'The new passwords do not match.'
    return
  }
  error.value = ''
  saving.value = true
  try {
    await props.changePassword({ currentPassword, newPassword, signOutOthers: signOutOthers.value })
    dialog.value?.close()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not change your password. Try again.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <dialog ref="dialog" class="settings-dialog profile-edit-panel password-dialog" aria-labelledby="change-password-title"
    aria-describedby="password-hint" @cancel.prevent="cancel" @close="emit('close')">
    <header class="settings-dialog-header">
      <div>
        <h2 id="change-password-title">Change password</h2>
        <p id="password-hint">Use at least 8 characters for your new password.</p>
      </div>
      <button type="button" class="icon-button" aria-label="Close change password" :disabled="saving" @click="cancel">
        <X :size="18" aria-hidden="true" />
      </button>
    </header>

    <form @submit.prevent="submit">
      <fieldset class="settings-fields" :disabled="saving">
        <div v-for="field in fields" :key="field.key" class="field-label">
          <label :for="field.key">{{ field.label }}</label>
          <div class="password-input">
            <input :id="field.key" v-model="values[field.key]" class="text-input" :name="field.key"
              :type="visible.has(field.key) ? 'text' : 'password'" :autocomplete="field.autocomplete"
              :minlength="field.key === 'currentPassword' ? 1 : 8" spellcheck="false" autocapitalize="none"
              :autofocus="field.key === 'currentPassword'" required @input="error = ''" />
            <button type="button" :aria-label="(visible.has(field.key) ? 'Hide ' : 'Show ') + field.label.toLowerCase()"
              @click="visible.has(field.key) ? visible.delete(field.key) : visible.add(field.key)">
              <component :is="visible.has(field.key) ? EyeOff : Eye" :size="17" aria-hidden="true" />
            </button>
          </div>
        </div>
        <label class="password-sessions">
          <input v-model="signOutOthers" type="checkbox" />
          Sign out of other devices
        </label>
        <p v-if="error" role="alert">{{ error }}</p>
        <div class="password-actions">
          <button type="button" class="button button-quiet" @click="cancel">Cancel</button>
          <button type="submit" class="button button-primary effect-fill">{{ saving ? 'Updating…' : 'Update password' }}</button>
        </div>
      </fieldset>
    </form>
  </dialog>
</template>

<style scoped>
.password-dialog { max-width: 480px; }
.password-dialog .button { min-height: 44px; font-size: 14px; }
.password-input { position: relative; min-width: 0; }
.password-input input { min-height: 44px; min-width: 0; padding-right: 46px; }
.password-input button {
  position: absolute;
  inset: 0 0 0 auto;
  display: grid;
  place-items: center;
  width: 44px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  color: var(--ui-secondary);
  background: transparent;
}
.password-input button:hover { color: var(--ui-text); }
.password-sessions, .password-actions { display: flex; align-items: center; gap: 10px; }
.password-sessions { min-height: 44px; font-size: 14px; cursor: pointer; color: var(--ui-text); }
.password-sessions input { flex: none; width: 17px; height: 17px; margin: 0; accent-color: #6558e8; }
.password-actions { justify-content: flex-end; flex-wrap: wrap-reverse; margin-top: 16px; }
[role="alert"] { color: var(--ui-danger); font-size: 14px; margin: 8px 0 0; }
@media (max-width: 380px) {
  .password-dialog .button { width: 100%; }
}
</style>
