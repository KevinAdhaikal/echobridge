<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ flag?: string }>()
const countryCode = computed(() => {
  const symbols = Array.from(props.flag ?? '')
  if (symbols.length !== 2 || !symbols.every(symbol => /^[\u{1F1E6}-\u{1F1FF}]$/u.test(symbol))) return ''
  return symbols.map(symbol => String.fromCharCode(symbol.codePointAt(0)! - 0x1F1E6 + 97)).join('')
})
</script>

<template>
  <img v-if="countryCode" class="country-flag" :src="`https://flagcdn.com/w40/${countryCode}.png`" alt="" />
</template>

<style scoped>
.country-flag {
  width: 18px;
  height: 12px;
  object-fit: contain;
  vertical-align: -1px;
}
</style>
