import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const api = process.env.PA_API_URL ?? 'http://127.0.0.1:8800'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5180,
    proxy: { '/api': api, '/health': api },
  },
  build: { outDir: 'dist', chunkSizeWarningLimit: 800 },
})
