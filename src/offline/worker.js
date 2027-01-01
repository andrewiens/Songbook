// SPDX-License-Identifier: AGPL-3.0-or-later
const scope = self.registration.scope
const prefix = 'songbook-offline-shell:' + scope
const cacheName = prefix + '__SONGBOOK_OFFLINE_BUILD__'
const assets = new Set(['index.html', '../js/songbook-main.js', '../css/songbook-main.css'].map(path => new URL(path, scope).href))

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    await cache.addAll([...assets].map(url => new Request(url, { cache: 'reload', credentials: 'omit' })))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  url.hash = ''
  if (event.request.method !== 'GET' || !assets.has(url.href)) return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    return await cache.match(url.href) ?? await fetch(event.request)
  })())
})
