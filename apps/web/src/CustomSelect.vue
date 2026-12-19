<script setup lang="ts">
import CountryFlag from "./components/CountryFlag.vue"
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { Check, ChevronDown } from 'lucide-vue-next'

type Option = { value: string; label: string; flag?: string }
const props = defineProps<{ modelValue: string; options: Option[]; placeholder?: string; labelledBy?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const open = ref(false)
const selected = computed(() => props.options.find((option) => option.value === props.modelValue))
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement>()
const valueId = useId()
function onDocumentPointerDown(event: PointerEvent) {
  if (root.value && !root.value.contains(event.target as Node)) open.value = false
}
onMounted(() => document.addEventListener('pointerdown', onDocumentPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocumentPointerDown))
function choose(value: string) {
  emit('update:modelValue', value)
  open.value = false
  trigger.value?.focus()
}
async function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) {
    event.stopPropagation()
    open.value = false
    trigger.value?.focus()
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const wasOpen = open.value
  open.value = true
  await nextTick()
  const options = [...(root.value?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])]
  if (!options.length) return
  const focused = options.indexOf(document.activeElement as HTMLButtonElement)
  const selectedIndex = Math.max(0, props.options.findIndex((item) => item.value === props.modelValue))
  let index = selectedIndex
  if (event.key === 'Home') index = 0
  else if (event.key === 'End') index = options.length - 1
  else if (wasOpen && focused >= 0) index = (focused + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
  options[index]?.focus()
}
function onFocusout(event: FocusEvent) {
  if (!root.value?.contains(event.relatedTarget as Node | null)) open.value = false
}
</script>

<template>
  <div ref="root" class="custom-select" :class="{ 'is-open': open }" @keydown="onKeydown" @focusout="onFocusout">
    <button ref="trigger" class="custom-select-trigger" type="button" :aria-expanded="open" aria-haspopup="listbox"
      :aria-controls="valueId + '-options'"
      :aria-labelledby="labelledBy ? labelledBy + ' ' + valueId : undefined" @click="open = !open">
      <span :id="valueId"><CountryFlag v-if="selected?.flag" :flag="selected.flag" /> {{ selected?.label ?? placeholder ?? 'Select an option' }}</span>
      <ChevronDown :size="16" aria-hidden="true" />
    </button>
    <div v-if="open" :id="valueId + '-options'" class="custom-select-menu" role="listbox" :aria-labelledby="labelledBy ?? valueId">
      <button
        v-for="option in options"
        :key="option.value"
        class="custom-select-option"
        :class="{ selected: option.value === modelValue }"
        type="button"
        role="option"
        :aria-selected="option.value === modelValue"
        @click="choose(option.value)"
      >
        <span><CountryFlag v-if="option.flag" :flag="option.flag" /> {{ option.label }}</span>
        <Check v-if="option.value === modelValue" :size="15" />
      </button>
    </div>
  </div>
</template>
