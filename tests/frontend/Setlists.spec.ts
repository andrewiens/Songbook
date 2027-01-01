// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import Setlists from '../../src/components/Setlists.vue'
import { createSetlist, deleteSetlist, listSetlists, openSetlist, refreshSetlist, saveSetlist, type Setlist } from '../../src/services/setlistApi'
import { LibraryApiError, listSongs, openSong } from '../../src/services/libraryApi'
import { leaveRequested, resolveLeave, unsavedChanges } from '../../src/state/editor'
import { listSharedSongs, openSharedSetlist, openSharedSong, refreshSharedSetlist, saveSharedSetlist } from '../../src/services/shareApi'
import { dragSetlist } from './dragSetlist'

vi.mock('../../src/services/setlistApi', () => ({ createSetlist: vi.fn(), deleteSetlist: vi.fn(), listSetlists: vi.fn(), openSetlist: vi.fn(), refreshSetlist: vi.fn(), saveSetlist: vi.fn() }))
vi.mock('../../src/services/libraryApi', async original => ({ ...await original<object>(), listSongs: vi.fn(), openSong: vi.fn() }))
vi.mock('../../src/services/shareApi', () => ({ listSharedSongs: vi.fn(), openSharedSetlist: vi.fn(), openSharedSong: vi.fn(), refreshSharedSetlist: vi.fn(), saveSharedSetlist: vi.fn() }))
vi.mock('../../src/components/PerformanceView.vue', () => ({ default: { template: '<div data-performance>Auftrittsansicht</div>' } }))
vi.mock('@nextcloud/vue/components/NcButton', () => ({ default: { template: '<button><slot /></button>' } }))
vi.mock('@nextcloud/vue/components/NcDialog', () => ({ default: { template: '<div role="dialog"><slot /><slot name="actions" /></div>' } }))
const song = { id: 7, fileId: 70, title: 'Abendklang', filename: 'test.cho', artist: 'Testband', key: 'G', version: 'v1' }
const setlist: Setlist = { id: 1, libraryId: 2, name: 'Freitag', revision: 3, createdAt: 1, updatedAt: 2, canEdit: true, items: [
  { id: 10, songId: 7, notes: 'Intro', position: 0, song }, { id: 11, songId: 7, notes: 'Zugabe', position: 1, song },
] }
const added = { id: 12, songId: 8, notes: '', position: 2, song: { ...song, id: 8, title: 'Neues Lied' } }
const transpose = { semitones: 2, accidentals: 'auto', notation: 'international' } as const
let wrapper: VueWrapper
async function click(label: string): Promise<void> { await wrapper.findAll('button').find(item => item.text() === label)!.trigger('click'); await flushPromises() }
async function open(): Promise<void> {
  wrapper = mount(Setlists, { props: { library: { id: 2, folderId: 20, name: 'Band', canImport: true } } })
  await flushPromises(); await wrapper.get('.songbook-song').trigger('click'); await flushPromises()
}
beforeEach(() => {
  vi.resetAllMocks(); resolveLeave(false); unsavedChanges.value = false
  vi.mocked(listSetlists).mockResolvedValue({ setlists: [setlist], canEdit: true })
  vi.mocked(openSetlist).mockResolvedValue(setlist)
  vi.mocked(listSongs).mockResolvedValue({ songs: [song], warnings: [] })
  vi.mocked(listSharedSongs).mockResolvedValue({ songs: [song, { ...song, id: 8, title: 'Neues Lied' }], warnings: [] })
  vi.mocked(openSong).mockResolvedValue({ ...song, content: '{title: Abendklang}\n[G]Test', revision: 'a'.repeat(64), canEdit: true })
})
afterEach(() => { wrapper?.unmount(); resolveLeave(false); vi.useRealTimers(); vi.restoreAllMocks() })

describe('shared setlists', () => {
  it('opens guest read links without private APIs or management controls', async () => {
    vi.mocked(openSharedSetlist).mockResolvedValue({ ...setlist, canEdit: false, canShare: false })
    vi.mocked(openSharedSong).mockResolvedValue({ ...song, content: '[G]Gast', revision: 'a'.repeat(64), canEdit: false })
    wrapper = mount(Setlists, { props: { publicToken: 'a'.repeat(64) } }); await flushPromises()
    expect(listSetlists).not.toHaveBeenCalled(); expect(listSongs).not.toHaveBeenCalled(); expect(listSharedSongs).not.toHaveBeenCalled()
    for (const label of ['Setliste teilen', 'Setliste löschen', 'Alle Setlisten', 'Setliste speichern', 'Reihenfolge bearbeiten']) expect(wrapper.text()).not.toContain(label)
    await wrapper.get('.songbook-setlist-title').trigger('click'); await flushPromises()
    expect(openSharedSong).toHaveBeenCalledWith('a'.repeat(64), 7, expect.any(AbortSignal))
    expect(openSong).not.toHaveBeenCalled()
  })
  it('adds a new library song through a guest edit link without private API calls', async () => {
    vi.mocked(openSharedSetlist).mockResolvedValue({ ...setlist, canShare: false })
    vi.mocked(saveSharedSetlist).mockResolvedValue({ ...setlist, revision: 4, items: [...setlist.items, added] })
    wrapper = mount(Setlists, { props: { publicToken: 'a'.repeat(64) } }); await flushPromises()
    expect(listSongs).not.toHaveBeenCalled()
    expect(listSharedSongs).toHaveBeenCalledWith('a'.repeat(64), expect.any(AbortSignal))
    await wrapper.get('#setlist-name').setValue('Gast')
    await wrapper.get('[aria-label="Neues Lied hinzufügen"]').trigger('click'); await flushPromises()
    expect(saveSharedSetlist).toHaveBeenCalledWith('a'.repeat(64), 3, 'Freitag', [{ id: 10, songId: 7, notes: 'Intro' }, { id: 11, songId: 7, notes: 'Zugabe' }, { songId: 8, notes: '' }])
    expect(saveSetlist).not.toHaveBeenCalled()
    expect(unsavedChanges.value).toBe(true)
    expect(wrapper.findAll('.songbook-setlist-title')).toHaveLength(3)
    await click('Setliste speichern')
    expect(saveSharedSetlist).toHaveBeenLastCalledWith('a'.repeat(64), 4, 'Gast', expect.arrayContaining([{ id: 12, songId: 8, notes: '' }]))
    expect(unsavedChanges.value).toBe(false)
  })
  it('syncs additions without an open preview and keeps a local note and its editor', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    await open()
    await wrapper.get('[aria-label="Position 2 bearbeiten"]').trigger('click')
    await wrapper.get('textarea').setValue('Meine Notiz')
    const remote = { ...setlist, revision: 4, items: [setlist.items[0]!, { ...setlist.items[1]!, transposition: transpose }, added] }
    vi.mocked(refreshSetlist).mockResolvedValueOnce({ setlist: remote })
    await vi.advanceTimersByTimeAsync(1000)
    expect(refreshSetlist).toHaveBeenCalledWith(1, 3, expect.any(AbortSignal))
    const rows = wrapper.findAll('.songbook-setlist-title')
    expect(rows).toHaveLength(3)
    expect(rows[0]!.text()).toContain('Testband · G')
    expect(rows[1]!.text()).toContain('Testband · A')
    expect(rows[2]!.text()).toContain('Neues Lied')
    expect(wrapper.get('.songbook-setlist-toast').text()).toBe('„Neues Lied“ wurde zur Setliste hinzugefügt.')
    expect(wrapper.get('textarea').element.value).toBe('Meine Notiz')
    expect(unsavedChanges.value).toBe(true)
    vi.mocked(saveSetlist).mockResolvedValue({ ...remote, revision: 5 })
    await click('Setliste speichern')
    expect(saveSetlist).toHaveBeenCalledWith(1, 4, 'Freitag', [
      { id: 10, songId: 7, notes: 'Intro' }, { id: 11, songId: 7, notes: 'Meine Notiz' }, { id: 12, songId: 8, notes: '' },
    ])
  })
  it('summarizes multiple additions, restarts the timer for new ones and clears it when leaving the list', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
    await open()
    const toast = () => wrapper.get('.songbook-setlist-toast').text()
    expect(toast()).toBe('')
    const batch = { ...setlist, revision: 5, items: [...setlist.items, added, { ...added, id: 13, position: 3 }] }
    vi.mocked(refreshSetlist)
      .mockResolvedValueOnce({ setlist: batch })
      .mockResolvedValueOnce({ setlist: { ...batch, revision: 6, items: [...batch.items, { ...added, id: 14, position: 4, song: null }] } })
      .mockResolvedValue({ setlist: null })
    await vi.advanceTimersByTimeAsync(1000)
    expect(toast()).toBe('2 Lieder wurden zur Setliste hinzugefügt.')
    await vi.advanceTimersByTimeAsync(4000)
    expect(toast()).toBe('Ein Lied wurde zur Setliste hinzugefügt.')
    await click('Alle Setlisten')
    await wrapper.get('.songbook-song').trigger('click'); await flushPromises()
    expect(toast()).toBe('')
  })
  it('only announces the other addition when retrying a concurrent append', async () => {
    await open()
    const remote = { ...setlist, revision: 4, items: [...setlist.items, added] }
    vi.mocked(openSetlist).mockResolvedValueOnce(remote)
    vi.mocked(saveSetlist).mockRejectedValueOnce(new LibraryApiError(409)).mockResolvedValueOnce({
      ...remote, revision: 5, items: [...remote.items, { ...setlist.items[0], id: 13, position: 3 }],
    })
    await wrapper.get('[aria-label="Abendklang hinzufügen"]').trigger('click'); await flushPromises()
    expect(wrapper.get('.songbook-setlist-toast').text()).toBe('„Neues Lied“ wurde zur Setliste hinzugefügt.')
    expect(wrapper.text()).toContain('„Abendklang“ hinzugefügt und gespeichert.')
  })
  it('publishes the key immediately, without saving a draft name or leaving the sheet', async () => {
    await open()
    await wrapper.get('#setlist-name').setValue('Entwurf')
    await wrapper.get('.songbook-setlist-title').trigger('click'); await flushPromises()
    await click('Transponieren')
    const changed = { ...transpose, semitones: 1 }
    vi.mocked(saveSetlist).mockResolvedValue({ ...setlist, revision: 4, items: [{ ...setlist.items[0]!, transposition: changed }, setlist.items[1]!] })
    await wrapper.get('[aria-label="Einen Halbton höher"]').trigger('click'); await flushPromises()
    expect(saveSetlist).toHaveBeenCalledWith(1, 3, 'Freitag', [
      { id: 10, songId: 7, notes: 'Intro', transposition: changed }, { id: 11, songId: 7, notes: 'Zugabe' },
    ])
    expect(wrapper.get('.songbook-sheet-chord').text()).toBe('G#')
    expect(wrapper.get('[aria-label="Transposition"]').text()).toBe('+1 HT')
    expect(wrapper.get<HTMLInputElement>('#setlist-name').element.value).toBe('Entwurf')
    expect(unsavedChanges.value).toBe(true)
    expect(openSong).toHaveBeenCalledTimes(1)
  })
  it('refreshes a read link on focus and keeps the active occurrence with its capo', async () => {
    const token = 'a'.repeat(64)
    const original = { ...setlist, canEdit: false }
    vi.mocked(openSharedSetlist).mockResolvedValue(original)
    vi.mocked(openSharedSong).mockResolvedValue({ ...song, content: '{key: G}\n[G]Gast', revision: 'a'.repeat(64), canEdit: false })
    wrapper = mount(Setlists, { props: { publicToken: token } }); await flushPromises()
    await wrapper.get('.songbook-setlist-title').trigger('click'); await flushPromises()
    await wrapper.get('.songbook-performance-capo select').setValue('2')
    vi.mocked(refreshSharedSetlist).mockResolvedValueOnce({ setlist: { ...original, revision: 4, items: [
      { ...added, position: 0 }, { ...setlist.items[0]!, position: 1, transposition: transpose }, { ...setlist.items[1]!, position: 2 },
    ] } })
    window.dispatchEvent(new Event('focus')); await flushPromises()
    expect(refreshSharedSetlist).toHaveBeenCalledWith(token, 3, expect.any(AbortSignal))
    expect(wrapper.get('.songbook-setlist-toast').text()).toContain('„Neues Lied“')
    expect(wrapper.get('.songbook-preview').text()).toContain('Position 2 / 3')
    expect(wrapper.get('.songbook-sheet-details').text()).toBe('Tonart: A · Grifftonart: G · Capo: 2. Bund')
    expect(openSharedSong).toHaveBeenCalledTimes(1)
    expect(refreshSetlist).not.toHaveBeenCalled()
    expect(unsavedChanges.value).toBe(false)
  })
  it('keeps conflicting note drafts visible while receiving new songs and prevents a silent overwrite', async () => {
    await open()
    await wrapper.get('[aria-label="Position 1 bearbeiten"]').trigger('click')
    await wrapper.get('textarea').setValue('Meine Notiz')
    vi.mocked(refreshSetlist).mockResolvedValueOnce({ setlist: { ...setlist, revision: 4, items: [
      { ...setlist.items[0]!, notes: 'Andere Notiz' }, setlist.items[1]!, added,
    ] } })
    document.dispatchEvent(new Event('visibilitychange')); await flushPromises()
    expect(wrapper.get('textarea').element.value).toBe('Meine Notiz')
    expect(wrapper.findAll('.songbook-setlist-title')).toHaveLength(3)
    expect(wrapper.get('[role="alert"]').text()).toContain('dieselbe Stelle')
    await click('Setliste speichern')
    expect(saveSetlist).not.toHaveBeenCalled()
  })
  it('starts the performance view for readers and requires saved drafts', async () => {
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, canEdit: false })
    await open(); await click('Auftritt starten')
    expect(wrapper.find('[data-performance]').exists()).toBe(true)
    wrapper.unmount()
    vi.mocked(openSetlist).mockResolvedValue(setlist)
    await open(); await wrapper.get('#setlist-name').setValue('Unsaved')
    const start = wrapper.findAll('button').find(button => button.text() === 'Auftritt starten')!
    expect(start.attributes('disabled')).toBeDefined()
    await start.trigger('click'); expect(wrapper.find('[data-performance]').exists()).toBe(false)
  })

  it('immediately saves a duplicate and keeps subsequent edits as a draft', async () => {
    await open()
    expect(wrapper.find('.songbook-drag').exists()).toBe(false)
    expect(wrapper.find('textarea').exists()).toBe(false)
    vi.mocked(saveSetlist).mockResolvedValueOnce({ ...setlist, revision: 4, items: [...setlist.items, { ...added, songId: 7, song }] })
    await wrapper.get('[aria-label="Abendklang hinzufügen"]').trigger('click'); await flushPromises()
    expect(saveSetlist).toHaveBeenCalledWith(1, 3, 'Freitag', expect.arrayContaining([{ songId: 7, notes: '' }]))
    expect(wrapper.get('.songbook-setlist-toast').text()).toBe('')
    expect(unsavedChanges.value).toBe(false)
    await click('Reihenfolge bearbeiten')
    expect(wrapper.get('[aria-controls="setlist-items"]').attributes('aria-pressed')).toBe('true')
    await dragSetlist(wrapper.element, 3, 2)
    await click('Reihenfolge fertig')
    expect(wrapper.find('.songbook-drag').exists()).toBe(false)
    expect(wrapper.find('.songbook-setlist-actions').exists()).toBe(false)
    expect(unsavedChanges.value).toBe(true)
    expect(saveSetlist).toHaveBeenCalledTimes(1)
    await wrapper.get('[aria-label="Position 2 bearbeiten"]').trigger('click')
    await wrapper.get('textarea').setValue('Capo 2')
    await wrapper.get('[aria-label="Position 1 bearbeiten"]').trigger('click')
    await wrapper.get('[aria-label="Position 1 entfernen"]').trigger('click')
    await wrapper.get('#setlist-name').setValue('Auftritt')
    vi.mocked(saveSetlist).mockResolvedValue({ ...setlist, revision: 5 })
    await click('Setliste speichern')
    expect(saveSetlist).toHaveBeenCalledWith(1, 4, 'Auftritt', [{ id: 12, songId: 7, notes: 'Capo 2' }, { id: 11, songId: 7, notes: 'Zugabe' }])
    expect(unsavedChanges.value).toBe(false)
  })
  it('sorts with captured pointer movement and cancels outside drops', async () => {
    await open(); await click('Reihenfolge bearbeiten')
    const handle = wrapper.get('[aria-label="Position 1 ziehen"]')
    Object.assign(handle.element, { setPointerCapture: vi.fn(), hasPointerCapture: () => true, releasePointerCapture: vi.fn() })
    const pointer = async (type: string, init: PointerEventInit) => { handle.element.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, ...init })); await flushPromises() }
    const hit = vi.fn().mockReturnValue(wrapper.findAll('.songbook-setlist-item')[1]!.element)
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hit })
    try {
      await pointer('pointerdown', { button: 0, pointerId: 1, clientX: 10, clientY: 10 })
      await pointer('pointermove', { pointerId: 1, clientX: 10, clientY: 90 })
      await pointer('pointerup', { pointerId: 1, clientX: 10, clientY: 90 })
      expect(wrapper.findAll('.songbook-setlist-item')[0]!.get('.songbook-setlist-note-preview').text()).toBe('Zugabe')
      expect(unsavedChanges.value).toBe(true)
      hit.mockReturnValue(null)
      await pointer('pointerdown', { button: 0, pointerId: 2, clientX: 10, clientY: 10 })
      await pointer('pointerup', { pointerId: 2, clientX: 10, clientY: 90 })
      expect(wrapper.findAll('.songbook-setlist-item')[0]!.get('.songbook-setlist-note-preview').text()).toBe('Zugabe')
    } finally { Reflect.deleteProperty(document, 'elementFromPoint') }
  })
  it('keeps the draft on conflict and guards list navigation', async () => {
    await open(); await wrapper.get('#setlist-name').setValue('Mein Entwurf')
    vi.mocked(saveSetlist).mockRejectedValue(new LibraryApiError(409))
    await click('Setliste speichern')
    expect(wrapper.get('[role="alert"]').text()).toContain('inzwischen geändert')
    expect((wrapper.get('#setlist-name').element as HTMLInputElement).value).toBe('Mein Entwurf')
    await click('Alle Setlisten'); expect(leaveRequested.value).toBe(true)
    resolveLeave(false); await flushPromises(); expect(wrapper.find('#setlist-name').exists()).toBe(true)
    await click('Aktuellen Stand laden'); resolveLeave(true); await flushPromises()
    expect((wrapper.get('#setlist-name').element as HTMLInputElement).value).toBe('Freitag')
    expect(unsavedChanges.value).toBe(false)
  })
  it('shows read-only notes and missing songs without management controls', async () => {
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, canEdit: false, items: [{ ...setlist.items[0]!, song: null }] })
    await open()
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Setliste speichern')
    expect(wrapper.text()).not.toContain('Reihenfolge bearbeiten')
    expect(listSongs).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Intro')
    await wrapper.get('.songbook-setlist-title').trigger('click'); await flushPromises()
    expect(openSong).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('nicht mehr verfügbar')
  })
  it('uses occurrence position and fresh song source when navigating repeated songs', async () => {
    await open(); await wrapper.get('.songbook-setlist-title').trigger('click'); await flushPromises()
    expect(wrapper.get('.songbook-sheet').text()).toContain('Test')
    vi.mocked(openSong).mockResolvedValue({ ...song, content: '[D]Aktuelle Version', revision: 'b'.repeat(64), canEdit: true })
    await click('Nächstes Lied')
    expect(openSong).toHaveBeenCalledTimes(2)
    expect(wrapper.get('.songbook-preview').text()).toContain('Position 2 / 2')
    expect(wrapper.get('.songbook-preview').text()).toContain('Zugabe')
    expect(wrapper.findAll('.songbook-sheet-lyric').map(part => part.element.textContent).join('')).toBe('Aktuelle Version')
    await click('Reihenfolge bearbeiten')
    await dragSetlist(wrapper.element, 2, 1)
    expect(wrapper.get('.songbook-preview').text()).toContain('Position 1 / 2')
  })
  it('ignores a late preview response after another song was selected', async () => {
    let resolve!: (value: Awaited<ReturnType<typeof openSong>>) => void
    vi.mocked(openSong).mockImplementationOnce(() => new Promise(done => { resolve = done }))
    await open(); await wrapper.get('.songbook-setlist-title').trigger('click'); await flushPromises()
    await click('Nächstes Lied')
    resolve({ ...song, content: '[D]Stale', revision: 'c'.repeat(64), canEdit: true }); await flushPromises()
    expect(wrapper.get('.songbook-sheet').text()).not.toContain('Stale')
  })
  it('confirms deletion and submits the loaded revision', async () => {
    await open(); await click('Setliste löschen')
    expect(deleteSetlist).not.toHaveBeenCalled()
    expect(wrapper.get('[role="dialog"]').text()).toContain('Lieddateien bleiben erhalten')
    vi.mocked(deleteSetlist).mockResolvedValue(); await click('Endgültig löschen')
    expect(deleteSetlist).toHaveBeenCalledWith(1, 3)
    expect(wrapper.find('#setlist-name').exists()).toBe(false)
  })
  it('creates a setlist in the selected library', async () => {
    wrapper = mount(Setlists, { props: { library: { id: 2, folderId: 20, name: 'Band', canImport: false } } })
    await flushPromises(); await wrapper.get('#setlist-new-name').setValue('Neue Probe')
    vi.mocked(createSetlist).mockResolvedValue({ ...setlist, name: 'Neue Probe', items: [] })
    await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(createSetlist).toHaveBeenCalledWith(2, 'Neue Probe')
    expect(wrapper.find('#setlist-name').exists()).toBe(true)
  })
})
