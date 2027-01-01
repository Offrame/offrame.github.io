<script setup lang="ts">
/* The photo is made while the person is choosing. That way the weight that is shown is the real one and, when they
   press, it is already there: phones only let a photo be saved right after a touch. */
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { paintBack } from '../collage/back'
import { lookIn } from '../collage/collage'
import { composePhoto, release, type PhotoType } from '../engine/export-photo'
import { exportPsd, psdSize, type NamedLayer } from '../engine/export-psd'
import { maskSheet } from '../engine/mask'
import { WHOLE } from '../engine/recipe'
import { Renderer } from '../engine/renderer'
import { SILENT } from '../engine/tone'
import { dressJpeg, momentOf, only, type FactId, type Facts } from '../project/facts'
import { paintInk } from '../ink/paint'
import { aspectOf, isWide, masksPage, picturesIn, sheetRatio, type Doc, type StickerLayer, type TextLayer } from '../project/model'
import { fileName, notesOf, openFixes, openPhoto } from '../project/photos'
import { listProjects } from '../project/session'
import { keepAsTemplate } from '../project/templates'
import { paintSticker } from '../sticker/sticker'
import { openFonts } from '../text/fonts'
import { paintText } from '../text/paint'
import Dialog from '../ui/Dialog.vue'
import { say, sayError } from '../ui/notice'
import { useSession } from './desk'
import { fillingFrom } from './preview'

const emit = defineEmits<{ close: [] }>()
const oSession = useSession()

type Format = PhotoType | 'psd'
const FORMATS: { type: Format; name: string; hint: string }[] = [
  { type: 'image/jpeg', name: 'JPG', hint: 'Para compartir en cualquier sitio.' },
  { type: 'image/png', name: 'PNG', hint: 'Conserva la transparencia y no pierde nada. Pesa más.' },
  { type: 'image/webp', name: 'WebP', hint: 'Como el JPG, pero pesa menos.' },
  { type: 'psd', name: 'PSD', hint: 'Con sus capas, para abrirlo en Photoshop y otros programas. Los textos van como imagen y los ajustes, ya hechos.' },
]
const QUALITIES = [{ name: 'Máxima', value: 0.98 }, { name: 'Alta', value: 0.92 }, { name: 'Media', value: 0.8 }, { name: 'Ligera', value: 0.6 }]
const FACTS: { id: FactId; name: string }[] = [{ id: 'place', name: 'Lugar donde se hizo' }, { id: 'phone', name: 'Modelo de móvil' }]

// How it was done last time. It says nothing about any photo
const SHELF = 'offrame.export'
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

const sourcesOf = (oDoc: Doc, bAll = false): NamedLayer[] => [
  ...(oDoc.back ? [{ name: 'Fondo', hidden: false, look: { box: WHOLE, opacity: 1, blend: 'normal', tone: SILENT }, open: () => backOf(oDoc) } satisfies NamedLayer] : []),
  ...oDoc.layers
    .filter((oLayer) => bAll || (!oLayer.hidden && oLayer.opacity))
    .map((oLayer): NamedLayer => ({
      name: oLayer.name,
      hidden: oLayer.hidden,
      look: lookIn(oDoc, oLayer),
      open: oLayer.kind === 'photo' ? () => openPhoto(oLayer.picture) : oLayer.kind === 'text' ? (iWide) => textAt(oLayer, iWide, isWide(oDoc)) : oLayer.kind === 'draw' ? async (iWide) => paintInk(oLayer.marks, oLayer.frame, iWide, isWide(oDoc)) : oLayer.kind === 'sticker' ? (iWide) => stickerAt(oLayer, iWide, isWide(oDoc)) : undefined,
      fixes: oLayer.kind === 'photo' && oLayer.fixes?.length ? () => openFixes(oLayer.fixes) : undefined,
      mask: oLayer.mask && { paint: (iLongest) => maskSheet(oLayer.mask!, sheetRatio(oLayer, oDoc), iLongest), inverse: oLayer.mask.inverse, page: masksPage(oLayer) },
    })),
]
async function backOf({ back: oBack, ...oDoc }: Doc): Promise<HTMLCanvasElement> {
  const oPhoto = oBack!.kind === 'soft' ? await openPhoto(oBack!.picture) : undefined
  const oSheet = paintBack(oBack!, aspectOf(oDoc), isWide(oDoc), oPhoto)
  oPhoto?.close()
  return oSheet
}
/** A text is not enlarged from what is seen: it is painted again at the size of the photo. */
async function textAt(oLayer: TextLayer, iWide: number, bWide: boolean): Promise<HTMLCanvasElement> {
  await openFonts(oLayer.text)
  const [sFilling] = picturesIn(oLayer)
  const oFilling = sFilling ? await fillingFrom(sFilling, Math.min(4096, iWide), bWide) : undefined
  const oSheet = paintText(oLayer.text, iWide, bWide, oFilling)
  if (oFilling) release(oFilling)
  return oSheet
}

async function stickerAt(oLayer: StickerLayer, iWide: number, bWide: boolean): Promise<HTMLCanvasElement> {
  const oCut = await openPhoto(oLayer.cut)
  const oPhoto = await openPhoto(oLayer.picture)
  const oSheet = paintSticker(oLayer, oPhoto, oLayer.part, oCut, iWide, bWide)
  oPhoto.close()
  oCut.close()
  return oSheet
}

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
      const oRenderer = new Renderer(undefined, isWide(oSession.doc.value))
      try {
        const oMade = await composePhoto(oRenderer, sourcesOf(oSession.doc.value), { w: oSize.w, h: oSize.h }, undefined, (fShare) => iMine === iRound && (fDone.value = fShare * 0.9), oStop.signal)
        if (iMine !== iRound) return release(oMade)
        oPage = oMade
        bPaper = false
      } finally {
        oRenderer.dispose()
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
  if (!bWebp.value && oChoice.type === 'image/webp') oChoice.type = 'image/jpeg'
  // A collage was not taken anywhere, nor with any phone: its photos were
  const oFirst = oSession.doc.value.grid ? undefined : oSession.doc.value.layers.find((oLayer) => oLayer.kind === 'photo')
  if (oFirst?.kind === 'photo') oFacts.value = (await notesOf(oFirst.picture).catch(() => null))?.facts ?? {}
  watch([() => oChoice.type, () => oChoice.quality, () => oChoice.keep], () => {
    localStorage.setItem(SHELF, JSON.stringify(oChoice))
    void make(false)
  })
  watch(iSize, () => void make(true))
  void make(true)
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
  if (!oReady.value) return sFailed.value ? '' : `Preparando, ${Math.round(fDone.value * 100)} %`
  const fMegas = oReady.value.size / 1e6
  return fMegas < 1 ? `${Math.max(1, Math.round(oReady.value.size / 1e3))} KB` : `${fMegas.toFixed(1).replace('.', ',')} MB`
})
const sFormat = computed(() => FORMATS.find(({ type: sType }) => sType === oChoice.type)!)
const toggleFact = (sId: FactId): void => {
  oChoice.keep = oChoice.keep.includes(sId) ? oChoice.keep.filter((sOne) => sOne !== sId) : [...oChoice.keep, sId]
}
async function save(): Promise<void> {
  const oFile = oReady.value
  if (!oFile) return
  try {
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [oFile] })) await navigator.share({ files: [oFile] })
    else {
      const sAddress = URL.createObjectURL(oFile)
      Object.assign(document.createElement('a'), { href: sAddress, download: oFile.name }).click()
      setTimeout(() => URL.revokeObjectURL(sAddress), 60_000)
    }
    say('Foto lista')
    emit('close')
  } catch (oError) {
    // Closing the menu of the phone without choosing anything is not a failure
    if ((oError as Error).name !== 'AbortError') sayError(oError)
  }
}
</script>

<template>
  <Dialog title="Exportar" @close="emit('close')">
    <div role="radiogroup" aria-label="Formato" class="four">
      <button v-for="oOne in FORMATS" :key="oOne.type" type="button" role="radio" :aria-checked="oOne.type === oChoice.type" :disabled="oOne.type === 'image/webp' && !bWebp" @click="oChoice.type = oOne.type">{{ oOne.name }}</button>
    </div>
    <p class="hint">{{ sFormat.hint }} {{ bWebp ? '' : 'Este navegador no crea WebP.' }}</p>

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
    <button type="button" class="keep" :disabled="bKeeping" @click="keepDesign">{{ bKeeping ? 'Guardando…' : 'Guardar como plantilla' }}</button>
  </Dialog>
</template>

<style scoped>
.four, .three { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--s-1); }
.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.four button, .three button { min-height: 44px; border-radius: var(--r-control); background: #3d3d3d; font-weight: 700; font-size: 0.9375rem; }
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
.go:disabled .fill { opacity: 0.45; }
.go span:last-child { position: relative; }
.go:not(:disabled) { color: var(--accent-ink); }
</style>
