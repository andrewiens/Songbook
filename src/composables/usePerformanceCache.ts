// SPDX-License-Identifier: AGPL-3.0-or-later
import { onBeforeUnmount, ref, shallowRef } from 'vue'
import { LibraryApiError, type SongContent } from '../services/libraryApi'
import type { Setlist } from '../services/setlistApi'
import {
  deleteOfflinePerformance, performanceKey, prepareOfflinePage, readOfflinePerformance, saveOfflinePerformance, type OfflinePerformance,
} from '../services/performanceCache'

export function connectionFailed(error: unknown): boolean {
  return error instanceof LibraryApiError && [0, 503, 504].includes(error.status)
}

export function accessDenied(error: unknown): boolean {
  return error instanceof LibraryApiError && [401, 403, 404].includes(error.status)
}

export function usePerformanceCache(
  setlistId: number,
  publicToken: string | undefined,
  fetchSong: (id: number, signal: AbortSignal) => Promise<SongContent>,
  local?: OfflinePerformance,
) {
  const copy = shallowRef(local)
  const progress = ref('')
  const offlineUrl = ref('')
  const scope = local ? Promise.resolve(undefined) : performanceKey(setlistId, publicToken).catch(() => undefined)
  let download: AbortController | undefined
  let offlinePage: Promise<string> | undefined

  async function read(): Promise<OfflinePerformance | undefined> {
    if (local) return local.expiresAt && local.expiresAt * 1000 <= Date.now() ? undefined : local
    const key = await scope
    if (key) copy.value = await readOfflinePerformance(key).catch(() => undefined)
    return copy.value
  }

  async function invalidate(): Promise<void> {
    download?.abort()
    copy.value = undefined
    progress.value = ''
    offlineUrl.value = ''
    const key = await scope
    if (key) await deleteOfflinePerformance(key).catch(() => {})
  }

  async function prepare(setlist: Setlist, current?: SongContent): Promise<void> {
    if (local || !navigator.onLine) return
    const expiresAt = publicToken ? setlist.publicExpiresAt : 0
    if (expiresAt === undefined) return
    download?.abort()
    const pending = download = new AbortController()
    const savedAt = Date.now()
    const key = await scope
    if (!key || pending.signal.aborted) return
    const previous = await read()
    const items = new Map(setlist.items.map(item => [item.songId, item.song]))
    const available = [...items].filter(([, song]) => song !== null)
    const songs: Record<number, SongContent> = {}
    progress.value = 'Offline-Kopie wird gespeichert …'
    offlinePage ??= prepareOfflinePage().catch(() => '')
    for (let offset = 0; offset < available.length && !pending.signal.aborted; offset += 3) {
      await Promise.all(available.slice(offset, offset + 3).map(async ([id, summary]) => {
        const existing = current?.id === id ? current : previous?.songs[id]
        try {
          songs[id] = existing?.version === summary?.version && existing
            ? existing : await fetchSong(id, pending.signal)
        } catch { /* Missing songs remain visible as unavailable in the offline setlist. */ }
      }))
    }
    if (pending.signal.aborted) return
    try {
      const entry: OfflinePerformance = JSON.parse(JSON.stringify({ key, setlist, songs, savedAt, expiresAt }))
      const saved = await saveOfflinePerformance(entry)
      if (pending.signal.aborted) return
      copy.value = saved
      const page = await offlinePage
      if (pending.signal.aborted) return
      const count = Object.keys(saved.songs).length
      progress.value = count === items.size ? 'Setliste offline gespeichert.' : `${count} von ${items.size} Liedern offline gespeichert.`
      if (page) offlineUrl.value = `${page}#${saved.key}`
    } catch {
      if (!pending.signal.aborted) progress.value = 'Die Offline-Kopie konnte nicht gespeichert werden.'
    }
  }

  onBeforeUnmount(() => download?.abort())
  return { copy, progress, offlineUrl, read, prepare, invalidate }
}
