// SPDX-License-Identifier: AGPL-3.0-or-later
import { isSong, requestOcs, type Song } from './libraryApi'
import type { Transposition } from '../chordpro/transpose'

export interface SetlistSummary { id: number; libraryId: number; name: string; revision: number; createdAt: number; updatedAt: number }
export interface SetlistItem { id: number; songId: number; position: number; notes: string; song: Song | null; transposition?: Transposition }
export interface Setlist extends SetlistSummary { canEdit: boolean; canShare?: boolean; publicExpiresAt?: number; items: SetlistItem[] }
export interface ItemInput { id?: number; songId: number; notes: string; transposition?: Transposition }
export interface SetlistListing { setlists: SetlistSummary[]; canEdit: boolean }
function object(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null }
function id(value: unknown): value is number { return Number.isSafeInteger(value) && Number(value) > 0 }
function transposition(value: unknown): boolean {
  return object(value) && typeof value.semitones === 'number' && Number.isInteger(value.semitones) && Math.abs(value.semitones) <= 11
    && (value.accidentals === 'auto' || value.accidentals === 'sharp' || value.accidentals === 'flat')
    && (value.notation === 'international' || value.notation === 'german')
}
function summary(value: unknown): value is SetlistSummary {
  return object(value) && id(value.id) && id(value.libraryId) && id(value.revision) && typeof value.name === 'string'
    && id(value.createdAt) && id(value.updatedAt)
}
function listing(value: unknown): value is SetlistListing {
  return object(value) && typeof value.canEdit === 'boolean' && Array.isArray(value.setlists) && value.setlists.every(summary)
}
export function detail(value: unknown): value is { setlist: Setlist } {
  if (!object(value) || !summary(value.setlist)) return false
  const setlist = value.setlist as unknown as Record<string, unknown>
  const seen = new Set<number>()
  return typeof setlist.canEdit === 'boolean' && (setlist.canShare === undefined || typeof setlist.canShare === 'boolean')
    && (setlist.publicExpiresAt === undefined || setlist.publicExpiresAt === 0 || id(setlist.publicExpiresAt))
    && Array.isArray(setlist.items) && setlist.items.length <= 200
    && setlist.items.every((item: unknown, index: number) => {
      if (!object(item) || !id(item.id) || seen.has(item.id) || !id(item.songId) || item.position !== index
        || typeof item.notes !== 'string' || (item.transposition !== undefined && !transposition(item.transposition))
        || !(item.song === null || isSong(item.song) && item.song.id === item.songId)) return false
      seen.add(item.id)
      return true
    })
}
export interface PerformancePosition { version: number; itemId: number | null }
export interface SetlistRefresh { setlist: Setlist | null; position?: PerformancePosition }
export function refreshedDetail(value: unknown): value is SetlistRefresh {
  if (!object(value)) return false
  const position = value.position
  if (value.setlist !== null && !detail(value)) return false
  return position === undefined || object(position) && (position.version === 0 || id(position.version))
    && (position.itemId === null || id(position.itemId))
}
export function positionResult(value: unknown): value is { version: number } {
  return object(value) && id(value.version)
}
export function listSetlists(libraryId: number, signal?: AbortSignal): Promise<SetlistListing> {
  return requestOcs('get', 'setlists', listing, { signal, params: { libraryId } })
}
export async function openSetlist(id: number, signal?: AbortSignal): Promise<Setlist> {
  return (await requestOcs('get', `setlists/${id}`, detail, { signal })).setlist
}
export function refreshSetlist(id: number, afterRevision: number, signal: AbortSignal): Promise<SetlistRefresh> {
  return requestOcs('get', `setlists/${id}`, refreshedDetail, { signal, params: { afterRevision } })
}
export async function sendPosition(id: number, itemId: number, version?: number): Promise<number> {
  return (await requestOcs('put', `setlists/${id}/position`, positionResult, { body: { itemId, version } })).version
}
export async function createSetlist(libraryId: number, name: string): Promise<Setlist> {
  return (await requestOcs('post', 'setlists', detail, { body: { libraryId, name } })).setlist
}
export async function saveSetlist(id: number, revision: number, name: string, items: ItemInput[]): Promise<Setlist> {
  return (await requestOcs('put', `setlists/${id}`, detail, { body: { revision, name, items } })).setlist
}
export async function deleteSetlist(id: number, revision: number): Promise<void> {
  await requestOcs('delete', `setlists/${id}`, (value): value is { deleted: true } => object(value) && value.deleted === true, { body: { revision } })
}
