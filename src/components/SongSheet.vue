<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import { parseChordPro } from '../chordpro/parse'
import { chordNamesSheet, keyName, nashvilleSheet, originalTransposition, parseKey, shiftedKey, transposeSheet, type ChordDisplay, type Transposition } from '../chordpro/transpose'
const props = defineProps<{ content: string; filename?: string; songId?: number; transposition?: Transposition; controlsTarget?: HTMLElement; chordDisplay?: ChordDisplay }>()
const emit = defineEmits<{ 'update:transposition': [value: Transposition] }>()
const local = ref(originalTransposition())
const settings = computed(() => props.transposition ?? local.value)
const controlId = useId()
const transposeOpen = ref(false)
function update(value: Partial<Transposition>): void {
  local.value = { ...settings.value, ...value }
  emit('update:transposition', local.value)
}
watch(() => props.songId, () => { local.value = originalTransposition() })
const original = computed(() => parseChordPro(props.content, props.filename || 'Neues Lied'))
const chordNames = computed(() => props.chordDisplay === 'chords' ? chordNamesSheet(original.value, settings.value) : undefined)
const result = computed(() => transposeSheet(chordNames.value?.sheet ?? original.value, settings.value))
const nashville = computed(() => props.chordDisplay === 'nashville' ? nashvilleSheet(result.value.sheet, settings.value.notation) : undefined)
const sheet = computed(() => nashville.value ?? result.value.sheet)
const lines = computed(() => props.chordDisplay === 'lyrics' ? sheet.value.lines.filter(line => line.kind !== 'instrumental' && line.kind !== 'literal') : sheet.value.lines)
const sourceKey = computed(() => original.value.metadata.key?.map(value => parseKey(value, settings.value.notation)).find(value => value !== undefined))
const targetKey = computed(() => sourceKey.value ? shiftedKey(sourceKey.value, settings.value.semitones) : undefined)
const keys = computed(() => Array.from({ length: 12 }, (_, pitch) => ({ pitch, name: keyName({ pitch, minor: sourceKey.value?.minor ?? false }, settings.value.notation, settings.value.accidentals === 'auto' ? undefined : settings.value.accidentals) })))
function chooseKey(event: Event): void {
  if (!sourceKey.value) return
  let shift = (Number((event.target as HTMLSelectElement).value) - sourceKey.value.pitch + 12) % 12
  if (shift > 6) shift -= 12
  update({ semitones: shift })
}

const details = computed(() => ['key', 'capo', 'time', 'tempo'].filter(key => sheet.value.metadata[key]?.some(value => value.trim())).map(key => `${({ key: 'Tonart', capo: 'Capo', time: 'Takt', tempo: 'Tempo' } as Record<string, string>)[key]}: ${sheet.value.metadata[key]!.filter(Boolean).join(', ')}`).join(' · '))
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
            :disabled="settings.semitones === 0"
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
                :disabled="settings.semitones <= -11"
                aria-label="Einen Halbton tiefer"
                title="Einen Halbton tiefer"
                @click="update({ semitones: settings.semitones - 1 })"
              >
                −
              </NcButton>
              <output aria-label="Transposition">{{ settings.semitones > 0 ? '+' : '' }}{{ settings.semitones }} HT</output>
              <NcButton
                :disabled="settings.semitones >= 11"
                aria-label="Einen Halbton höher"
                title="Einen Halbton höher"
                @click="update({ semitones: settings.semitones + 1 })"
              >
                +
              </NcButton>
            </div>
            <NcButton
              v-if="controlsTarget"
              :disabled="settings.semitones === 0"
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
                  :value="settings.accidentals"
                  @change="update({ accidentals: ($event.target as HTMLSelectElement).value as Transposition['accidentals'] })"
                >
                  <option value="auto">Automatisch</option><option value="sharp">Kreuze (#)</option><option value="flat">Bs (♭)</option>
                </select>
              </label>
              <label :for="`${controlId}-notation`">Notation der Datei
                <select
                  :id="`${controlId}-notation`"
                  :value="settings.notation"
                  @change="update({ notation: ($event.target as HTMLSelectElement).value as Transposition['notation'] })"
                >
                  <option value="international">International (B / B♭)</option><option value="german">Deutsch (H / B)</option>
                </select>
              </label>
            </component>
            <p
              v-if="!controlsTarget"
              class="songbook-transpose-hint"
            >
              Nur Anzeige · Originaldatei bleibt erhalten.{{ sourceKey ? '' : ' Keine Tonart angegeben: nutze die Halbton-Schritte.' }}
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
