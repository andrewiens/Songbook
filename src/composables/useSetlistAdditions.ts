// SPDX-License-Identifier: AGPL-3.0-or-later
import { onBeforeUnmount, ref, watch } from 'vue'
import type { Setlist } from '../services/setlistApi'

export function useSetlistAdditions(current: () => Setlist | undefined) {
  const addNotice = ref('')
  let timer: ReturnType<typeof setTimeout> | undefined

  function clearAddNotice(): void {
    clearTimeout(timer)
    addNotice.value = ''
  }

  function announceAdditions(next: Setlist, { localAppend = false, confirmation = '' } = {}): void {
    const previous = current()
    if (!previous || previous.id !== next.id || next.revision <= previous.revision) return
    // A retried save can include another person's additions before our own last item.
    const incoming = localAppend ? next.items.slice(0, -1) : next.items
    const known = new Set(previous.items.map(item => item.id))
    const added = incoming.filter(item => !known.has(item.id))
    if (!added.length && !confirmation) return
    const messages = []
    if (confirmation) messages.push(confirmation)
    if (added.length === 1) {
      const title = added[0].song?.title
      messages.push(`${title ? `„${title}“` : 'Ein Lied'} wurde zur Setliste hinzugefügt.`)
    } else if (added.length > 1) {
      messages.push(`${added.length} Lieder wurden zur Setliste hinzugefügt.`)
    }
    clearTimeout(timer)
    addNotice.value = messages.join(' ')
    timer = setTimeout(clearAddNotice, 4000)
  }

  watch(() => current()?.id, clearAddNotice)
  onBeforeUnmount(clearAddNotice)
  return { addNotice, announceAdditions, clearAddNotice }
}
