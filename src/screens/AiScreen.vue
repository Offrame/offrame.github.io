<script setup lang="ts">
/* Artificial intelligence inside the device, before it is put in the editor: whether it is good enough, and how long it takes. */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { bring, forgetModels, stillToCome, weightOf } from '../ai/shelf'
import { MODELS, type ModelId } from '../ai/models'
import { canUseGraphics } from '../ai/room'
import { readDevice } from '../lab/device'
import { book, now, wipeBook, writeBook } from '../lab/trials'
import type { Facts } from '../lab/verdict'
import { network } from '../lib/network'
import FollowTrial from '../trials/FollowTrial.vue'
import SharpTrial from '../trials/SharpTrial.vue'
import TalkTrial from '../trials/TalkTrial.vue'
import IconButton from '../ui/IconButton.vue'
import { say, sayError } from '../ui/notice'

const emit = defineEmits<{ leave: [] }>()
const ALL = Object.keys(MODELS) as ModelId[]
const megas = (iBytes: number): string => `${Math.ceil(iBytes / 1e6)} MB`
const iWhole = weightOf(ALL)
const iToCome = ref(iWhole)
const bReady = computed(() => !iToCome.value)
const fBringing = ref<number | null>(null)
const bOnline = ref(navigator.onLine)
const oDevice = shallowRef<Facts>({})
/** The last thing that was being done, if iOS closed the page in the middle of it. */
const sFell = computed(() => (book.trials.at(-1)?.facts.cierre ? book.trials.at(-1)!.name : ''))
const sReport = computed(() => writeBook(book, oDevice.value, network.outside, network.blocked))

const notice = (): void => void (bOnline.value = navigator.onLine)
onMounted(async () => {
  addEventListener('online', notice)
  addEventListener('offline', notice)
  iToCome.value = await stillToCome(ALL).catch(() => iWhole)
  oDevice.value = { ...(await readDevice()), chipParaIA: canUseGraphics() }
})
onBeforeUnmount(() => {
  removeEventListener('online', notice)
  removeEventListener('offline', notice)
})

async function get(): Promise<void> {
  fBringing.value = 0
  const oAwake = await navigator.wakeLock?.request('screen').catch(() => null)
  try {
    // So that the device does not throw them away when it runs short of space
    await navigator.storage?.persist?.()
    await bring(ALL, (fDone) => (fBringing.value = fDone))
    iToCome.value = 0
  } catch (oError) {
    sayError(oError)
    iToCome.value = await stillToCome(ALL).catch(() => iWhole)
  } finally {
    fBringing.value = null
    await oAwake?.release()
  }
}
async function forget(): Promise<void> {
  await forgetModels()
  iToCome.value = iWhole
}
async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(sReport.value)
    say('Copiado')
  } catch {
    say('No se ha podido copiar. Selecciona el texto.', true)
  }
}
</script>

<template>
  <main :aria-busy="!!now">
    <header><IconButton icon="back" label="Volver a privacidad y ajustes" :disabled="!!now" @click="emit('leave')" /><h1>Prueba la IA</h1></header>

    <p v-if="sFell" class="fell" role="status">El navegador cerró la página en «{{ sFell }}». Ya está apuntado: sigue con la prueba siguiente.</p>

    <section>
      <h2>1. Trae los modelos</h2>
      <template v-if="bReady">
        <p>Ya están en este dispositivo. {{ bOnline ? 'Ahora pon el modo avión: verás que todo funciona igual.' : 'Estás sin conexión: todo lo que hagas ahora pasa aquí dentro.' }}</p>
        <button type="button" class="quiet" :disabled="!!now" @click="forget">Quitarlos y liberar {{ megas(iWhole) }}</button>
      </template>
      <template v-else>
        <p>Vienen de la propia página de la app y se quedan en el dispositivo. {{ iToCome < iWhole ? `Faltan ${megas(iToCome)}, lo que ha cambiado en esta versión` : `Son ${megas(iToCome)}` }}: mejor con wifi. Si uno no es exactamente el esperado, no entra.</p>
        <button type="button" class="go" :disabled="fBringing !== null" @click="get">{{ fBringing === null ? 'Descargar los modelos' : `Descargando, ${Math.floor(fBringing * 100)} %` }}</button>
      </template>
    </section>

    <section>
      <h2>2. Subtítulos</h2>
      <TalkTrial :ready="bReady" />
    </section>
    <section>
      <h2>3. Recortar y seguir</h2>
      <FollowTrial :ready="bReady" />
    </section>
    <section>
      <h2>4. Mejorar la resolución</h2>
      <SharpTrial :ready="bReady" />
    </section>

    <section v-if="book.trials.length">
      <h2>5. Pega el registro en el chat</h2>
      <p>Lleva tiempos y tus notas. No lleva lo que dices, ni imágenes, ni los nombres de tus archivos.</p>
      <div class="acts">
        <button type="button" class="go" @click="copy">Copiar el registro</button>
        <button type="button" class="quiet" :disabled="!!now" @click="wipeBook">Empezar de cero</button>
      </div>
      <pre tabindex="0">{{ sReport }}</pre>
    </section>

    <div v-if="now" class="doing" role="status">
      <p><b>{{ now.doing }}</b><span>{{ now.done ? `${Math.floor(now.done * 100)} %` : '' }}</span></p>
      <div class="track"><div :style="{ transform: `scaleX(${now.done})` }" /></div>
    </div>
  </main>
</template>

<style scoped>
main { max-width: 640px; margin: 0 auto; padding: calc(env(safe-area-inset-top) + 4px) var(--edge) calc(env(safe-area-inset-bottom) + 96px); }
header { display: flex; align-items: center; gap: 4px; min-height: 48px; margin-left: -12px; }
h1 { font-size: 1.5rem; font-weight: 750; font-stretch: 112%; letter-spacing: -0.02em; }
section { display: grid; gap: 10px; margin-top: 32px; }
section > :deep(*) { min-width: 0; }
h2 { font-size: 1.25rem; font-weight: 700; font-stretch: 108%; }
section :deep(h3) { font-size: var(--t-body); font-weight: 700; }
section :deep(p) { color: var(--ink-soft); }
section :deep(.go) { min-height: 52px; padding: 0 var(--s-2); border-radius: var(--r-control); background: var(--accent); color: var(--accent-ink); font-size: var(--t-body); font-weight: 750; }
/* What has already been done does not ask for attention */
section :deep(.go.again) { background: var(--paper); color: var(--ink); }
section :deep(.go:disabled) { background: var(--well); color: var(--ink-soft); }
section :deep(.aside) { font-size: var(--t-small); }
section :deep(article) { display: grid; gap: 10px; padding: 14px var(--s-2); border-radius: var(--r-panel); background: var(--paper); }
section :deep(article p) { font-size: var(--t-small); }
section :deep(article + article) { margin-top: 2px; }
section :deep(dl) { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0; }
section :deep(dt) { color: var(--ink-soft); font-size: var(--t-small); font-variant-numeric: tabular-nums; line-height: 1.5rem; }
section :deep(dd) { margin: 0; line-height: 1.5rem; user-select: text; -webkit-user-select: text; }
.quiet { justify-self: start; min-height: 48px; padding: 0 14px; border-radius: var(--r-control); background: var(--paper); font-weight: 650; }
.acts { display: flex; flex-wrap: wrap; gap: 8px; }
.fell { margin-top: 12px; padding: 12px var(--s-2); border-radius: var(--r-panel); background: var(--paper); font-size: var(--t-small); }
pre { margin: 0; padding: var(--s-2); border-radius: var(--r-panel); background: var(--paper); font: 400 0.8125rem / 1.5 var(--font); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }
/* It stays in sight wherever the page is */
.doing { position: fixed; z-index: 5; left: 0; right: 0; bottom: 0; padding: 12px var(--edge) calc(env(safe-area-inset-bottom) + 14px); background: var(--stage); color: #fff; }
.doing p { display: flex; justify-content: space-between; max-width: 600px; margin: 0 auto; }
.doing span { font-variant-numeric: tabular-nums; }
.track { max-width: 600px; height: 4px; margin: 8px auto 0; background: #444; overflow: hidden; }
.track div { height: 100%; background: var(--accent); transform-origin: left; }
</style>
