<script setup lang="ts">
/* The photo is made while the person is choosing. That way the weight that is shown is the real one and, when they
   press, it is already there: phones only let a photo be saved right after a touch. */
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { composePhoto, release } from '../engine/export-photo'
import { exportPsd, psdSize } from '../engine/export-psd'
import { Renderer } from '../engine/renderer'
import { handOver } from '../lib/handover'
import { dressJpeg, momentOf, only, type FactId, type Facts } from '../project/facts'
import { filmSeconds } from '../film/strip'
import { voicesOf } from '../film/voices'
import { movieSize } from '../movie/pace'
import { heardIn, isWide, movingIn, secondsOf } from '../project/model'
import { fileName, notesOf, type FileType } from '../project/photos'
import { listProjects } from '../project/session'
import { sourcesOf } from '../project/sources'
import { keepAsTemplate } from '../project/templates'
import { clock } from '../ui/clock'
import Dialog from '../ui/Dialog.vue'
import { say, sayError } from '../ui/notice'
import { useSession } from './desk'

const emit = defineEmits<{ close: [] }>()
const oSession = useSession()

type Format = Exclude<FileType, 'video/mp4'>
const FORMATS: { type: Format; name: string; hint: string }[] = [
  { type: 'image/jpeg', name: 'JPG', hint: 'Para compartir en cualquier sitio.' },
  { type: 'image/png', name: 'PNG', hint: 'Conserva la transparencia y no pierde nada. Pesa más.' },
  { type: 'image/webp', name: 'WebP', hint: 'Como el JPG, pero pesa menos.' },
  { type: 'psd', name: 'PSD', hint: 'Con sus capas, para abrirlo en Photoshop y otros programas. Los textos van como imagen y los ajustes, ya hechos.' },
]
const QUALITIES = [{ name: 'Máxima', value: 0.98 }, { name: 'Alta', value: 0.92 }, { name: 'Media', value: 0.8 }, { name: 'Ligera', value: 0.6 }]
const FACTS: { id: FactId; name: string }[] = [{ id: 'place', name: 'Lugar donde se hizo' }, { id: 'phone', name: 'Modelo de móvil' }]

// ---- The collage in movement -------------------------------------------------------------------

/** What comes out is all of it, and not only the instant of a film that is being looked at. */
const oWhole = oSession.whole.value
const bFilm = !!oWhole.film
const bMoves = bFilm || movingIn(oWhole).length > 0
/** In movement or still: what has videos is for seeing them. */
const bMovie = ref(bMoves)
const MOVIES = [{ name: '4K', short: 2160 }, { name: '1080p', short: 1080 }, { name: '720p', short: 720 }]
const aMovies = MOVIES.map(({ name: sName, short: iShort }) => ({ name: sName, ...movieSize(oWhole, iShort) }))
/** Some of its videos were recorded with more than thirty pictures a second. */
const bSmooth = bFilm && oWhole.layers.some((oLayer) => oLayer.kind === 'photo' && (oLayer.clip?.rate ?? 0) * (oLayer.take?.speed ?? 1) > 45)
const oMovie = reactive({ size: 1, quality: 1, rate: 30, making: false })
const fLong = bFilm ? filmSeconds(oWhole) : secondsOf(oWhole)
const sSound = computed(() => {
  if (bFilm) return voicesOf(oWhole).length ? 'con sonido' : 'sin sonido'
  const { sound: oSound } = oWhole
  const oHeard = heardIn(oWhole)
  return oSound?.kind === 'file' ? `con el sonido de ${oSound.name}` : oHeard ? `con el sonido de ${oHeard.name}` : 'sin sonido'
})
/** It takes a while and uses the whole phone: it is made when it is asked for, and not while choosing. */
async function makeVideo(): Promise<void> {
  const iMine = ++iRound
  oStop.abort()
  oStop = new AbortController()
  oReady.value = null
  sFailed.value = sNote.value = ''
  fDone.value = 0
  oMovie.making = true
  try {
    const { makeMovie } = await import('../movie/make')
    const { blob: oBlob, mute: sMute } = await makeMovie(oWhole, aMovies[oMovie.size], oMovie.quality, (fShare) => iMine === iRound && (fDone.value = fShare), oStop.signal, oMovie.rate)
    if (iMine !== iRound) return
    fDone.value = 1
    sNote.value = sMute ?? ''
    oReady.value = new File([oBlob], fileName(oSession.name.value, 'video/mp4'), { type: 'video/mp4' })
  } catch (oError) {
    if (iMine !== iRound || (oError as Error).name === 'AbortError') return
    sFailed.value = `No se ha podido crear: ${oError instanceof Error ? oError.message : oError}`
  } finally {
    if (iMine === iRound) oMovie.making = false
  }
}
function stopVideo(): void {
  iRound++
  oStop.abort()
  oMovie.making = false
  fDone.value = 0
}

// How it was done last time. It says nothing about any photo
const SHELF = 'offrame.export'
/** Of a film, the photo of an instant has no layers, and with what every place takes it is enough. */
const aFormats = FORMATS.filter(({ type: sType }) => !bFilm || sType === 'image/jpeg' || sType === 'image/png')
const oChoice = reactive({ type: 'image/jpeg' as Format, quality: 1, keep: [] as FactId[], ...remembered() })
function remembered(): object {
  try {
    return JSON.parse(localStorage.getItem(SHELF) ?? '{}')
  } catch {
    return {}
  }
}
const iSize = ref(0)
const aSizes = computed(() => {
  // With its layers apart it weighs as many times more as there are layers
  const { w, h } = oChoice.type === 'psd' ? psdSize(oSession.doc.value, oSession.doc.value.layers.length) : oSession.doc.value
  return [{ name: 'Original', longest: Infinity }, { name: 'Mediano', longest: 2160 }, { name: 'Pequeño', longest: 1440 }].map(({ name: sName, longest: iLongest }) => {
    const fScale = Math.min(1, iLongest / Math.max(w, h))
    return { name: sName, w: Math.max(1, Math.round(w * fScale)), h: Math.max(1, Math.round(h * fScale)), same: iLongest !== Infinity && fScale === 1 }
  })
})
const oFacts = shallowRef<Facts>({})
const aFacts = computed(() => FACTS.filter(({ id: sId }) => (sId === 'phone' ? oFacts.value.phone || oFacts.value.maker : oFacts.value[sId])))
const bWebp = ref(true)
const fDone = ref(0)
const oReady = shallowRef<File | null>(null)
const sFailed = ref('')
const sNote = ref('')

async function makePsd(iMine: number): Promise<void> {
  oStop.abort()
  oStop = new AbortController()
  if (oPage) release(oPage)
  oPage = null
  fDone.value = 0
  const { w, h } = aSizes.value[iSize.value]
  const oRenderer = new Renderer(undefined, isWide(oSession.doc.value))
  try {
    const oBlob = await exportPsd(oRenderer, sourcesOf(oSession.doc.value, true), { w, h }, (fShare) => iMine === iRound && (fDone.value = fShare), oStop.signal)
    if (iMine !== iRound) return
    fDone.value = 1
    oReady.value = new File([oBlob], fileName(oSession.name.value, 'psd'), { type: oBlob.type })
  } finally {
    oRenderer.dispose()
  }
}

/** The instant of the film that is being looked at. */
async function stillOf({ w, h }: { w: number; h: number }, oSignal: AbortSignal): Promise<OffscreenCanvas> {
  const { FilmScene } = await import('../film/film-scene')
  const oScene = await FilmScene.open(oWhole, { w, h }, undefined, oSignal)
  try {
    const oSheet = new OffscreenCanvas(w, h)
    for await (const show of oScene.run(() => [oSession.time.value])) {
      show()
      oSheet.getContext('2d')!.drawImage(oScene.canvas, 0, 0)
    }
    return oSheet
  } finally {
    oScene.close()
  }
}
let oPage: OffscreenCanvas | null = null
let bPaper = false
let oStop = new AbortController()
let iRound = 0
/** Builds the picture again only when it has to: changing the quality uses the one that is already made. */
async function make(bAgain: boolean): Promise<void> {
  const iMine = ++iRound
  oReady.value = null
  sFailed.value = ''
  const bWhite = oChoice.type === 'image/jpeg'
  try {
    if (oChoice.type === 'psd') return await makePsd(iMine)
    if (bAgain || !oPage || (bPaper && !bWhite)) {
      oStop.abort()
      oStop = new AbortController()
      if (oPage) release(oPage)
      oPage = null
      fDone.value = 0
      const oSize = aSizes.value[iSize.value]
      const oRenderer = bFilm ? null : new Renderer(undefined, isWide(oSession.doc.value))
      try {
        const oMade = oRenderer ? await composePhoto(oRenderer, sourcesOf(oSession.doc.value), { w: oSize.w, h: oSize.h }, undefined, (fShare) => iMine === iRound && (fDone.value = fShare * 0.9), oStop.signal) : await stillOf(oSize, oStop.signal)
        if (iMine !== iRound) return release(oMade)
        oPage = oMade
        bPaper = false
      } finally {
        oRenderer?.dispose()
      }
    }
    if (bWhite && !bPaper) {
      // A JPG has no transparency: what is see-through comes out white
      const oPen = oPage.getContext('2d')!
      oPen.globalCompositeOperation = 'destination-over'
      oPen.fillStyle = '#fff'
      oPen.fillRect(0, 0, oPage.width, oPage.height)
      bPaper = true
    }
    fDone.value = 0.92
    let oBlob = await oPage.convertToBlob({ type: oChoice.type, quality: QUALITIES[oChoice.quality].value })
    if (bWhite) oBlob = await dressJpeg(oBlob, { ...only(oFacts.value, oChoice.keep), ...momentOf(new Date()) })
    if (iMine !== iRound) return
    fDone.value = 1
    oReady.value = new File([oBlob], fileName(oSession.name.value, oChoice.type), { type: oChoice.type })
  } catch (oError) {
    if (iMine !== iRound || (oError as Error).name === 'AbortError') return
    sFailed.value = `No se ha podido crear: ${oError instanceof Error ? oError.message : oError}`
  }
}

onMounted(async () => {
  const oProbe = new OffscreenCanvas(1, 1)
  oProbe.getContext('2d')
  bWebp.value = (await oProbe.convertToBlob({ type: 'image/webp' })).type === 'image/webp'
  if (!aFormats.some(({ type: sType }) => sType === oChoice.type) || (!bWebp.value && oChoice.type === 'image/webp')) oChoice.type = 'image/jpeg'
  // A collage was not taken anywhere, nor with any phone: its photos were
  const oFirst = oSession.doc.value.grid || bFilm ? undefined : oSession.doc.value.layers.find((oLayer) => oLayer.kind === 'photo')
  if (oFirst?.kind === 'photo') oFacts.value = (await notesOf(oFirst.picture).catch(() => null))?.facts ?? {}
  watch([() => oChoice.type, () => oChoice.quality, () => oChoice.keep], () => {
    localStorage.setItem(SHELF, JSON.stringify(oChoice))
    if (!bMovie.value) void make(false)
  })
  watch(iSize, () => void make(true))
  // What was made with other choices is no longer what is asked for
  watch([() => oMovie.size, () => oMovie.quality, () => oMovie.rate], () => {
    stopVideo()
    oReady.value = null
    sFailed.value = sNote.value = ''
  })
  watch(bMovie, (bNow) => {
    stopVideo()
    oReady.value = null
    sFailed.value = sNote.value = ''
    if (!bNow) void make(true)
  })
  if (!bMovie.value) void make(true)
})
onBeforeUnmount(() => {
  iRound++
  oStop.abort()
  if (oPage) release(oPage)
})

const bKeeping = ref(false)
/** The same design, to be used again with other photos. */
async function keepDesign(): Promise<void> {
  bKeeping.value = true
  try {
    oSession.saveSoon()
    await oSession.flush()
    const oCard = (await listProjects()).find(({ id: sId }) => sId === oSession.id)
    if (oCard) await keepAsTemplate(oCard)
    say('Guardado. Está en el menú, en Plantillas')
  } catch (oError) {
    sayError(oError)
  } finally {
    bKeeping.value = false
  }
}
const sWeight = computed(() => {
  if (!oReady.value) return sFailed.value || (bMovie.value && !oMovie.making) ? '' : `${bMovie.value ? 'Creando' : 'Preparando'}, ${Math.round(fDone.value * 100)} %`
  const fMegas = oReady.value.size / 1e6
  return fMegas < 1 ? `${Math.max(1, Math.round(oReady.value.size / 1e3))} KB` : `${fMegas.toFixed(1).replace('.', ',')} MB`
})
const sFormat = computed(() => FORMATS.find(({ type: sType }) => sType === oChoice.type)!)
function pickFormat(sType: Format): void {
  bMovie.value = false
  oChoice.type = sType
}
const toggleFact = (sId: FactId): void => {
  oChoice.keep = oChoice.keep.includes(sId) ? oChoice.keep.filter((sOne) => sOne !== sId) : [...oChoice.keep, sId]
}
async function save(): Promise<void> {
  const oFile = oReady.value
  if (!oFile) return
  try {
    if (!(await handOver(oFile))) return
    say(bMovie.value ? 'Vídeo listo' : 'Foto lista')
    emit('close')
  } catch (oError) {
    sayError(oError)
  }
}
</script>

<template>
  <Dialog title="Exportar" :busy="oMovie.making" @close="emit('close')">
    <div role="radiogroup" aria-label="Formato" :class="bFilm ? 'three' : bMoves ? 'five' : 'four'">
      <button v-if="bMoves" type="button" role="radio" :aria-checked="bMovie" @click="bMovie = true">MP4</button>
      <button v-for="oOne in aFormats" :key="oOne.type" type="button" role="radio" :aria-checked="!bMovie && oOne.type === oChoice.type" :disabled="oOne.type === 'image/webp' && !bWebp" @click="pickFormat(oOne.type)">{{ oOne.name }}</button>
    </div>
    <template v-if="bMovie">
      <p class="hint">Dura {{ clock(fLong) }}, {{ sSound }}.</p>

      <h3>Tamaño</h3>
      <div role="radiogroup" aria-label="Tamaño" class="three">
        <button v-for="(oOne, iOne) in aMovies" :key="oOne.name" type="button" role="radio" class="tall" :aria-checked="iOne === oMovie.size" @click="oMovie.size = iOne"><span>{{ oOne.name }}</span><small>{{ oOne.w }} × {{ oOne.h }}</small></button>
      </div>

      <div class="title"><h3>Calidad</h3><span aria-live="polite">{{ sWeight }}</span></div>
      <div role="radiogroup" aria-label="Calidad" class="four">
        <button v-for="(oOne, iOne) in QUALITIES" :key="oOne.name" type="button" role="radio" :aria-checked="iOne === oMovie.quality" @click="oMovie.quality = iOne">{{ oOne.name }}</button>
      </div>
      <template v-if="bSmooth">
        <h3>Imágenes por segundo</h3>
        <div role="radiogroup" aria-label="Imágenes por segundo" class="three"><button v-for="iOne in [30, 60]" :key="iOne" type="button" role="radio" :aria-checked="oMovie.rate === iOne" @click="oMovie.rate = iOne">{{ iOne }}</button></div>
      </template>
      <p class="fixed">{{ sNote || (oMovie.making ? 'No cierres Offrame ni cambies de app mientras se crea.' : 'No lleva ningún dato de dónde ni con qué se grabó.') }}</p>

      <p v-if="sFailed" class="failed" role="alert">{{ sFailed }}</p>
      <button type="button" class="go" :class="{ busy: oMovie.making }" @click="oReady ? save() : oMovie.making ? stopVideo() : makeVideo()">
        <span aria-hidden="true" class="fill" :style="{ transform: `scaleX(${oMovie.making ? fDone : 1})` }" /><span>{{ oReady ? 'Guardar MP4' : oMovie.making ? 'Cancelar' : 'Crear el vídeo' }}</span>
      </button>
    </template>
    <template v-else>
    <p class="hint">{{ bFilm ? 'Una foto del momento que estás viendo.' : bMoves ? 'Sale el primer instante de cada vídeo.' : sFormat.hint }} {{ bWebp || bFilm ? '' : 'Este navegador no crea WebP.' }}</p>

    <h3>Tamaño</h3>
    <div role="radiogroup" aria-label="Tamaño" class="three">
      <button v-for="(oOne, iOne) in aSizes" :key="oOne.name" type="button" role="radio" class="tall" :aria-checked="iOne === iSize" :disabled="oOne.same" @click="iSize = iOne"><span>{{ oOne.name }}</span><small>{{ oOne.w }} × {{ oOne.h }}</small></button>
    </div>

    <div class="title"><h3>Calidad</h3><span aria-live="polite">{{ sWeight }}</span></div>
    <div v-if="oChoice.type !== 'image/png' && oChoice.type !== 'psd'" role="radiogroup" aria-label="Calidad" class="four">
      <button v-for="(oOne, iOne) in QUALITIES" :key="oOne.name" type="button" role="radio" :aria-checked="iOne === oChoice.quality" @click="oChoice.quality = iOne">{{ oOne.name }}</button>
    </div>
    <p v-else class="fixed">{{ sFormat.name }} guarda siempre sin pérdida.</p>

    <h3>Datos que lleva la foto</h3>
    <div v-if="oChoice.type === 'image/jpeg'" class="facts">
      <p><span>Fecha y hora</span><b>La de ahora</b></p>
      <button v-for="oOne in aFacts" :key="oOne.id" type="button" role="switch" :aria-checked="oChoice.keep.includes(oOne.id)" @click="toggleFact(oOne.id)">
        <span>{{ oOne.name }}</span><b :class="{ gone: !oChoice.keep.includes(oOne.id) }">{{ oChoice.keep.includes(oOne.id) ? 'Se conserva' : 'Se quita' }}</b>
      </button>
    </div>
    <p v-else class="fixed">En este formato no lleva ninguno.</p>

    <p v-if="sFailed" class="failed" role="alert">{{ sFailed }}</p>
    <button type="button" class="go" :disabled="!oReady" @click="save">
      <span aria-hidden="true" class="fill" :style="{ transform: `scaleX(${oReady ? 1 : fDone})` }" /><span>{{ oReady ? `Guardar ${sFormat.name}` : 'Preparando la foto' }}</span>
    </button>
    </template>
    <button v-if="!bFilm" type="button" class="keep" :disabled="bKeeping" @click="keepDesign">{{ bKeeping ? 'Guardando…' : 'Guardar como plantilla' }}</button>
  </Dialog>
</template>

<style scoped>
.four, .three { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--s-1); }
.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.five { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: var(--s-1); }
.five button, .four button, .three button { min-height: 44px; border-radius: var(--r-control); background: #3d3d3d; font-weight: 700; font-size: 0.9375rem; }
.tall { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 52px !important; }
small { font-size: 0.8125rem; font-weight: 400; font-variant-numeric: tabular-nums; }
[role='radio'][aria-checked='true'] { background: var(--ink); color: #1a1a1a; }
button:disabled { opacity: 0.38; }
h3 { margin-top: var(--s-1); font-size: var(--t-body); font-weight: 700; }
.title { display: flex; align-items: baseline; justify-content: space-between; }
.title span, .hint, .fixed { font-size: var(--t-small); color: #cfcfcf; font-variant-numeric: tabular-nums; }
.fixed { min-height: 24px; }
.facts > * { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 44px; border-top: 1px solid #444; text-align: left; }
.facts b { font-size: 0.9375rem; font-weight: 650; }
.gone { color: var(--accent-soft); }
.failed { color: var(--bad); font-size: var(--t-small); }
.keep { min-height: 44px; color: var(--accent-soft); font-weight: 650; }
.go { position: relative; min-height: 52px; margin-top: 6px; border-radius: var(--r-control); background: #5c4551; color: #fff; font-size: 1.0625rem; font-weight: 750; overflow: hidden; }
.go:disabled { opacity: 1; }
.go .fill { position: absolute; inset: 0; background: var(--accent); transform-origin: left; transition: transform var(--quick) linear; }
.go:disabled .fill, .go.busy .fill { opacity: 0.45; }
.go span:last-child { position: relative; }
.go:not(:disabled):not(.busy) { color: var(--accent-ink); }
</style>
