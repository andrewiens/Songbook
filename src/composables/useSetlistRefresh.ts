// SPDX-License-Identifier: AGPL-3.0-or-later
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { refreshSetlist, type PerformancePosition, type Setlist } from '../services/setlistApi'
import { refreshSharedSetlist } from '../services/shareApi'
import { LibraryApiError } from '../services/libraryApi'

export function useSetlistRefresh(
  getCurrent: () => Setlist | undefined,
  accept: (setlist: Setlist) => void,
  getToken: () => string | undefined,
  onDenied?: () => void,
  onConnected?: () => void,
  onPosition?: (position: PerformancePosition) => void,
): void {
  let request: AbortController | undefined
  let timer: number | undefined
  let retryAfter = 0
  let delay = 1000

  function cancel(): void {
    request?.abort()
    request = undefined
  }
  watch(getCurrent, () => {
    cancel()
    retryAfter = 0
    delay = 1000
  }, { flush: 'sync' })

  async function refresh(): Promise<void> {
    const current = getCurrent()
    if (!current || request || document.hidden || !navigator.onLine || Date.now() < retryAfter) return
    const pending = request = new AbortController()
    const token = getToken()
    try {
      const { setlist: next, position } = token ? await refreshSharedSetlist(token, current.revision, pending.signal)
        : await refreshSetlist(current.id, current.revision, pending.signal)
      if (pending.signal.aborted || getCurrent() !== current || token !== getToken()) return
      delay = 1000
      onConnected?.()
      if (next && (next.id !== current.id || next.revision <= current.revision)) return
      if (next) accept(next)
      if (position) onPosition?.(position)
    } catch (error) {
      if (pending.signal.aborted || getCurrent() !== current) return
      const status = error instanceof LibraryApiError ? error.status : 0
      const denied = [401, 403, 404].includes(status)
      delay = denied || status === 429 ? 30000 : Math.min(delay * 2, 30000)
      retryAfter = Date.now() + delay
      if (denied) onDenied?.()
    } finally {
      if (request === pending) request = undefined
    }
  }

  function resume(): void {
    if (document.hidden || !navigator.onLine) { cancel(); return }
    retryAfter = 0
    void refresh()
  }
  onMounted(() => {
    timer = window.setInterval(refresh, 1000)
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('focus', resume)
    window.addEventListener('online', resume)
    window.addEventListener('offline', cancel)
  })
  onBeforeUnmount(() => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', resume)
    window.removeEventListener('focus', resume)
    window.removeEventListener('online', resume)
    window.removeEventListener('offline', cancel)
    cancel()
  })
}
