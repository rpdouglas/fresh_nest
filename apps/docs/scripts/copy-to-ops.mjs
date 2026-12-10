import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const srcDir = resolve(here, '..', 'docs', '.vitepress', 'dist')
const destDir = resolve(here, '..', '..', 'ops', 'dist', 'docs')

if (!existsSync(srcDir)) {
  console.error(`[docs] Build output not found at ${srcDir}. Run vitepress build first.`)
  process.exit(1)
}

mkdirSync(dirname(destDir), { recursive: true })
rmSync(destDir, { recursive: true, force: true })
cpSync(srcDir, destDir, { recursive: true })
console.log(`[docs] Copied VitePress build to ${destDir}`)
