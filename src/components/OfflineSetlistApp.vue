<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script setup lang="ts">
import { onMounted, shallowRef, ref } from 'vue'
import PerformanceView from './PerformanceView.vue'
import { deleteOfflinePerformance, readOfflinePerformance, type OfflinePerformance } from '../services/performanceCache'

const entry = shallowRef<OfflinePerformance>()
const performing = ref(false)
const loading = ref(true)
const error = ref('')
const key = location.hash.slice(1)

async function open(): Promise<void> {
  try {
    entry.value = await readOfflinePerformance(key)
    performing.value = Boolean(entry.value)
  } catch {
    error.value = 'Der Offline-Speicher konnte nicht geöffnet werden.'
  } finally { loading.value = false }
}

async function remove(): Promise<void> {
  try {
    await deleteOfflinePerformance(key)
    entry.value = undefined
  } catch { error.value = 'Die Offline-Kopie konnte nicht gelöscht werden.' }
}

onMounted(open)
</script>

<template>
  <h1>Songbook offline</h1>
  <p
    v-if="loading"
    role="status"
  >
    Offline-Auftritt wird geladen …
  </p>
  <p
    v-else-if="error"
    role="alert"
  >
    {{ error }}
  </p>
  <template v-else-if="entry">
    <h2>{{ entry.setlist.name }}</h2>
    <button
      type="button"
      @click="open"
    >
      Auftritt starten
    </button>
    <button
      type="button"
      @click="remove"
    >
      Offline-Kopie löschen
    </button>
    <PerformanceView
      v-if="performing"
      :setlist-id="entry.setlist.id"
      :offline-performance="entry"
      @close="performing = false"
    />
  </template>
  <p v-else>
    Diese Offline-Kopie ist auf diesem Gerät nicht verfügbar.
  </p>
</template>
