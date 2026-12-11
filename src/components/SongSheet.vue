<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import { parseChordPro } from '../chordpro/parse'
import { chordNamesSheet, keyName, nashvilleSheet, originalTransposition, parseKey, shiftedKey, transposeSheet, type ChordDisplay, type Transposition } from '../chordpro/transpose'
const props = defineProps<{
  content: string
  filename?: string
  songId?: number
  transposition?: Transposition
  hideTransposition?: boolean
  transpositionDisabled?: boolean
  controlsTarget?: HTMLElement
  chordDisplay?: ChordDisplay
  capoEnabled?: boolean
  capoFret?: number
}>()
const emit = defineEmits<{
  'update:transposition': [value: Transposition]
  'update:capoFret': [value: number | undefined]
}>()
const local = ref(originalTransposition())
const settings = computed(() => props.transposition ?? local.value)
const controlId = useId()
const transposeOpen = ref(false)
function update(value: Partial<Transposition>): void {
  if (props.hideTransposition || props.transpositionDisabled) return
  const updated = { ...settings.value, ...value }
  if (!props.transposition) local.value = updated
  emit('update:transposition', updated)
}
watch([() => props.songId, () => props.hideTransposition], () => { local.value = originalTransposition() })
const original = computed(() => parseChordPro(props.content, props.filename || 'Neues Lied'))
const originalCapo = computed(() => props.capoEnabled ? original.value.metadata.capo
  ?.map(value => /^\d+$/u.test(value) ? Number(value) : NaN)
  .find(value => Number.isInteger(value) && value <= 24) : undefined)
const capoFrets = Array.from({ length: 12 }, (_, index) => index + 1)
const effectiveCapo = computed(() => props.capoEnabled ? props.capoFret ?? originalCapo.value ?? 0 : 0)
const soundingShift = computed(() => settings.value.semitones + (originalCapo.value ?? 0))
function chooseCapo(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  emit('update:capoFret', value === '' ? undefined : Number(value))
}
const chordNames = computed(() => props.chordDisplay === 'chords' ? chordNamesSheet(original.value, settings.value) : undefined)
const result = computed(() => transposeSheet(chordNames.value?.sheet ?? original.value, {
  ...settings.value,
  semitones: soundingShift.value - effectiveCapo.value,
}))
const nashville = computed(() => props.chordDisplay === 'nashville' ? nashvilleSheet(result.value.sheet, settings.value.notation) : undefined)
const sheet = computed(() => nashville.value ?? result.value.sheet)
const lines = computed(() => props.chordDisplay === 'lyrics' ? sheet.value.lines.filter(line => line.kind !== 'instrumental' && line.kind !== 'literal') : sheet.value.lines)
const sourceKey = computed(() => {
  for (const name of original.value.metadata.key ?? []) {
    const key = parseKey(name, settings.value.notation)
    if (key) return { key, name }
  }
  return undefined
})
const targetKey = computed(() => sourceKey.value ? shiftedKey(sourceKey.value.key, soundingShift.value) : undefined)
const accidentals = computed(() => settings.value.accidentals === 'auto' ? undefined : settings.value.accidentals)
const keys = computed(() => Array.from({ length: 12 }, (_, pitch) => ({ pitch, name: keyName({ pitch, minor: sourceKey.value?.key.minor ?? false }, settings.value.notation, accidentals.value) })))
function capoOption(label: string, fret: number): string {
  if (!sourceKey.value || !targetKey.value) return label
  const gripKey = shiftedKey(targetKey.value, -fret)
  const name = soundingShift.value === fret ? sourceKey.value.name : keyName(gripKey, settings.value.notation, accidentals.value)
  return `${label} · ${name}`
}

function chooseKey(event: Event): void {
  if (!sourceKey.value) return
  const originalSoundingKey = shiftedKey(sourceKey.value.key, originalCapo.value ?? 0)
  let shift = (Number((event.target as HTMLSelectElement).value) - originalSoundingKey.pitch + 12) % 12
  if (shift > 6) shift -= 12
  update({ semitones: shift })
}

const details = computed(() => {
  const { key, capo: fileCapo, time, tempo } = sheet.value.metadata
  const capo = effectiveCapo.value
  const showCapo = props.capoEnabled && (originalCapo.value !== undefined || props.capoFret !== undefined)
  const soundingKeys = capo ? original.value.metadata.key?.map(value => {
    const parsed = parseKey(value, settings.value.notation)
    return parsed ? keyName(shiftedKey(parsed, soundingShift.value), settings.value.notation, accidentals.value) : value
  }) : key
  const format = (label: string, values?: string[]) => values?.some(Boolean) ? `${label}: ${values.filter(Boolean).join(', ')}` : ''
  return [
    format('Tonart', soundingKeys),
    capo && sourceKey.value ? format('Grifftonart', key) : '',
    showCapo && !capo ? 'Ohne Capo' : format('Capo', showCapo ? [`${capo}. Bund`] : fileCapo),
    format('Takt', time),
    format('Tempo', tempo),
  ].filter(Boolean).join(' · ')
})
</script>
<template>
  <article
    class="songbook-sheet"
    aria-label="Liedblatt"
  >
    <header>
      <h2>{{ sheet.title }}</h2>
      <p
        v-for="(subtitle, index) in sheet.metadata.subtitle"
        :key="index"
      >
        {{ subtitle }}
      </p>
      <p v-if="sheet.metadata.artist">
        {{ sheet.metadata.artist.join(', ') }}
      </p>
      <Teleport
        :to="controlsTarget ?? 'body'"
        :disabled="!controlsTarget"
      >
        <div
          v-if="!hideTransposition"
          class="songbook-transpose"
          role="group"
          aria-label="Transponieren"
        >
          <NcButton
            v-if="!controlsTarget"
            :aria-expanded="transposeOpen"
            :aria-controls="`${controlId}-controls`"
            @click="transposeOpen = !transposeOpen"
          >
            Transponieren
          </NcButton>
          <strong v-else>Transponieren</strong>
          <output
            v-if="!controlsTarget && settings.semitones"
            aria-label="Aktive Transposition"
          >{{ settings.semitones > 0 ? '+' : '' }}{{ settings.semitones }} HT</output>
          <NcButton
            v-if="!controlsTarget"
            :disabled="transpositionDisabled || settings.semitones === 0"
            @click="update({ semitones: 0 })"
          >
            Originaltonart
          </NcButton>
          <div
            v-if="controlsTarget || transposeOpen"
            :id="`${controlId}-controls`"
            class="songbook-transpose-controls"
          >
            <label
              v-if="sourceKey"
              :for="`${controlId}-key`"
            >
              <span v-if="!controlsTarget">Zieltonart</span>
              <select
                :id="`${controlId}-key`"
                :aria-label="controlsTarget ? 'Zieltonart' : undefined"
                :title="controlsTarget ? 'Zieltonart' : undefined"
                :value="targetKey?.pitch"
                :disabled="transpositionDisabled"
                @change="chooseKey"
              >
                <option
                  v-for="key in keys"
                  :key="key.pitch"
                  :value="key.pitch"
                >{{ key.name }}</option>
              </select>
            </label>
            <div class="songbook-transpose-steps">
              <NcButton
                :disabled="transpositionDisabled || settings.semitones <= -11"
                aria-label="Einen Halbton tiefer"
                title="Einen Halbton tiefer"
                @click="update({ semitones: settings.semitones - 1 })"
              >
                −
              </NcButton>
              <output aria-label="Transposition">{{ settings.semitones > 0 ? '+' : '' }}{{ settings.semitones }} HT</output>
              <NcButton
                :disabled="transpositionDisabled || settings.semitones >= 11"
                aria-label="Einen Halbton höher"
                title="Einen Halbton höher"
                @click="update({ semitones: settings.semitones + 1 })"
              >
                +
              </NcButton>
            </div>
            <NcButton
              v-if="controlsTarget"
              :disabled="transpositionDisabled || settings.semitones === 0"
              aria-label="Originaltonart"
              @click="update({ semitones: 0 })"
            >
              Original
            </NcButton>
            <component
              :is="controlsTarget ? 'details' : 'div'"
              class="songbook-transpose-options"
            >
              <summary v-if="controlsTarget">
                Weitere Optionen
              </summary>
              <label :for="`${controlId}-accidentals`">Vorzeichen
                <select
                  :id="`${controlId}-accidentals`"
                  :disabled="transpositionDisabled"
                  :value="settings.accidentals"
                  @change="update({ accidentals: ($event.target as HTMLSelectElement).value as Transposition['accidentals'] })"
                >
                  <option value="auto">Automatisch</option><option value="sharp">Kreuze (#)</option><option value="flat">Bs (♭)</option>
                </select>
              </label>
              <label :for="`${controlId}-notation`">Notation der Datei
                <select
                  :id="`${controlId}-notation`"
                  :disabled="transpositionDisabled"
                  :value="settings.notation"
                  @change="update({ notation: ($event.target as HTMLSelectElement).value as Transposition['notation'] })"
                >
                  <option value="international">International (B / B♭)</option><option value="german">Deutsch (H / B)</option>
                </select>
              </label>
            </component>
            <p
              v-if="!controlsTarget && (!transposition || !sourceKey)"
              class="songbook-transpose-hint"
            >
              {{ transposition ? '' : 'Nur Anzeige · Originaldatei bleibt erhalten.' }}
              {{ sourceKey ? '' : 'Keine Tonart angegeben: nutze die Halbton-Schritte.' }}
            </p>
            <p
              v-else-if="!sourceKey"
              class="songbook-transpose-hint"
            >
              Ohne Tonartangabe kannst du in Halbtonschritten transponieren.
            </p>
          </div>
          <p
            v-if="result.unknown.length || result.hasLiteral"
            class="songbook-transpose-hint"
            role="status"
          >
            {{ result.unknown.length ? `Unverändert: ${result.unknown.slice(0, 5).join(', ')}${result.unknown.length > 5 ? ' …' : ''}.` : '' }} {{ result.hasLiteral ? 'Tabulaturen und unformatierte Angaben werden nicht transponiert.' : '' }}
          </p>
        </div>
        <div
          v-if="capoEnabled"
          class="songbook-performance-capo"
        >
          <label :for="`${controlId}-capo`">Capo</label>
          <select
            :id="`${controlId}-capo`"
            :value="capoFret ?? ''"
            @change="chooseCapo"
          >
            <option value="">
              {{ capoOption(originalCapo ? `Liedvorgabe (${originalCapo}. Bund)` : 'Liedvorgabe', originalCapo ?? 0) }}
            </option>
            <option value="0">
              {{ capoOption('Ohne Capo', 0) }}
            </option>
            <option
              v-for="fret in capoFrets"
              :key="fret"
              :value="fret"
            >
              {{ capoOption(`${fret}. Bund`, fret) }}
            </option>
          </select>
          <p
            v-if="!sourceKey"
            class="songbook-transpose-hint"
          >
            Für Grifftonarten braucht das Lied eine Tonartangabe.
          </p>
        </div>
      </Teleport>
      <p class="songbook-sheet-details">
        {{ details }}
      </p>
      <p
        v-if="chordDisplay === 'nashville' && !nashville"
        class="songbook-sheet-details"
        role="status"
      >
        Für Nashville-Zahlen ist eine Tonart im Lied erforderlich. Die Akkordnamen bleiben sichtbar.
      </p>
      <p
        v-if="chordNames?.missingKey"
        class="songbook-sheet-details"
        role="status"
      >
        Für die Umrechnung der Nashville-Zahlen ist eine Tonart im Lied erforderlich. Die Zahlen bleiben sichtbar.
      </p>
    </header>
    <template
      v-for="line in lines"
      :key="line.number"
    >
      <div
        v-if="line.kind === 'blank'"
        class="songbook-sheet-blank"
        aria-hidden="true"
      />
      <h3
        v-else-if="line.kind === 'section' || line.kind === 'comment'"
        class="songbook-sheet-section"
      >
        {{ line.text }}
      </h3>
      <pre
        v-else-if="line.kind === 'literal'"
        class="songbook-sheet-literal"
      >{{ line.text }}</pre>
      <div
        v-else-if="chordDisplay === 'lyrics'"
        class="songbook-sheet-line songbook-sheet-lyrics-only"
        :class="{ 'songbook-sheet-chorus': line.chorus }"
        :data-line="line.number"
        v-text="line.text"
      />
      <div
        v-else
        class="songbook-sheet-line"
        :class="{ 'songbook-sheet-chorus': line.chorus, 'songbook-sheet-instrumental': line.kind === 'instrumental' }"
        :data-line="line.number"
      >
        <span
          v-for="(word, wi) in line.words"
          :key="wi"
          class="songbook-sheet-word"
        ><span
          v-for="(part, pi) in word.parts"
          :key="pi"
          class="songbook-sheet-part"
          :data-offset="part.offset"
        ><span class="songbook-sheet-chord">{{ part.chord || '\u00a0' }}</span><span class="songbook-sheet-lyric">{{ part.text }}</span></span></span>
      </div>
    </template>
    <footer class="songbook-sheet-footer">
      <p
        v-for="(value, index) in sheet.metadata.copyright"
        :key="`copyright-${index}`"
      >
        {{ value }}
      </p>
      <p v-if="sheet.metadata.ccli">
        CCLI: {{ sheet.metadata.ccli.join(', ') }}
      </p>
      <p v-if="sheet.metadata.ccli_license">
        CCLI-Lizenz: {{ sheet.metadata.ccli_license.join(', ') }}
      </p>
      <p
        v-for="(value, index) in sheet.metadata.footer"
        :key="`footer-${index}`"
      >
        {{ value }}
      </p>
    </footer>
  </article>
</template>
