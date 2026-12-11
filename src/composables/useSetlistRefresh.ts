// SPDX-License-Identifier: AGPL-3.0-or-later
import { onBeforeUnmount, onMounted } from 'vue'
import { refreshSetlist, type Setlist } from '../services/setlistApi'
import { refreshSharedSetlist } from '../services/shareApi'

export function useSetlistRefresh(
  getCurrent: () => Setlist | undefined,
  accept: (setlist: Setlist) => void,
  getToken: () => string | undefined,
): void {
  let request: AbortController | undefined
  let timer: number | undefined

  async function refresh(): Promise<void> {
    const current = getCurrent()
    if (!current || request || document.hidden) return
    const pending = request = new AbortController()
    const token = getToken()
    try {
      const next = token ? await refreshSharedSetlist(token, current.revision, pending.signal)
        : await refreshSetlist(current.id, current.revision, pending.signal)
      if (!pending.signal.aborted && getCurrent() === current && next?.id === current.id && next.revision > current.revision) {
        accept(next)
      }
    } catch { /* Retry in the background without interrupting the current song. */ }
    finally { request = undefined }
  }

  onMounted(() => {
    timer = window.setInterval(refresh, 5000)
    document.addEventListener('visibilitychange', refresh)
  })
  onBeforeUnmount(() => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', refresh)
    request?.abort()
  })
}
