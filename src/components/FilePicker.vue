<script setup lang="ts">
/* A file from the gallery. It is only held while the page is open. */
const { name, hint, accept, file } = defineProps<{ name: string; hint: string; accept: string; file: File | null }>()
const emit = defineEmits<{ pick: [File] }>()

const sizeOf = (oFile: File): string => `${(oFile.size / 1e6).toFixed(1).replace('.', ',')} MB`
function choose(oEvent: Event): void {
  const oInput = oEvent.target as HTMLInputElement
  const oFile = oInput.files?.[0]
  if (oFile) emit('pick', oFile)
  // So that choosing the same file again is noticed
  oInput.value = ''
}
</script>

<template>
  <label class="picker" :class="{ chosen: file }">
    <input class="only-read" type="file" :accept="accept" @change="choose" />
    <span class="name">{{ name }}</span>
    <span class="hint">{{ file ? `Listo, ${sizeOf(file)}` : hint }}</span>
    <span class="act">{{ file ? 'Cambiar' : 'Elegir' }}</span>
  </label>
</template>

<style scoped>
.picker { display: grid; grid-template-columns: 1fr auto; align-items: center; column-gap: var(--s-2); min-height: 72px; padding: 12px var(--s-2); border-radius: var(--r-panel); background: var(--paper); cursor: pointer; }
.picker:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: 2px; }
.name { font-size: var(--t-lead); font-weight: 700; font-stretch: 108%; }
.hint { grid-row: 2; font-size: var(--t-small); color: var(--ink-soft); }
.act { grid-row: 1 / 3; grid-column: 2; font-weight: 650; text-decoration: underline; text-underline-offset: 4px; }
</style>
