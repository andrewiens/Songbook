// SPDX-License-Identifier: AGPL-3.0-or-later
import { generateFilePath } from '@nextcloud/router'
import type { SongContent } from './libraryApi'
import type { Setlist } from './setlistApi'

export interface OfflinePerformance {
  key: string
  setlist: Setlist
  songs: Record<number, SongContent>
  savedAt: number
  expiresAt: number
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('songbook-performances', 1)
    request.onupgradeneeded = () => { request.result.createObjectStore('performances', { keyPath: 'key' }) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transaction<T>(mode: IDBTransactionMode, operate: (store: IDBObjectStore, result: (value: T) => void) => void): Promise<T> {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const current = database.transaction('performances', mode)
      let value: T
      current.oncomplete = () => resolve(value)
      current.onabort = () => reject(current.error)
      operate(current.objectStore('performances'), result => { value = result })
    })
  } finally { database.close() }
}

export async function performanceKey(setlistId: number, publicToken?: string): Promise<string | undefined> {
  const user = document.getElementById('songbook-app')?.dataset.user
  if (!globalThis.indexedDB || !globalThis.crypto?.subtle || (!publicToken && !user)) return undefined
  const scope = publicToken ? ['share', publicToken] : ['user', user]
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([scope, setlistId])))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function readOfflinePerformance(key: string): Promise<OfflinePerformance | undefined> {
  if (!/^[a-f0-9]{64}$/u.test(key)) return undefined
  return transaction('readwrite', (store, result) => {
    const request = store.get(key)
    request.onsuccess = () => {
      const entry = request.result as OfflinePerformance | undefined
      if (entry?.expiresAt && entry.expiresAt * 1000 <= Date.now()) {
        store.delete(key)
        result(undefined)
      } else result(entry)
    }
  })
}

export function saveOfflinePerformance(entry: OfflinePerformance): Promise<OfflinePerformance> {
  return transaction('readwrite', (store, result) => {
    const previous = store.get(entry.key)
    previous.onsuccess = () => {
      const saved = previous.result as OfflinePerformance | undefined
      if (saved && (saved.setlist.revision > entry.setlist.revision || saved.savedAt > entry.savedAt)) {
        result(saved)
        return
      }
      store.put(entry)
      result(entry)
    }
  })
}

export function deleteOfflinePerformance(key: string): Promise<void> {
  return transaction('readwrite', store => { store.delete(key) })
}

export async function prepareOfflinePage(): Promise<string> {
  const page = generateFilePath('songbook', 'offline', 'index.html')
  const script = generateFilePath('songbook', 'offline', 'worker.js')
  const registration = await navigator.serviceWorker.register(script, { updateViaCache: 'none' })
  const worker = registration.active ?? registration.installing ?? registration.waiting
  if (!worker) throw new Error('Offline page unavailable')
  if (worker.state !== 'activated') {
    await new Promise<void>((resolve, reject) => {
      function check(): void {
        if (worker!.state === 'activated') {
          worker!.removeEventListener('statechange', check)
          resolve()
        } else if (worker!.state === 'redundant') {
          worker!.removeEventListener('statechange', check)
          reject(new Error('Offline page unavailable'))
        }
      }
      worker.addEventListener('statechange', check)
      check()
    })
  }
  return page
}
