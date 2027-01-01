// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { h } from 'vue'
import DraftGuard from '../../src/components/DraftGuard.vue'
import PerformanceView from '../../src/components/PerformanceView.vue'
import { LibraryApiError, listSongs, openSong, saveSong } from '../../src/services/libraryApi'
import { openSetlist, refreshSetlist, saveSetlist, sendPosition, type Setlist } from '../../src/services/setlistApi'
import { listSharedSongs, openSharedSetlist, openSharedSong, refreshSharedSetlist, saveSharedSetlist, sendSharedPosition } from '../../src/services/shareApi'
import { dragSetlist } from './dragSetlist'
import { performanceKey, prepareOfflinePage, readOfflinePerformance, saveOfflinePerformance, type OfflinePerformance } from '../../src/services/performanceCache'

vi.mock('../../src/services/libraryApi', async original => ({ ...await original<object>(), listSongs: vi.fn(), openSong: vi.fn(), saveSong: vi.fn() }))
vi.mock('../../src/services/setlistApi', () => ({ openSetlist: vi.fn(), refreshSetlist: vi.fn(), saveSetlist: vi.fn(), sendPosition: vi.fn() }))
vi.mock('../../src/services/shareApi', () => ({ listSharedSongs: vi.fn(), openSharedSetlist: vi.fn(), openSharedSong: vi.fn(), refreshSharedSetlist: vi.fn(), saveSharedSetlist: vi.fn(), sendSharedPosition: vi.fn() }))
vi.mock('../../src/services/performanceCache', () => ({
  deleteOfflinePerformance: vi.fn(), performanceKey: vi.fn(), prepareOfflinePage: vi.fn(), readOfflinePerformance: vi.fn(), saveOfflinePerformance: vi.fn(),
}))
vi.mock('@nextcloud/vue/components/NcButton', () => ({ default: { template: '<button><slot /></button>' } }))
vi.mock('@nextcloud/vue/components/NcDialog', () => ({ default: {
  props: ['container', 'name', 'closeOnClickOutside'],
  emits: ['closing'],
  template: '<Teleport :to="container || \'body\'"><div role="alertdialog"><slot/><slot name="actions"/></div></Teleport>',
} }))
const song = { id: 7, fileId: 70, title: 'Abendklang', filename: 'test.cho', artist: 'Testband', key: 'G', version: 'v1', content: '[G]Test', revision: 'a'.repeat(64), canEdit: false }
const setlist: Setlist = { id: 1, libraryId: 2, name: 'Freitag', revision: 3, createdAt: 1, updatedAt: 2, canEdit: false, items: [
  { id: 10, songId: 7, notes: 'Intro', position: 0, song }, { id: 11, songId: 7, notes: 'Zugabe', position: 1, song },
] }
let wrapper: VueWrapper
let fullElement: Element | null = null
let fullscreenAvailable = true
let compactLayout = false
const overrides: Array<[object, string, PropertyDescriptor | undefined]> = []
function override(target: object, key: string, descriptor: PropertyDescriptor): void {
  overrides.push([target, key, Object.getOwnPropertyDescriptor(target, key)])
  Object.defineProperty(target, key, { configurable: true, ...descriptor })
}
const requestFull = vi.fn(() => { fullElement = document.querySelector('.songbook-performance'); document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve() })
const exitFull = vi.fn(() => { fullElement = null; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve() })
override(HTMLDialogElement.prototype, 'showModal', { value: function (this: HTMLDialogElement) { this.open = true } })
override(HTMLDialogElement.prototype, 'close', { value: function (this: HTMLDialogElement) { this.open = false } })
override(HTMLElement.prototype, 'requestFullscreen', { value: requestFull })
override(document, 'fullscreenEnabled', { get: () => fullscreenAvailable })
override(document, 'fullscreenElement', { get: () => fullElement })
override(document, 'exitFullscreen', { value: exitFull })
override(window, 'matchMedia', { value: () => ({ matches: compactLayout, addEventListener: vi.fn(), removeEventListener: vi.fn() }) })
afterAll(() => { for (const [object, key, descriptor] of overrides.reverse()) { if (descriptor) Object.defineProperty(object, key, descriptor); else Reflect.deleteProperty(object, key) } })
async function click(label: string): Promise<void> {
  const element = [...document.querySelectorAll('button')].find(button => button.getAttribute('aria-label') === label || button.textContent?.trim() === label)!
  // Vue Test Utils timestamps the click after newly mounted menu listeners.
  await new DOMWrapper(element).trigger('click'); await flushPromises()
}
function touch(target: Element, type: 'touchstart' | 'touchend', clientX: number, clientY = 100, fingers = 1): void {
  const points = Array.from({ length: fingers }, (_, identifier) => ({ identifier, clientX, clientY } as Touch))
  target.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchstart' ? points : [], changedTouches: points }))
}
async function swipe(target: Element, dx: number, dy = 0): Promise<void> {
  touch(target, 'touchstart', 160)
  touch(target, 'touchend', 160 + dx, 100 + dy)
  await flushPromises()
}
async function open(startItemId?: number): Promise<void> {
  wrapper = mount(PerformanceView, { attachTo: document.body, props: { setlistId: 1, startItemId } })
  await flushPromises()
}
function enableEditing(): void {
  let saved = { ...setlist, canEdit: true }
  vi.mocked(openSetlist).mockImplementation(async () => saved)
  vi.mocked(saveSetlist).mockImplementation(async (_id, revision, _name, items) => {
    saved = {
      ...saved, revision: revision + 1,
      items: saved.items.map(item => ({
        ...item, transposition: items.find(input => input.id === item.id)?.transposition ?? item.transposition,
      })),
    }
    return saved
  })
}
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); fullElement = null; fullscreenAvailable = true; compactLayout = false
  vi.mocked(refreshSetlist).mockResolvedValue({ setlist: null })
  vi.mocked(refreshSharedSetlist).mockResolvedValue({ setlist: null })
  vi.mocked(sendPosition).mockImplementation(async (_id, _item, version) => (version ?? 0) + 1)
  vi.mocked(sendSharedPosition).mockImplementation(async (_token, _item, version) => (version ?? 0) + 1)
  vi.mocked(openSetlist).mockResolvedValue(setlist); vi.mocked(openSong).mockResolvedValue(song)
  vi.mocked(performanceKey).mockResolvedValue(undefined); vi.mocked(readOfflinePerformance).mockResolvedValue(undefined)
  vi.mocked(prepareOfflinePage).mockResolvedValue('/custom_apps/songbook/offline/index.html')
  vi.mocked(saveOfflinePerformance).mockImplementation(async entry => entry)
})
afterEach(() => { wrapper?.unmount(); vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = '' })

describe('performance reading view', () => {
  it('downloads the remaining songs and uses the offline copy when the browser loses its connection', async () => {
    const secondSong = { ...song, id: 8, content: '[D]Zweites Lied' }
    const offlineSetlist = { ...setlist, canEdit: true, items: [
      setlist.items[0]!, { ...setlist.items[1]!, songId: secondSong.id, song: secondSong },
    ] }
    const key = 'b'.repeat(64)
    vi.mocked(performanceKey).mockResolvedValue(key)
    vi.mocked(openSetlist).mockResolvedValue(offlineSetlist)
    vi.mocked(openSong).mockImplementation(async id => id === song.id ? song : secondSong)
    await open()
    expect(saveOfflinePerformance).toHaveBeenCalledWith(expect.objectContaining({
      key, setlist: offlineSetlist, songs: { 7: song, 8: secondSong },
    }))
    expect(document.querySelector('.songbook-performance-offline a')?.getAttribute('href')).toBe(`/custom_apps/songbook/offline/index.html#${key}`)
    const loadedOnline = vi.mocked(openSong).mock.calls.length
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    window.dispatchEvent(new Event('offline'))
    await click('Nächstes Lied')
    expect(document.querySelector('.songbook-performance-sheet')?.textContent).toMatch(/Zweites\s+Lied/)
    expect(document.querySelector('.songbook-performance-offline')?.textContent).toContain('Gespeicherter Stand')
    expect(document.querySelector('.songbook-transpose')).toBeNull()
    expect(openSong).toHaveBeenCalledTimes(loadedOnline)
  })

  it('opens a saved offline performance without using the server', async () => {
    const entry: OfflinePerformance = {
      key: 'b'.repeat(64), setlist, songs: { [song.id]: song }, savedAt: 1, expiresAt: 0,
    }
    wrapper = mount(PerformanceView, { attachTo: document.body, props: { setlistId: setlist.id, offlinePerformance: entry } })
    await flushPromises()
    await click('Nächstes Lied')
    expect(document.querySelector('.songbook-performance-note')?.textContent).toContain('Zugabe')
    expect(document.querySelector('.songbook-sheet-chord')?.textContent).toContain('G')
    expect(openSetlist).not.toHaveBeenCalled()
    expect(openSong).not.toHaveBeenCalled()
    expect(document.querySelector('#songbook-performance-sync')).toBeNull()
  })

  it('edits the writable song in fullscreen and returns to the same setlist position', async () => {
    vi.mocked(openSong).mockResolvedValue({ ...song, canEdit: true })
    const updated = { ...song, canEdit: true, title: 'Neuer Titel', content: '{title: Neuer Titel}\n[C]Neuer Text', revision: 'b'.repeat(64) }
    vi.mocked(saveSong).mockResolvedValue(updated)
    await open(11)
    await click('Vollbild')
    const display = document.querySelector<HTMLElement>('#songbook-performance-display')!
    expect(getComputedStyle(display).display).toBe('none')
    expect(display.querySelector('.songbook-performance-edit')?.textContent?.trim()).toBe('Lied bearbeiten')
    await click('Anzeige')
    expect(getComputedStyle(display).display).not.toBe('none')
    await click('Lied bearbeiten')
    const textarea = document.querySelector('textarea')!
    expect(fullElement?.contains(textarea)).toBe(true)
    expect(document.activeElement).toBe(textarea)
    await new DOMWrapper(textarea).setValue(updated.content)
    await new DOMWrapper(textarea).trigger('keydown', { key: 'ArrowLeft' })
    await click('Speichern')
    expect(saveSong).toHaveBeenCalledWith(song.id, updated.content, song.revision)
    expect(saveSetlist).not.toHaveBeenCalled()
    await click('Zurück zum Auftritt')
    expect(fullElement?.querySelector('h1')?.textContent?.trim()).toBe('Neuer Titel')
    expect(fullElement?.querySelector('.songbook-performance-position')?.textContent?.trim()).toBe('Position 2 / 2')
    expect(fullElement?.querySelector('.songbook-performance-sheet')?.textContent).toMatch(/Neuer\s+Text/u)
    expect(document.activeElement).toBe(fullElement?.querySelector('.songbook-performance-display-toggle'))
  })
  it('keeps unsaved changes until the fullscreen draft guard confirms discarding them', async () => {
    vi.mocked(openSong).mockResolvedValue({ ...song, canEdit: true })
    wrapper = mount({ render: () => [h(DraftGuard), h(PerformanceView, { setlistId: 1 })] }, {
      attachTo: document.body,
    })
    await flushPromises()
    await click('Vollbild'); await click('Anzeige'); await click('Lied bearbeiten')
    const textarea = document.querySelector('textarea')!
    await new DOMWrapper(textarea).setValue('[D]Entwurf')
    await click('Zurück zum Auftritt')
    expect(fullElement?.querySelector('[role="alertdialog"]')).not.toBeNull()
    await click('Weiter bearbeiten')
    expect(textarea.value).toBe('[D]Entwurf')
    await new DOMWrapper(textarea).trigger('keydown', { key: 'Escape' })
    await click('Änderungen verwerfen')
    expect(fullElement?.querySelector('textarea')).toBeNull()
    expect(fullElement?.querySelector('.songbook-performance-sheet')?.textContent).toContain('Test')
    expect(saveSong).not.toHaveBeenCalled()
  })
  it('switches chord display in reading mode and remembers it across songs and reopening', async () => {
    localStorage.setItem('songbook.performance.chordDisplay', 'invalid')
    vi.mocked(openSong).mockResolvedValue({ ...song, content: '{key: G}\nÜber[G]all [D/F#]Musik [Em7]hier' })
    await open(); await click('Anzeige')
    const select = () => document.querySelector<HTMLSelectElement>('#songbook-performance-chord-display')!
    const change = async (value: string) => { select().value = value; select().dispatchEvent(new Event('change', { bubbles: true })); await flushPromises() }
    const chords = () => [...document.querySelectorAll('.songbook-performance-sheet .songbook-sheet-chord')].map(part => part.textContent?.trim()).filter(Boolean)
    const panel = document.querySelector('.songbook-performance-display')!
    expect([...panel.querySelectorAll('.songbook-performance-columns, .songbook-performance-chord-display, .songbook-transpose, .songbook-performance-capo')].map(element => element.className)).toEqual([
      'songbook-performance-columns', 'songbook-performance-chord-display', 'songbook-performance-capo',
    ])
    expect([...select().options].map(option => option.text)).toEqual(['Akkord Darstellung', 'Nashville Number System', 'Nur Text anzeigen'])
    expect(select().value).toBe('chords')
    expect(chords()).toEqual(['G', 'D/F#', 'Em7'])
    await change('nashville')
    expect(chords()).toEqual(['1', '5/7', '6m⁷'])
    await click('Nächstes Lied')
    expect(select().value).toBe('nashville')
    expect(chords()).toEqual(['1', '5/7', '6m⁷'])
    wrapper.unmount(); await open(); await click('Anzeige')
    expect(select().value).toBe('nashville')
    expect(chords()).toEqual(['1', '5/7', '6m⁷'])
    await click('Zwei Spalten'); await change('lyrics')
    expect(chords()).toEqual([])
    expect(document.querySelector('.songbook-sheet-two-columns .songbook-sheet-lyrics-only')?.textContent).toBe('Überall Musik hier')
    await click('Nächstes Lied')
    expect(chords()).toEqual([])
    expect(localStorage.getItem('songbook.performance.chordDisplay')).toBe('lyrics')
    await change('chords')
    expect(chords()).toEqual(['G', 'D/F#', 'Em7'])
    expect(localStorage.getItem('songbook.performance.chordDisplay')).toBe('chords')
    expect(saveSetlist).not.toHaveBeenCalled(); expect(saveSharedSetlist).not.toHaveBeenCalled()
  })
  it('switches columns in the display menu and retains the preference across songs and reopening', async () => {
    localStorage.setItem('songbook.performance.columns', 'invalid')
    await open(); await click('Anzeige')
    const selected = () => document.querySelector('.songbook-performance-columns [aria-pressed="true"]')?.getAttribute('aria-label')
    expect(selected()).toBe('Eine Spalte')
    expect(document.querySelector('.songbook-sheet-two-columns')).toBeNull()
    await click('Zwei Spalten')
    expect(selected()).toBe('Zwei Spalten')
    expect(document.querySelector('.songbook-sheet-two-columns')).not.toBeNull()
    expect(localStorage.getItem('songbook.performance.columns')).toBe('2')
    await click('Nächstes Lied')
    expect(document.querySelector('.songbook-sheet-two-columns')).not.toBeNull()
    wrapper.unmount(); await open(); await click('Anzeige')
    expect(selected()).toBe('Zwei Spalten')
    expect(document.querySelector('.songbook-sheet-two-columns')).not.toBeNull()
    await click('Eine Spalte')
    expect(document.querySelector('.songbook-sheet-two-columns')).toBeNull()
    expect(localStorage.getItem('songbook.performance.columns')).toBe('1')
    expect(saveSetlist).not.toHaveBeenCalled(); expect(saveSharedSetlist).not.toHaveBeenCalled()
  })
  it('saves a separate transposition per occurrence and reopens it after leaving the performance', async () => {
    enableEditing()
    await open()
    const toggle = document.querySelector<HTMLButtonElement>('.songbook-performance-display-toggle')!
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!
    expect(toggle.closest('header')).not.toBeNull()
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(getComputedStyle(panel).display).toBe('none')
    expect(document.querySelector('.songbook-performance-sheet .songbook-transpose')).toBeNull()
    await click('Anzeige')
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(getComputedStyle(panel).display).not.toBe('none')
    expect(panel.querySelector('.songbook-performance-capo .songbook-transpose-hint')?.textContent).toContain('Tonartangabe')
    expect(panel.querySelector('.songbook-performance-capo option[value="2"]')?.textContent?.trim()).toBe('2. Bund')
    expect(panel.querySelector('[aria-label="Schrift vergrößern"]')).not.toBeNull()
    expect(panel.querySelector('[aria-label="Einen Halbton höher"]')).not.toBeNull()
    await click('Schrift vergrößern'); await click('Einen Halbton höher')
    expect(saveSetlist).toHaveBeenCalledWith(1, 3, 'Freitag', [
      { id: 10, songId: 7, notes: 'Intro', transposition: { semitones: 1, accidentals: 'auto', notation: 'international' } },
      { id: 11, songId: 7, notes: 'Zugabe' },
    ])
    const chords = () => [...document.querySelectorAll('.songbook-performance-sheet .songbook-sheet-chord')].map(part => part.textContent?.trim()).filter(Boolean)
    expect(chords()).toEqual(['G#'])
    await click('Anzeige')
    expect(getComputedStyle(panel).display).toBe('none')
    expect(chords()).toEqual(['G#'])
    await click('Vollbild'); await click('Anzeige')
    expect(fullElement?.contains(panel)).toBe(true)
    expect(panel.querySelector('output[aria-label="Schriftgröße"]')?.textContent).toBe('26 px')
    expect(panel.querySelector('output[aria-label="Transposition"]')?.textContent).toBe('+1 HT')
    await click('Nächstes Lied'); expect(chords()).toEqual(['G'])
    await click('Vorheriges Lied'); expect(chords()).toEqual(['G#'])
    await click('Lied neu laden'); expect(chords()).toEqual(['G#'])
    expect(panel.querySelectorAll('.songbook-transpose')).toHaveLength(1)
    expect(panel.querySelector('output[aria-label="Aktive Transposition"]')).toBeNull()
    const options = panel.querySelector<HTMLDetailsElement>('details.songbook-transpose-options')!
    expect(options.open).toBe(false)
    expect(options.querySelectorAll('select')).toHaveLength(2)
    wrapper.unmount(); await open(); await click('Anzeige')
    expect(chords()).toEqual(['G#'])
    await click('Originaltonart')
    expect(chords()).toEqual(['G'])
    expect(document.querySelector('output[aria-label="Transposition"]')?.textContent).toBe('0 HT')
    expect(saveSetlist).toHaveBeenCalledTimes(2)
    expect(saveSharedSetlist).not.toHaveBeenCalled()
  })
  it('adjusts capo fingerings while keeping the concert key and remembers each occurrence separately', async () => {
    enableEditing()
    vi.mocked(openSong).mockResolvedValue({ ...song, content: '{key: D}\n{capo: 2}\n[D]Text [A/C#]Ende' })
    await open(); await click('Anzeige')
    const capo = () => new DOMWrapper(document.querySelector<HTMLSelectElement>('.songbook-performance-capo select')!)
    const capoLabel = (value: string) => [...capo().element.options].find(option => option.value === value)?.textContent?.trim()
    const key = () => new DOMWrapper(document.querySelector<HTMLSelectElement>('[aria-label="Zieltonart"]')!)
    const chords = () => [...document.querySelectorAll('.songbook-performance-sheet .songbook-sheet-chord')].map(part => part.textContent?.trim()).filter(Boolean)
    const details = () => document.querySelector('.songbook-performance-sheet .songbook-sheet-details')?.textContent?.trim()
    expect(capo().element.selectedOptions[0]?.textContent?.trim()).toBe('Liedvorgabe (2. Bund) · D')
    expect(capoLabel('0')).toBe('Ohne Capo · E')
    expect(capoLabel('4')).toBe('4. Bund · C')
    expect(chords()).toEqual(['D', 'A/C#'])
    expect(details()).toBe('Tonart: E · Grifftonart: D · Capo: 2. Bund')
    expect(key().element.value).toBe('4')

    await capo().setValue('4')
    expect(chords()).toEqual(['C', 'G/B'])
    expect(details()).toBe('Tonart: E · Grifftonart: C · Capo: 4. Bund')
    expect(key().element.value).toBe('4')

    await key().setValue('5')
    expect(capoLabel('0')).toBe('Ohne Capo · F')
    expect(capoLabel('4')).toBe('4. Bund · Db')
    expect(chords()).toEqual(['Db', 'Ab/C'])
    expect(details()).toBe('Tonart: F · Grifftonart: Db · Capo: 4. Bund')
    await new DOMWrapper(document.querySelector<HTMLSelectElement>('#songbook-performance-chord-display')!).setValue('nashville')
    expect(chords()).toEqual(['1', '5/7'])
    await new DOMWrapper(document.querySelector<HTMLSelectElement>('#songbook-performance-chord-display')!).setValue('chords')

    await click('Nächstes Lied')
    expect(capo().element.value).toBe('')
    expect(chords()).toEqual(['D', 'A/C#'])
    await capo().setValue('0')
    expect(chords()).toEqual(['E', 'B/D#'])
    expect(details()).toBe('Tonart: E · Ohne Capo')

    await click('Vorheriges Lied'); await click('Lied neu laden')
    expect(capo().element.value).toBe('4')
    expect(chords()).toEqual(['Db', 'Ab/C'])
    await click('Originaltonart')
    expect(chords()).toEqual(['C', 'G/B'])
    await capo().setValue('')
    expect(chords()).toEqual(['D', 'A/C#'])
    expect(saveSong).not.toHaveBeenCalled()
    expect(saveSetlist).toHaveBeenCalledTimes(2)
  })
  const mode = () => new DOMWrapper(document.querySelector<HTMLSelectElement>('#songbook-performance-sync')!)
  const position = () => document.querySelector('.songbook-performance-position')?.textContent?.trim()
  async function setMode(value: string): Promise<void> {
    await mode().setValue(value)
    await flushPromises()
  }

  it('keeps navigation independent by default and sends only explicit leader changes and release', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    enableEditing()
    await open(); await click('Anzeige')
    expect(mode().element.value).toBe('off')
    vi.mocked(refreshSetlist).mockResolvedValueOnce({ setlist: null, position: { itemId: 11, version: 1 } })
    await vi.advanceTimersByTimeAsync(1000)
    expect(position()).toBe('Position 1 / 2')
    await click('Nächstes Lied')
    expect(sendPosition).not.toHaveBeenCalled()
    await setMode('lead')
    expect(sendPosition).toHaveBeenLastCalledWith(1, 11, undefined)
    await click('Vorheriges Lied')
    expect(sendPosition).toHaveBeenLastCalledWith(1, 10, 1)
    await click('Lied neu laden')
    expect(sendPosition).toHaveBeenCalledTimes(2)
    document.querySelector('dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await flushPromises()
    expect(sendPosition).toHaveBeenLastCalledWith(1, 11, 2)
    await click('Liedliste umschalten'); await click('Position 1: Abendklang')
    expect(sendPosition).toHaveBeenLastCalledWith(1, 10, 3)
    await click('Anzeige'); await setMode('off')
    expect(sendPosition).toHaveBeenLastCalledWith(1, 0, 4)
    await click('Nächstes Lied')
    expect(sendPosition).toHaveBeenCalledTimes(5)
    expect(saveSetlist).not.toHaveBeenCalled()
    expect(saveSharedSetlist).not.toHaveBeenCalled()
  })

  it('follows a public read link by occurrence even when the song repeats, without echo or scroll resets', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const token = 'b'.repeat(64)
    vi.mocked(openSharedSetlist).mockResolvedValue(setlist)
    vi.mocked(openSharedSong).mockResolvedValue(song)
    wrapper = mount(PerformanceView, { attachTo: document.body, props: { setlistId: 1, publicToken: token } })
    await flushPromises(); await click('Anzeige')
    expect(mode().find('option[value="lead"]').exists()).toBe(false)
    await setMode('follow')
    vi.mocked(refreshSharedSetlist).mockResolvedValue({ setlist: null, position: { itemId: 11, version: 1 } })
    await vi.advanceTimersByTimeAsync(1000)
    expect(position()).toBe('Position 2 / 2')
    expect(document.querySelector('.songbook-performance-note')?.textContent).toBe('Zugabe')
    const sheet = document.querySelector<HTMLElement>('.songbook-performance-sheet')!
    sheet.scrollTop = 73
    await vi.advanceTimersByTimeAsync(1000)
    expect(sheet.scrollTop).toBe(73)
    expect(openSharedSong).toHaveBeenCalledTimes(2)
    await click('Vorheriges Lied')
    vi.mocked(refreshSharedSetlist).mockResolvedValue({ setlist: null, position: { itemId: 11, version: 2 } })
    await vi.advanceTimersByTimeAsync(1000)
    expect(position()).toBe('Position 1 / 2')
    await click('Zurück zur Leitung · Position 2')
    expect(position()).toBe('Position 2 / 2')
    await setMode('off')
    vi.mocked(refreshSharedSetlist).mockResolvedValue({ setlist: null, position: { itemId: 10, version: 3 } })
    await vi.advanceTimersByTimeAsync(1000)
    expect(position()).toBe('Position 2 / 2')
    expect(sendPosition).not.toHaveBeenCalled()
    expect(sendSharedPosition).not.toHaveBeenCalled()
    expect(openSong).not.toHaveBeenCalled()
  })

  it('follows a newly added song in the same response and safely handles end of leadership', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const extra = { ...song, id: 8, title: 'Neues Lied' }
    vi.mocked(openSong).mockImplementation(async id => id === 8 ? extra : song)
    await open(); await click('Anzeige'); await setMode('follow')
    vi.mocked(refreshSetlist).mockResolvedValueOnce({
      setlist: { ...setlist, revision: 4, items: [...setlist.items, { id: 12, songId: 8, notes: '', position: 2, song: extra }] },
      position: { itemId: 12, version: 2 },
    })
    await vi.advanceTimersByTimeAsync(1000)
    expect(position()).toBe('Position 3 / 3')
    expect(document.querySelector('h1')?.textContent).toBe('Neues Lied')
    vi.mocked(refreshSetlist).mockResolvedValueOnce({ setlist: null, position: { itemId: null, version: 3 } })
    await vi.advanceTimersByTimeAsync(1000)
    expect(position()).toBe('Position 3 / 3')
    expect(document.body.textContent).toContain('Warte auf die Leitung')
    expect(sendPosition).not.toHaveBeenCalled()
  })

  it('serializes rapid guest leader changes and releases the last version on exit', async () => {
    const token = 'c'.repeat(64)
    const items = [...setlist.items, { ...setlist.items[0]!, id: 12, position: 2 }]
    vi.mocked(openSharedSetlist).mockResolvedValue({ ...setlist, items, canEdit: true })
    vi.mocked(openSharedSong).mockResolvedValue(song)
    let finish!: (version: number) => void
    vi.mocked(sendSharedPosition).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    wrapper = mount(PerformanceView, { attachTo: document.body, props: { setlistId: 1, publicToken: token } })
    await flushPromises(); await click('Anzeige'); await setMode('lead')
    await click('Nächstes Lied'); await click('Nächstes Lied')
    expect(sendSharedPosition).toHaveBeenCalledTimes(1)
    finish(7); await flushPromises()
    expect(sendSharedPosition).toHaveBeenLastCalledWith(token, 12, 7)
    wrapper.unmount()
    expect(sendSharedPosition).toHaveBeenLastCalledWith(token, 0, 8)
    expect(sendPosition).not.toHaveBeenCalled()
  })

  it('renews a live position and stops sending when another device takes over', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    enableEditing()
    await open(); await click('Anzeige'); await setMode('lead')
    vi.mocked(refreshSetlist).mockResolvedValue({ setlist: null, position: { itemId: 10, version: 1 } })
    await vi.advanceTimersByTimeAsync(30000)
    expect(sendPosition).toHaveBeenLastCalledWith(1, 10, 1)
    vi.mocked(refreshSetlist).mockResolvedValueOnce({ setlist: null, position: { itemId: 11, version: 3 } })
    await vi.advanceTimersByTimeAsync(1000)
    expect(mode().element.value).toBe('off')
    expect(document.body.textContent).toContain('Ein anderes Gerät hat die Leitung übernommen')
    await click('Nächstes Lied')
    expect(sendPosition).toHaveBeenCalledTimes(2)
  })

  it('updates a viewer with a saved transposition while keeping the local capo', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const token = 'a'.repeat(64)
    vi.mocked(openSharedSetlist).mockResolvedValue(setlist)
    vi.mocked(openSharedSong).mockResolvedValue({ ...song, content: '{key: G}\n[G]Text' })
    vi.mocked(refreshSharedSetlist).mockResolvedValueOnce({ setlist: {
      ...setlist, revision: 4, items: [
        { ...setlist.items[0]!, transposition: { semitones: 2, accidentals: 'auto', notation: 'international' } },
        setlist.items[1]!,
      ],
    } })
    wrapper = mount(PerformanceView, { attachTo: document.body, props: { setlistId: 1, publicToken: token } })
    await flushPromises(); await click('Anzeige')
    const capo = new DOMWrapper(document.querySelector<HTMLSelectElement>('.songbook-performance-capo select')!)
    const details = () => document.querySelector('.songbook-sheet-details')?.textContent?.trim()
    expect(document.querySelector('.songbook-transpose')).toBeNull()
    await capo.setValue('2')
    expect(details()).toBe('Tonart: G · Grifftonart: F · Capo: 2. Bund')
    await vi.advanceTimersByTimeAsync(1000)
    expect(refreshSharedSetlist).toHaveBeenCalledWith(token, 3, expect.any(AbortSignal))
    expect(details()).toBe('Tonart: A · Grifftonart: G · Capo: 2. Bund')
    expect(capo.element.value).toBe('2')
    expect(openSharedSong).toHaveBeenCalledTimes(1)
    expect(saveSharedSetlist).not.toHaveBeenCalled()
  })
  it('receives new songs and keys in the open menu without moving or reloading the sheet', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const extra = { ...song, id: 8, title: 'Neues Lied' }
    vi.mocked(refreshSetlist).mockResolvedValueOnce({ setlist: { ...setlist, revision: 4, items: [
      setlist.items[0]!, { ...setlist.items[1]!, transposition: { semitones: 2, accidentals: 'auto', notation: 'international' } },
      { id: 12, position: 2, songId: 8, song: extra, notes: '' },
    ] } })
    await open(11); await click('Liedliste umschalten')
    const sheet = document.querySelector<HTMLElement>('.songbook-performance-sheet')!
    sheet.scrollTop = 90
    await vi.advanceTimersByTimeAsync(1000)
    expect(document.querySelector('.songbook-performance-toast')?.textContent).toContain('„Neues Lied“ wurde zur Setliste hinzugefügt.')
    expect(document.querySelector('[aria-current="true"] small')?.textContent).toBe('A · Zugabe')
    expect(document.querySelector('.songbook-performance-up-next')?.textContent).toContain('Neues Lied')
    expect(document.querySelector('.songbook-performance-position')?.textContent).toContain('Position 2 / 3')
    expect(document.querySelector('.songbook-sheet-chord')?.textContent?.trim()).toBe('A')
    expect(sheet.scrollTop).toBe(90)
    expect(openSong).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('updated')?.at(-1)?.[0]).toMatchObject({ revision: 4 })
  })
  it('briefly announces new occurrences to guests with the menu closed, ignoring reorders and removals', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
    vi.mocked(openSharedSetlist).mockResolvedValue(setlist)
    vi.mocked(openSharedSong).mockResolvedValue(song)
    wrapper = mount(PerformanceView, { attachTo: document.body, props: { setlistId: 1, publicToken: 'b'.repeat(64) } })
    await flushPromises()
    const toast = () => document.querySelector('.songbook-performance-toast')?.textContent?.trim()
    expect(toast()).toBe('')
    const reordered = { ...setlist, revision: 4, items: [{ ...setlist.items[1], position: 0 }, { ...setlist.items[0], position: 1 }] }
    const added = { ...reordered, revision: 5, items: [...reordered.items, { ...setlist.items[0], id: 12, position: 2 }] }
    vi.mocked(refreshSharedSetlist)
      .mockResolvedValueOnce({ setlist: reordered })
      .mockResolvedValueOnce({ setlist: added })
      .mockResolvedValueOnce({ setlist: { ...reordered, revision: 6 } })
    await vi.advanceTimersByTimeAsync(1000)
    expect(toast()).toBe('')
    await vi.advanceTimersByTimeAsync(1000)
    expect(toast()).toBe('„Abendklang“ wurde zur Setliste hinzugefügt.')
    expect(document.querySelector('nav')).toBeNull()
    expect(position()).toBe('Position 2 / 3')
    await vi.advanceTimersByTimeAsync(3999)
    expect(toast()).toContain('Abendklang')
    await vi.advanceTimersByTimeAsync(1)
    expect(toast()).toBe('')
    expect(openSharedSong).toHaveBeenCalledTimes(1)
  })
  it('retries a transposition on the new revision when another person has added a song', async () => {
    const initial = { ...setlist, canEdit: true }
    const latest = { ...initial, revision: 4, items: [...initial.items, { ...initial.items[0]!, id: 12, position: 2 }] }
    const transposition = { semitones: 1, accidentals: 'auto', notation: 'international' } as const
    vi.mocked(openSetlist).mockResolvedValueOnce(initial).mockResolvedValueOnce(latest)
    vi.mocked(saveSetlist).mockRejectedValueOnce(new LibraryApiError(409)).mockResolvedValueOnce({
      ...latest, revision: 5, items: latest.items.map(item => item.id === 11 ? { ...item, transposition } : item),
    })
    await open(11); await click('Anzeige'); await click('Einen Halbton höher')
    expect(saveSetlist).toHaveBeenCalledTimes(2)
    expect(saveSetlist).toHaveBeenLastCalledWith(1, 4, 'Freitag', [
      { id: 10, songId: 7, notes: 'Intro' }, { id: 11, songId: 7, notes: 'Zugabe', transposition }, { id: 12, songId: 7, notes: 'Intro' },
    ])
    expect(document.body.textContent).toContain('Position 2 / 3')
    expect(document.querySelector('.songbook-sheet-chord')?.textContent?.trim()).toBe('G#')
    expect(document.querySelector('.songbook-performance-toast')?.textContent).toContain('„Abendklang“ wurde zur Setliste hinzugefügt.')
  })
  it('does not overwrite a simultaneous key change and continues receiving updates after the conflict', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const initial = { ...setlist, canEdit: true }
    const latest: Setlist = { ...initial, revision: 4, items: [
      { ...initial.items[0]!, transposition: { semitones: 2, accidentals: 'auto', notation: 'international' } }, initial.items[1]!,
    ] }
    vi.mocked(openSetlist).mockResolvedValueOnce(initial).mockResolvedValueOnce(latest)
    vi.mocked(saveSetlist).mockRejectedValueOnce(new LibraryApiError(409))
    vi.mocked(refreshSetlist).mockResolvedValueOnce({ setlist: latest })
    await open(); await click('Anzeige'); await click('Einen Halbton höher')
    expect(saveSetlist).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).toContain('inzwischen geändert')
    await vi.advanceTimersByTimeAsync(1000)
    expect(document.querySelector('.songbook-sheet-chord')?.textContent?.trim()).toBe('A')
    expect(document.querySelector<HTMLButtonElement>('[aria-label="Einen Halbton höher"]')?.disabled).toBe(false)
  })
  it('reloads after conflicts while retaining the active occurrence, and falls back when removed', async () => {
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, canEdit: true })
    vi.mocked(saveSetlist).mockRejectedValue(new LibraryApiError(409))
    await open(11); await click('Liedliste umschalten'); await click('Liedlistenoptionen'); await click('Reihenfolge ändern'); await dragSetlist(document, 2, 1)
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, canEdit: true, revision: 4, items: [setlist.items[1]!, setlist.items[0]!] })
    await click('Aktuellen Stand laden')
    expect(document.body.textContent).toContain('Position 1 / 2')
    expect(document.querySelector('.songbook-performance-note')?.textContent).toBe('Zugabe')
    expect(wrapper.emitted('updated')?.at(-1)?.[0]).toMatchObject({ revision: 4 })
    await click('Liedlistenoptionen'); await click('Reihenfolge ändern'); await dragSetlist(document, 1, 2)
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, canEdit: true, revision: 5, items: [setlist.items[0]!] })
    await click('Aktuellen Stand laden')
    expect(document.querySelector('.songbook-performance-note')?.textContent).toBe('Intro')
  })
  it.each(['mouse', 'touch'])('persists a %s drop with stable IDs and keeps the displayed song and notes', async pointerType => {
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, canEdit: true })
    await open(11); await click('Liedliste umschalten'); await click('Liedlistenoptionen'); await click('Reihenfolge ändern')
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(document.querySelectorAll('.songbook-drag')).toHaveLength(2)
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Liedlistenoptionen')
    expect([...document.querySelectorAll('.songbook-performance-menu-actions button')].map(button => button.textContent?.trim())).toEqual(['Lied hinzufügen'])
    expect(document.body.textContent).not.toContain('Setliste aktualisieren')
    expect(document.querySelector('[aria-label*="nach oben"], [aria-label*="nach unten"]')).toBeNull()
    vi.mocked(saveSetlist).mockResolvedValue({ ...setlist, canEdit: true, revision: 4, items: [setlist.items[1]!, setlist.items[0]!] })
    await dragSetlist(document, 2, 1, pointerType)
    expect(saveSetlist).toHaveBeenCalledWith(1, 3, 'Freitag', [{ id: 11, songId: 7, notes: 'Zugabe' }, { id: 10, songId: 7, notes: 'Intro' }])
    expect(document.body.textContent).toContain('Position 1 / 2')
    expect(document.querySelector('.songbook-performance-note')?.textContent).toBe('Zugabe')
    expect(openSong).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).toContain('Reihenfolge gespeichert.')
    await click('Liedlistenoptionen'); await click('Reihenfolge fertig')
    expect(document.querySelector('.songbook-drag')).toBeNull()
  })
  it('does not save outside drops, cancelled gestures or clicks on the drag handle', async () => {
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, canEdit: true })
    await open(); await click('Liedliste umschalten'); await click('Liedlistenoptionen'); await click('Reihenfolge ändern')
    await dragSetlist(document, 1, null)
    await dragSetlist(document, 1, 2, 'touch', 'pointercancel')
    await dragSetlist(document, 1, 1)
    await click('Position 1 ziehen')
    expect(saveSetlist).not.toHaveBeenCalled()
    expect(document.querySelector('.songbook-dragging, .songbook-drop-target')).toBeNull()
    expect(document.querySelector('[aria-current="true"]')?.getAttribute('aria-label')).toBe('Position 1: Abendklang')
  })
  it('adds library songs for guest editors and saves through the public grant', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const token = 'a'.repeat(64)
    const newSong = { ...song, id: 8, title: 'Neuer Morgen' }
    vi.mocked(openSharedSetlist).mockResolvedValue({ ...setlist, canEdit: true })
    vi.mocked(openSharedSong).mockResolvedValue({ ...song, canEdit: true })
    vi.mocked(listSharedSongs).mockResolvedValue({ songs: [song, newSong], warnings: [] })
    vi.mocked(saveSharedSetlist).mockResolvedValue({ ...setlist, canEdit: true, revision: 4, items: [...setlist.items, { id: 12, songId: 8, position: 2, notes: '', song: newSong }] })
    wrapper = mount(PerformanceView, { attachTo: document.body, props: { setlistId: 1, publicToken: token } }); await flushPromises()
    expect(document.querySelector('.songbook-performance-edit')).toBeNull()
    await click('Liedliste umschalten'); await click('Lied hinzufügen')
    expect(document.activeElement).toBe(document.querySelector('.songbook-song-picker'))
    expect(document.activeElement).not.toBe(document.querySelector('input[type="search"]'))
    const choice = (title: string) => document.querySelector(`[aria-label="${title} hinzufügen"]`)!
    expect(choice(song.title).querySelector('[aria-label="Bereits in der Setliste"]')).not.toBeNull()
    expect(choice(newSong.title).querySelector('[aria-label="Bereits in der Setliste"]')).toBeNull()
    expect(document.querySelector('.songbook-performance-toast')?.textContent?.trim()).toBe('')
    await click('Neuer Morgen hinzufügen')
    expect(listSharedSongs).toHaveBeenCalledWith(token, expect.any(AbortSignal))
    expect(listSongs).not.toHaveBeenCalled(); expect(saveSetlist).not.toHaveBeenCalled()
    expect(saveSharedSetlist).toHaveBeenCalledWith(token, 3, 'Freitag', [{ id: 10, songId: 7, notes: 'Intro' }, { id: 11, songId: 7, notes: 'Zugabe' }, { songId: 8, notes: '' }])
    expect(document.body.textContent).toContain('Position 1 / 3')
    expect(document.body.textContent).toContain('hinzugefügt und gespeichert')
    expect(choice(newSong.title).querySelector('[aria-label="Bereits in der Setliste"]')).not.toBeNull()
    expect(document.querySelector('.songbook-performance-toast')?.textContent?.trim()).toBe('„Neuer Morgen“ hinzugefügt und gespeichert.')
    expect(document.querySelector('.songbook-performance-menu-feedback')).toBeNull()
    await vi.advanceTimersByTimeAsync(4000)
    expect(document.querySelector('.songbook-performance-toast')?.textContent?.trim()).toBe('')
    await click('Liedliste anzeigen')
    expect(document.querySelector('[aria-label="Position 3: Neuer Morgen"]')).not.toBeNull()
  })
  it('does not mark a song as included or announce success when adding fails', async () => {
    const newSong = { ...song, id: 8, title: 'Neuer Morgen' }
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, canEdit: true })
    vi.mocked(listSongs).mockResolvedValue({ songs: [newSong], warnings: [] })
    vi.mocked(saveSetlist).mockRejectedValue(new LibraryApiError(409))
    await open(); await click('Liedliste umschalten'); await click('Lied hinzufügen'); await click('Neuer Morgen hinzufügen')
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('inzwischen geändert')
    expect(document.querySelector('.songbook-picker-included')).toBeNull()
    expect(document.querySelector('.songbook-performance-toast')?.textContent?.trim()).toBe('')
  })
  it('requires a refresh after a conflict without replacing the current order', async () => {
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, canEdit: true })
    vi.mocked(saveSetlist).mockRejectedValue(new LibraryApiError(409))
    await open(); await click('Liedliste umschalten'); await click('Liedlistenoptionen'); await click('Reihenfolge ändern'); await dragSetlist(document, 1, 2)
    expect(document.body.textContent).toContain('inzwischen geändert')
    expect(document.querySelector('.songbook-performance-note')?.textContent).toBe('Intro')
    expect(document.querySelector<HTMLButtonElement>('[aria-label="Position 1 ziehen"]')?.disabled).toBe(true)
    expect(document.querySelector('.songbook-performance-menu-content [role="alert"] button')?.textContent?.trim()).toBe('Aktuellen Stand laden')
    await click('Aktuellen Stand laden')
    expect(document.querySelector('[role="alert"]')).toBeNull()
    await click('Liedlistenoptionen')
    expect([...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Reihenfolge ändern')?.disabled).toBe(false)
  })
  it('blocks duplicate writes, additions and closing until a pending save completes', async () => {
    let resolve!: (value: Setlist) => void
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, canEdit: true })
    vi.mocked(saveSetlist).mockImplementationOnce(() => new Promise(done => { resolve = done }))
    await open(); await click('Liedliste umschalten'); await click('Liedlistenoptionen'); await click('Reihenfolge ändern'); await dragSetlist(document, 1, 2)
    await dragSetlist(document, 1, 2); await click('Lied hinzufügen'); await click('Auftritt beenden')
    expect(saveSetlist).toHaveBeenCalledTimes(1); expect(openSetlist).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('close')).toBeUndefined()
    resolve({ ...setlist, canEdit: true, revision: 4 }); await flushPromises()
    await click('Auftritt beenden'); expect(wrapper.emitted('close')).toHaveLength(1)
  })
  it('keeps edit and add controls out of read links and respects the 200 item limit', async () => {
    await open(); await click('Liedliste umschalten')
    expect(document.body.textContent).not.toContain('Lied hinzufügen')
    expect(document.body.textContent).not.toContain('Reihenfolge ändern')
    expect(document.querySelector('[aria-label="Liedlistenoptionen"]')).toBeNull()
    wrapper.unmount()
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, canEdit: true, items: Array.from({ length: 200 }, (_, i) => ({ ...setlist.items[0]!, id: i + 1, position: i })) })
    await open(); await click('Liedliste umschalten')
    expect([...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Lied hinzufügen')?.disabled).toBe(true)
    expect(listSongs).not.toHaveBeenCalled()
  })
  it('opens the left song list, distinguishes repeated positions and marks the current song', async () => {
    await open()
    expect(document.querySelector('nav')).toBeNull()
    expect(document.querySelector('.songbook-performance-footer')).toBeNull()
    await click('Liedliste umschalten')
    const nav = document.querySelector('nav')!
    expect(nav.textContent).toContain('Intro'); expect(nav.textContent).toContain('Zugabe')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Position 1: Abendklang')
    await click('Position 2: Abendklang')
    expect(document.querySelector('.songbook-performance-note')!.textContent).toBe('Zugabe')
    expect(nav.querySelector('[aria-current="true"]')?.getAttribute('aria-label')).toBe('Position 2: Abendklang')
    expect(document.querySelector('[aria-label="Nächstes Lied"]')?.hasAttribute('disabled')).toBe(true)
    expect(document.querySelector('[aria-label="Vorheriges Lied"]')!.textContent?.trim()).toBe('')
    await click('Liedliste schließen')
    expect(document.querySelector('nav')).toBeNull()
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Liedliste umschalten')
  })
  it('closes the mobile drawer after selection and restores access to the song sheet', async () => {
    compactLayout = true
    await open(); await click('Liedliste umschalten')
    expect(document.querySelector('.songbook-performance-reader')!.hasAttribute('inert')).toBe(true)
    expect(document.querySelector('.songbook-performance-menu-backdrop')).not.toBeNull()
    await click('Position 2: Abendklang')
    expect(document.querySelector('nav')).toBeNull()
    expect(document.querySelector('.songbook-performance-reader')!.hasAttribute('inert')).toBe(false)
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Liedliste umschalten')
    expect(document.body.textContent).toContain('Position 2 / 2')
  })
  it('uses the anonymous link grant for the setlist and each fresh song load', async () => {
    const token = 'a'.repeat(64)
    vi.mocked(openSharedSetlist).mockResolvedValue(setlist)
    vi.mocked(openSharedSong).mockResolvedValue(song)
    wrapper = mount(PerformanceView, { attachTo: document.body, props: { setlistId: 1, startItemId: 11, publicToken: token } }); await flushPromises()
    expect(openSharedSetlist).toHaveBeenCalledWith(token, expect.any(AbortSignal))
    expect(openSharedSong).toHaveBeenCalledWith(token, 7, expect.any(AbortSignal))
    expect(openSetlist).not.toHaveBeenCalled(); expect(openSong).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Position 2 / 2')
    vi.mocked(openSharedSong).mockRejectedValue(new LibraryApiError(404))
    await click('Vorheriges Lied')
    expect(document.querySelector('.songbook-sheet')).toBeNull()
    expect(document.body.textContent).toContain('nicht mehr verfügbar')
  })
  it('loads the saved setlist and selected occurrence for a reader without editing controls', async () => {
    await open(11)
    expect(openSetlist).toHaveBeenCalledWith(1, expect.any(AbortSignal))
    expect(document.querySelector('dialog')!.open).toBe(true)
    expect(document.body.textContent).toContain('Position 2 / 2')
    expect(document.querySelector('.songbook-performance-note')!.textContent).toBe('Zugabe')
    expect(document.querySelector('.songbook-performance-edit')).toBeNull()
    expect(document.querySelector('textarea')).toBeNull()
    expect(document.body.textContent).not.toContain('Speichern')
    await click('Auftritt beenden'); expect(wrapper.emitted('close')).toHaveLength(1)
  })
  it('navigates repeated songs using fresh content and keeps notes tied to positions', async () => {
    await open()
    vi.mocked(openSong).mockResolvedValue({ ...song, content: '[D]Aktuell' })
    await click('Nächstes Lied')
    expect(openSong).toHaveBeenCalledTimes(2)
    expect(document.querySelector('.songbook-sheet')!.textContent).toContain('Aktuell')
    expect(document.querySelector('.songbook-performance-note')!.textContent).toBe('Zugabe')
    await click('Vorheriges Lied')
    expect(document.querySelector('.songbook-performance-note')!.textContent).toBe('Intro')
  })
  it('swipes left and right on the sheet without wrapping at either end of the setlist', async () => {
    await open()
    const sheet = document.querySelector<HTMLElement>('.songbook-performance-sheet')!
    await swipe(sheet, 100)
    expect(position()).toBe('Position 1 / 2')
    sheet.scrollTop = 90
    await swipe(sheet.querySelector('.songbook-sheet-lyric')!, -100, 15)
    expect(position()).toBe('Position 2 / 2')
    expect(sheet.scrollTop).toBe(0)
    expect(sheet.textContent).toContain('Zugabe')
    await swipe(sheet, -100)
    expect(position()).toBe('Position 2 / 2')
    await swipe(sheet, 100)
    expect(position()).toBe('Position 1 / 2')
    expect(openSong).toHaveBeenCalledTimes(3)
  })
  it('leaves scrolling, short movements, cancelled touches and multi-touch gestures alone', async () => {
    await open()
    const sheet = document.querySelector('.songbook-performance-sheet')!
    await swipe(sheet, -25)
    await swipe(sheet, -80, 120)
    await swipe(sheet, -100, 80)
    touch(sheet, 'touchstart', 160)
    sheet.dispatchEvent(new Event('scroll'))
    touch(sheet, 'touchend', 40)
    touch(sheet, 'touchstart', 160)
    sheet.dispatchEvent(new Event('touchcancel'))
    touch(sheet, 'touchend', 40)
    touch(sheet, 'touchstart', 160)
    touch(sheet, 'touchstart', 160, 100, 2)
    touch(sheet, 'touchend', 40)
    const line = sheet.querySelector('.songbook-sheet-line')!
    Object.defineProperties(line, { scrollWidth: { value: 500 }, clientWidth: { value: 300 } })
    await swipe(line.querySelector('.songbook-sheet-lyric')!, -100)
    expect(position()).toBe('Position 1 / 2')
    expect(openSong).toHaveBeenCalledTimes(1)
  })
  it('ignores a swipe if the current position changed while the finger was down', async () => {
    await open()
    const sheet = document.querySelector('.songbook-performance-sheet')!
    touch(sheet, 'touchstart', 80)
    await click('Nächstes Lied')
    touch(sheet, 'touchend', 200)
    await flushPromises()
    expect(position()).toBe('Position 2 / 2')
  })
  it('shares a leader swipe on the sheet but ignores swipes in the song list', async () => {
    enableEditing()
    await open(); await click('Anzeige'); await setMode('lead')
    await click('Liedliste umschalten')
    await swipe(document.querySelector('.songbook-performance-menu-song')!, -120)
    expect(position()).toBe('Position 1 / 2')
    await click('Liedliste schließen')
    await swipe(document.querySelector('.songbook-performance-sheet')!, -120)
    expect(sendPosition).toHaveBeenCalledTimes(2)
    expect(sendPosition).toHaveBeenLastCalledWith(1, 11, 1)
  })
  it('shows the current and upcoming song titles in the header as the position changes', async () => {
    const secondSong = { ...song, id: 8, title: 'Neuer Morgen' }
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, items: [
      setlist.items[0]!, { ...setlist.items[1]!, songId: secondSong.id, song: secondSong },
    ] })
    await open()
    const header = document.querySelector('.songbook-performance-header')!
    const currentTitle = () => header.querySelector('h1')?.textContent?.trim()
    const nextTitle = () => header.querySelector('.songbook-performance-up-next')?.textContent?.trim()
    expect(currentTitle()).toBe('Abendklang')
    expect(nextTitle()).toBe('Als Nächstes: Neuer Morgen')
    expect(openSong).toHaveBeenCalledTimes(1)

    vi.mocked(openSong).mockResolvedValueOnce(secondSong)
    await click('Nächstes Lied')
    expect(currentTitle()).toBe('Neuer Morgen')
    expect(nextTitle()).toBe('Letztes Lied der Setliste')

    await click('Vorheriges Lied')
    expect(currentTitle()).toBe('Abendklang')
    expect(nextTitle()).toBe('Als Nächstes: Neuer Morgen')
  })
  it('rejects late song responses after navigation', async () => {
    let resolve!: (value: typeof song) => void
    vi.mocked(openSong).mockImplementationOnce(() => new Promise(done => { resolve = done }))
    await open(); await click('Nächstes Lied')
    resolve({ ...song, content: '[C]Veraltet' }); await flushPromises()
    expect(document.querySelector('.songbook-sheet')!.textContent).not.toContain('Veraltet')
  })
  it('clears old lyrics after access loss and allows retry and skipping', async () => {
    await open()
    vi.mocked(openSong).mockRejectedValueOnce(new LibraryApiError(404))
    await click('Nächstes Lied')
    expect(document.querySelector('.songbook-sheet')).toBeNull()
    expect(document.body.textContent).toContain('nicht mehr verfügbar')
    expect(document.body.textContent).toContain('Position 2 / 2')
    await click('Lied neu laden')
    expect(document.querySelector('.songbook-sheet')).not.toBeNull()
  })
  it('does not fetch songs when the saved setlist is inaccessible', async () => {
    vi.mocked(openSetlist).mockRejectedValue(new LibraryApiError(403))
    await open()
    expect(openSong).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Setliste kann nicht geöffnet werden')
  })
  it('bounds and persists only the font preference and ignores corrupt storage', async () => {
    localStorage.setItem('songbook.performance.fontSize', '900')
    await open(); await click('Anzeige'); expect(document.querySelector('output')!.textContent).toBe('24 px')
    for (let i = 0; i < 12; i++) await click('Schrift vergrößern')
    expect(document.querySelector('output')!.textContent).toBe('40 px')
    expect(localStorage.getItem('songbook.performance.fontSize')).toBe('40')
    expect(localStorage.length).toBe(1)
    for (let i = 0; i < 16; i++) await click('Schrift verkleinern')
    expect(document.querySelector('output')!.textContent).toBe('16 px')
    wrapper.unmount(); await open(); await click('Anzeige')
    expect(document.querySelector('output')!.textContent).toBe('16 px')
  })
  it('keeps reading and display controls usable when preference storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError') })
    await open(); await click('Anzeige')
    expect(document.querySelector('output')!.textContent).toBe('24 px')
    await click('Schrift vergrößern')
    expect(document.querySelector('output')!.textContent).toBe('26 px')
    await click('Zwei Spalten')
    expect(document.querySelector('.songbook-sheet-two-columns')).not.toBeNull()
    await click('Eine Spalte')
    expect(document.querySelector('.songbook-sheet-two-columns')).toBeNull()
    const chordDisplay = document.querySelector<HTMLSelectElement>('#songbook-performance-chord-display')!
    expect(chordDisplay.value).toBe('chords')
    chordDisplay.value = 'lyrics'; chordDisplay.dispatchEvent(new Event('change', { bubbles: true })); await flushPromises()
    expect(document.querySelector('.songbook-sheet-chord')).toBeNull()
    expect(document.querySelector('.songbook-sheet-lyrics-only')?.textContent).toBe('Test')
    expect(document.querySelector('.songbook-sheet')).not.toBeNull()
  })
  it('retries a failed setlist request and handles a now empty list', async () => {
    vi.mocked(openSetlist).mockRejectedValueOnce(new Error('Offline'))
    await open()
    expect(document.querySelector('.songbook-sheet')).toBeNull()
    vi.mocked(openSetlist).mockResolvedValueOnce({ ...setlist, items: [] })
    await click('Setliste erneut laden')
    expect(document.body.textContent).toContain('noch keine Lieder')
    expect(document.querySelector<HTMLButtonElement>('[aria-label="Nächstes Lied"]')!.disabled).toBe(true)
    expect(openSong).not.toHaveBeenCalled()
  })
  it('recovers from a connection failure without showing the preceding song', async () => {
    await open()
    vi.mocked(openSong).mockRejectedValueOnce(new Error('Network unavailable'))
    await click('Nächstes Lied')
    expect(document.querySelector('.songbook-sheet')).toBeNull()
    expect(document.body.textContent).toContain('Prüfe deine Verbindung')
    await click('Lied neu laden')
    expect(document.querySelector('.songbook-sheet')).not.toBeNull()
    expect(document.querySelector('.songbook-error')).toBeNull()
  })
  it('aborts an unfinished setlist load when the reading view closes', async () => {
    let finish!: (value: Setlist) => void
    vi.mocked(openSetlist).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    await open()
    const signal = vi.mocked(openSetlist).mock.calls[0]![1]!
    await click('Auftritt beenden')
    expect(signal.aborted).toBe(true)
    wrapper.unmount(); finish(setlist); await flushPromises()
    expect(openSong).not.toHaveBeenCalled()
    expect(document.querySelector('dialog')).toBeNull()
  })
  it('enters and exits native fullscreen and keeps the reader usable on rejection', async () => {
    await open(); await click('Vollbild')
    expect(requestFull).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).toContain('Vollbild verlassen')
    await click('Vollbild verlassen'); expect(exitFull).toHaveBeenCalledTimes(1)
    requestFull.mockRejectedValueOnce(new Error('Not permitted'))
    await click('Vollbild')
    expect(document.body.textContent).toContain('große Leseansicht bleibt geöffnet')
    await click('Auftritt beenden'); expect(wrapper.emitted('close')).toHaveLength(1)
  })
  it('keeps navigation usable when browser fullscreen is unavailable', async () => {
    fullscreenAvailable = false
    await open()
    expect([...document.querySelectorAll('button')].some(button => button.textContent?.trim() === 'Vollbild')).toBe(false)
    expect(document.body.textContent).toContain('Browser-Vollbild ist hier nicht verfügbar')
    await click('Nächstes Lied')
    expect(document.body.textContent).toContain('Position 2 / 2')
    expect(requestFull).not.toHaveBeenCalled()
  })
  it('keeps arrow shortcuts out of the song menu and uses Escape to close the menu before the reader', async () => {
    vi.mocked(openSetlist).mockResolvedValue({ ...setlist, canEdit: true })
    await open()
    const dialog = document.querySelector('dialog')!
    await click('Anzeige')
    const fontButton = document.querySelector<HTMLButtonElement>('[aria-label="Schrift vergrößern"]')!
    fontButton.focus()
    fontButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await flushPromises()
    expect(document.body.textContent).toContain('Position 1 / 2')
    fontButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await flushPromises()
    expect(document.querySelector('.songbook-performance-display-toggle')?.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(document.querySelector('.songbook-performance-display-toggle'))
    expect(wrapper.emitted('close')).toBeUndefined()
    await click('Liedliste umschalten'); await click('Anzeige')
    expect(document.querySelector('nav')).toBeNull()
    expect(document.activeElement).toBe(document.querySelector('.songbook-performance-display-toggle'))
    dialog.dispatchEvent(new Event('cancel', { cancelable: true })); await flushPromises()
    expect(document.querySelector('.songbook-performance-display-toggle')?.getAttribute('aria-expanded')).toBe('false')
    expect(wrapper.emitted('close')).toBeUndefined()
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await flushPromises()
    expect(document.body.textContent).toContain('Position 2 / 2')
    await click('Liedliste umschalten')
    document.querySelector('nav button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); await flushPromises()
    expect(document.body.textContent).toContain('Position 2 / 2')
    expect(document.querySelector('[role="menu"]')).toBeNull()
    const optionsToggle = document.querySelector<HTMLButtonElement>('[aria-label="Liedlistenoptionen"]')!
    optionsToggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); await flushPromises()
    expect(optionsToggle.getAttribute('aria-expanded')).toBe('true')
    expect(document.querySelectorAll('[role="menu"] button')).toHaveLength(1)
    expect(document.activeElement?.textContent?.trim()).toBe('Reihenfolge ändern')
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await flushPromises()
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(optionsToggle.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(optionsToggle)
    expect(document.querySelector('nav')).not.toBeNull()
    expect(wrapper.emitted('close')).toBeUndefined()
    await click('Liedlistenoptionen')
    dialog.dispatchEvent(new Event('cancel', { cancelable: true })); await flushPromises()
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(document.querySelector('nav')).not.toBeNull()
    await click('Liedlistenoptionen'); await click('Position 2: Abendklang')
    expect(document.querySelector('[role="menu"]')).toBeNull()
    await click('Liedlistenoptionen')
    document.querySelector<HTMLButtonElement>('[aria-label="Liedliste schließen"]')!.focus(); await flushPromises()
    expect(document.querySelector('[role="menu"]')).toBeNull()
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await flushPromises()
    expect(document.querySelector('nav')).toBeNull()
    expect(wrapper.emitted('close')).toBeUndefined()
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await flushPromises()
    expect(wrapper.emitted('close')).toHaveLength(1)
    dialog.dispatchEvent(new Event('cancel', { cancelable: true })); await flushPromises()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
