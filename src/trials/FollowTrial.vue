<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, shallowReactive, shallowRef, useTemplateRef, watch } from 'vue'
import FilePicker from '../components/FilePicker.vue'
import type { Mask, Point } from '../box/talk'
import { Follower, PACES, type Followed } from '../lab/following'
import { now, sayTime, trial } from '../lab/trials'
import { sayError } from '../ui/notice'
import Film from './Film.vue'
import Rate from './Rate.vue'

const { ready } = defineProps<{ ready: boolean }>()
const oFile = shallowRef<File | null>(null)
const oFollower = shallowRef<Follower | null>(null)
const aPoints = ref<Point[]>([])
const oMask = shallowRef<Mask | null>(null)
const bWanted = ref(true)
const bLooking = ref(false)
const aDone = shallowReactive<Followed[]>([])
const oCanvas = useTemplateRef('stage')

function drop(): void {
  oFollower.value?.close()
  oFollower.value = null
}
onBeforeUnmount(drop)
// The other tests need the memory that this one has
watch(now, (oNow) => oNow && !/^(Abrir|Seguir)/.test(oNow.name) && drop())
async function pick(oPicked: File): Promise<void> {
  drop()
  oFile.value = oPicked
}
async function open(): Promise<void> {
  aPoints.value = []
  oMask.value = null
  aDone.length = 0
  const oOpened = await trial('Abrir EdgeTAM', async (step) => {
    const oOwn = await Follower.open(oFile.value!, step)
    return { facts: { motor: oOwn.engine, segundos: Number(oOwn.opened.toFixed(1)) }, follower: oOwn }
  })
  oFollower.value = oOpened?.follower ?? null
  await nextTick()
  draw()
}

/** What it has understood, in the colour of the app and over the photo. */
function draw(): void {
  const oView = oCanvas.value
  const oFirst = oFollower.value?.first
  if (!oView || !oFirst) return
  oView.width = oFirst.width
  oView.height = oFirst.height
  const oPen = oView.getContext('2d')!
  oPen.drawImage(oFirst, 0, 0)
  if (oMask.value) {
    const aMask = oMask.value.points
    const iSide = Math.sqrt(aMask.length)
    const oImage = new ImageData(iSide, iSide)
    for (let i = 0; i < aMask.length; i++) oImage.data.set([255, 79, 168, aMask[i] * 0.62], i * 4)
    const oInk = new OffscreenCanvas(iSide, iSide)
    oInk.getContext('2d')!.putImageData(oImage, 0, 0)
    oPen.imageSmoothingQuality = 'high'
    oPen.drawImage(oInk, 0, 0, oView.width, oView.height)
  }
  const fDot = Math.min(oView.width, oView.height) * 0.014
  for (const { x, y, wanted: bYes } of aPoints.value) {
    oPen.beginPath()
    oPen.arc(x * oView.width, y * oView.height, fDot, 0, 7)
    oPen.fillStyle = bYes ? '#fff' : '#1a1a1a'
    oPen.strokeStyle = bYes ? '#1a1a1a' : '#fff'
    oPen.lineWidth = fDot * 0.4
    oPen.fill()
    oPen.stroke()
  }
}
async function touch(oEvent: MouseEvent): Promise<void> {
  if (bLooking.value || now.value || !oFollower.value) return
  const oBox = oCanvas.value!.getBoundingClientRect()
  aPoints.value.push({ x: (oEvent.clientX - oBox.left) / oBox.width, y: (oEvent.clientY - oBox.top) / oBox.height, wanted: bWanted.value || !aPoints.value.length })
  draw()
  await look()
}
async function look(): Promise<void> {
  bLooking.value = true
  try {
    oMask.value = aPoints.value.length ? (await oFollower.value!.point(aPoints.value.map((oPoint) => ({ ...oPoint })))).mask : null
    draw()
  } catch (oError) {
    sayError(oError)
  } finally {
    bLooking.value = false
  }
}
async function undo(): Promise<void> {
  aPoints.value.pop()
  await look()
}
/** One pace and then the other, without having to point at it again. */
async function follow(): Promise<void> {
  const oDone = await oFollower.value!.follow(oMask.value!, aPoints.value.length, PACES[aDone.length])
  if (oDone) aDone.push(oDone)
}
/** The same video, from the beginning. */
function again(): void {
  aDone.length = 0
  aPoints.value = []
  oMask.value = null
  void nextTick(draw)
}
</script>

<template>
  <FilePicker name="Vídeo con alguien o algo que se mueva" hint="Se usan los 10 primeros segundos" accept="video/*" :file="oFile" @pick="pick" />
  <button v-if="!oFollower" type="button" class="go" :class="{ again: aDone.length }" :disabled="!ready || !!now || !oFile" @click="open">Elegir qué seguir</button>
  <template v-else-if="!aDone.length">
    <p>{{ bLooking ? 'Mirando…' : oMask ? 'Si falta algo, tócalo también. Si sobra, pulsa «Quitar» y toca lo que sobra.' : 'Toca lo que quieras seguir.' }}</p>
    <canvas ref="stage" :class="{ busy: bLooking }" role="img" aria-label="Primer fotograma del vídeo. Tócalo para elegir qué seguir" @click="touch" />
    <div class="row" role="radiogroup" aria-label="Qué hace el siguiente toque">
      <button type="button" role="radio" :aria-checked="bWanted" @click="bWanted = true">Añadir</button>
      <button type="button" role="radio" :aria-checked="!bWanted" @click="bWanted = false">Quitar</button>
      <button type="button" class="push" :disabled="!aPoints.length || bLooking || !!now" @click="undo">Deshacer toque</button>
    </div>
    <button type="button" class="go" :disabled="!oMask?.there || bLooking || !!now" @click="follow">Seguirlo, en rápido</button>
  </template>
  <article v-for="oDone in aDone" :key="oDone.name">
    <h3>{{ oDone.name === 'rápido' ? 'Rápido' : 'Fino' }}: {{ sayTime((oDone.perFrame * 30) / 1000) }} por segundo de vídeo</h3>
    <Film :movie="oDone.cut" :name="`recorte ${oDone.name}`" />
    <Rate :trial="oDone.trial" what="recorte" ask="¿Lo recorta bien de principio a fin?" />
    <Film :movie="oDone.chase" :name="`seguimiento ${oDone.name}`" />
    <Rate :trial="oDone.trial" what="seguimiento" ask="¿Lo sigue con suavidad?" />
  </article>
  <template v-if="oFollower && aDone.length">
    <button v-if="aDone.length < PACES.length" type="button" class="go" :disabled="!!now" @click="follow">Seguirlo otra vez, en fino</button>
    <button type="button" class="go again" :disabled="!!now" @click="again">Elegir otra cosa de este vídeo</button>
  </template>
</template>

<style scoped>
canvas { display: block; max-width: 100%; max-height: 66vh; margin: 0 auto; border-radius: var(--r-control); touch-action: manipulation; cursor: crosshair; }
.busy { opacity: 0.75; }
.row { display: flex; flex-wrap: wrap; gap: 6px; }
.row button { min-height: 44px; padding: 0 14px; border-radius: var(--r-control); background: var(--paper); font-weight: 600; }
.row [aria-checked='true'] { background: var(--ink); color: var(--paper); }
.row .push { margin-left: auto; }
.row button:disabled { opacity: 0.5; }
</style>
