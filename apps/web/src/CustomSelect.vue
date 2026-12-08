<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { Check, ChevronDown } from 'lucide-vue-next'

type Option = { value: string; label: string }
const props = defineProps<{ modelValue: string; options: Option[]; placeholder?: string; labelledBy?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const open = ref(false)
const selected = computed(() => props.options.find((option) => option.value === props.modelValue))
const root = ref<HTMLElement | null>(null)
const valueId = useId()
function onDocumentPointerDown(event: PointerEvent) {
  if (root.value && !root.value.contains(event.target as Node)) open.value = false
}
onMounted(() => document.addEventListener('pointerdown', onDocumentPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocumentPointerDown))
function choose(value: string) {
  emit('update:modelValue', value)
  open.value = false
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
  if (event.key === 'ArrowDown' && !open.value) {
    event.preventDefault()
    open.value = true
  }
}
</script>

<template>
  <div ref="root" class="custom-select" :class="{ 'is-open': open }" @keydown="onKeydown">
    <button class="custom-select-trigger" type="button" :aria-expanded="open" aria-haspopup="listbox"
      :aria-labelledby="labelledBy ? labelledBy + ' ' + valueId : undefined" @click="open = !open">
      <span :id="valueId">{{ selected?.label ?? placeholder ?? 'Select an option' }}</span>
      <ChevronDown :size="16" aria-hidden="true" />
    </button>
    <div v-if="open" class="custom-select-menu" role="listbox">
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
        <span>{{ option.label }}</span>
        <Check v-if="option.value === modelValue" :size="15" />
      </button>
    </div>
  </div>
</template>
