<script setup lang="ts">
import { nextTick, reactive, ref } from 'vue'
import { Eye, EyeOff, KeyRound } from 'lucide-vue-next'
import type { PasswordChange } from './profile'

const props = defineProps<{ changePassword: (change: PasswordChange) => Promise<void> }>()
const fields = [
  { key: 'currentPassword', label: 'Current password', autocomplete: 'current-password' },
  { key: 'newPassword', label: 'New password', autocomplete: 'new-password' },
  { key: 'confirmPassword', label: 'Confirm new password', autocomplete: 'new-password' },
] as const
type Field = typeof fields[number]['key']
const values = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })
const visible = reactive(new Set<Field>())
const signOutOthers = ref(false)
const editing = ref(false)
const saving = ref(false)
const error = ref('')
const trigger = ref<HTMLButtonElement>()
const form = ref<HTMLFormElement>()

async function setEditing(open: boolean) {
  editing.value = open
  error.value = ''
  visible.clear()
  signOutOthers.value = false
  for (const { key } of fields) values[key] = ''
  await nextTick()
  if (open) form.value?.querySelector('input')?.focus()
  else trigger.value?.focus()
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
    await setEditing(false)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not change your password. Try again.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="panel profile-edit-panel security-panel" aria-labelledby="security-heading">
    <header class="profile-section-heading security-heading">
      <div>
        <h2 id="security-heading">Password &amp; Security</h2>
        <p>{{ editing ? 'Use at least 8 characters for your new password.' : 'Use your current password to set a new one.' }}</p>
      </div>
      <button v-if="!editing" ref="trigger" class="button button-primary effect-fill" type="button" @click="setEditing(true)">
        <KeyRound :size="16" aria-hidden="true" /> Change password
      </button>
    </header>

    <form v-if="editing" ref="form" @submit.prevent="submit">
      <fieldset class="settings-fields" :disabled="saving">
        <div v-for="field in fields" :key="field.key" class="field-label">
          <label :for="field.key">{{ field.label }}</label>
          <div class="password-input">
            <input :id="field.key" v-model="values[field.key]" class="text-input" :name="field.key"
              :type="visible.has(field.key) ? 'text' : 'password'" :autocomplete="field.autocomplete"
              :minlength="field.key === 'currentPassword' ? 1 : 8" spellcheck="false" autocapitalize="none"
              required @input="error = ''" />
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
          <button type="button" class="button button-quiet" @click="setEditing(false)">Cancel</button>
          <button type="submit" class="button button-primary effect-fill">{{ saving ? 'Updating…' : 'Update password' }}</button>
        </div>
      </fieldset>
    </form>
  </section>
</template>

<style scoped>
.security-panel { min-width: 0; max-width: 680px; }
.security-panel .security-heading {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  margin: 0;
  padding: 0;
  border: 0;
}
.security-heading p { color: var(--ui-secondary); }
.security-panel .button { min-height: 44px; font-size: 14px; }
form { margin-top: 18px; border-top: 1px solid var(--ui-border); padding-top: 6px; }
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
@media (max-width: 500px) {
  .security-panel .button { width: 100%; }
}
</style>
