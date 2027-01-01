// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, it, vi } from 'vitest'
import { LibraryApiError } from '../../src/services/libraryApi'
import { openSharedSetlist, saveSharedSetlist } from '../../src/services/shareApi'
import { mergeDraft, positionKey, saveLiveChange } from '../../src/services/setlistSync'
import type { Setlist } from '../../src/services/setlistApi'

vi.mock('../../src/services/shareApi', () => ({ openSharedSetlist: vi.fn(), saveSharedSetlist: vi.fn() }))

const transposition = { semitones: 2, accidentals: 'auto', notation: 'international' } as const
const song = { id: 7, fileId: 70, title: 'Test', filename: 'test.cho', artist: 'Band', key: 'G', capo: 2, version: 'v1' }
const first = { id: 10, position: 0, songId: 7, notes: 'Intro', song }
const second = { ...first, id: 11, position: 1, notes: '' }
const third = { ...first, id: 12, position: 2, notes: '' }
const base: Setlist = { id: 1, libraryId: 2, name: 'Probe', revision: 3, createdAt: 1, updatedAt: 2, canEdit: true, items: [first, second] }

it('uses the sounding key including the file capo and respects the notation of each occurrence', () => {
  expect(positionKey(first)).toBe('A')
  expect(positionKey({ ...first, transposition })).toBe('B')
  expect(positionKey({ ...first, transposition: { ...transposition, notation: 'german' } })).toBe('H')
  expect(positionKey({ ...first, transposition, song: { ...song, key: '' } })).toBe('+2 HT')
})

it('preserves a local reorder, removal and note while applying a remote insertion and transposition', () => {
  const old = { ...base, items: [...base.items, third] }
  const draft = { name: 'Entwurf', items: [{ ...third, notes: 'Lokal' }, first] }
  const extra = { ...first, id: 13, position: 3 }
  const next = { ...old, revision: 4, items: [first, second, { ...third, transposition }, extra] }
  const merged = mergeDraft(old, draft, next)
  expect(merged.conflict).toBe(false)
  expect(merged.name).toBe('Entwurf')
  expect(merged.items.map(item => item.id)).toEqual([12, 10, 13])
  expect(merged.items[0]).toMatchObject({ notes: 'Lokal', transposition })
  expect(old.items[2]!.notes).toBe('')
})

it('retains the unsaved note if another editor deletes its occurrence', () => {
  const draft = { ...base, items: [first, { ...second, notes: 'Lokal' }] }
  const merged = mergeDraft(base, draft, { ...base, revision: 4, items: [first] })
  expect(merged.conflict).toBe(true)
  expect(merged.items[1]?.notes).toBe('Lokal')
})

it('retries an append through the same guest link on top of a concurrent append', async () => {
  const token = 'a'.repeat(64)
  const latest = { ...base, revision: 4, items: [first, second, third] }
  const result = { ...latest, revision: 5, items: [...latest.items, { ...third, id: 13, position: 3 }] }
  vi.mocked(saveSharedSetlist).mockRejectedValueOnce(new LibraryApiError(409)).mockResolvedValueOnce(result)
  vi.mocked(openSharedSetlist).mockResolvedValueOnce(latest)
  expect(await saveLiveChange(base, token, { songId: 7 })).toEqual(result)
  expect(openSharedSetlist).toHaveBeenCalledWith(token)
  expect(saveSharedSetlist).toHaveBeenLastCalledWith(token, 4, 'Probe', [
    { id: 10, songId: 7, notes: 'Intro' }, { id: 11, songId: 7, notes: '' }, { id: 12, songId: 7, notes: '' }, { songId: 7, notes: '' },
  ])
})

it('does not blindly repeat an addition after a lost response', async () => {
  vi.clearAllMocks()
  vi.mocked(saveSharedSetlist).mockRejectedValueOnce(new LibraryApiError(0))
  await expect(saveLiveChange(base, 'a'.repeat(64), { songId: 7 })).rejects.toMatchObject({ status: 0 })
  expect(saveSharedSetlist).toHaveBeenCalledTimes(1)
  expect(openSharedSetlist).not.toHaveBeenCalled()
})
