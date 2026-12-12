<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Camera, ChevronDown, Trash2 } from 'lucide-vue-next'

const props = defineProps<{ source: string; busy: boolean }>()
const emit = defineEmits<{ change: []; remove: [] }>()
const controls = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const open = ref(false)

function toggle() {
  if (!props.source) emit('change')
  else open.value = !open.value
}

function close() {
  if (!open.value) return
  open.value = false
  trigger.value?.focus()
}

function dismissOutside(event: Event) {
  if (open.value && event.target instanceof Node && !controls.value?.contains(event.target)) open.value = false
}

onMounted(() => {
  document.addEventListener('pointerdown', dismissOutside)
  document.addEventListener('focusin', dismissOutside)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', dismissOutside)
  document.removeEventListener('focusin', dismissOutside)
})
</script>

<template>
  <div class="profile-cover profile-settings-cover" :class="{ 'has-background': source }"
    :style="source ? { backgroundImage: `url('${source}')` } : undefined">
    <div ref="controls" class="banner-controls" @keydown.esc="close">
      <button ref="trigger" class="button button-quiet cover-image-button" type="button" :disabled="busy"
        :aria-expanded="source ? open : undefined" @click="toggle">
        <Camera :size="16" aria-hidden="true" />
        {{ source ? 'Edit background' : 'Change background' }}
        <ChevronDown v-if="source" :size="15" aria-hidden="true" />
      </button>
      <div v-if="source && open" class="banner-options" role="group" aria-label="Profile background">
        <button type="button" :disabled="busy" @click="close(); emit('change')">
          <Camera :size="16" aria-hidden="true" /> Change background
        </button>
        <button type="button" class="remove-banner" :disabled="busy" @click="close(); emit('remove')">
          <Trash2 :size="16" aria-hidden="true" /> Remove background
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.profile-cover.profile-settings-cover {
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  overflow: visible;
  padding: 12px;
  background: var(--ui-hover) center / cover;
}
.profile-settings-cover::before, .profile-settings-cover::after { display: none; }
.banner-controls { position: relative; width: min(208px, 100%); text-align: right; }
.cover-image-button { min-height: 44px; max-width: 100%; padding: 0 10px; background: var(--ui-surface); }
.cover-image-button[aria-expanded="true"] svg:last-child { transform: rotate(180deg); }
.banner-options {
  position: absolute;
  z-index: 2;
  top: calc(100% + 6px);
  right: 0;
  width: 100%;
  padding: 4px;
  border: 1px solid var(--ui-border);
  border-radius: 10px;
  background: var(--ui-surface);
  box-shadow: 0 6px 22px #0002;
}
.banner-options button {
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
.banner-options button:hover, .banner-options button:focus-visible { background: var(--ui-hover); }
.banner-options .remove-banner { color: var(--ui-danger); }
.banner-options svg { flex: none; }
@media (max-width: 600px) {
  .profile-settings-cover.has-background { min-height: 172px; }
}
</style>
