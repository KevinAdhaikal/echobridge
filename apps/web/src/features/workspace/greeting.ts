import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

export function useGreeting() {
  const hour = ref(new Date().getHours())
  let timer: number | undefined
  const update = () => { hour.value = new Date().getHours() }

  onMounted(() => {
    timer = window.setInterval(update, 60000)
    document.addEventListener('visibilitychange', update)
  })
  onBeforeUnmount(() => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', update)
  })

  return computed(() => {
    if (hour.value >= 5 && hour.value < 12) return 'Good Morning'
    if (hour.value >= 12 && hour.value < 17) return 'Good Afternoon'
    if (hour.value >= 17 && hour.value < 21) return 'Good Evening'
    return 'Good Night'
  })
}
