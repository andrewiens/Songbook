// SPDX-License-Identifier: AGPL-3.0-or-later
import { keyName, originalTransposition, parseKey, shiftedKey, type Transposition } from '../chordpro/transpose'
import { LibraryApiError } from './libraryApi'
import { openSetlist, saveSetlist, type ItemInput, type Setlist, type SetlistItem } from './setlistApi'
import { openSharedSetlist, saveSharedSetlist } from './shareApi'

export type LiveChange = { songId: number } | { id: number; transposition: Transposition }
type Draft = Pick<Setlist, 'name' | 'items'>

export function positionKey({ song, transposition }: SetlistItem): string {
  const source = song?.key ?? ''
  if (!song || (!transposition?.semitones && !song.capo)) return source
  const { notation, semitones, accidentals } = transposition ?? originalTransposition()
  const key = parseKey(source, notation)
  if (!key && !semitones) return source
  if (!key) return [source, `${semitones > 0 ? '+' : ''}${semitones} HT`].filter(Boolean).join(' · ')
  return keyName(shiftedKey(key, semitones + (song.capo ?? 0)), notation, accidentals === 'auto' ? undefined : accidentals)
}

function sameKey(a = originalTransposition(), b = originalTransposition()): boolean {
  return a.semitones === b.semitones && a.accidentals === b.accidentals && a.notation === b.notation
}

// The server keeps an occurrence's transposition when the field is omitted.
export function itemInput({ id, songId, notes }: SetlistItem): ItemInput {
  return { id, songId, notes }
}

export function saveRevision(base: Setlist, token: string | undefined, name: string, items: ItemInput[]): Promise<Setlist> {
  return token ? saveSharedSetlist(token, base.revision, name, items) : saveSetlist(base.id, base.revision, name, items)
}

// Apply just the live change to the last saved list, never a partial name, note or reorder.
export async function saveLiveChange(base: Setlist, token: string | undefined, change: LiveChange): Promise<Setlist> {
  function write(list: Setlist): Promise<Setlist> {
    const items = list.items.map(itemInput)
    if ('songId' in change) {
      if (items.length >= 200) throw new LibraryApiError(413)
      items.push({ songId: change.songId, notes: '' })
    } else {
      const item = items.find(item => item.id === change.id)
      if (!item) throw new LibraryApiError(409)
      item.transposition = change.transposition
    }
    return saveRevision(list, token, list.name, items)
  }
  try { return await write(base) }
  catch (error) {
    // Only a rejected revision is safe to retry. A timeout may already have committed an addition.
    if (!(error instanceof LibraryApiError) || error.status !== 409) throw error
    const latest = token ? await openSharedSetlist(token) : await openSetlist(base.id)
    if (latest.id !== base.id || latest.revision <= base.revision || !latest.canEdit) throw error
    if ('id' in change) {
      const before = base.items.find(item => item.id === change.id)
      const now = latest.items.find(item => item.id === change.id)
      if (!now || !before || now.songId !== before.songId) throw error
      if (sameKey(now.transposition, change.transposition)) return latest
      if (!sameKey(now.transposition, before.transposition)) throw error
    }
    return write(latest)
  }
}

/** Reapply unsaved edits by occurrence ID, including when a song appears more than once. */
export function mergeDraft(base: Setlist, draft: Draft, next: Setlist): Draft & { conflict: boolean } {
  const previous = new Map(base.items.map(item => [item.id, item]))
  const local = new Map(draft.items.map(item => [item.id, item]))
  const remote = new Map(next.items.map(item => [item.id, item]))
  let conflict = false
  function mergeText(old: string, mine: string, theirs: string): string {
    if (mine === old) return theirs
    if (theirs !== old && mine !== theirs) conflict = true
    return mine
  }
  const name = mergeText(base.name, draft.name, next.name)
  const items: SetlistItem[] = []
  for (const item of next.items) {
    const old = previous.get(item.id)
    const mine = local.get(item.id)
    if (old && !mine) {
      if (old.notes !== item.notes || !sameKey(old.transposition, item.transposition)) conflict = true
      continue // Removed locally.
    }
    items.push({ ...item, notes: old && mine ? mergeText(old.notes, mine.notes, item.notes) : item.notes })
  }
  const common = base.items.filter(item => local.has(item.id) && remote.has(item.id))
  const mine = draft.items.filter(item => remote.has(item.id))
  const theirs = items.filter(item => previous.has(item.id))
  if (common.some((item, i) => mine[i]?.id !== item.id)) {
    if (common.some((item, i) => theirs[i]?.id !== item.id) && mine.some((item, i) => theirs[i]?.id !== item.id)) conflict = true
    // Keep new positions in their server slots and reorder only the surviving original positions.
    const byId = new Map(theirs.map(item => [item.id, item]))
    let index = 0
    for (const [i, item] of items.entries()) {
      if (previous.has(item.id)) items[i] = byId.get(mine[index++]!.id)!
    }
  }
  for (const item of draft.items) {
    if (!remote.has(item.id) && item.notes !== previous.get(item.id)?.notes) {
      // Keep the text available for copying if another editor removed this occurrence.
      conflict = true
      items.push(item)
    }
  }
  return { name, items, conflict }
}
