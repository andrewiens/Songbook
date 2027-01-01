// SPDX-License-Identifier: AGPL-3.0-or-later
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { LibraryApiError } from '../services/libraryApi'
import { sendPosition, type PerformancePosition, type Setlist } from '../services/setlistApi'
import { sendSharedPosition } from '../services/shareApi'

export type PositionMode = 'off' | 'follow' | 'lead'

interface Leadership {
  version?: number
  sentId?: number
  sending: boolean
  renewAt: number
}

export function usePerformancePosition(
  setlistId: number,
  token: string | undefined,
  getList: () => Setlist | undefined,
  getItemId: () => number | undefined,
  offline: () => boolean,
  show: (index: number) => void,
) {
  const mode = ref<PositionMode>('off')
  const message = ref('')
  const followedId = ref<number>()
  const followedIndex = computed(() => getList()?.items.findIndex(item => item.id === followedId.value) ?? -1)
  let leader: Leadership | undefined

  function send(itemId: number, version?: number): Promise<number> {
    return token ? sendSharedPosition(token, itemId, version) : sendPosition(setlistId, itemId, version)
  }
  function release(session: Leadership): void {
    // A disconnected or closed browser also expires on the server after 90 seconds.
    if (!session.sending && session.version && navigator.onLine) void send(0, session.version).catch(() => {})
  }
  function stopLeading(reason: string): void {
    leader = undefined
    mode.value = 'off'
    message.value = reason
  }

  async function publish(session: Leadership): Promise<void> {
    const itemId = getItemId()
    if (session.sending || offline() || !itemId || !getList()?.canEdit) return
    session.sending = true
    try {
      session.version = await send(itemId, session.version)
      session.sentId = itemId
      session.renewAt = Date.now() + 30000
    } catch (error) {
      if (session === leader) {
        stopLeading(error instanceof LibraryApiError && error.status === 409
          ? 'Die Leitung oder die Setliste hat sich geändert. Der gemeinsame Liedwechsel ist aus.'
          : 'Liedwechsel konnte nicht übertragen werden. Wähle bei Bedarf erneut „Leiten“.')
      }
    } finally {
      session.sending = false
      if (session !== leader) release(session)
      // Serialize writes and skip intermediate positions when rapidly paging through the list.
      else if (getItemId() !== itemId) void publish(session)
    }
  }

  function changeMode(value: PositionMode): void {
    if (value === 'lead' && (!getList()?.canEdit || !getItemId() || offline())) return
    if (value === mode.value) return
    if (leader) release(leader)
    leader = undefined
    mode.value = value
    message.value = ''
    followedId.value = undefined
    if (value === 'lead') {
      leader = { sending: false, renewAt: 0 }
      void publish(leader)
    }
  }

  function follow(): void {
    if (mode.value === 'follow' && !offline() && followedIndex.value >= 0 && followedId.value !== getItemId()) {
      show(followedIndex.value)
    }
  }
  function receivePosition(position: PerformancePosition): void {
    if (offline()) return
    if (leader && !leader.sending && leader.version !== undefined) {
      if (position.version > leader.version) stopLeading('Ein anderes Gerät hat die Leitung übernommen.')
      else if (leader.sentId !== getItemId() || Date.now() >= leader.renewAt) void publish(leader)
    }
    if (mode.value !== 'follow') return
    // A heartbeat must not interrupt a musician looking ahead or reset the scroll position.
    if (position.itemId === followedId.value) return
    followedId.value = position.itemId ?? undefined
    follow()
  }

  watch(getItemId, id => {
    if (!leader || !getList()) return
    if (!id || !getList()?.canEdit) changeMode('off')
    else if (leader.sentId !== id) void publish(leader)
  })
  watch(offline, paused => { if (paused) followedId.value = undefined })
  onBeforeUnmount(() => changeMode('off'))
  return { mode, changeMode, receivePosition, followedIndex, follow, message }
}
