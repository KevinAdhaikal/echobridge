<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Check, X } from 'lucide-vue-next'

const props = defineProps<{ source: string; save: (image: string) => Promise<void> }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
const image = ref<HTMLImageElement>()
const stage = ref<HTMLElement>()
const dimensions = ref({ width: 0, height: 0 })
const zoom = ref(1)
const offset = ref({ x: 0, y: 0 })
const saving = ref(false)
const error = ref('')
let drag: { id: number; x: number; y: number } | null = null

const ready = computed(() => Boolean(dimensions.value.width && dimensions.value.height))
const layout = computed(() => {
  const { width, height } = dimensions.value
  const scale = ready.value ? zoom.value / Math.min(width, height) : 1
  return { width: width * scale, height: height * scale }
})
const imageStyle = computed(() => ({
  width: `${layout.value.width * 100}%`,
  height: `${layout.value.height * 100}%`,
  left: `${(1 - layout.value.width + 2 * offset.value.x) * 50}%`,
  top: `${(1 - layout.value.height + 2 * offset.value.y) * 50}%`,
}))

onMounted(() => dialog.value?.showModal())

function readDimensions(event: Event) {
  const source = event.target as HTMLImageElement
  dimensions.value = { width: source.naturalWidth, height: source.naturalHeight }
}

function moveTo(x: number, y: number) {
  const edgeX = Math.max(0, (layout.value.width - 1) / 2)
  const edgeY = Math.max(0, (layout.value.height - 1) / 2)
  offset.value = {
    x: Math.max(-edgeX, Math.min(edgeX, x)),
    y: Math.max(-edgeY, Math.min(edgeY, y)),
  }
}

function changeZoom(event: Event) {
  zoom.value = Number((event.target as HTMLInputElement).value)
  moveTo(offset.value.x, offset.value.y)
}

function resetCrop() {
  zoom.value = 1
  offset.value = { x: 0, y: 0 }
}

function startDrag(event: PointerEvent) {
  if (!ready.value || !event.isPrimary || event.button !== 0 || !stage.value) return
  stage.value.setPointerCapture(event.pointerId)
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
}

function moveDrag(event: PointerEvent) {
  if (!drag || drag.id !== event.pointerId || !stage.value) return
  const width = stage.value.clientWidth
  if (!width) return
  moveTo(offset.value.x + (event.clientX - drag.x) / width, offset.value.y + (event.clientY - drag.y) / width)
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
}

function stopDrag(event: PointerEvent) {
  if (drag?.id === event.pointerId) drag = null
}

function nudge(event: KeyboardEvent) {
  const direction: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
  }
  const delta = direction[event.key]
  if (!delta) return
  event.preventDefault()
  const step = event.shiftKey ? 0.08 : 0.02
  moveTo(offset.value.x + delta[0] * step, offset.value.y + delta[1] * step)
}

function cancel() {
  if (!saving.value) emit('close')
}

async function saveCrop() {
  if (!ready.value || !image.value || saving.value) return
  saving.value = true
  error.value = ''
  try {
    const size = 512
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext('2d')
    if (!context) throw new Error('This browser could not crop the image.')
    const { width, height } = layout.value
    context.drawImage(image.value, ((1 - width) / 2 + offset.value.x) * size,
      ((1 - height) / 2 + offset.value.y) * size, width * size, height * size)
    await props.save(canvas.toDataURL('image/webp', 0.9))
    emit('close')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not save your profile photo.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <dialog ref="dialog" class="settings-dialog crop-dialog" aria-labelledby="crop-title" @cancel.prevent="cancel">
    <header class="settings-dialog-header">
      <div>
        <h2 id="crop-title">Edit Image</h2>
        <p>Drag to reposition, or use the arrow keys. Use Zoom to resize.</p>
      </div>
      <button class="icon-button" type="button" aria-label="Close image editor" :disabled="saving" @click="cancel">
        <X :size="18" aria-hidden="true" />
      </button>
    </header>
    <div class="crop-content">
      <div ref="stage" class="crop-stage" tabindex="0" role="group" aria-label="Image crop area"
        @keydown="nudge" @pointerdown="startDrag" @pointermove="moveDrag"
        @pointerup="stopDrag" @pointercancel="stopDrag" @lostpointercapture="stopDrag">
        <img ref="image" :src="source" :style="imageStyle" alt="" draggable="false"
          @load="readDimensions" @error="error = 'This image could not be opened. Try another file.'" />
        <span v-if="ready" class="crop-mask" aria-hidden="true"></span>
      </div>
      <div class="crop-adjustments">
        <div class="crop-preview" aria-hidden="true">
          <img :src="source" :style="imageStyle" alt="" draggable="false" />
        </div>
        <div class="crop-zoom">
          <label for="crop-zoom">Zoom <output for="crop-zoom">{{ Math.round(zoom * 100) }}%</output></label>
          <input id="crop-zoom" type="range" min="1" max="3" step="0.01" :value="zoom" :disabled="!ready || saving" @input="changeZoom" />
        </div>
      </div>
    </div>
    <p v-if="error" class="crop-error" role="alert">{{ error }}</p>
    <footer class="crop-actions">
      <button class="button button-quiet" type="button" :disabled="!ready || saving" @click="resetCrop">Reset Crop</button>
      <button class="button button-quiet" type="button" :disabled="saving" @click="cancel">Cancel</button>
      <button class="button button-primary effect-fill" type="button" :disabled="!ready || saving" @click="saveCrop">
        <Check :size="16" aria-hidden="true" /> {{ saving ? 'Saving…' : 'Apply & Save' }}
      </button>
    </footer>
  </dialog>
</template>
