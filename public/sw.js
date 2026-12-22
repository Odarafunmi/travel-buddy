const SHELL_CACHE = 'travel-buddy-shell-v1'
const PUBLIC_DATA_CACHE = 'travel-buddy-public-data-v1'
const CORE_URLS = ['/manifest.webmanifest', '/map/base.json']
const PAGE_URLS = ['/', '/plan']

async function cachePage(cache, path) {
  try {
    const response = await fetch(path)
    if (!response.ok) return
    await cache.put(path, response.clone())
    const html = await response.text()
    const assets = [...html.matchAll(/(?:src|href)=["']([^"']*\/_next\/static\/[^"']+)["']/g)]
      .map((match) => new URL(match[1], self.location.origin).href)
    await Promise.all(assets.map(async (asset) => {
      try {
        const result = await fetch(asset)
        if (result.ok) await cache.put(asset, result)
      } catch { /* Optional chunks can be fetched on the next online visit. */ }
    }))
  } catch { /* A failed precache must not prevent installing the worker. */ }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE)
    await Promise.all([
      ...CORE_URLS.map(async (url) => { try { await cache.add(url) } catch { /* optional shell resource */ } }),
      ...PAGE_URLS.map((url) => cachePage(cache, url)),
    ])
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((key) => key.startsWith('travel-buddy-') && ![SHELL_CACHE, PUBLIC_DATA_CACHE].includes(key)).map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Passenger-facing transit data is public. Never cache admin or auth API responses.
  if (url.pathname === '/api/network') {
    event.respondWith((async () => {
      const cache = await caches.open(PUBLIC_DATA_CACHE)
      try {
        const response = await fetch(request)
        if (response.ok) await cache.put(request, response.clone())
        return response
      } catch {
        return (await cache.match(request)) || Response.json({ points: [], legs: [] })
      }
    })())
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE)
      try {
        const response = await fetch(request)
        if (response.ok) await cache.put(request, response.clone())
        return response
      } catch {
        return (await cache.match(request)) || (await cache.match(url.pathname)) || (await cache.match('/plan')) || new Response('Travel buddy is offline. Reconnect once to load the trip planner.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
      }
    })())
    return
  }

  if (url.pathname.startsWith('/api/')) return
  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE)
    try {
      const response = await fetch(request)
      if (response.ok && response.type === 'basic') await cache.put(request, response.clone())
      return response
    } catch {
      return (await cache.match(request)) || new Response('', { status: 504 })
    }
  })())
})
