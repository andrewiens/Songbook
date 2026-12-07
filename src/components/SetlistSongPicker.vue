<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import { listSongs, type Song } from '../services/libraryApi'
import { listSharedSongs } from '../services/shareApi'
const props = defineProps<{ libraryId: number; publicToken?: string; disabled?: boolean; searchId: string; compact?: boolean; includedSongIds?: number[] }>()
const emit = defineEmits<{ add: [song: Song] }>()
const choices = ref<Song[]>([])
const search = ref('')
const input = ref<HTMLInputElement>()
const loading = ref(false)
const error = ref('')
let request: AbortController | undefined
const available = computed(() => choices.value.filter(song => `${song.title}\n${song.artist}\n${song.filename}`.toLocaleLowerCase().includes(search.value.toLocaleLowerCase())))
const included = computed(() => new Set(props.includedSongIds ?? []))
async function load(): Promise<void> {
  request?.abort()
  const pending = request = new AbortController()
  loading.value = true; error.value = ''; choices.value = []
  try {
    const result = props.publicToken ? await listSharedSongs(props.publicToken, pending.signal) : await listSongs(props.libraryId, '', 'title', pending.signal)
    if (!pending.signal.aborted) {
      choices.value = result.songs
      if (result.warnings.length) error.value = 'Einige Lieddateien konnten nicht gelesen werden.'
    }
  } catch { if (!pending.signal.aborted) error.value = 'Lieder konnten nicht geladen werden. Prüfe deine Verbindung und Berechtigung.' }
  finally { if (!pending.signal.aborted) loading.value = false }
}
defineExpose({ focus: () => input.value?.focus() })
onMounted(load)
onBeforeUnmount(() => request?.abort())
</script>
<template>
  <section
    class="songbook-song-picker"
    :class="{ 'songbook-song-picker-compact': compact }"
    :tabindex="compact ? -1 : undefined"
    aria-label="Lieder hinzufügen"
  >
    <h3>Lieder hinzufügen</h3>
    <label
      class="songbook-field"
      :for="searchId"
    >Lied suchen
      <input
        :id="searchId"
        ref="input"
        v-model="search"
        type="search"
        maxlength="200"
      >
    </label>
    <p
      v-if="loading"
      role="status"
    >
      Lieder werden geladen …
    </p>
    <p
      v-if="error"
      class="songbook-error"
      role="alert"
    >
      {{ error }}
    </p>
    <NcButton
      :disabled="loading || disabled"
      @click="load"
    >
      Liedauswahl neu laden
    </NcButton>
    <p v-if="!available.length && !loading && !error">
      Keine passenden Lieder gefunden.
    </p>
    <ul class="songbook-songs songbook-setlist-choices">
      <li
        v-for="song in available"
        :key="song.id"
      >
        <button
          class="songbook-song"
          type="button"
          :disabled="disabled"
          :aria-label="`${song.title} hinzufügen`"
          :aria-describedby="compact && included.has(song.id) ? `${searchId}-included-${song.id}` : undefined"
          :title="compact ? song.title : undefined"
          @click="emit('add', song)"
        >
          <template v-if="compact">
            <span class="songbook-picker-title">{{ song.title }}</span>
            <span
              v-if="included.has(song.id)"
              :id="`${searchId}-included-${song.id}`"
              class="songbook-picker-included"
              role="img"
              aria-label="Bereits in der Setliste"
              title="Bereits in der Setliste"
            >✓</span>
          </template>
          <template v-else>
            <strong>＋ {{ song.title }}</strong><span>{{ [song.artist, song.key].filter(Boolean).join(' · ') }}</span>
          </template>
        </button>
      </li>
    </ul>
  </section>
</template>
