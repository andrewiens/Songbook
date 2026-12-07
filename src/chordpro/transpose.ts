// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Sheet } from './parse'

export type Notation = 'international' | 'german'
export type ChordDisplay = 'chords' | 'nashville' | 'lyrics'
export interface Transposition { semitones: number; accidentals: 'auto' | 'sharp' | 'flat'; notation: Notation }
export interface Key { pitch: number; minor: boolean }
export const originalTransposition = (): Transposition => ({ semitones: 0, accidentals: 'auto', notation: 'international' })
const pitches: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 }
const sharpNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const flatNames = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const mod = (value: number): number => (value % 12 + 12) % 12
const suffix = /^(?:(?:maj|min|dim|aug|sus|add|omit|no|alt|dur|moll)|[mM+°ºøØΔ\-#b♯♭\d(),/])*$/u

function roots(value: string, notation: Notation): Array<{ pitch: number; rest: string }> {
  const letter = value[0] ?? ''
  if (!(letter in pitches)) return []
  const base = notation === 'german' && letter === 'B' ? 10 : pitches[letter]!
  const tail = value.slice(1)
  const variants: Array<[string, number]> = [['isis', 2], ['eses', -2], ['##', 2], ['bb', -2], ['♯♯', 2], ['♭♭', -2], ['is', 1], ['es', -1], ['#', 1], ['b', -1], ['♯', 1], ['♭', -1]]
  if (letter === 'A' || letter === 'E') variants.push(['s', -1])
  return [...variants.filter(([prefix]) => tail.startsWith(prefix)).map(([prefix, offset]) => ({ pitch: mod(base + offset), rest: tail.slice(prefix.length) })), { pitch: base, rest: tail }]
}
export function parseKey(value: string, notation: Notation = 'international'): Key | undefined {
  for (const root of roots(value.trim(), notation)) {
    const quality = root.rest.trim()
    if (/^(?:m|min|minor|moll)$/u.test(quality.toLowerCase()) && quality !== 'M') return { pitch: root.pitch, minor: true }
    if (/^(?:|maj|major|dur)$/iu.test(quality) || quality === 'M') return { pitch: root.pitch, minor: false }
  }
}
export function keyAccidentals(key: Key): 'sharp' | 'flat' {
  return (key.minor ? [0, 2, 3, 5, 7, 10] : [1, 3, 5, 8, 10]).includes(key.pitch) ? 'flat' : 'sharp'
}
export function noteName(pitch: number, accidentals: 'sharp' | 'flat', notation: Notation): string {
  const name = (accidentals === 'flat' ? flatNames : sharpNames)[mod(pitch)]!
  return notation === 'german' ? name === 'B' ? 'H' : name === 'Bb' ? 'B' : name : name
}
export function keyName(key: Key, notation: Notation, accidentals = keyAccidentals(key)): string {
  return noteName(key.pitch, accidentals, notation) + (key.minor ? 'm' : '')
}
export function shiftedKey(key: Key, semitones: number): Key { return { ...key, pitch: mod(key.pitch + semitones) } }

/** Recognize whole chord tokens, never words that merely start with a note letter. */
function formatChord(token: string, notation: Notation, note: (pitch: number) => string, extension = (quality: string): string => quality): string | undefined {
  const wrapped = token.startsWith('(') && token.endsWith(')')
  const value = wrapped ? token.slice(1, -1) : token
  for (const root of roots(value, notation)) {
    let quality = root.rest
    let bass = ''
    const slash = quality.lastIndexOf('/')
    if (slash >= 0 && /^[A-H]/u.test(quality.slice(slash + 1))) {
      const bassRoot = roots(quality.slice(slash + 1), notation).find(item => item.rest === '')
      if (!bassRoot) continue
      bass = '/' + note(bassRoot.pitch)
      quality = quality.slice(0, slash)
    }
    if (!suffix.test(quality)) continue
    const result = note(root.pitch) + extension(quality) + bass
    return wrapped ? `(${result})` : result
  }
}
export function transposeChord(token: string, semitones: number, accidentals: 'sharp' | 'flat', notation: Notation = 'international'): string | undefined {
  return formatChord(token, notation, pitch => noteName(pitch + semitones, accidentals, notation))
}

const degrees = ['1', '♭2', '2', '♭3', '3', '4', '♯4', '5', '♭6', '6', '♭7', '7']
const superscripts = '⁰¹²³⁴⁵⁶⁷⁸⁹'
const majorSteps = [0, 2, 4, 5, 7, 9, 11]

/** Decode numeric chord roots and slash bass notes without changing their qualities. */
export function chordFromNashville(token: string, key: Key, notation: Notation = 'international', accidentals = keyAccidentals(key)): string | undefined {
  const wrapped = token.startsWith('(') && token.endsWith(')')
  const value = (wrapped ? token.slice(1, -1) : token).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/gu, digit => String(superscripts.indexOf(digit)))
  const root = value.match(/^([#b♯♭]*)([1-7])(.*)$/u)
  if (!root) return undefined
  const note = (alterations: string, degree: string): string => {
    const offset = [...alterations].reduce((sum, sign) => sum + (sign === '#' || sign === '♯' ? 1 : -1), 0)
    return noteName(key.pitch + (key.minor ? 3 : 0) + majorSteps[Number(degree) - 1]! + offset, accidentals, notation)
  }
  let quality = root[3]!
  let bass = ''
  const slash = quality.lastIndexOf('/')
  if (slash >= 0) {
    const bassRoot = quality.slice(slash + 1).match(/^([#b♯♭]*)([1-7])$/u)
    if (bassRoot) {
      bass = '/' + note(bassRoot[1]!, bassRoot[2]!)
      quality = quality.slice(0, slash)
    }
    if (quality.includes('/') && quality !== '6/9') return undefined
  }
  if (!suffix.test(quality)) return undefined
  const result = note(root[1]!, root[2]!) + quality + bass
  return wrapped ? `(${result})` : result
}

export function chordNamesSheet(source: Sheet, settings: Transposition): { sheet: Sheet; missingKey: boolean } {
  const key = source.metadata.key?.map(value => parseKey(value, settings.notation)).find(value => value !== undefined)
  let missingKey = false
  const accidentals = settings.accidentals === 'auto' ? key ? keyAccidentals(key) : 'sharp' : settings.accidentals
  const sheet = {
    ...source,
    lines: source.lines.map(line => ({ ...line, words: line.words.map(word => ({ parts: word.parts.map(part => ({
      ...part,
      chord: part.chord.replace(/\S+/gu, token => {
        const chord = chordFromNashville(token, key ?? { pitch: 0, minor: false }, settings.notation, accidentals)
        if (!key && chord !== undefined) missingKey = true
        return key ? chord ?? token : token
      }),
    })) })) })),
  }
  return { sheet, missingKey }
}

export function nashvilleChord(token: string, key: Key, notation: Notation = 'international'): string | undefined {
  // Minor songs use their relative major: Am in A minor is 6m, relative to C.
  const tonic = key.pitch + (key.minor ? 3 : 0)
  return formatChord(token, notation, pitch => degrees[mod(pitch - tonic)]!, quality => quality.replace(/\d/gu, digit => superscripts[Number(digit)]!))
}

/** Nashville numbers are relative to the displayed key, including slash bass notes. */
export function nashvilleSheet(source: Sheet, notation: Notation = 'international'): Sheet | undefined {
  const key = source.metadata.key?.map(value => parseKey(value, notation)).find(value => value !== undefined)
  if (!key) return undefined
  return {
    ...source,
    lines: source.lines.map(line => ({ ...line, words: line.words.map(word => ({ parts: word.parts.map(part => ({
      ...part,
      chord: part.chord.replace(/\S+/gu, token => nashvilleChord(token, key, notation) ?? token),
    })) })) })),
  }
}
const rhythm = /^(?:N\.?C\.?|[-–—|:./%×x]+)$/iu

/** Only chord labels and key metadata change. Lyric text, offsets and grouping stay exact. */
export function transposeSheet(source: Sheet, settings: Transposition): { sheet: Sheet; unknown: string[]; hasLiteral: boolean } {
  if (!settings.semitones) return { sheet: source, unknown: [], hasLiteral: false }
  const key = source.metadata.key?.map(value => parseKey(value, settings.notation)).find(value => value !== undefined)
  const accidentals = settings.accidentals === 'auto'
    ? key ? keyAccidentals(shiftedKey(key, settings.semitones)) : settings.semitones < 0 ? 'flat' : 'sharp'
    : settings.accidentals
  const unknown = new Set<string>()
  const label = (value: string): string => value.replace(/\S+/gu, token => {
    const result = transposeChord(token, settings.semitones, accidentals, settings.notation)
    if (result !== undefined) return result
    if (!rhythm.test(token)) unknown.add(token)
    return token
  })
  const sheet: Sheet = {
    ...source,
    metadata: { ...source.metadata, ...(source.metadata.key ? { key: source.metadata.key.map(value => {
      const parsed = parseKey(value, settings.notation)
      return parsed ? keyName(shiftedKey(parsed, settings.semitones), settings.notation, accidentals) : value
    }) } : {}) },
    lines: source.lines.map(line => ({ ...line, words: line.words.map(word => ({ parts: word.parts.map(part => ({ ...part, chord: label(part.chord) })) })) })),
  }
  return { sheet, unknown: [...unknown], hasLiteral: source.lines.some(line => line.kind === 'literal' && line.text.trim()) }
}
