<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, shallowRef } from 'vue'
import CheckRow from './components/CheckRow.vue'
import FilePicker from './components/FilePicker.vue'
import { APP_NAME } from './config'
import { checkCollage, checkLayers, checkPhoto, checkStorage, checkVideo, type Outcome, type Progress } from './lab/checks'
import { readDevice } from './lab/device'
import { clearJournal, readJournal, writeJournal, type CheckId } from './lab/journal'
import { CHECKS, writeReport } from './lab/report'
import type { Facts } from './lab/verdict'
import { network } from './lib/network'

const oJournal = reactive(readJournal(localStorage))
const oDevice = shallowRef<Facts>({})
const oPhoto = shallowRef<File | null>(null)
const oVideo = shallowRef<File | null>(null)
const oStage = ref<HTMLCanvasElement>()
const oRunning = ref<{ id: CheckId; done: number; doing: string } | null>(null)
const mOutputs = reactive<Partial<Record<'photo' | 'video' | 'collage', { url: string; file: File }>>>({})
const sCopied = ref('')

const aFell = computed(() => CHECKS.filter(({ id: sId }) => oJournal.results[sId]?.facts.cierre))
const bFinished = computed(() => CHECKS.every(({ id: sId }) => oJournal.results[sId]))
const aReady = computed(() => CHECKS.filter(({ needs: sNeeds }) => !sNeeds || (sNeeds === 'photo' ? oPhoto.value : oVideo.value)))
const sReport = computed(() => writeReport(oJournal, oDevice.value, network.outside))

onMounted(async () => (oDevice.value = await readDevice()))

function keep(sKind: 'photo' | 'video' | 'collage', oBlob: Blob): void {
  const oOld = mOutputs[sKind]
  if (oOld) URL.revokeObjectURL(oOld.url)
  const oFile = new File([oBlob], sKind === 'photo' ? 'prueba.jpg' : `prueba-${sKind}.mp4`, { type: oBlob.type })
  mOutputs[sKind] = { url: URL.createObjectURL(oFile), file: oFile }
}
async function perform(sId: CheckId, tell: Progress): Promise<Outcome> {
  if (sId === 'storage') return checkStorage(tell)
  if (sId === 'photo') return checkPhoto(oPhoto.value!, tell)
  if (sId === 'layers') return checkLayers(oPhoto.value!, tell)
  if (sId === 'video') return checkVideo(oVideo.value!, tell)
  await nextTick()
  return checkCollage(oVideo.value!, oStage.value!, tell)
}

async function start(): Promise<void> {
  // The screen going off would stop everything
  const oAwake = await navigator.wakeLock?.request('screen').catch(() => null)
  try {
    for (const { id: sId } of aReady.value) {
      delete oJournal.results[sId]
      oJournal.running = sId
      writeJournal(localStorage, oJournal)
      oRunning.value = { id: sId, done: 0, doing: 'Empezando' }
      // Let the screen say what is about to happen before the hard work begins
      await new Promise((fnResolve) => setTimeout(fnResolve, 120))
      try {
        const { output: oOutput, ...oResult } = await perform(sId, (fDone, sWhat) => (oRunning.value = { id: sId, done: fDone, doing: sWhat }))
        oJournal.results[sId] = oResult
        if (oOutput && (sId === 'photo' || sId === 'video' || sId === 'collage')) keep(sId, oOutput)
      } catch (oError) {
        const sWhy = oError instanceof Error ? oError.message : String(oError)
        oJournal.results[sId] = { verdict: 'bad', text: `No ha podido: ${sWhy}`, facts: { error: sWhy } }
      }
      delete oJournal.running
      writeJournal(localStorage, oJournal)
    }
  } finally {
    oRunning.value = null
    await oAwake?.release()
  }
}

async function save(sKind: 'photo' | 'video' | 'collage'): Promise<void> {
  const oOutput = mOutputs[sKind]
  if (!oOutput) return
  if (navigator.canShare?.({ files: [oOutput.file] })) {
    await navigator.share({ files: [oOutput.file] }).catch(() => {})
    return
  }
  Object.assign(document.createElement('a'), { href: oOutput.url, download: oOutput.file.name }).click()
}
function judgeLook(sKind: 'photo' | 'video', bRight: boolean): void {
  oJournal.looks = { ...oJournal.looks, [sKind]: bRight }
  writeJournal(localStorage, oJournal)
}
async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(sReport.value)
    sCopied.value = 'Copiado. Pégalo en el chat.'
  } catch {
    sCopied.value = 'No se ha podido copiar. Selecciona el texto de abajo.'
  }
}
function wipe(): void {
  clearJournal(localStorage)
  oJournal.results = {}
  delete oJournal.looks
  for (const sKind of ['photo', 'video', 'collage'] as const) {
    const oOutput = mOutputs[sKind]
    if (oOutput) URL.revokeObjectURL(oOutput.url)
    delete mOutputs[sKind]
  }
  sCopied.value = ''
}
</script>

<template>
  <main>
    <header>
      <span class="brand">{{ APP_NAME }}</span>
      <span class="net" :class="{ leak: network.outside }">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5.5c0 4.4-2.9 7.7-7 9.500-4.100-1.800-7-5.100-7-9.500V6z" /><path v-if="!network.outside" d="M9 12l2.200 2.200L15.300 10" /></svg>
        {{ network.outside === 1 ? '1 conexión' : `${network.outside} conexiones` }}
      </span>
    </header>

    <h1>¿Cuánto aguanta este dispositivo?</h1>
    <p class="lead">Elige una foto y un vídeo tuyos. Se usan aquí mismo: no se guardan ni se envían a ningún sitio.</p>

    <p v-if="aFell.length" class="fell" role="status">
      El navegador cerró la página en «{{ aFell[0].name }}» y ya está apuntado. Elige otra vez los archivos y repite solo si quieres confirmarlo.
    </p>

    <section class="files" aria-label="Archivos de prueba">
      <FilePicker name="Foto" hint="La más grande que tengas, mejor de 48 MP" accept="image/*" :file="oPhoto" @pick="oPhoto = $event" />
      <FilePicker name="Vídeo" hint="En 4K y de 10 segundos o más" accept="video/*" :file="oVideo" @pick="oVideo = $event" />
      <p class="tip">Si el selector tiene «Opciones», elige «Actual» para que iOS no los comprima.</p>
    </section>

    <button class="go" type="button" :disabled="!!oRunning || (!oPhoto && !oVideo)" @click="start">
      {{ oRunning ? 'Probando, no cierres la página' : bFinished ? 'Repetir la prueba' : 'Empezar la prueba' }}
    </button>

    <section class="checks" aria-label="Pruebas">
      <ol aria-live="polite">
        <CheckRow v-for="oCheck in CHECKS" :key="oCheck.id" :name="oCheck.name" :result="oJournal.results[oCheck.id]" :done="oRunning?.id === oCheck.id ? oRunning.done : null" :doing="oRunning?.doing ?? ''" />
      </ol>
      <canvas v-show="oRunning?.id === 'collage'" ref="oStage" class="stage" />
    </section>

    <section v-if="mOutputs.photo || mOutputs.video" class="outputs">
      <h2>Mira cómo han salido</h2>
      <p>Compáralos con los originales. Llevan un poco más de contraste y color a propósito.</p>
      <figure v-if="mOutputs.photo">
        <img :src="mOutputs.photo.url" alt="Tu foto, exportada" />
        <figcaption>
          <button type="button" class="quiet" :aria-pressed="oJournal.looks?.photo === true" @click="judgeLook('photo', true)">Se ve bien</button>
          <button type="button" class="quiet" :aria-pressed="oJournal.looks?.photo === false" @click="judgeLook('photo', false)">Se ve rara</button>
          <button type="button" class="quiet push" @click="save('photo')">Guardar</button>
        </figcaption>
      </figure>
      <figure v-if="mOutputs.video">
        <video :src="mOutputs.video.url" controls playsinline loop />
        <figcaption>
          <button type="button" class="quiet" :aria-pressed="oJournal.looks?.video === true" @click="judgeLook('video', true)">Se ve bien</button>
          <button type="button" class="quiet" :aria-pressed="oJournal.looks?.video === false" @click="judgeLook('video', false)">Se ve raro</button>
          <button type="button" class="quiet push" @click="save('video')">Guardar</button>
        </figcaption>
      </figure>
    </section>

    <section v-if="Object.keys(oJournal.results).length && !oRunning" class="report">
      <h2>Informe</h2>
      <p>Solo lleva cifras. Cópialo y pégalo en el chat.</p>
      <div class="acts">
        <button type="button" class="go slim" @click="copy">Copiar informe</button>
        <button type="button" class="quiet" @click="wipe">Borrar resultados</button>
      </div>
      <p role="status" class="copied">{{ sCopied }}</p>
      <pre tabindex="0">{{ sReport }}</pre>
    </section>
  </main>
</template>

<style scoped>
main { max-width: 560px; margin: 0 auto; padding: calc(env(safe-area-inset-top) + var(--s-1)) var(--edge) calc(env(safe-area-inset-bottom) + var(--s-6)); }
header { display: flex; align-items: center; justify-content: space-between; min-height: var(--touch); }
.brand { font-size: var(--t-lead); font-weight: 700; font-stretch: 112%; }
.net { display: flex; align-items: center; gap: var(--s-1); font-size: var(--t-small); font-weight: 500; font-variant-numeric: tabular-nums; }
.leak { color: var(--bad); font-weight: 700; }
h1 { margin-top: var(--s-3); font-size: var(--t-title); font-weight: 750; font-stretch: 112%; line-height: 1.08; letter-spacing: -0.02em; text-wrap: balance; }
h2 { font-size: 1.25rem; font-weight: 700; font-stretch: 108%; }
.lead { margin-top: 12px; font-size: var(--t-lead); color: var(--ink-soft); }
.fell { margin-top: var(--s-2); padding: 12px var(--s-2); border-radius: var(--r-panel); background: var(--paper); font-size: var(--t-small); }
.files { display: grid; gap: var(--s-1); margin-top: var(--s-3); }
.tip { font-size: var(--t-small); color: var(--ink-soft); }
.go { width: 100%; min-height: 56px; margin-top: var(--s-2); padding: 0 var(--s-2); border-radius: var(--r-control); background: var(--accent); color: var(--accent-ink); font-size: var(--t-lead); font-weight: 750; }
.go:disabled { background: var(--well); color: var(--ink-soft); }
.slim { width: auto; min-height: var(--touch); margin: 0; font-size: var(--t-body); padding: 0 var(--s-3); }
.checks { margin-top: var(--s-3); padding: 0 var(--s-2); border-radius: var(--r-panel); background: var(--paper); }
.checks li:first-child { border-top: 0; }
.stage { display: block; width: 60%; margin: 0 auto; padding-bottom: var(--s-2); }
.outputs, .report { margin-top: var(--s-4); }
.outputs p, .report > p { margin-top: var(--s-half); font-size: var(--t-small); color: var(--ink-soft); }
figure { margin: var(--s-2) 0 0; background: var(--paper); border-radius: var(--r-panel); overflow: hidden; }
figure img, figure video { display: block; width: 100%; max-height: 70vh; object-fit: contain; background: var(--stage); }
figcaption { display: flex; flex-wrap: wrap; gap: var(--s-1); padding: 12px; }
.quiet { min-height: var(--touch); padding: 0 14px; border-radius: var(--r-control); background: var(--ground); font-weight: 600; }
.quiet[aria-pressed='true'] { background: var(--ink); color: var(--paper); }
.push { margin-left: auto; }
.report .quiet { background: var(--well); }
.acts { display: flex; flex-wrap: wrap; gap: var(--s-1); margin-top: var(--s-2); }
.copied { min-height: 1.4em; }
pre { margin: var(--s-1) 0 0; padding: var(--s-2); border-radius: var(--r-panel); background: var(--paper); font: 400 0.8125rem / 1.5 var(--font); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }
</style>
