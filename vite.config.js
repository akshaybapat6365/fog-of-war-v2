import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const uiPort = Number(process.env.FOG_VITE_PORT || 4601)
const apiPort = Number(process.env.FOG_SERVER_PORT || 4602)
const hmrPort = Number(process.env.FOG_HMR_PORT || 4603)

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    hmr: {
      clientPort: hmrPort,
      host: '127.0.0.1',
      port: hmrPort,
    },
    port: uiPort,
    proxy: {
      '/api': `http://127.0.0.1:${apiPort}`,
      '/events': {
        target: `http://127.0.0.1:${apiPort}`,
        ws: false,
      },
    },
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: uiPort,
    strictPort: true,
  },
  test: {
    include: ['tests/**/*.test.js'],
  },
})
