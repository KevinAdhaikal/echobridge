<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { Camera, Check, Globe2, Languages, UserRound } from 'lucide-vue-next'
import CustomSelect from '../../CustomSelect.vue'
import AvatarCropDialog from './AvatarCropDialog.vue'
import { initialsFor } from './profile'
import type { LanguageOption, Profile, ProfileDraft, ProfileImage } from './profile'

const props = defineProps<{
  profile: Profile
  languages: LanguageOption[]
  dirty: boolean
  formSaving: boolean
  mediaSaving: boolean
  error: string
  saveMedia: (kind: ProfileImage, data: string) => Promise<void>
}>()
const draft = defineModel<ProfileDraft>('draft', { required: true })
const emit = defineEmits<{ save: []; reset: [] }>()
const section = ref<'account' | 'picture' | 'language'>('account')
const sections = [
  { id: 'account', label: 'My Account', icon: UserRound },
  { id: 'picture', label: 'Profile Picture Settings', icon: Camera },
  { id: 'language', label: 'Language & Region', icon: Languages },
] as const
const avatarPicker = ref<HTMLInputElement>()
const bannerPicker = ref<HTMLInputElement>()
const cropSource = ref('')
const mediaError = ref('')
const busy = computed(() => props.formSaving || props.mediaSaving)
const region = computed(() => props.languages.find((item) => item.code === draft.value.regionCode))
const language = computed(() => props.languages.find((item) => item.code === draft.value.languageCode))
const regions = computed(() => props.languages.map((item) => ({ value: item.code, label: `${item.flag}  ${item.region}` })))
const languages = computed(() => props.languages.map((item) => ({ value: item.code, label: item.name })))
const coverStyle = computed(() => props.profile.bannerData ? { backgroundImage: `url("${props.profile.bannerData}")` } : undefined)

function closeCrop() {
  if (cropSource.value) URL.revokeObjectURL(cropSource.value)
  cropSource.value = ''
}

onBeforeUnmount(closeCrop)

async function updateImage(kind: ProfileImage, data: string) {
  mediaError.value = ''
  try {
    await props.saveMedia(kind, data)
  } catch (cause) {
    mediaError.value = cause instanceof Error ? cause.message : 'Could not update your profile image.'
  }
}

function selectImage(event: Event, kind: ProfileImage) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || busy.value) return
  mediaError.value = ''
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
    mediaError.value = 'Choose a PNG, JPEG, or WebP image up to 2 MB.'
    return
  }
  if (kind === 'avatar') {
    closeCrop()
    cropSource.value = URL.createObjectURL(file)
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') void updateImage(kind, reader.result)
  }
  reader.onerror = () => { mediaError.value = 'Could not read this image. Try another file.' }
  reader.readAsDataURL(file)
}
</script>

<template>
  <section class="settings-view" aria-labelledby="settings-heading">
    <header class="profile-page-heading">
      <h1 id="settings-heading">User Settings</h1>
      <p class="page-subtitle">Manage your account and language preferences.</p>
    </header>

    <div class="user-settings-layout">
      <nav class="user-settings-nav" aria-label="User settings sections">
        <button v-for="item in sections" :key="item.id" type="button"
          :class="{ active: section === item.id }" :aria-current="section === item.id ? 'page' : undefined"
          @click="section = item.id">
          <component :is="item.icon" :size="16" aria-hidden="true" /> {{ item.label }}
        </button>
      </nav>

      <div class="user-settings-content">
        <template v-if="section === 'account'">
          <section class="panel profile-preview-card" aria-label="Profile preview">
            <div class="profile-cover profile-settings-cover" :style="coverStyle">
              <button class="button button-quiet cover-image-button" type="button" :disabled="busy" @click="bannerPicker?.click()">
                <Camera :size="15" aria-hidden="true" /> Change background
              </button>
            </div>
            <div class="settings-profile-preview">
              <button class="avatar settings-photo-button" type="button" aria-label="Open profile picture settings"
                @click="section = 'picture'">
                <img v-if="profile.avatarData" :src="profile.avatarData" alt="" />
                <span v-else>{{ initialsFor(draft.name) }}</span>
              </button>
              <div class="profile-identity">
                <h2>{{ draft.name || 'Your name' }}</h2>
                <p>@{{ draft.username }}</p>
                <p v-if="draft.bio" class="profile-preview-bio">{{ draft.bio }}</p>
                <div class="profile-preview-meta">
                  <span v-if="region"><Globe2 :size="14" aria-hidden="true" /> {{ region.flag }} {{ region.region }}</span>
                  <span v-if="language"><Languages :size="14" aria-hidden="true" /> {{ language.name }}</span>
                </div>
              </div>
            </div>
            <button v-if="profile.bannerData" class="profile-remove-image" type="button" :disabled="busy" @click="updateImage('banner', '')">
              Remove background
            </button>
          </section>

          <form id="profile-fields" class="panel profile-edit-panel" @submit.prevent="emit('save')">
            <div class="profile-section-heading">
              <div><h2>Profile information</h2><p>Choose how other people see you on EchoBridge.</p></div>
            </div>
            <fieldset class="settings-fields" :disabled="formSaving">
              <label class="field-label">Display name
                <input v-model="draft.name" class="text-input" maxlength="40" autocomplete="name" required />
              </label>
              <label class="field-label"><span id="profile-username-label">Username</span>
                <span class="input-prefix"><span aria-hidden="true">@</span><input v-model="draft.username" autocomplete="username" aria-labelledby="profile-username-label"
                  minlength="3" maxlength="24" pattern="[A-Za-z0-9_.]{3,24}" required /></span>
              </label>
              <label class="field-label">About
                <textarea v-model="draft.bio" class="text-input textarea-input" rows="3" maxlength="120"></textarea>
              </label>
            </fieldset>
          </form>
        </template>

        <section v-else-if="section === 'picture'" class="panel profile-edit-panel settings-picture-panel">
          <div class="profile-section-heading">
            <div><h2>Profile Picture Settings</h2><p>Choose and crop the photo your friends see.</p></div>
          </div>
          <div class="settings-picture">
            <div class="avatar settings-photo-preview">
              <img v-if="profile.avatarData" :src="profile.avatarData" alt="Current profile photo" />
              <span v-else>{{ initialsFor(profile.name) }}</span>
            </div>
            <div class="settings-picture-actions">
              <button class="button button-primary effect-goo" type="button" :disabled="busy" @click="avatarPicker?.click()">
                <span class="goo-liquid" aria-hidden="true"></span>
                <Camera :size="16" aria-hidden="true" /> Change photo
              </button>
              <button v-if="profile.avatarData" class="button button-quiet" type="button" :disabled="busy" @click="updateImage('avatar', '')">Remove photo</button>
              <p class="field-hint">PNG, JPEG, or WebP up to 2 MB.</p>
            </div>
          </div>
        </section>

        <form v-else id="profile-fields" class="panel profile-edit-panel language-settings-panel" @submit.prevent="emit('save')">
          <div class="profile-section-heading">
            <div><h2>Language &amp; Region</h2><p>Choose the language used for incoming subtitles.</p></div>
          </div>
          <fieldset class="settings-fields" :disabled="formSaving">
            <div class="field-label"><span id="profile-region-label">Country / Region</span>
              <CustomSelect v-model="draft.regionCode" :options="regions" labelled-by="profile-region-label" />
            </div>
            <div class="field-label"><span id="profile-language-label">Preferred language</span>
              <CustomSelect v-model="draft.languageCode" :options="languages" labelled-by="profile-language-label" />
            </div>
          </fieldset>
        </form>

        <p v-if="mediaError" class="profile-save-error" role="alert">{{ mediaError }}</p>
      </div>
    </div>

    <input ref="avatarPicker" type="file" accept="image/png,image/jpeg,image/webp" hidden @change="selectImage($event, 'avatar')" />
    <input ref="bannerPicker" type="file" accept="image/png,image/jpeg,image/webp" hidden @change="selectImage($event, 'banner')" />

    <Transition name="profile-save">
      <div v-if="dirty" class="profile-save-bar">
        <div class="profile-save-message" aria-live="polite">
          <strong>You have unsaved changes</strong>
          <small v-if="error" class="profile-save-error" role="alert">{{ error }}</small>
        </div>
        <div class="profile-save-actions">
          <button class="button button-quiet" type="button" :disabled="formSaving" @click="emit('reset')">Reset</button>
          <button class="button profile-save-button effect-fill" :type="section === 'picture' ? 'button' : 'submit'"
            form="profile-fields" :disabled="busy" @click="section === 'picture' && emit('save')">
            <Check :size="16" aria-hidden="true" /> {{ formSaving ? 'Saving…' : 'Save Changes' }}
          </button>
        </div>
      </div>
    </Transition>

    <AvatarCropDialog v-if="cropSource" :source="cropSource" :save="(data) => saveMedia('avatar', data)" @close="closeCrop" />
  </section>
</template>
