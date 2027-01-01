<script setup lang="ts">
/* Where the picture is seen and touched. One finger moves the chosen layer, or the picture when it is enlarged;
   two fingers enlarge and turn; a tap with two undoes and with three does it again. */
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { follow, intoLayer } from '../engine/recipe'
import { aspectOf, changeLayer, EMPTY_MASK, lookOf, type Layer, type Mask, type PhotoLayer, type Place, type Stroke } from '../project/model'
import Icon from '../ui/Icon.vue'
import { say, sayError } from '../ui/notice'
import { canMove, isMasking, useDesk, usePreview, useSession } from './desk'
import { Preview } from './preview'
import { fitCamera, moveCamera, pinchPlace, snapPlace, snapTurn, toDoc, toStage, type Camera, type Guides, type Size, type Spot } from './view'

const { original = false } = defineProps<{ original?: boolean }>()
const emit = defineEmits<{ lost: [] }>()
const oSession = useSession()
const oDesk = useDesk()
const oPreview = usePreview()

const oRoot = useTemplateRef('root')
const oCanvas = useTemplateRef('canvas')
const oStage = ref<Size>({ w: 1, h: 1 })
const oCamera = shallowRef<Camera>({ x: 0, y: 0, zoom: 1 })
const bFitted = ref(true)
const bLoading = ref(true)
const oGuides = ref<Guides>({})
const oTip = reactive({ x: 0, y: 0, seen: false })
const oRamp = ref<{ a: Spot; b: Spot } | null>(null)

const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches
const layer = computed(() => oSession.layer.value)
const bMask = computed(() => isMasking(oDesk) && !!layer.value)
const fAspect = computed(() => aspectOf(oSession.doc.value))
/** The chosen layer, if it is one that has a place of its own. The floor of the project has no frame: it is everywhere. */
const oFramed = computed<PhotoLayer | null>(() => {
  const oLayer = layer.value
  return canMove(oDesk) && oLayer?.kind === 'photo' && !oLayer.hidden && !(oLayer.locked && oSession.doc.value.layers[0] === oLayer) ? oLayer : null
})
const corners = (oLayer: PhotoLayer): Spot[] => {
  const { box: oBox, turn: fTurn = 0 } = lookOf(oLayer, fAspect.value)
  const { w, h } = oSession.doc.value
  const oMiddle = { x: (oBox.x + oBox.w / 2) * w, y: (oBox.y + oBox.h / 2) * h }
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([iX, iY]) => {
    const fX = (iX * oBox.w * w) / 2
    const fY = (iY * oBox.h * h) / 2
    return toStage(oCamera.value, oSession.doc.value, { x: (oMiddle.x + fX * Math.cos(fTurn) - fY * Math.sin(fTurn)) / w, y: (oMiddle.y + fX * Math.sin(fTurn) + fY * Math.cos(fTurn)) / h })
  })
}
const aCorners = computed(() => (oFramed.value ? corners(oFramed.value) : []))
const oLockSpot = computed(() => {
  if (!aCorners.value.length) return null
  const fTop = Math.min(...aCorners.value.map((oCorner) => oCorner.y))
  const fRight = Math.max(...aCorners.value.map((oCorner) => oCorner.x))
  return { left: `${Math.max(8, Math.min(oStage.value.w - 128, fRight - 120))}px`, top: `${Math.max(8, Math.min(oStage.value.h - 48, fTop - 56))}px` }
})
/** Width of the chosen layer on the screen, which is what the brush is measured against. */
const fLayerWide = computed(() => (layer.value?.kind === 'photo' ? layer.value.place.w : 1) * oSession.doc.value.w * oCamera.value.zoom)

// ---- Camera ------------------------------------------------------------------------------------

let iMoving = 0
function look(oTo: Camera, bSmooth = false): void {
  cancelAnimationFrame(iMoving)
  const put = (oNext: Camera): void => {
    oCamera.value = oNext
    if (oPreview.value) {
      oPreview.value.camera = oNext
      oPreview.value.paintSoon()
    }
  }
  if (!bSmooth || calm()) return put(oTo)
  const oFrom = oCamera.value
  const fStart = performance.now()
  const step = (fNow: number): void => {
    const fShare = Math.min(1, Math.max(0, fNow - fStart) / 260)
    const fEase = 1 - (1 - fShare) ** 3
    put({ x: oFrom.x + (oTo.x - oFrom.x) * fEase, y: oFrom.y + (oTo.y - oFrom.y) * fEase, zoom: oFrom.zoom + (oTo.zoom - oFrom.zoom) * fEase })
    if (fShare < 1) iMoving = requestAnimationFrame(step)
  }
  iMoving = requestAnimationFrame(step)
}
const fAir = computed(() => (oDesk.wide ? 28 : 0))
function fit(bSmooth = true): void {
  bFitted.value = true
  look(fitCamera(oSession.doc.value, oStage.value, fAir.value), bSmooth)
}
function zoomAt(oSpot: Spot, fTimes: number, bSmooth = false): void {
  bFitted.value = false
  look(moveCamera(oCamera.value, oSession.doc.value, oStage.value, oSpot, oSpot, fTimes), bSmooth)
}
function wheel(oEvent: WheelEvent): void {
  const oSpot = spotOf(oEvent)
  // A wheel jumps in big whole steps; two fingers on a pad slide
  const bWheel = oEvent.deltaMode > 0 || (!oEvent.deltaX && Math.abs(oEvent.deltaY) >= 90 && Number.isInteger(oEvent.deltaY))
  if (oEvent.ctrlKey || oEvent.metaKey || bWheel) zoomAt(oSpot, Math.exp(-oEvent.deltaY * (bWheel ? 0.0016 : 0.01)))
  else {
    bFitted.value = false
    look(moveCamera(oCamera.value, oSession.doc.value, oStage.value, oSpot, { x: oSpot.x - oEvent.deltaX, y: oSpot.y - oEvent.deltaY }))
  }
}

// ---- Fingers -----------------------------------------------------------------------------------

type Act =
  | { kind: 'rest' }
  | { kind: 'pan'; from: Camera; at: Spot }
  | { kind: 'move'; layer: PhotoLayer; at: Spot }
  | { kind: 'corner'; layer: PhotoLayer; at: Spot; middle: Spot }
  | { kind: 'pinchView'; from: Camera; at: [Spot, Spot] }
  | { kind: 'pinchLayer'; layer: PhotoLayer; at: [Spot, Spot] }
  | { kind: 'stroke'; layer: Layer; mask: Mask; stroke: Stroke }
  | { kind: 'ramp'; layer: Layer; mask: Mask; from: Spot }
const mFingers = new Map<number, Spot>()
let oAct: Act = { kind: 'rest' }
let oTouch = { time: 0, most: 0, moved: false, at: { x: 0, y: 0 } }
let oLastTap = { time: 0, at: { x: 0, y: 0 } }
let bSpace = false

const spotOf = (oEvent: MouseEvent): Spot => {
  const oEdge = oRoot.value!.getBoundingClientRect()
  return { x: oEvent.clientX - oEdge.left, y: oEvent.clientY - oEdge.top }
}
/** Where a point of the stage falls on a layer, in fractions of it. */
const onLayer = (oLayer: Layer, oSpot: Spot): Spot => follow(intoLayer(lookOf(oLayer, fAspect.value), fAspect.value), ...(Object.values(toDoc(oCamera.value, oSession.doc.value, oSpot)) as [number, number]))
function isOn(oLayer: PhotoLayer, oSpot: Spot, fReach = 0): boolean {
  const { x, y } = onLayer(oLayer, oSpot)
  const fWide = oLayer.place.w * oSession.doc.value.w * oCamera.value.zoom
  const fX = fReach / fWide
  const fY = (fReach * oLayer.ratio) / fWide
  return x >= -fX && x <= 1 + fX && y >= -fY && y <= 1 + fY
}
const movable = (): PhotoLayer | null => (oFramed.value && !oFramed.value.locked ? oFramed.value : null)

function down(oEvent: PointerEvent): void {
  if (oEvent.button > 1 || original) return
  oRoot.value?.setPointerCapture(oEvent.pointerId)
  const oSpot = spotOf(oEvent)
  if (!mFingers.size) oTouch = { time: oEvent.timeStamp, most: 0, moved: false, at: oSpot }
  mFingers.set(oEvent.pointerId, oSpot)
  oTouch.most = Math.max(oTouch.most, mFingers.size)
  cancelAnimationFrame(iMoving)
  if (mFingers.size === 1) oAct = actOfOne(oEvent, oSpot)
  else if (mFingers.size === 2) {
    leaveStroke()
    oSession.settle()
    const aAt = [...mFingers.values()] as [Spot, Spot]
    const oMiddle = { x: (aAt[0].x + aAt[1].x) / 2, y: (aAt[0].y + aAt[1].y) / 2 }
    const oLayer = movable()
    oAct = oLayer && isOn(oLayer, oMiddle, 24) ? { kind: 'pinchLayer', layer: oLayer, at: aAt } : { kind: 'pinchView', from: oCamera.value, at: aAt }
  } else oAct = { kind: 'rest' }
}
function actOfOne(oEvent: PointerEvent, oSpot: Spot): Act {
  const oPan: Act = { kind: 'pan', from: oCamera.value, at: oSpot }
  if (bSpace || oEvent.button === 1) return oPan
  if (bMask.value && layer.value) {
    const oMask = layer.value.mask ?? EMPTY_MASK
    if (oDesk.brush.kind === 'ramp') return { kind: 'ramp', layer: layer.value, mask: oMask, from: oSpot }
    const { x, y } = onLayer(layer.value, oSpot)
    return { kind: 'stroke', layer: layer.value, mask: oMask, stroke: { points: [x, y], size: oDesk.brush.size / fLayerWide.value, soft: oDesk.brush.soft / 100, shows: oDesk.brush.kind === 'show' } }
  }
  const oLayer = movable()
  if (!oLayer) return oPan
  if ((oEvent.target as HTMLElement).dataset.corner) return { kind: 'corner', layer: oLayer, at: oSpot, middle: toStage(oCamera.value, oSession.doc.value, oLayer.place) }
  return isOn(oLayer, oSpot, 12) ? { kind: 'move', layer: oLayer, at: oSpot } : oPan
}

const movePlace = (oLayer: PhotoLayer, oPlace: Place, sLabel: string): void => oSession.edit(changeLayer(oSession.doc.value, oLayer.id, { place: oPlace }), sLabel, `place ${oLayer.id}`)
function move(oEvent: PointerEvent): void {
  const oSpot = spotOf(oEvent)
  if (bMask.value) Object.assign(oTip, oSpot, { seen: oDesk.brush.kind !== 'ramp' })
  if (!mFingers.has(oEvent.pointerId)) return
  mFingers.set(oEvent.pointerId, oSpot)
  if (!oTouch.moved && Math.hypot(oSpot.x - oTouch.at.x, oSpot.y - oTouch.at.y) < 5 && mFingers.size === 1) return
  if (!oTouch.moved && mFingers.size > 1 && oEvent.timeStamp - oTouch.time < 120) return
  oTouch.moved = true
  const oDoc = oSession.doc.value
  if (oAct.kind === 'pan') {
    if (bFitted.value && !oDesk.wide && !bSpace) return
    bFitted.value = false
    look(moveCamera(oAct.from, oDoc, oStage.value, oAct.at, oSpot))
  } else if (oAct.kind === 'move') {
    const { place: oWas } = oAct.layer
    const fZoom = oCamera.value.zoom
    const { place: oPlace, guides: oLines } = snapPlace(oAct.layer, { ...oWas, x: oWas.x + (oSpot.x - oAct.at.x) / (oDoc.w * fZoom), y: oWas.y + (oSpot.y - oAct.at.y) / (oDoc.h * fZoom) }, oDoc, 7 / fZoom)
    oGuides.value = oLines
    movePlace(oAct.layer, oPlace, 'Mover la capa')
  } else if (oAct.kind === 'corner') {
    const away = (oAt: Spot): { far: number; turn: number } => ({ far: Math.hypot(oAt.x - (oAct as { middle: Spot }).middle.x, oAt.y - (oAct as { middle: Spot }).middle.y), turn: Math.atan2(oAt.y - (oAct as { middle: Spot }).middle.y, oAt.x - (oAct as { middle: Spot }).middle.x) })
    const oWas = away(oAct.at)
    const oIs = away(oSpot)
    const fAsked = Math.atan2(Math.sin(oIs.turn - oWas.turn), Math.cos(oIs.turn - oWas.turn))
    // Changing the size does not turn it unless that is clearly what the hand is doing
    const fTurned = Math.abs(fAsked) < 0.07 ? 0 : fAsked - Math.sign(fAsked) * 0.07
    movePlace(oAct.layer, { ...oAct.layer.place, w: Math.max(0.03, Math.min(12, (oAct.layer.place.w * oIs.far) / Math.max(1, oWas.far))), turn: fTurned ? snapTurn(oAct.layer.place.turn + fTurned) : oAct.layer.place.turn }, 'Cambiar el tamaño')
  } else if (oAct.kind === 'pinchLayer' && mFingers.size === 2) {
    movePlace(oAct.layer, pinchPlace(oAct.layer.place, oDoc, oCamera.value.zoom, oAct.at, [...mFingers.values()] as [Spot, Spot]), 'Colocar la capa')
  } else if (oAct.kind === 'pinchView' && mFingers.size === 2) {
    const [oOne, oOther] = [...mFingers.values()]
    const [oWasOne, oWasOther] = oAct.at
    bFitted.value = false
    look(moveCamera(oAct.from, oDoc, oStage.value, { x: (oWasOne.x + oWasOther.x) / 2, y: (oWasOne.y + oWasOther.y) / 2 }, { x: (oOne.x + oOther.x) / 2, y: (oOne.y + oOther.y) / 2 }, Math.hypot(oOther.x - oOne.x, oOther.y - oOne.y) / Math.max(1, Math.hypot(oWasOther.x - oWasOne.x, oWasOther.y - oWasOne.y))))
  } else if (oAct.kind === 'stroke') {
    const { stroke: oStroke, layer: oLayer, mask: oMask } = oAct
    const iFrom = oStroke.points.length / 2
    for (const oPoint of oEvent.getCoalescedEvents?.().length ? oEvent.getCoalescedEvents() : [oEvent]) {
      const { x, y } = onLayer(oLayer, spotOf(oPoint))
      const fFar = Math.hypot(x - oStroke.points.at(-2)!, y - oStroke.points.at(-1)!)
      if (fFar > Math.max(oStroke.size * 0.04, 0.0005)) oStroke.points.push(Number(x.toFixed(5)), Number(y.toFixed(5)))
    }
    if (oStroke.points.length / 2 > iFrom) oPreview.value?.paintLive(oLayer, oMask, oStroke, iFrom)
  } else if (oAct.kind === 'ramp') {
    oRamp.value = { a: oAct.from, b: oSpot }
    const oA = onLayer(oAct.layer, oAct.from)
    const oB = onLayer(oAct.layer, oSpot)
    oSession.edit(changeLayer(oDoc, oAct.layer.id, { mask: { ...oAct.mask, ramp: { ax: oA.x, ay: oA.y, bx: oB.x, by: oB.y } } }), 'Degradado de la máscara', `ramp ${oAct.layer.id} ${oTouch.time}`)
  }
}
/** A second finger says that it was not a stroke: what little there was goes away. */
function leaveStroke(): void {
  if (oAct.kind === 'stroke' && oAct.stroke.points.length > 2) oPreview.value?.spoil(oAct.layer.id)
}
function up(oEvent: PointerEvent): void {
  if (!mFingers.delete(oEvent.pointerId)) return
  const bCancelled = oEvent.type === 'pointercancel'
  if (oAct.kind === 'stroke') {
    const { stroke: oStroke, layer: oLayer, mask: oMask } = oAct
    if (bCancelled) oPreview.value?.spoil(oLayer.id)
    else {
      if (oStroke.points.length === 2) oPreview.value?.paintLive(oLayer, oMask, oStroke, 0)
      const oNew: Mask = { ...oMask, strokes: [...oMask.strokes, oStroke] }
      oPreview.value?.adopt(oLayer.id, oNew)
      oSession.edit(changeLayer(oSession.doc.value, oLayer.id, { mask: oNew }), oStroke.shows ? 'Mostrar con el pincel' : 'Ocultar con el pincel')
    }
    oAct = { kind: 'rest' }
    return
  }
  if (!mFingers.size) {
    if (!oTouch.moved && !bCancelled && oEvent.timeStamp - oTouch.time < 320) tap(oTouch.most, spotOf(oEvent), oEvent.timeStamp)
    oGuides.value = {}
    oRamp.value = null
    oSession.settle()
  }
  // The finger that stays does not go on with what two were doing
  oAct = { kind: 'rest' }
}
function tap(iFingers: number, oSpot: Spot, fTime: number): void {
  if (iFingers === 2 || iFingers === 3) {
    const sDone = iFingers === 2 ? oSession.undo() : oSession.redo()
    if (sDone) say(iFingers === 2 ? `Deshecho: ${sDone.toLowerCase()}` : `Rehecho: ${sDone.toLowerCase()}`)
    return
  }
  if (bMask.value) return
  const bTwice = fTime - oLastTap.time < 320 && Math.hypot(oSpot.x - oLastTap.at.x, oSpot.y - oLastTap.at.y) < 30
  oLastTap = { time: bTwice ? 0 : fTime, at: oSpot }
  if (bTwice) {
    if (bFitted.value) zoomAt(oSpot, 2.5, true)
    else fit()
    return
  }
  const aLayers = oSession.doc.value.layers
  const oHit = [...aLayers].reverse().find((oLayer) => oLayer.kind === 'photo' && !oLayer.hidden && !oLayer.locked && isOn(oLayer, oSpot)) ?? aLayers.find((oLayer) => oLayer.kind === 'photo')
  if (oHit) oSession.selected.value = oHit.id
}

// ---- Life --------------------------------------------------------------------------------------

let oWatcher: ResizeObserver | undefined
onMounted(() => {
  const oShade = getComputedStyle(oRoot.value!).getPropertyValue('--stage-tone').split(',').map(Number) as [number, number, number]
  try {
    oPreview.value = new Preview(oCanvas.value!, oShade, { missing: (sWhy) => say(sWhy, true), lost: () => emit('lost'), ready: () => (bLoading.value = oPreview.value?.loading ?? false) })
  } catch (oError) {
    sayError(oError)
    return
  }
  let bFirst = true
  oWatcher = new ResizeObserver(([{ contentRect: oRoom }]) => {
    if (!oRoom.width || !oRoom.height) return
    oStage.value = { w: oRoom.width, h: oRoom.height }
    oPreview.value?.resize(oStage.value)
    if (bFitted.value) fit(!bFirst)
    bFirst = false
  })
  oWatcher.observe(oRoot.value!)
  oPreview.value.show(oSession.doc.value)
  bLoading.value = oPreview.value.loading
  addEventListener('keydown', holdSpace)
  addEventListener('keyup', holdSpace)
})
onBeforeUnmount(() => {
  oWatcher?.disconnect()
  cancelAnimationFrame(iMoving)
  removeEventListener('keydown', holdSpace)
  removeEventListener('keyup', holdSpace)
  oPreview.value?.dispose()
  oPreview.value = null
})
function holdSpace(oEvent: KeyboardEvent): void {
  if (oEvent.code === 'Space' && !(oEvent.target as HTMLElement).closest('button, input')) {
    bSpace = oEvent.type === 'keydown'
    oEvent.preventDefault()
  }
}
watch(oSession.doc, (oDoc, oWas) => {
  oPreview.value?.show(oDoc)
  bLoading.value = oPreview.value?.loading ?? false
  if (oDoc.w !== oWas.w || oDoc.h !== oWas.h) fit()
})
watch([() => original, bMask, () => oDesk.brush.veil, () => oSession.selected.value], () => {
  if (!oPreview.value) return
  oPreview.value.original = original
  oPreview.value.veil = bMask.value && oDesk.brush.veil ? oSession.selected.value : ''
  oPreview.value.paintSoon()
})
// While its size is being changed, the brush is shown in the middle
watch(() => [oDesk.brush.size, oDesk.brush.soft], () => Object.assign(oTip, { x: oStage.value.w / 2, y: oStage.value.h / 2, seen: true }))
watch(bMask, () => (oTip.seen = false))

const toggleLock = (): void => {
  const oLayer = oFramed.value
  if (oLayer) oSession.edit(changeLayer(oSession.doc.value, oLayer.id, { locked: !oLayer.locked }), oLayer.locked ? 'Desbloquear la capa' : 'Bloquear la capa')
}
defineExpose({ fit, zoomIn: () => zoomAt({ x: oStage.value.w / 2, y: oStage.value.h / 2 }, 1.4, true), zoomOut: () => zoomAt({ x: oStage.value.w / 2, y: oStage.value.h / 2 }, 1 / 1.4, true) })
</script>

<template>
  <div ref="root" class="stage" :class="{ masking: bMask }" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @pointerleave="oTip.seen = false" @wheel.prevent="wheel" @contextmenu.prevent>
    <canvas ref="canvas" role="img" :aria-label="`${oSession.name.value}, ${oSession.doc.value.w} por ${oSession.doc.value.h} píxeles`" />
    <p v-if="bLoading" class="wait" role="status">Abriendo la foto…</p>

    <template v-if="!original">
      <svg v-if="aCorners.length || oRamp || oGuides.x !== undefined || oGuides.y !== undefined" class="lines" aria-hidden="true" :width="oStage.w" :height="oStage.h">
        <polygon v-if="aCorners.length" :points="aCorners.map((oCorner) => `${oCorner.x},${oCorner.y}`).join(' ')" :class="{ still: oFramed?.locked }" />
        <line v-if="oGuides.x !== undefined" :x1="oCamera.x + oGuides.x * oSession.doc.value.w * oCamera.zoom" :x2="oCamera.x + oGuides.x * oSession.doc.value.w * oCamera.zoom" y1="0" :y2="oStage.h" />
        <line v-if="oGuides.y !== undefined" x1="0" :x2="oStage.w" :y1="oCamera.y + oGuides.y * oSession.doc.value.h * oCamera.zoom" :y2="oCamera.y + oGuides.y * oSession.doc.value.h * oCamera.zoom" />
        <template v-if="oRamp">
          <line :x1="oRamp.a.x" :y1="oRamp.a.y" :x2="oRamp.b.x" :y2="oRamp.b.y" />
          <circle :cx="oRamp.a.x" :cy="oRamp.a.y" r="7" class="full" />
          <circle :cx="oRamp.b.x" :cy="oRamp.b.y" r="7" />
        </template>
      </svg>
      <template v-if="oFramed">
        <template v-if="!oFramed.locked">
          <span v-for="(oCorner, iCorner) in aCorners" :key="iCorner" class="corner" aria-hidden="true" data-corner="yes" :style="{ transform: `translate(${oCorner.x}px, ${oCorner.y}px)` }" />
        </template>
        <button type="button" class="lock" :aria-pressed="oFramed.locked" :style="oLockSpot!" @pointerdown.stop @click="toggleLock">
          <Icon :name="oFramed.locked ? 'locked' : 'unlocked'" :size="17" />{{ oFramed.locked ? 'Bloqueada' : 'Bloquear' }}
        </button>
      </template>
      <span v-if="bMask && oTip.seen" class="tip" aria-hidden="true" :style="{ width: `${oDesk.brush.size}px`, height: `${oDesk.brush.size}px`, transform: `translate(${oTip.x}px, ${oTip.y}px) translate(-50%, -50%)` }" />
      <button v-if="!bFitted" type="button" class="whole" @pointerdown.stop @click="fit()">Ver entera</button>
    </template>
    <slot />
  </div>
</template>

<style scoped>
.stage { --stage-tone: 0.118, 0.118, 0.118; position: relative; flex: 1; min-width: 0; min-height: 0; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.masking { cursor: none; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.lines { position: absolute; inset: 0; pointer-events: none; }
polygon { fill: none; stroke: var(--accent); stroke-width: 2; }
polygon.still { stroke: #d0d0d0; stroke-dasharray: 7 6; }
line { stroke: var(--accent); stroke-width: 1.5; }
circle { fill: #1e1e1e; stroke: var(--accent); stroke-width: 2.5; }
circle.full { fill: #fff; }
.corner { position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; cursor: nwse-resize; }
.corner::after { content: ''; position: absolute; inset: 15px; background: #fff; border: 1px solid #c4157a; }
.lock, .whole { position: absolute; display: flex; align-items: center; gap: 7px; height: 40px; padding: 0 12px; border-radius: var(--r-control); background: rgb(20 20 20 / 0.82); color: #fff; font-size: var(--t-small); font-weight: 600; }
.whole { left: 50%; bottom: 10px; transform: translateX(-50%); }
.tip { position: absolute; left: 0; top: 0; border: 1.5px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.6), inset 0 0 0 1px rgb(0 0 0 / 0.35); pointer-events: none; }
.wait { position: absolute; inset: 0; display: grid; place-items: center; color: var(--ink-soft); }
</style>
