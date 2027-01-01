<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import SongEditor from './SongEditor.vue'
import SongSheet from './SongSheet.vue'
import { originalTransposition, type ChordDisplay, type Transposition } from '../chordpro/transpose'
import SetlistSongPicker from './SetlistSongPicker.vue'
import { LibraryApiError, openSong, type Song, type SongContent } from '../services/libraryApi'
import { openSetlist, type ItemInput, type Setlist } from '../services/setlistApi'
import { itemInput, positionKey, saveLiveChange, saveRevision, type LiveChange } from '../services/setlistSync'
import { openSharedSetlist, openSharedSong } from '../services/shareApi'
import { useSetlistDrag } from '../composables/useSetlistDrag'
import { usePerformancePosition, type PositionMode } from '../composables/usePerformancePosition'
import { useSetlistAdditions } from '../composables/useSetlistAdditions'
import { useSetlistRefresh } from '../composables/useSetlistRefresh'
import { accessDenied, connectionFailed, usePerformanceCache } from '../composables/usePerformanceCache'
import type { OfflinePerformance } from '../services/performanceCache'
import { draftGuardContainer, leaveRequested } from '../state/editor'

const props = defineProps<{ setlistId: number; startItemId?: number; publicToken?: string; offlinePerformance?: OfflinePerformance }>()
const emit = defineEmits<{ close: []; updated: [setlist: Setlist] }>()
const dialog = ref<HTMLDialogElement>()
const screen = ref<HTMLElement>()
const sheetArea = ref<HTMLElement>()
const songMenu = ref<HTMLElement>()
const itemList = ref<HTMLOListElement>()
const menuOpen = ref(false)
const menuOptions = ref<HTMLElement>()
const menuOptionsOpen = ref(false)
const displayControls = ref<HTMLElement>()
const displayOpen = ref(false)
const compactMenu = ref(false)
const adding = ref(false)
const sorting = ref(false)
const setlistLoading = ref(false)
const setlistSaving = ref(false)
const stale = ref(false)
const changeError = ref('')
const changeNotice = ref('')
const online = ref(navigator.onLine)
const usingOfflineCopy = ref(false)
const offline = computed(() => Boolean(props.offlinePerformance) || !online.value || usingOfflineCopy.value)
const includedSongIds = computed(() => setlist.value?.items.map(item => item.songId) ?? [])
const listBusy = computed(() => setlistLoading.value || setlistSaving.value)
const editable = computed(() => Boolean(setlist.value?.canEdit) && !offline.value && !listBusy.value && !stale.value)
let compactQuery: MediaQueryList | undefined
const setlist = ref<Setlist>()
const { addNotice, announceAdditions, clearAddNotice } = useSetlistAdditions(() => setlist.value)
const index = ref(0)
const song = ref<SongContent>()
const editingSong = ref(false)
const editor = ref<InstanceType<typeof SongEditor>>()
const defaultTransposition = originalTransposition()
const capoFrets = ref<Partial<Record<number, number>>>({})
const loading = ref(true)
const listError = ref('')
const songError = ref('')
const fullscreen = ref(false)
const fullscreenSupported = ref(false)
const fullscreenPending = ref(false)
const fullscreenError = ref('')
const closing = ref(false)
const fontKey = 'songbook.performance.fontSize'
function readFontSize(): number {
  try {
    const size = Number(localStorage.getItem(fontKey))
    if (Number.isInteger(size) && size >= 16 && size <= 40) return size
  } catch { /* A blocked preference store must not prevent reading songs. */ }
  return 24
}
const fontSize = ref(readFontSize())
const columnsKey = 'songbook.performance.columns'
function readColumns(): 1 | 2 {
  try { if (localStorage.getItem(columnsKey) === '2') return 2 } catch { /* A blocked preference store must not prevent reading songs. */ }
  return 1
}
const columns = ref(readColumns())
function changeColumns(value: 1 | 2): void {
  columns.value = value
  try { localStorage.setItem(columnsKey, String(value)) } catch { /* In-memory preference still works. */ }
}
const chordDisplayKey = 'songbook.performance.chordDisplay'
function readChordDisplay(): ChordDisplay {
  try {
    const value = localStorage.getItem(chordDisplayKey)
    if (value === 'nashville' || value === 'lyrics') return value
  } catch { /* A blocked preference store must not prevent reading songs. */ }
  return 'chords'
}
const chordDisplay = ref(readChordDisplay())
function changeChordDisplay(value: ChordDisplay): void {
  chordDisplay.value = value
  try { localStorage.setItem(chordDisplayKey, value) } catch { /* In-memory preference still works. */ }
}
const current = computed(() => setlist.value?.items[index.value])
const next = computed(() => setlist.value?.items[index.value + 1])
const count = computed(() => setlist.value?.items.length ?? 0)
const currentTitle = computed(() => song.value?.title || current.value?.song?.title || 'Lied nicht verfügbar')
const canEditSong = computed(() => !offline.value && !props.publicToken && !!song.value?.canEdit)
const { drag, startDrag, dragOver, finishDrag, cancelDrag } = useSetlistDrag(
  () => itemList.value,
  () => menuOpen.value && sorting.value && !adding.value && editable.value && count.value > 1,
  (from, to) => { void moveSong(setlist.value!.items.findIndex(item => item.id === from), setlist.value!.items.findIndex(item => item.id === to)) },
)
let request: AbortController | undefined
let listRequest: AbortController | undefined
let active = true
const fetchSong = (id: number, signal: AbortSignal) => props.publicToken ? openSharedSong(props.publicToken, id, signal) : openSong(id, signal)
const cache = usePerformanceCache(props.setlistId, props.publicToken, fetchSong, props.offlinePerformance)
const { offlineUrl, progress: offlineProgress } = cache
watch(setlist, result => {
  if (result && !offline.value) void cache.prepare(result, song.value)
}, { flush: 'post' })

function updateConnection(): void {
  online.value = navigator.onLine
  if (online.value && usingOfflineCopy.value && !props.offlinePerformance) void load(true)
}
function reloadSong(): void {
  if (usingOfflineCopy.value && online.value && !props.offlinePerformance) void load(true)
  else void showSong(index.value)
}

async function cachedSong(id: number): Promise<SongContent | undefined> {
  const entry = cache.copy.value ?? await cache.read()
  if (!entry || (entry.expiresAt && entry.expiresAt * 1000 <= Date.now())) return undefined
  return entry.songs[id]
}

function syncMenuLayout(): void { compactMenu.value = compactQuery?.matches ?? false }
function focusMenuToggle(): void { screen.value?.querySelector<HTMLButtonElement>('.songbook-performance-menu-toggle')?.focus() }
function closeMenu(): void { menuOptionsOpen.value = false; menuOpen.value = false; adding.value = false; sorting.value = false; focusMenuToggle() }
async function toggleMenu(): Promise<void> {
  if (menuOpen.value) { closeMenu(); return }
  displayOpen.value = false
  menuOpen.value = true
  await nextTick()
  songMenu.value?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus()
}
async function chooseSong(position: number): Promise<void> {
  if (listBusy.value) return
  if (compactMenu.value) closeMenu()
  await showSong(position)
}
function closeMenuOptions(): void {
  menuOptionsOpen.value = false
  menuOptions.value?.querySelector<HTMLButtonElement>('.songbook-performance-menu-options-toggle')?.focus()
}
async function openMenuOptions(): Promise<void> {
  menuOptionsOpen.value = true
  await nextTick()
  menuOptions.value?.querySelector<HTMLButtonElement>('[role="menuitemcheckbox"]:not(:disabled)')?.focus()
}
function dismissMenuOptions(event: Event): void {
  if (menuOptionsOpen.value && event.target instanceof Node && !menuOptions.value?.contains(event.target)) menuOptionsOpen.value = false
}
function toggleSorting(): void {
  sorting.value = !sorting.value; adding.value = false
  closeMenuOptions()
}
function focusDisplayToggle(): void { screen.value?.querySelector<HTMLButtonElement>('.songbook-performance-display-toggle')?.focus() }
function closeDisplay(): void { displayOpen.value = false; focusDisplayToggle() }
function toggleDisplay(): void {
  if (displayOpen.value) { closeDisplay(); return }
  if (menuOpen.value) closeMenu()
  displayOpen.value = true
  focusDisplayToggle()
}
function cancelDialog(): void {
  if (leaveRequested.value) return
  if (editingSong.value) void editor.value?.close()
  else if (menuOptionsOpen.value) closeMenuOptions()
  else if (displayOpen.value) closeDisplay()
  else if (menuOpen.value) closeMenu()
  else void close()
}
watch([menuOpen, index], async () => {
  if (!menuOpen.value) return
  await nextTick()
  songMenu.value?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' })
})

function changeFont(delta: number): void {
  fontSize.value = Math.max(16, Math.min(40, fontSize.value + delta))
  try { localStorage.setItem(fontKey, String(fontSize.value)) } catch { /* In-memory preference still works. */ }
}
async function editSong(): Promise<void> {
  if (!canEditSong.value || listBusy.value || closing.value) return
  displayOpen.value = false
  cancelDrag()
  // The confirmation must be inside both the native modal and the fullscreen target.
  draftGuardContainer.value = '#songbook-performance-screen'
  editingSong.value = true
  await nextTick()
  editor.value?.focusSource()
}
async function returnToPerformance(): Promise<void> {
  draftGuardContainer.value = undefined
  editingSong.value = false
  await nextTick()
  focusDisplayToggle()
}
function acceptSong(updated: SongContent): void {
  song.value = updated
  if (!setlist.value) return
  const { id, fileId, filename, title, artist, key, capo, version } = updated
  const summary: Song = { id, fileId, filename, title, artist, key, capo, version }
  const items = setlist.value.items.map(item => item.songId === id ? { ...item, song: summary } : item)
  setlist.value = { ...setlist.value, items }
  emit('updated', setlist.value)
}
async function showSong(position: number, retryOnline = false): Promise<void> {
  const item = setlist.value?.items[position]
  if (!item) return
  request?.abort()
  const pending = request = new AbortController()
  index.value = position; song.value = undefined; songError.value = ''; loading.value = true
  if (sheetArea.value) sheetArea.value.scrollTop = 0
  try {
    let result: SongContent | undefined
    if (!props.offlinePerformance && online.value && (!offline.value || retryOnline)) {
      try {
        result = await fetchSong(item.songId, pending.signal)
      } catch (cause) {
        if (pending.signal.aborted) return
        if (accessDenied(cause)) void cache.invalidate()
        if (!connectionFailed(cause)) throw cause
        usingOfflineCopy.value = true
      }
    }
    result ??= await cachedSong(item.songId)
    if (active && !pending.signal.aborted) {
      song.value = result
      if (!result) songError.value = 'Für dieses Lied ist keine Offline-Kopie verfügbar.'
    }
  } catch (cause) {
    if (active && !pending.signal.aborted) {
      songError.value = accessDenied(cause)
        ? 'Dieses Lied ist nicht mehr verfügbar. Du kannst es überspringen oder erneut laden.'
        : 'Das Lied konnte nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.'
    }
  } finally {
    if (active && !pending.signal.aborted) {
      loading.value = false
      await nextTick()
      if (!pending.signal.aborted && sheetArea.value) sheetArea.value.scrollTop = 0
    }
  }
}
async function load(preserve = false): Promise<void> {
  if (setlistSaving.value) return
  const previousId = preserve ? current.value?.id : props.startItemId
  const previousIndex = preserve ? index.value : 0
  listRequest?.abort(); request?.abort()
  const pending = listRequest = new AbortController()
  setlistLoading.value = true; loading.value = true; listError.value = ''; songError.value = ''
  changeError.value = ''; changeNotice.value = ''; adding.value = false; sorting.value = false; menuOptionsOpen.value = false
  song.value = undefined; setlist.value = undefined
  try {
    let result: Setlist | undefined
    if (!props.offlinePerformance && online.value) {
      try {
        result = props.publicToken ? await openSharedSetlist(props.publicToken, pending.signal) : await openSetlist(props.setlistId, pending.signal)
      } catch (cause) {
        if (pending.signal.aborted) return
        if (accessDenied(cause)) void cache.invalidate()
        if (!connectionFailed(cause)) throw cause
      }
    }
    usingOfflineCopy.value = !result
    result ??= (await cache.read())?.setlist
    if (!active || pending.signal.aborted) return
    if (!result) throw new Error('Kein gespeicherter Auftritt')
    setlist.value = result; stale.value = false; setlistLoading.value = false
    const start = result.items.findIndex(item => item.id === previousId)
    index.value = start < 0 ? Math.max(0, Math.min(previousIndex, result.items.length - 1)) : start
    if (!usingOfflineCopy.value) emit('updated', result)
    if (result.items.length) await showSong(index.value)
    else loading.value = false
    if (active && !pending.signal.aborted && preserve) changeNotice.value = 'Setliste aktualisiert.'
  } catch {
    if (active && !pending.signal.aborted) {
      listError.value = offline.value
        ? 'Für diese Setliste ist keine Offline-Kopie verfügbar.'
        : 'Die Setliste kann nicht geöffnet werden. Prüfe deine Verbindung und die Freigabe.'
      loading.value = false
    }
  } finally { if (active && !pending.signal.aborted) setlistLoading.value = false }
}
async function saveItems(change: LiveChange | ItemInput[], message: string): Promise<void> {
  const original = setlist.value
  if (!original || !editable.value) return
  const localAppend = 'songId' in change
  if (localAppend) clearAddNotice()
  setlistSaving.value = true; changeError.value = ''; changeNotice.value = ''
  try {
    const result = Array.isArray(change)
      ? await saveRevision(original, props.publicToken, original.name, change)
      : await saveLiveChange(original, props.publicToken, change)
    if (!active) return
    synchronize(result, localAppend ? message : undefined)
    if (!localAppend) changeNotice.value = message
  } catch (cause) {
    if (!active) return
    stale.value = true
    changeError.value = cause instanceof LibraryApiError && cause.status === 409
      ? 'Die Setliste wurde inzwischen geändert. Prüfe den aktuellen Stand und wiederhole deine Änderung bei Bedarf.'
      : 'Die Änderung konnte nicht bestätigt werden. Bitte den aktuellen Stand laden und Verbindung sowie Berechtigung prüfen.'
  } finally { setlistSaving.value = false }
}
async function changeTransposition(transposition: Transposition): Promise<void> {
  const id = current.value?.id
  if (id === undefined || !editable.value || closing.value) return
  await saveItems({ id, transposition }, 'Transposition gespeichert.')
}
function synchronize(result: Setlist, addConfirmation?: string): void {
  announceAdditions(result, { localAppend: addConfirmation !== undefined, confirmation: addConfirmation })
  const previousId = current.value?.id
  const position = result.items.findIndex(item => item.id === previousId)
  setlist.value = result
  stale.value = false
  if (position >= 0) index.value = position
  else if (result.items.length) void showSong(Math.min(index.value, result.items.length - 1))
  else {
    request?.abort()
    song.value = undefined; loading.value = false; index.value = 0
  }
  emit('updated', result)
}
const { mode: positionMode, changeMode, receivePosition, followedIndex, follow, message: positionMessage } = usePerformancePosition(
  props.setlistId, props.publicToken, () => setlist.value, () => current.value?.id, () => offline.value,
  position => { void showSong(position) },
)
useSetlistRefresh(
  () => props.offlinePerformance || !online.value || listBusy.value || editingSong.value || closing.value || drag.value ? undefined : setlist.value,
  synchronize,
  () => props.publicToken,
  () => { void cache.invalidate() },
  () => {
    stale.value = false
    if (usingOfflineCopy.value) {
      usingOfflineCopy.value = false
      if (songError.value) void showSong(index.value)
    }
  },
  receivePosition,
)
async function addSong(song: Song): Promise<void> {
  if (count.value >= 200) return
  await saveItems({ songId: song.id }, `„${song.title}“ hinzugefügt und gespeichert.`)
}
async function moveSong(from: number, to: number): Promise<void> {
  if (!sorting.value || !editable.value || from < 0 || to < 0 || from >= count.value || to >= count.value || from === to) return
  const items = setlist.value!.items.map(itemInput)
  items.splice(to, 0, items.splice(from, 1)[0]!)
  await saveItems(items, 'Reihenfolge gespeichert.')
}
async function showPicker(): Promise<void> {
  if (!editable.value || count.value >= 200) return
  adding.value = true; sorting.value = false
  await nextTick(); songMenu.value?.querySelector<HTMLElement>('.songbook-song-picker')?.focus()
}
function protectSave(event: BeforeUnloadEvent): void {
  if (setlistSaving.value) { event.preventDefault(); event.returnValue = '' }
}
function syncFullscreen(): void { fullscreen.value = document.fullscreenElement === screen.value }
async function toggleFullscreen(): Promise<void> {
  const target = screen.value
  if (!target || !fullscreenSupported.value || fullscreenPending.value) return
  fullscreenPending.value = true; fullscreenError.value = ''
  try {
    if (document.fullscreenElement === target) await document.exitFullscreen()
    else await target.requestFullscreen()
    if (!active && document.fullscreenElement === target) await document.exitFullscreen()
    if (active) syncFullscreen()
  } catch { if (active) fullscreenError.value = 'Vollbild ist momentan nicht möglich. Die große Leseansicht bleibt geöffnet.' }
  finally { fullscreenPending.value = false }
}
async function close(): Promise<void> {
  if (closing.value || setlistSaving.value) return
  closing.value = true; request?.abort(); listRequest?.abort()
  try { if (document.fullscreenElement === screen.value) await document.exitFullscreen() } catch { /* Always keep an exit from the reading view. */ }
  emit('close')
}
let swipeStart: { x: number; y: number; touchId: number; itemId: number } | undefined
function cancelSwipe(): void { swipeStart = undefined }
function canSwipe(): boolean {
  return !listBusy.value && !editingSong.value && !closing.value && !(menuOpen.value && compactMenu.value)
    && (window.visualViewport?.scale ?? 1) <= 1
}
function startSwipe(event: TouchEvent): void {
  cancelSwipe()
  if (event.touches.length !== 1 || !current.value || !canSwipe()) return
  const target = event.target
  if (!(target instanceof Element) || target.closest('button, a, input, select, textarea, [contenteditable="true"]')) return
  // Wide lines and tablature need horizontal scrolling of their own.
  const line = target.closest('.songbook-sheet-line, .songbook-sheet-literal')
  if (line && line.scrollWidth > line.clientWidth) return
  const touch = event.touches[0]
  swipeStart = { x: touch.clientX, y: touch.clientY, touchId: touch.identifier, itemId: current.value.id }
}
function finishSwipe(event: TouchEvent): void {
  const start = swipeStart
  cancelSwipe()
  if (!start || event.touches.length || event.changedTouches.length !== 1 || !canSwipe()) return
  const touch = event.changedTouches[0]
  if (touch.identifier !== start.touchId || current.value?.id !== start.itemId) return
  const dx = touch.clientX - start.x
  const dy = touch.clientY - start.y
  if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return
  void showSong(index.value + (dx < 0 ? 1 : -1))
}
function keyboard(event: KeyboardEvent): void {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat || event.isComposing) return
  if (editingSong.value) {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!leaveRequested.value) void editor.value?.close()
    }
    return
  }
  if (event.key === 'Escape' && menuOptionsOpen.value) { event.preventDefault(); closeMenuOptions(); return }
  if (event.key === 'Escape' && displayOpen.value) { event.preventDefault(); closeDisplay(); return }
  if (event.key === 'Escape' && menuOpen.value) { event.preventDefault(); closeMenu(); return }
  if (event.key === 'Escape' && !fullscreen.value) { event.preventDefault(); void close(); return }
  if (listBusy.value) return
  const target = event.target as HTMLElement | null
  if (target?.closest('input, select, textarea, [contenteditable="true"], .songbook-performance-menu, .songbook-performance-display')) return
  if (event.key === 'ArrowLeft' && index.value > 0) { event.preventDefault(); void showSong(index.value - 1) }
  if (event.key === 'ArrowRight' && index.value < count.value - 1) { event.preventDefault(); void showSong(index.value + 1) }
}
onMounted(() => {
  compactQuery = window.matchMedia?.('(max-width: 900px)')
  syncMenuLayout()
  compactQuery?.addEventListener('change', syncMenuLayout)
  dialog.value?.showModal()
  fullscreenSupported.value = Boolean(document.fullscreenEnabled && screen.value?.requestFullscreen)
  document.addEventListener('fullscreenchange', syncFullscreen)
  window.addEventListener('beforeunload', protectSave)
  window.addEventListener('online', updateConnection)
  window.addEventListener('offline', updateConnection)
  void load()
})
onBeforeUnmount(() => {
  if (editingSong.value) draftGuardContainer.value = undefined
  active = false; request?.abort(); listRequest?.abort()
  document.removeEventListener('fullscreenchange', syncFullscreen)
  window.removeEventListener('beforeunload', protectSave)
  window.removeEventListener('online', updateConnection)
  window.removeEventListener('offline', updateConnection)
  compactQuery?.removeEventListener('change', syncMenuLayout)
  if (document.fullscreenElement === screen.value) void document.exitFullscreen().catch(() => {})
  if (dialog.value?.open) dialog.value.close()
})
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="songbook-performance-dialog"
      aria-label="Auftrittsmodus"
      @cancel.prevent="cancelDialog"
      @keydown="keyboard"
    >
      <div
        id="songbook-performance-screen"
        ref="screen"
        class="songbook-performance"
        :style="{ '--songbook-stage-font': `${fontSize}px` }"
        @click.capture="dismissMenuOptions"
        @focusin="dismissMenuOptions"
      >
        <header
          v-show="!editingSong"
          class="songbook-performance-header"
        >
          <div class="songbook-performance-heading">
            <NcButton
              class="songbook-performance-menu-toggle"
              aria-label="Liedliste umschalten"
              aria-controls="songbook-performance-menu"
              :aria-expanded="menuOpen"
              title="Liedliste"
              @click="toggleMenu"
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              ><path d="M4 6h16M4 12h16M4 18h16" /></svg>
              <span class="songbook-performance-menu-label">Liedliste</span>
            </NcButton>
            <div class="songbook-performance-title">
              <div class="songbook-performance-current">
                <h1 :title="current ? currentTitle : setlist?.name">
                  {{ current ? currentTitle : setlist?.name || 'Auftrittsmodus' }}
                </h1>
                <span
                  v-if="count"
                  class="songbook-muted songbook-performance-position"
                  role="status"
                  aria-live="polite"
                >Position {{ index + 1 }} / {{ count }}</span>
              </div>
              <p
                v-if="current"
                class="songbook-performance-up-next"
                :title="next?.song?.title"
              >
                <template v-if="next">
                  Als Nächstes: <strong>{{ next.song?.title || 'Lied nicht verfügbar' }}</strong>
                </template>
                <template v-else>
                  Letztes Lied der Setliste
                </template>
              </p>
            </div>
          </div>
          <div class="songbook-performance-tools">
            <NcButton
              class="songbook-performance-display-toggle"
              aria-controls="songbook-performance-display"
              :aria-expanded="displayOpen"
              @click="toggleDisplay"
            >
              Anzeige
              <svg
                class="songbook-performance-display-chevron"
                :class="{ 'is-open': displayOpen }"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              ><path d="m6 9 6 6 6-6" /></svg>
            </NcButton>
            <NcButton
              v-if="fullscreenSupported"
              :disabled="fullscreenPending"
              @click="toggleFullscreen"
            >
              {{ fullscreen ? 'Vollbild verlassen' : 'Vollbild' }}
            </NcButton>
            <NcButton
              :disabled="closing || setlistSaving"
              @click="close"
            >
              Auftritt beenden
            </NcButton>
          </div>
          <section
            v-show="displayOpen"
            id="songbook-performance-display"
            class="songbook-performance-display"
            aria-label="Anzeige einstellen"
          >
            <div class="songbook-performance-display-settings">
              <div
                class="songbook-performance-font"
                role="group"
                aria-label="Schriftgröße"
              >
                <strong>Schriftgröße</strong>
                <NcButton
                  :disabled="fontSize <= 16"
                  aria-label="Schrift verkleinern"
                  @click="changeFont(-2)"
                >
                  A−
                </NcButton>
                <output aria-label="Schriftgröße">{{ fontSize }} px</output>
                <NcButton
                  :disabled="fontSize >= 40"
                  aria-label="Schrift vergrößern"
                  @click="changeFont(2)"
                >
                  A+
                </NcButton>
              </div>
              <div
                class="songbook-performance-columns"
                role="group"
                aria-label="Spaltendarstellung"
              >
                <strong>Spalten</strong>
                <NcButton
                  aria-label="Eine Spalte"
                  :aria-pressed="columns === 1"
                  @click="changeColumns(1)"
                >
                  1
                </NcButton>
                <NcButton
                  aria-label="Zwei Spalten"
                  :aria-pressed="columns === 2"
                  @click="changeColumns(2)"
                >
                  2
                </NcButton>
              </div>
            </div>
            <div
              v-if="setlist && !offlinePerformance"
              class="songbook-performance-sync"
            >
              <label for="songbook-performance-sync">Liedwechsel</label>
              <select
                id="songbook-performance-sync"
                :value="positionMode"
                aria-describedby="songbook-performance-sync-hint"
                @change="changeMode(($event.target as HTMLSelectElement).value as PositionMode)"
              >
                <option value="off">
                  Aus
                </option>
                <option
                  value="follow"
                  :disabled="offline"
                >
                  Folgen
                </option>
                <option
                  v-if="setlist.canEdit"
                  value="lead"
                  :disabled="!current || !editable"
                >
                  Leiten
                </option>
              </select>
              <p
                id="songbook-performance-sync-hint"
                class="songbook-muted"
              >
                {{ offline ? 'Gemeinsame Liedwechsel brauchen eine Verbindung.' : setlist.canEdit
                  ? 'Wähle „Leiten“ auf einem Gerät und „Folgen“ auf den anderen.'
                  : 'Mit „Folgen“ wechselst du automatisch zum Lied der Leitung.' }}
              </p>
            </div>
            <div class="songbook-performance-chord-display">
              <label for="songbook-performance-chord-display">Akkorddarstellung</label>
              <select
                id="songbook-performance-chord-display"
                :value="chordDisplay"
                @change="changeChordDisplay(($event.target as HTMLSelectElement).value as ChordDisplay)"
              >
                <option value="chords">
                  Akkord Darstellung
                </option>
                <option value="nashville">
                  Nashville Number System
                </option>
                <option value="lyrics">
                  Nur Text anzeigen
                </option>
              </select>
            </div>
            <div ref="displayControls" />
            <div
              v-if="displayOpen && changeError"
              class="songbook-error"
              role="alert"
            >
              <p>{{ changeError }}</p>
              <NcButton
                :disabled="listBusy"
                @click="load(true)"
              >
                Aktuellen Stand laden
              </NcButton>
            </div>
            <div
              v-if="canEditSong"
              class="songbook-performance-display-actions"
            >
              <NcButton
                class="songbook-performance-edit"
                :disabled="listBusy || closing"
                @click="editSong"
              >
                Lied bearbeiten
              </NcButton>
            </div>
          </section>
        </header>
        <div
          v-if="!editingSong && (positionMode !== 'off' || positionMessage)"
          class="songbook-performance-sync-status"
          role="status"
        >
          <template v-if="positionMessage">
            {{ positionMessage }}
            <NcButton
              variant="tertiary"
              aria-label="Hinweis schließen"
              @click="positionMessage = ''"
            >
              ×
            </NcButton>
          </template>
          <template v-else-if="offline">
            Liedwechsel pausiert
          </template>
          <template v-else-if="positionMode === 'lead'">
            Du leitest die Liedwechsel.
          </template>
          <template v-else-if="followedIndex < 0">
            Warte auf die Leitung …
          </template>
          <NcButton
            v-else-if="followedIndex !== index"
            variant="tertiary"
            @click="follow"
          >
            Zurück zur Leitung · Position {{ followedIndex + 1 }}
          </NcButton>
          <template v-else>
            Du folgst der Liedauswahl.
          </template>
        </div>
        <div
          v-if="!editingSong && (offline || offlineProgress)"
          class="songbook-performance-offline"
        >
          <span role="status">{{ offline ? 'Offline · Gespeicherter Stand' : offlineProgress }}</span>
          <a
            v-if="offlineUrl"
            :href="offlineUrl"
            target="_blank"
            rel="noopener noreferrer"
          >Offline öffnen</a>
        </div>
        <div
          v-show="!editingSong"
          class="songbook-performance-body"
        >
          <nav
            v-if="menuOpen"
            id="songbook-performance-menu"
            ref="songMenu"
            class="songbook-performance-menu"
            aria-label="Liedliste im Auftrittsmodus"
          >
            <header class="songbook-performance-menu-heading">
              <h2>{{ setlist?.name || 'Liedliste' }}</h2>
              <div
                v-if="setlist?.canEdit && !offline"
                ref="menuOptions"
                class="songbook-performance-menu-options"
                @keydown.down.stop.prevent="openMenuOptions"
                @keydown.up.stop.prevent="openMenuOptions"
              >
                <NcButton
                  class="songbook-performance-arrow songbook-performance-menu-options-toggle"
                  aria-label="Liedlistenoptionen"
                  title="Liedlistenoptionen"
                  aria-haspopup="menu"
                  aria-controls="songbook-performance-menu-options"
                  :aria-expanded="menuOptionsOpen"
                  @click="menuOptionsOpen ? closeMenuOptions() : openMenuOptions()"
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m9 2-.5 2-1.6.9-2-.5-3 5.2 1.5 1.4v2l-1.5 1.4 3 5.2 2-.5 1.6.9.5 2h6l.5-2 1.6-.9 2 .5 3-5.2-1.5-1.4v-2l1.5-1.4-3-5.2-2 .5-1.6-.9L15 2Z" />
                    <circle
                      cx="12"
                      cy="12"
                      r="3"
                    />
                  </svg>
                </NcButton>
                <div
                  v-if="menuOptionsOpen"
                  id="songbook-performance-menu-options"
                  class="songbook-performance-menu-options-popover"
                  role="menu"
                  aria-label="Liedlistenoptionen"
                >
                  <NcButton
                    class="songbook-performance-menu-sort-toggle"
                    role="menuitemcheckbox"
                    :disabled="!editable || count < 2"
                    :aria-checked="sorting"
                    @click="toggleSorting"
                  >
                    {{ sorting ? 'Reihenfolge fertig' : 'Reihenfolge ändern' }}
                  </NcButton>
                </div>
              </div>
              <NcButton
                aria-label="Liedliste schließen"
                title="Liedliste schließen"
                class="songbook-performance-arrow songbook-performance-menu-close"
                @click="closeMenu"
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  aria-hidden="true"
                ><path d="m14 5-7 7 7 7" /></svg>
              </NcButton>
            </header>
            <div class="songbook-performance-menu-content">
              <div
                v-if="changeError"
                class="songbook-error songbook-performance-menu-feedback"
                role="alert"
              >
                <p>{{ changeError }}</p>
                <NcButton
                  :disabled="listBusy"
                  @click="load(true)"
                >
                  Aktuellen Stand laden
                </NcButton>
              </div>
              <p
                v-if="setlistSaving || changeNotice"
                class="songbook-performance-menu-feedback"
                role="status"
              >
                {{ setlistSaving ? 'Setliste wird gespeichert …' : changeNotice }}
              </p>
              <template v-if="adding && setlist?.canEdit && !offline">
                <NcButton @click="adding = false">
                  Liedliste anzeigen
                </NcButton>
                <SetlistSongPicker
                  compact
                  :included-song-ids="includedSongIds"
                  :library-id="setlist.libraryId"
                  :public-token="publicToken"
                  :disabled="!editable || count >= 200"
                  search-id="performance-song-search"
                  @add="addSong"
                />
              </template>
              <ol
                v-else
                ref="itemList"
                class="songbook-performance-menu-items"
              >
                <li
                  v-for="(item, position) in setlist?.items"
                  :key="item.id"
                  :data-setlist-key="item.id"
                  :class="{ 'songbook-drop-target': drag?.moved && drag.target === item.id, 'songbook-dragging': drag?.moved && drag.key === item.id }"
                >
                  <button
                    v-if="sorting && setlist?.canEdit && !offline"
                    type="button"
                    class="songbook-drag"
                    :disabled="!editable"
                    :aria-label="`Position ${position + 1} ziehen`"
                    title="Zum Sortieren ziehen"
                    @pointerdown.prevent="startDrag($event, item.id)"
                    @pointermove="dragOver"
                    @pointerup="finishDrag"
                    @pointercancel="cancelDrag"
                    @lostpointercapture="cancelDrag"
                    @keydown.esc.stop.prevent="cancelDrag"
                  >
                    ⠿
                  </button>
                  <button
                    type="button"
                    :disabled="listBusy"
                    class="songbook-performance-menu-song"
                    :aria-label="`Position ${position + 1}: ${item.song?.title || 'Lied nicht verfügbar'}`"
                    :aria-current="position === index ? 'true' : undefined"
                    @click="chooseSong(position)"
                  >
                    <span class="songbook-performance-menu-number">{{ position + 1 }}.</span>
                    <span class="songbook-performance-menu-text">
                      <strong>{{ item.song?.title || 'Lied nicht verfügbar' }}</strong>
                      <small v-if="item.notes || positionKey(item)">{{ [positionKey(item), item.notes].filter(Boolean).join(' · ') }}</small>
                    </span>
                  </button>
                </li>
              </ol>
              <p
                v-if="!count"
                class="songbook-muted"
              >
                {{ loading ? 'Setliste wird geladen …' : 'Keine Lieder verfügbar.' }}
              </p>
            </div>
            <div
              v-if="setlist?.canEdit && !offline"
              class="songbook-performance-menu-actions"
            >
              <NcButton
                :disabled="!editable || count >= 200"
                @click="showPicker"
              >
                Lied hinzufügen
              </NcButton>
            </div>
          </nav>
          <button
            v-if="menuOpen && compactMenu"
            type="button"
            class="songbook-performance-menu-backdrop"
            aria-label="Liedliste zuklappen"
            tabindex="-1"
            @click="closeMenu"
          />
          <div
            class="songbook-performance-reader"
            :inert="menuOpen && compactMenu ? true : undefined"
          >
            <main
              ref="sheetArea"
              class="songbook-performance-sheet"
              :aria-busy="loading"
              tabindex="0"
              aria-label="Aktuelles Lied"
              @touchstart.passive="startSwipe"
              @touchend.passive="finishSwipe"
              @touchcancel="cancelSwipe"
              @scroll.passive="cancelSwipe"
            >
              <p
                v-if="fullscreenError"
                class="songbook-error"
                role="alert"
              >
                {{ fullscreenError }}
              </p>
              <p
                v-if="!fullscreenSupported"
                class="songbook-muted songbook-fullscreen-hint"
              >
                Browser-Vollbild ist hier nicht verfügbar. Du kannst die große Leseansicht verwenden.
              </p>
              <div
                v-if="listError"
                class="songbook-error"
                role="alert"
              >
                <p>{{ listError }}</p><NcButton @click="load(true)">
                  Setliste erneut laden
                </NcButton>
              </div>
              <template v-else-if="current">
                <p
                  v-if="current.notes"
                  class="songbook-performance-note"
                >
                  {{ current.notes }}
                </p>
                <p
                  v-if="loading"
                  role="status"
                >
                  Lied wird geladen …
                </p>
                <div
                  v-else-if="songError"
                  class="songbook-error"
                  role="alert"
                >
                  <h2>{{ currentTitle }}</h2><p>{{ songError }}</p>
                </div>
                <SongSheet
                  v-else-if="song"
                  v-model:capo-fret="capoFrets[current.id]"
                  :class="{ 'songbook-sheet-two-columns': columns === 2 }"
                  :song-id="song.id"
                  :controls-target="displayControls"
                  :chord-display="chordDisplay"
                  :transposition="current.transposition ?? defaultTransposition"
                  :hide-transposition="!setlist?.canEdit || offline"
                  :transposition-disabled="!editable || closing"
                  capo-enabled
                  :content="song.content"
                  :filename="song.filename"
                  @update:transposition="changeTransposition"
                />
              </template>
              <p
                v-else-if="loading"
                role="status"
              >
                Setliste wird geladen …
              </p>
              <p v-else>
                Diese Setliste enthält noch keine Lieder.
              </p>
            </main>
            <div class="songbook-performance-floating-controls">
              <div
                class="songbook-performance-navigation"
                role="group"
                aria-label="Liednavigation"
              >
                <NcButton
                  :disabled="listBusy || !current || index === 0"
                  class="songbook-performance-arrow"
                  variant="tertiary"
                  aria-label="Vorheriges Lied"
                  title="Vorheriges Lied"
                  @click="showSong(index - 1)"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.75"
                    aria-hidden="true"
                  ><path d="m14 5-7 7 7 7" /></svg>
                </NcButton>
                <NcButton
                  :disabled="listBusy || !current || index >= count - 1"
                  class="songbook-performance-arrow"
                  aria-label="Nächstes Lied"
                  title="Nächstes Lied"
                  variant="tertiary"
                  @click="showSong(index + 1)"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.75"
                    aria-hidden="true"
                  ><path d="m10 5 7 7-7 7" /></svg>
                </NcButton>
              </div>
              <NcButton
                :disabled="listBusy || loading || !current"
                class="songbook-performance-arrow songbook-performance-reload"
                variant="tertiary"
                aria-label="Lied neu laden"
                title="Lied neu laden"
                @click="reloadSong"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.75"
                  aria-hidden="true"
                ><path d="M20 7v5h-5M19.5 12a7.5 7.5 0 1 0-1.6 5M20 12l-2.5-4" /></svg>
              </NcButton>
            </div>
          </div>
        </div>
        <div
          v-if="editingSong && song && setlist"
          class="songbook-performance-editor"
        >
          <SongEditor
            ref="editor"
            :song="song"
            :library-id="setlist.libraryId"
            initial-editing
            in-performance
            @close="returnToPerformance"
            @saved="acceptSong"
          />
        </div>
        <div
          v-show="!editingSong"
          class="songbook-performance-toast"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <span v-if="addNotice">{{ addNotice }}</span>
        </div>
      </div>
    </dialog>
  </Teleport>
</template>
