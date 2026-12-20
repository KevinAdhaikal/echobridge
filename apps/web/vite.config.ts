import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

const envDir = fileURLToPath(new URL('../..', import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, ['PORT', 'VITE_DEV_API_TARGET'])
  const apiTarget = env.VITE_DEV_API_TARGET ?? `http://127.0.0.1:${env.PORT ?? 3001}`
  return {
    plugins: [vue()],
    envDir,
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': { target: apiTarget, ws: true },
        '/livekit': { target: apiTarget, ws: true },
      },
    },
  }
})
