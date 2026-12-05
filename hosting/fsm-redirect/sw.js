// Self-unregistering service worker for retired freshnest-fsm.web.app (ADR-024).
// Served at /sw.js (never redirected) so previously installed Staff FSM PWAs receive this update,
// clear their legacy precache, unregister the old SW, and redirect open windows to ops.freshnestco.ca.

function mapRedirectUrl(pathname, search, hash) {
  const origin = 'https://ops.freshnestco.ca'
  const suffix = (search || '') + (hash || '')
  if (pathname === '/login' || pathname.startsWith('/login/')) {
    return origin + '/login' + suffix
  }
  if (pathname === '/leads' || pathname.startsWith('/leads/')) {
    return origin + '/me' + pathname + suffix
  }
  if (pathname === '/profile' || pathname.startsWith('/profile/')) {
    return origin + '/me/profile' + suffix
  }
  return origin + '/me/leads' + suffix
}

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const names = await caches.keys()
        await Promise.all(names.map((name) => caches.delete(name)))
      } catch {
        // ignore cache deletion errors
      }
      await self.registration.unregister()
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of clients) {
        try {
          const url = new URL(client.url)
          const target = mapRedirectUrl(url.pathname, url.search, url.hash)
          if ('navigate' in client) {
            await client.navigate(target)
          }
        } catch {
          // client may be cross-origin or already navigating
        }
      }
    })(),
  )
})
