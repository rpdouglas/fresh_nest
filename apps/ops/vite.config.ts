import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { serviceWorkerSource } from './src/lib/serviceWorker.ts'

/**
 * Writes sw.js into the build, precaching ONLY the lightweight entry shell (entry chunks, their static
 * imports, and entry CSS) so the installed app opens offline without downloading lazy office/chart/map
 * chunks onto contractor or staff phones (ADR-024).
 */
function serviceWorker(): Plugin {
  return {
    name: 'fnc-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const shellFiles = new Set<string>()
      const visited = new Set<string>()

      const collectStaticChunk = (fileName: string) => {
        if (visited.has(fileName)) return
        visited.add(fileName)
        const item = bundle[fileName]
        if (!item || item.type !== 'chunk') return
        shellFiles.add(item.fileName)
        for (const imp of item.imports) collectStaticChunk(imp)
        const meta = (item as { viteMetadata?: { importedCss?: Set<string> } }).viteMetadata
        if (meta?.importedCss) {
          for (const css of meta.importedCss) shellFiles.add(css)
        }
      }

      for (const item of Object.values(bundle)) {
        if (item.type === 'chunk' && item.isEntry) {
          collectStaticChunk(item.fileName)
        }
      }

      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: serviceWorkerSource([...shellFiles], Object.keys(bundle)),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  test: {
    exclude: ['**/node_modules/**', 'e2e/**'],
    setupFiles: ['./src/test/setup.ts'],
  },
  server: {
    // `npm run dev` in functions-ops/ serves the API locally; `npm run dev:docs` serves /docs locally
    proxy: {
      '/api': 'http://localhost:8787',
      '/docs': 'http://localhost:5174',
    },
  },
})
