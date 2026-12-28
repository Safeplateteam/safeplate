import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
// base './' so the same build works on GitHub Pages and inside the Android APK.
// Two separate sites: the customer app (index.html) and the team admin (admin/index.html).
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { rollupOptions: { input: { main: resolve(__dirname, 'index.html'), admin: resolve(__dirname, 'admin/index.html') } } },
})
