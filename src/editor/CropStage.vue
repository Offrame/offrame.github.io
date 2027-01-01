<script setup lang="ts">
/* The frame stays still and straight, and it is the photo that moves and turns behind it. */
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import type { Box, Spot } from '../engine/recipe'
import { cropDoc, fitCrop, frameOf, fromFlat, pullFrame, type Crop } from '../project/crop'
import { useDesk, usePreview, useSession } from './desk'

const oSession = useSession()
const oDesk = useDesk()
const oPreview = usePreview()
const oRoot = useTemplateRef('root')
const oRoom = ref({ w: 1, h: 1 })
const MARGIN = 26

const oDoc = oSession.doc.value
const oCrop = computed(() => fitCrop(oDoc, oDesk.crop!))
const oFrame = computed(() => frameOf(oDoc, oCrop.value))
/** From where it is looked at: a point of the plane of the frame, and how many points of the screen each pixel takes. */
const oView = ref({ x: 0, y: 0, zoom: 1 })
const wanted = (): { x: number; y: number; zoom: number } => {
  const { x, y, w, h } = oFrame.value
  return { x: x + w / 2, y: y + h / 2, zoom: Math.min((oRoom.value.w - MARGIN * 2) / w, (oRoom.value.h - MARGIN * 2) / h) }
}
const oOnScreen = computed<Box>(() => {
  const { x, y, zoom: fZoom } = oView.value
  return { x: (oFrame.value.x - x) * fZoom + oRoom.value.w / 2, y: (oFrame.value.y - y) * fZoom + oRoom.value.h / 2, w: oFrame.value.w * fZoom, h: oFrame.value.h * fZoom }
})

function paint(): void {
  const { x, y, zoom: fZoom } = oView.value
  const oAll: Crop = { ...oCrop.value, at: fromFlat(oDoc, oCrop.value, { x, y }), w: oRoom.value.w / fZoom, h: oRoom.value.h / fZoom }
  oPreview.value?.rehearse(cropDoc(oDoc, oAll, true), { x: 0, y: 0, zoom: fZoom })
}
let iMoving = 0
function settle(bSmooth: boolean): void {
  cancelAnimationFrame(iMoving)
  const oFrom = oView.value
  const oTo = wanted()
  if (!bSmooth || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    oView.value = oTo
    return paint()
  }
  const fStart = performance.now()
  const step = (fNow: number): void => {
    const fShare = Math.min(1, Math.max(0, fNow - fStart) / 240)
    const fEase = 1 - (1 - fShare) ** 3
    oView.value = { x: oFrom.x + (oTo.x - oFrom.x) * fEase, y: oFrom.y + (oTo.y - oFrom.y) * fEase, zoom: oFrom.zoom + (oTo.zoom - oFrom.zoom) * fEase }
    paint()
    if (fShare < 1) iMoving = requestAnimationFrame(step)
  }
  iMoving = requestAnimationFrame(step)
}

// ---- Hands -------------------------------------------------------------------------------------

type Grip = { left: boolean; right: boolean; top: boolean; bottom: boolean }
const mFingers = new Map<number, Spot>()
let oHeld: { grip: Grip | null; from: Spot; frame: Box; view: { x: number; y: number; zoom: number }; crop: Crop; pair?: [Spot, Spot] } | null = null
const bHeld = ref(false)
const spotOf = (oEvent: PointerEvent): Spot => {
  const oEdge = oRoot.value!.getBoundingClientRect()
  return { x: oEvent.clientX - oEdge.left, y: oEvent.clientY - oEdge.top }
}
function gripAt({ x, y }: Spot): Grip | null {
  const { x: fLeft, y: fTop, w, h } = oOnScreen.value
  const REACH = 28
  const near = (fOne: number, fOther: number): boolean => Math.abs(fOne - fOther) < REACH
  const bAcross = x > fLeft - REACH && x < fLeft + w + REACH
  const bDown = y > fTop - REACH && y < fTop + h + REACH
  const oGrip = { left: bDown && near(x, fLeft), right: bDown && near(x, fLeft + w), top: bAcross && near(y, fTop), bottom: bAcross && near(y, fTop + h) }
  if (oGrip.left && oGrip.right) oGrip.left = x < fLeft + w / 2
  if (oGrip.top && oGrip.bottom) oGrip.top = y < fTop + h / 2
  return oGrip.left || oGrip.right || oGrip.top || oGrip.bottom ? oGrip : null
}
function down(oEvent: PointerEvent): void {
  if (oEvent.button) return
  oRoot.value?.setPointerCapture(oEvent.pointerId)
  cancelAnimationFrame(iMoving)
  mFingers.set(oEvent.pointerId, spotOf(oEvent))
  const aFingers = [...mFingers.values()]
  const oStart = { frame: { ...oFrame.value }, view: { ...oView.value }, crop: oCrop.value }
  oHeld = aFingers.length === 2 ? { ...oStart, grip: null, from: aFingers[0], pair: aFingers as [Spot, Spot] } : aFingers.length === 1 ? { ...oStart, grip: gripAt(aFingers[0]), from: aFingers[0] } : null
  bHeld.value = true
}
function move(oEvent: PointerEvent): void {
  if (!mFingers.has(oEvent.pointerId) || !oHeld) return
  mFingers.set(oEvent.pointerId, spotOf(oEvent))
  const { frame: oWas, view: oFromView, crop: oFromCrop, grip: oGrip, from: oFrom, pair: aPair } = oHeld
  const aFingers = [...mFingers.values()]
  if (aPair && aFingers.length === 2) {
    const far = ([oOne, oOther]: Spot[]): number => Math.hypot(oOther.x - oOne.x, oOther.y - oOne.y)
    const fTimes = far(aPair) / Math.max(1, far(aFingers))
    const fLeast = 64 / oDoc.w
    const fScale = Math.max((fLeast * oDoc.w) / Math.min(oWas.w, oWas.h), fTimes)
    const oBig = { w: oWas.w * fScale, h: oWas.h * fScale }
    oDesk.crop = fitCrop(oDoc, { ...oFromCrop, ...oBig })
    oView.value = wanted()
    return paint()
  }
  const oSpot = aFingers[0]
  const fX = (oSpot.x - oFrom.x) / oFromView.zoom
  const fY = (oSpot.y - oFrom.y) / oFromView.zoom
  if (!oGrip) {
    // What is moved is the photo: the frame goes the other way over it, and the eye with it
    oDesk.crop = pullFrame(oDoc, oFromCrop, oWas, { ...oWas, x: oWas.x - fX, y: oWas.y - fY })
    oView.value = { ...oFromView, x: oFromView.x + oFrame.value.x - oWas.x, y: oFromView.y + oFrame.value.y - oWas.y }
    return paint()
  }
  const fLeast = Math.min(56 / oFromView.zoom, oWas.w, oWas.h)
  let w = Math.max(fLeast, oWas.w + (oGrip.right ? fX : oGrip.left ? -fX : 0))
  let h = Math.max(fLeast, oWas.h + (oGrip.bottom ? fY : oGrip.top ? -fY : 0))
  const fRatio = oFromCrop.ratio
  if (fRatio) {
    const bAcross = oGrip.left || oGrip.right
    const bDown = oGrip.top || oGrip.bottom
    if (bAcross && (!bDown || w / oWas.w > h / oWas.h)) h = w / fRatio
    else w = h * fRatio
  }
  // The side that is not held stays where it is; with fixed proportions and one side in hand, it grows from the middle
  const x = oGrip.left ? oWas.x + oWas.w - w : oGrip.right ? oWas.x : oWas.x + (oWas.w - w) / 2
  const y = oGrip.top ? oWas.y + oWas.h - h : oGrip.bottom ? oWas.y : oWas.y + (oWas.h - h) / 2
  oDesk.crop = pullFrame(oDoc, oFromCrop, oWas, { x, y, w, h })
}
function up(oEvent: PointerEvent): void {
  if (!mFingers.delete(oEvent.pointerId)) return
  oHeld = null
  if (mFingers.size) return
  bHeld.value = false
  settle(true)
}

let oWatcher: ResizeObserver | undefined
onMounted(() => {
  oWatcher = new ResizeObserver(([{ contentRect: { width: w, height: h } }]) => {
    oRoom.value = { w, h }
    settle(false)
  })
  oWatcher.observe(oRoot.value!)
})
onBeforeUnmount(() => {
  oWatcher?.disconnect()
  cancelAnimationFrame(iMoving)
  if (!oPreview.value) return
  oPreview.value.rehearsing = false
  oPreview.value.show(oSession.doc.value)
})
// What is changed from the panel: what turns or leans is followed at once; a new shape goes to its place
watch(() => oDesk.crop, (oNow, oWas) => {
  if (!oNow || oHeld) return
  settle(oNow.ratio !== oWas?.ratio || oNow.quarters !== oWas?.quarters)
})
const bFine = computed(() => !!(oDesk.crop?.straight || oDesk.crop?.leanX || oDesk.crop?.leanY))
const shade = computed(() => {
  const { x, y, w, h } = oOnScreen.value
  return `M0 0H${oRoom.value.w}V${oRoom.value.h}H0ZM${x} ${y}V${y + h}H${x + w}V${y}Z`
})
const lines = (iParts: number): string => {
  const { x, y, w, h } = oOnScreen.value
  return Array.from({ length: iParts - 1 }, (_, i) => `M${x + (w * (i + 1)) / iParts} ${y}v${h}M${x} ${y + (h * (i + 1)) / iParts}h${w}`).join('')
}
const corners = computed(() => {
  const { x, y, w, h } = oOnScreen.value
  const L = 20
  return `M${x} ${y + L}V${y}H${x + L}M${x + w - L} ${y}H${x + w}V${y + L}M${x + w} ${y + h - L}V${y + h}H${x + w - L}M${x + L} ${y + h}H${x}V${y + h - L}`
})
</script>

<template>
  <div ref="root" class="crop" role="group" aria-label="Marco del recorte" @pointerdown.stop="down" @pointermove.stop="move" @pointerup.stop="up" @pointercancel.stop="up" @wheel.stop.prevent>
    <svg aria-hidden="true" :width="oRoom.w" :height="oRoom.h">
      <path :d="shade" class="shade" :class="{ held: bHeld }" fill-rule="evenodd" />
      <path v-if="bFine" :d="lines(9)" class="fine" />
      <path :d="lines(3)" class="thirds" />
      <rect :x="oOnScreen.x" :y="oOnScreen.y" :width="Math.max(0, oOnScreen.w)" :height="Math.max(0, oOnScreen.h)" />
      <path :d="corners" class="corners" />
    </svg>
  </div>
</template>

<style scoped>
.crop { position: absolute; inset: 0; touch-action: none; cursor: move; }
svg { display: block; }
.shade { fill: rgb(30 30 30 / 0.82); transition: fill var(--quick); }
.shade.held { fill: rgb(30 30 30 / 0.55); }
.thirds, .fine { fill: none; stroke: rgb(255 255 255 / 0.4); stroke-width: 1; }
.fine { stroke: rgb(255 255 255 / 0.18); }
rect { fill: none; stroke: #fff; stroke-width: 1.5; }
.corners { fill: none; stroke: var(--accent); stroke-width: 4; }
</style>
