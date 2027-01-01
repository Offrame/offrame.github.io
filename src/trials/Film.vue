<script setup lang="ts">
/* A video that has just been made. It lives in the memory of the page, and only leaves it if it is saved. */
import { computed, onBeforeUnmount, watch } from 'vue'
import { sayError } from '../ui/notice'

const { movie, name } = defineProps<{ movie: Blob; name: string }>()
const sAddress = computed(() => URL.createObjectURL(movie))
watch(sAddress, (_, sOld) => URL.revokeObjectURL(sOld))
onBeforeUnmount(() => URL.revokeObjectURL(sAddress.value))

async function save(): Promise<void> {
  const oFile = new File([movie], `${name}.mp4`, { type: 'video/mp4' })
  try {
    if (navigator.canShare?.({ files: [oFile] })) await navigator.share({ files: [oFile] })
    else Object.assign(document.createElement('a'), { href: sAddress.value, download: oFile.name }).click()
  } catch (oError) {
    if ((oError as Error).name !== 'AbortError') sayError(oError)
  }
}
</script>

<template>
  <figure>
    <!-- From its first instant: the iPhone leaves it black until it is played -->
    <video :key="sAddress" :src="`${sAddress}#t=0.01`" preload="auto" controls playsinline loop />
    <button type="button" @click="save">Guardar</button>
  </figure>
</template>

<style scoped>
figure { display: grid; justify-items: start; gap: 8px; margin: 0; }
video { width: 100%; max-height: 66vh; border-radius: var(--r-control); background: var(--stage); object-fit: contain; }
button { min-height: 44px; font-weight: 650; text-decoration: underline; text-underline-offset: 4px; }
</style>
