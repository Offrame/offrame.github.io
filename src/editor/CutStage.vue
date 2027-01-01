<script setup lang="ts">
/* Cutting something out of a photo. One finger goes around it or paints it; two bring it closer. */
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { trace } from '../cut/cutting'
import { sayError } from '../ui/notice'
import { useDesk } from './desk'
import { fitCamera, moveCamera, toDoc, type Camera, type Size, type Spot } from './view'

const oDesk = useDesk()
const oCut = oDesk.cut!
const oRoot = useTemplateRef('root')
const oCanvas = useTemplateRef('canvas')
const oRoom = ref<Size>({ w: 1, h: 1 })
const oCamera = ref<Camera>({ x: 0, y: 0, zoom: 1 })
const bFitted = ref(true)
const oDoc: Size = { w: oCut.photo.width, h: oCut.photo.height }
const oTip = ref<Spot | null>(null)
let aLine: number[] = []
let iFrame = 0

// ---- What is seen ------------------------------------------------------------------------------

/** The photo in the dark, with what is taken of it in the light. */
const oVeil = document.createElement('canvas')
function darken(): void {
  oVeil.width = oDoc.w
  oVeil.height = oDoc.h
  if (!oCut.some.value) return
  const oPen = oVeil.getContext('2d')!
  oPen.fillStyle = 'rgb(20 20 20 / 0.72)'
  oPen.fillRect(0, 0, oVeil.width, oVeil.height)
  oPen.globalCompositeOperation = 'destination-out'
  oPen.drawImage(oCut.taken, 0, 0)
}
const paintSoon = (): void => void (iFrame ||= requestAnimationFrame(paint))
function paint(): void {
  iFrame = 0
  const oOne = oCanvas.value
  if (!oOne) return
  const fDots = Math.min(3, devicePixelRatio || 1)
  oOne.width = Math.round(oRoom.value.w * fDots)
  oOne.height = Math.round(oRoom.value.h * fDots)
  const oPen = oOne.getContext('2d')!
  const { x, y, zoom: fZoom } = oCamera.value
  oPen.setTransform(fZoom * fDots, 0, 0, fZoom * fDots, x * fDots, y * fDots)
  oPen.drawImage(oCut.photo, 0, 0)
  oPen.drawImage(oVeil, 0, 0)
  if (!aLine.length) return
  trace(oPen, aLine, oDoc.w, oDoc.h)
  if (oCut.way.value === 'around') {
    oPen.fillStyle = 'rgb(255 79 168 / 0.16)'
    oPen.fill()
    for (const [sColour, fWide] of [['#1a1a1a', 4.5], ['#ffffff', 2.5]] as const) {
      oPen.strokeStyle = sColour
      oPen.lineWidth = fWide / fZoom
      oPen.stroke()
    }
  } else {
    oPen.strokeStyle = oCut.way.value === 'add' ? 'rgb(255 79 168 / 0.55)' : 'rgb(20 20 20 / 0.6)'
    oPen.lineWidth = oCut.size.value / fZoom
    oPen.stroke()
  }
}
watch([oCut.round, oCut.some], () => {
  darken()
  paintSoon()
})
watch([oCamera, oCut.way], paintSoon)

// ---- Fingers -----------------------------------------------------------------------------------

const mFingers = new Map<number, Spot>()
let oPinch: { from: Camera; at: [Spot, Spot] } | null = null
const spotOf = (oEvent: MouseEvent): Spot => {
  const oEdge = oRoot.value!.getBoundingClientRect()
  return { x: oEvent.clientX - oEdge.left, y: oEvent.clientY - oEdge.top }
}
function put(oSpot: Spot): void {
  const { x, y } = toDoc(oCamera.value, oDoc, oSpot)
  const hold = (fValue: number): number => Number(Math.max(0, Math.min(1, fValue)).toFixed(5))
  aLine.push(hold(x), hold(y))
  paintSoon()
}
function down(oEvent: PointerEvent): void {
  if (oEvent.button > 1) return
  oRoot.value?.setPointerCapture(oEvent.pointerId)
  mFingers.set(oEvent.pointerId, spotOf(oEvent))
  aLine = []
  if (mFingers.size === 1 && !oEvent.button) {
    if (!oCut.busy.value) put(spotOf(oEvent))
  } else if (mFingers.size === 2) oPinch = { from: oCamera.value, at: [...mFingers.values()] as [Spot, Spot] }
  paintSoon()
}
function move(oEvent: PointerEvent): void {
  const oSpot = spotOf(oEvent)
  oTip.value = oEvent.pointerType !== 'touch' || mFingers.size === 1 ? oSpot : null
  const oWas = mFingers.get(oEvent.pointerId)
  if (!oWas) return
  mFingers.set(oEvent.pointerId, oSpot)
  if (oPinch && mFingers.size === 2) {
    const middle = ([oOne, oOther]: [Spot, Spot]): Spot => ({ x: (oOne.x + oOther.x) / 2, y: (oOne.y + oOther.y) / 2 })
    const wide = ([oOne, oOther]: [Spot, Spot]): number => Math.hypot(oOther.x - oOne.x, oOther.y - oOne.y)
    const aNow = [...mFingers.values()] as [Spot, Spot]
    bFitted.value = false
    oCamera.value = moveCamera(oPinch.from, oDoc, oRoom.value, middle(oPinch.at), middle(aNow), wide(aNow) / Math.max(1, wide(oPinch.at)))
  } else if (oEvent.buttons === 4) {
    bFitted.value = false
    oCamera.value = moveCamera(oCamera.value, oDoc, oRoom.value, oWas, oSpot)
  } else if (aLine.length && mFingers.size === 1) for (const oPoint of oEvent.getCoalescedEvents?.().length ? oEvent.getCoalescedEvents() : [oEvent]) put(spotOf(oPoint))
}
async function up(oEvent: PointerEvent): Promise<void> {
  if (!mFingers.delete(oEvent.pointerId)) return
  if (oEvent.pointerType === 'touch') oTip.value = null
  if (mFingers.size) {
    // The finger that stays does not begin to draw
    aLine = []
    return
  }
  oPinch = null
  if (!bFitted.value && oCamera.value.zoom < fitCamera(oDoc, oRoom.value, fAir.value).zoom * 1.04) fit()
  const aDone = aLine
  if (oEvent.type === 'pointercancel' || !aDone.length) aLine = []
  else if (oCut.way.value === 'around' && aDone.length < 12) aLine = []
  else {
    const sFailed = await oCut.go(aDone, oCut.size.value / (oDoc.w * oCamera.value.zoom))
    if (sFailed) sayError(new Error(sFailed))
    if (aLine === aDone) aLine = []
  }
  paintSoon()
}
function wheel(oEvent: WheelEvent): void {
  const oSpot = spotOf(oEvent)
  bFitted.value = false
  oCamera.value = moveCamera(oCamera.value, oDoc, oRoom.value, oSpot, oSpot, Math.exp(-oEvent.deltaY * (oEvent.ctrlKey ? 0.01 : 0.0016)))
}

const fAir = computed(() => (oDesk.wide ? 28 : 8))
function fit(): void {
  bFitted.value = true
  oCamera.value = fitCamera(oDoc, oRoom.value, fAir.value)
}
let oWatcher: ResizeObserver | undefined
onMounted(() => {
  darken()
  oWatcher = new ResizeObserver(([{ contentRect: { width: w, height: h } }]) => {
    oRoom.value = { w, h }
    if (bFitted.value) fit()
    paintSoon()
  })
  oWatcher.observe(oRoot.value!)
})
onBeforeUnmount(() => {
  oWatcher?.disconnect()
  cancelAnimationFrame(iFrame)
  oVeil.width = oVeil.height = 1
})
</script>

<template>
  <div ref="root" class="cut" role="img" aria-label="Foto de la que se recorta" @pointerdown.stop="down" @pointermove.stop="move" @pointerup.stop="up" @pointercancel.stop="up" @pointerleave="oTip = null" @click.stop @wheel.stop.prevent="wheel">
    <canvas ref="canvas" />
    <span v-if="oTip && oCut.way.value !== 'around' && !oCut.busy.value" class="tip" aria-hidden="true" :style="{ width: `${oCut.size.value}px`, height: `${oCut.size.value}px`, transform: `translate(${oTip.x}px, ${oTip.y}px) translate(-50%, -50%)` }" />
    <p v-if="oCut.busy.value" class="busy" role="status">Buscando el borde…</p>
    <p v-else-if="!oCut.some.value" class="busy" role="status">{{ oCut.way.value === 'around' ? 'Rodea con el dedo lo que quieres recortar' : 'Pinta por encima de lo que quieres recortar' }}</p>
  </div>
</template>

<style scoped>
.cut { position: absolute; inset: 0; overflow: hidden; background: var(--ground); touch-action: none; cursor: crosshair; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.tip { position: absolute; left: 0; top: 0; border: 1.5px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.6), inset 0 0 0 1px rgb(0 0 0 / 0.35); pointer-events: none; }
.busy { position: absolute; left: 50%; top: 12px; transform: translateX(-50%); padding: 8px 14px; border-radius: var(--r-control); background: rgb(20 20 20 / 0.86); font-size: var(--t-small); font-weight: 600; white-space: nowrap; pointer-events: none; }
</style>
