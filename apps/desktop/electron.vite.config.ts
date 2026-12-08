import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import { resolve } from 'node:path'

export default defineConfig({
  main: {},
  preload: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          game: resolve(__dirname, 'src/preload/game.ts')
        }
      }
    }
  },
  renderer: {
    plugins: [react()]
  }
})
