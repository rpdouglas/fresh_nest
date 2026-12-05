// E2E harness (F5 / ADR-024): serves the unified Ops Hub app on :5191 with Firebase swapped
// for the local emulators. No SW plugin so service workers never cache across tests.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { fileURLToPath } from 'url'
import { swapFirebase } from './swapFirebase'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../../../ops')

export default defineConfig({
  root,
  plugins: [
    swapFirebase(path.resolve(root, 'src/lib/firebase.ts'), path.resolve(here, 'ops-firebase.ts')),
    react(),
    tailwindcss(),
  ],
  server: { port: 5191, strictPort: true, fs: { allow: [path.resolve(here, '../../../..')] } },
})
