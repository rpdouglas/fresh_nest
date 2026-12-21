// The service worker's source, written at build time by the plugin in vite.config.ts (decision 0043, ADR-024).
// It precaches ONLY the lightweight app shell (entry JS/CSS, manifest, icons) so the installed app opens offline
// without ever precaching lazy office/chart/map chunks onto contractor or staff phones. Anything under /api/
// always goes straight to the network.

/** Files kept besides the build's own entry shell: the page itself, the manifest and the icons in public/. */
export const ALWAYS_KEPT = ['/', '/manifest.webmanifest', '/pwa-icon-192.png', '/pwa-icon-512.png', '/pwa-maskable-512.png', '/apple-touch-icon.png']

/** A short version that changes whenever the build's file list changes. */
export function versionOf(files: readonly string[]): string {
  let h = 5381
  for (const c of [...files].sort().join('\n')) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0
  return h.toString(36)
}

/**
 * The service worker for a build.
 * @param shellFiles Entry-only asset paths from the site's root (e.g. "assets/index-abc.js", "assets/index-def.css").
 *                   Lazy chunks (office reports, Admin pages, charts, maps) MUST NOT be passed here.
 * @param allBuildFiles Optional full list of emitted build files used solely to compute a cache-busting version hash.
 */
export function serviceWorkerSource(shellFiles: readonly string[], allBuildFiles?: readonly string[]): string {
  const shellAssets = Array.from(new Set(shellFiles.filter((f) => f.startsWith('assets/')).map((f) => `/${f}`))).sort()
  const files = [...ALWAYS_KEPT, ...shellAssets]
  const versionInputs = allBuildFiles && allBuildFiles.length > 0 ? allBuildFiles : files
  const version = versionOf(versionInputs)
  return `// Written by the build (apps/ops/src/lib/serviceWorker.ts). Version ${version}.
const KEEP = 'fnc-app-${version}'
const ASSETS = 'fnc-assets-${version}'
const FILES = ${JSON.stringify(files)}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(KEEP).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) =>
        Promise.all(
          names
            .filter((n) => (n.startsWith('fnc-app-') && n !== KEEP) || (n.startsWith('fnc-assets-') && n !== ASSETS))
            .map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  // data and static /docs/ are never kept: they go straight to the network
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname === '/docs' || url.pathname.startsWith('/docs/')) return
  if (request.mode === 'navigate') {
    // the page from the network when there is one, so a new build shows at once; the kept shell with no signal
    event.respondWith(fetch(request).catch(() => caches.match('/', { cacheName: KEEP })))
    return
  }
  // P3-E57: runtime-cache visited same-origin /assets/* chunks (e.g. lazy StaffShell) without precaching office chunks
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((kept) => {
        if (kept) return kept
        return fetch(request).then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone()
            void caches.open(ASSETS).then((cache) => cache.put(request, copy))
          }
          return res
        })
      }),
    )
    return
  }
  event.respondWith(caches.match(request, { cacheName: KEEP }).then((kept) => kept || fetch(request)))
})
`
}
