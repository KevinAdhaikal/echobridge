<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Camera, ChevronDown, Trash2 } from 'lucide-vue-next'
import type { ProfileImage } from './profile'

const props = defineProps<{ kind: ProfileImage; source: string; initials?: string; busy: boolean }>()
const emit = defineEmits<{ select: [kind: ProfileImage, file: File]; remove: [kind: ProfileImage] }>()
const label = computed(() => props.kind === 'avatar' ? 'photo' : 'background')
const photoLabel = computed(() => props.source ? 'Edit profile photo' : 'Change profile photo')
const controls = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const picker = ref<HTMLInputElement>()
const options = ref<HTMLElement>()
const open = ref(false)

async function toggle() {
  if (!props.source) return picker.value?.click()
  open.value = !open.value
  await nextTick()
  options.value?.scrollIntoView({ block: 'nearest' })
}

function selectFile() {
  const input = picker.value
  const file = input?.files?.[0]
  if (!input || !file) return
  input.value = ''
  emit('select', props.kind, file)
}

function close() {
  if (!open.value) return
  open.value = false
  trigger.value?.focus()
}

function dismissOutside(event: Event) {
  if (open.value && event.target instanceof Node && !controls.value?.contains(event.target)) open.value = false
}

watch(open, (expanded, _, onCleanup) => {
  if (!expanded) return
  document.addEventListener('pointerdown', dismissOutside)
  document.addEventListener('focusin', dismissOutside)
  onCleanup(() => {
    document.removeEventListener('pointerdown', dismissOutside)
    document.removeEventListener('focusin', dismissOutside)
  })
})
</script>

<template>
  <div ref="controls" class="image-controls" :class="kind === 'avatar' ? 'photo' : 'banner'" @keydown.esc="close">
    <input ref="picker" type="file" accept="image/png,image/jpeg,image/webp" hidden @change="selectFile" />
    <button v-if="kind === 'avatar'" ref="trigger" class="avatar settings-photo-button" type="button"
      :aria-label="photoLabel" :title="photoLabel" :aria-expanded="source ? open : undefined" :disabled="busy" @click="toggle">
      <img v-if="source" :src="source" alt="" />
      <span v-else>{{ initials }}</span>
      <span class="settings-photo-edit"><Camera :size="15" aria-hidden="true" /></span>
    </button>
    <button v-else ref="trigger" class="button button-quiet cover-image-button" type="button" :disabled="busy"
      :aria-expanded="source ? open : undefined" @click="toggle">
      <Camera :size="16" aria-hidden="true" />
      {{ source ? 'Edit background' : 'Change background' }}
      <ChevronDown v-if="source" :size="15" aria-hidden="true" />
    </button>
    <div v-if="source && open" ref="options" class="image-options" role="group" :aria-label="'Profile ' + label">
      <button type="button" :disabled="busy" @click="close(); picker?.click()">
        <Camera :size="16" aria-hidden="true" /> Change {{ label }}
      </button>
      <button type="button" class="remove-image" :disabled="busy" @click="close(); emit('remove', kind)">
        <Trash2 :size="16" aria-hidden="true" /> Remove {{ label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.image-controls { position: relative; }
.image-controls.banner { width: min(208px, 100%); text-align: right; }
.image-controls.photo { flex: none; align-self: flex-start; }
.settings-photo-button {
  width: 72px;
  height: 72px;
  padding: 0;
  border: 1px solid var(--profile-avatar-border);
  background: var(--profile-avatar-surface);
  color: var(--ui-text);
  font-size: 22px;
}
.settings-photo-button img { position: absolute; inset: 0; }
.settings-photo-button:enabled:hover { border-color: var(--ui-text); }
.settings-photo-button:focus-visible { outline: 2px solid var(--ui-text); outline-offset: 3px; }
.settings-photo-edit {
  position: absolute;
  right: -3px;
  bottom: -3px;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 2px solid var(--ui-surface);
  color: var(--ui-surface);
  background: var(--ui-text);
}
@media (prefers-reduced-motion: no-preference) {
  .settings-photo-edit { transition: opacity 140ms ease; }
}
@media (min-width: 601px) and (hover: hover) and (pointer: fine) {
  .settings-photo-button:not(:hover, :focus, [aria-expanded="true"]) .settings-photo-edit { opacity: 0; }
}
.cover-image-button { min-height: 44px; max-width: 100%; padding: 0 10px; background: var(--ui-surface); }
.cover-image-button[aria-expanded="true"] svg:last-child { transform: rotate(180deg); }
.banner .image-options { top: calc(100% + 6px); right: 0; width: 100%; }
.photo .image-options { bottom: calc(100% + 8px); left: 0; width: 164px; }
.image-options {
  position: absolute;
  z-index: 2;
  scroll-margin-block: 8px;
  padding: 4px;
  border: 1px solid var(--ui-border);
  border-radius: 10px;
  background: var(--ui-surface);
  box-shadow: 0 6px 22px #0002;
}
.image-options button {
  display: flex;
  width: 100%;
  min-height: 44px;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ui-text);
  font-size: 13px;
  font-weight: 600;
  text-align: left;
}
.image-options button:hover, .image-options button:focus-visible { background: var(--ui-hover); }
.image-options .remove-image { color: var(--ui-danger); }
.image-options svg { flex: none; }
</style>
