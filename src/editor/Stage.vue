<script setup lang="ts">
/* Where the picture is seen and touched. One finger moves the chosen layer, or the picture when it is enlarged;
   two fingers enlarge and turn; a tap with two undoes and with three does it again. */
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { photoAt, removeCell } from '../collage/collage'
import { follow, intoLayer, ontoDoc } from '../engine/recipe'
import { canJoin, changeGroup, groupOf, handleOf, isOut, isStill, shiftBetween, shiftGroup } from '../project/groups'
import { addLayer, aspectOf, changeLayer, copyOf, cornersOf, coverLayer, EMPTY_MASK, freeName, heardIn, isMoving, isPlaced, isWide, masksPage, removeLayer, standOf, type Layer, type Mask, type Place, type Placed, type AdjustLayer, type DrawLayer, type PhotoLayer, type Stroke, type TextLayer } from '../project/model'
import type { Pass } from '../fill/patch'
import { pressOf, redraw, SHAPES, snapShape, startDrawing, type LineInk, type RubInk, type ShapeInk } from '../ink/ink'
import { rewrapped } from '../text/layer'
import Icon from '../ui/Icon.vue'
import { say, sayError } from '../ui/notice'
import { canMove, coverIn, drawingIn, isCropping, isDrawing, isErasing, isMasking, isSharing, photoIn, useDesk, usePreview, useSession } from './desk'
import { useCells, isCovering, turnIn, type CellAct } from './cells'
import { copyOver, takeAway } from './fixer'
import { fillCell, filesOf } from './sharing'
import { Preview } from './preview'
import type { Grid } from './live'
import { fitCamera, moveCamera, pinchPlace, snapPlace, snapTurn, toDoc, toStage, type Camera, type Guides, type Size, type Spot } from './view'
import { calm } from '../ui/calm'
import { MEDIA_TYPES } from '../ui/picking'

/** `running`: it is a film and it is being played. What is in hand is not where it says. */
const { original = false, running = false } = defineProps<{ original?: boolean; running?: boolean }>()
const emit = defineEmits<{ lost: [] }>()
const oSession = useSession()
const oDesk = useDesk()
const oPreview = usePreview()

const oRoot = useTemplateRef('root')
const oCanvas = useTemplateRef('canvas')
const oOver = useTemplateRef('over')
const oStage = ref<Size>({ w: 1, h: 1 })
const oCamera = shallowRef<Camera>({ x: 0, y: 0, zoom: 1 })
const bFitted = ref(true)
const bLoading = ref(true)
const oGuides = ref<Guides>({})
const oTip = reactive({ x: 0, y: 0, seen: false })
const oRamp = ref<{ a: Spot; b: Spot } | null>(null)

const layer = computed(() => oSession.layer.value)
const bMask = computed(() => !!layer.value && isMasking(oDesk, layer.value))
const bDraw = computed(() => isDrawing(oDesk))
const bErase = computed(() => isErasing(oDesk))
/** Width of what paints or rubs out, when there is something like that in hand. */
const fTip = computed(() => (bMask.value ? oDesk.brush.size : bErase.value ? oDesk.erase.size : bDraw.value && oDesk.ink.view !== 'shape' && (oDesk.ink.view !== 'cover' || oDesk.ink.way === 'brush') ? oDesk.ink.sizes[oDesk.ink.view] : 0))
const fAspect = computed(() => aspectOf(oSession.doc.value))
/** The chosen layer, if it is one that has a place of its own. The floor of the project has no frame: it is everywhere. */
const oFramed = computed<Placed | null>(() => {
  const oLayer = layer.value
  const oDoc = oSession.doc.value
  // A whole group is held as if it were one picture
  if (running) return null
  if (oSession.group.value) return canMove(oDesk) && !oSession.group.value.hidden ? handleOf(oDoc, oSession.group.value.id) : null
  // One that is in a cell of a collage has the outline of its cell, and is moved in another way
  if (!canMove(oDesk, oLayer) || !isPlaced(oLayer) || isOut(oDoc, oLayer) || (oLayer.kind === 'photo' && oLayer.cell) || (oLayer.locked && oDoc.layers[0] === oLayer)) return null
  return !oLayer.locked && isStill(oDoc, oLayer) ? { ...oLayer, locked: true } : oLayer
})
const corners = (oLayer: Placed): Spot[] => cornersOf(oLayer, fAspect.value).map((oSpot) => toStage(oCamera.value, oSession.doc.value, oSpot))
const aCorners = computed(() => (oFramed.value ? corners(oFramed.value) : []))
/** A text has the most common things next to it. */
const bActs = computed(() => (oDesk.tool === 'text' && oFramed.value?.kind === 'text') || (oDesk.tool === 'stickers' && oFramed.value?.kind === 'sticker'))
const oLockSpot = computed(() => {
  if (!aCorners.value.length) return null
  const aX = aCorners.value.map((oCorner) => oCorner.x)
  const aY = aCorners.value.map((oCorner) => oCorner.y)
  const iWide = bActs.value ? (oFramed.value?.kind === 'text' ? 184 : 138) : 120
  const fAbove = Math.min(...aY) - 56
  const fBelow = Math.max(...aY) + 12
  // Above it and, if there is no room, under it: on top of it only when it fills everything
  const fTop = fAbove >= 8 ? fAbove : fBelow + 48 <= oStage.value.h ? fBelow : 8
  return { left: `${Math.max(8, Math.min(oStage.value.w - iWide - 8, Math.max(...aX) - iWide))}px`, top: `${Math.min(oStage.value.h - 48, fTop)}px` }
})
/** Width of the chosen layer on the screen, which is what the brush is measured against. */
const fLayerWide = computed(() => (layer.value?.kind === 'photo' ? layer.value.place.w : 1) * oSession.doc.value.w * oCamera.value.zoom)
/** The middle of each side of a text, from which the width of its lines is changed. */
const aSides = computed(() => {
  const [oA, oB, oC, oD] = aCorners.value
  if (!oA || oFramed.value?.kind !== 'text' || oFramed.value.locked || oFramed.value.text.style.bend) return []
  const [fWide, fHigh] = [Math.hypot(oB.x - oA.x, oB.y - oA.y), Math.hypot(oD.x - oA.x, oD.y - oA.y)]
  // On a small one, such as a subtitle, they would be over its letters and over the corners
  const fOut = fHigh < 60 && fWide ? 13 / fWide : 0
  const [fX, fY] = [(oB.x - oA.x) * fOut, (oB.y - oA.y) * fOut]
  return [{ side: -1, x: (oA.x + oD.x) / 2 - fX, y: (oA.y + oD.y) / 2 - fY }, { side: 1, x: (oB.x + oC.x) / 2 + fX, y: (oB.y + oC.y) / 2 + fY }]
})

// ---- Camera ------------------------------------------------------------------------------------

let iMoving = 0
function look(oTo: Camera, bSmooth = false): void {
  cancelAnimationFrame(iMoving)
  const put = (oNext: Camera): void => {
    oCamera.value = oNext
    if (oPreview.value && !isCropping(oDesk)) {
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

const oCells = useCells(oSession, oDesk, oPreview, oCamera)

// ---- Fingers -----------------------------------------------------------------------------------

type Act =
  | CellAct
  | { kind: 'rest' }
  | { kind: 'pan'; from: Camera; at: Spot }
  | { kind: 'move'; layer: Placed; at: Spot }
  | { kind: 'corner'; layer: Placed; at: Spot; middle: Spot }
  | { kind: 'side'; layer: TextLayer; at: Spot; side: 1 | -1 }
  | { kind: 'pick' }
  | { kind: 'ink'; layer?: DrawLayer; grid: Grid; mark: LineInk | ShapeInk; time: number; press: number }
  | { kind: 'erase'; layer: PhotoLayer; grid: Grid; pass: Pass; away?: Spot; sets?: boolean }
  | { kind: 'rub'; layer: DrawLayer; grid: Grid; mark: RubInk }
  | { kind: 'cover'; layer?: AdjustLayer; mask: Mask; stroke: Stroke; from: Spot; edited?: boolean }
  | { kind: 'pinchView'; from: Camera; at: [Spot, Spot] }
  | { kind: 'pinchLayer'; layer: Placed; at: [Spot, Spot] }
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
const onLayer = (oLayer: Layer, oSpot: Spot): Spot => {
  const { x, y } = toDoc(oCamera.value, oSession.doc.value, oSpot)
  return follow(intoLayer(standOf(oLayer, fAspect.value), fAspect.value), x, y)
}
/** And where on what its mask is painted. */
const onMask = (oLayer: Layer, oSpot: Spot): Spot => (masksPage(oLayer) ? toDoc(oCamera.value, oSession.doc.value, oSpot) : onLayer(oLayer, oSpot))
function isOn(oLayer: Placed, oSpot: Spot, fReach = 0): boolean {
  if (oLayer.kind === 'photo' && oLayer.cell && !oCells.isSeen(oLayer, oSpot)) return false
  const { x, y } = onLayer(oLayer, oSpot)
  const fWide = oLayer.place.w * oSession.doc.value.w * oCamera.value.zoom
  const fX = fReach / fWide
  const fY = (fReach * oLayer.ratio) / fWide
  return x >= -fX && x <= 1 + fX && y >= -fY && y <= 1 + fY
}
// ---- Drawing -----------------------------------------------------------------------------------

/** From the units of a drawing to the ones of the stage. */
function gridOf(oLayer?: DrawLayer): Grid {
  const oDoc = oSession.doc.value
  const { x: fLeft, y: fTop, zoom: fZoom } = oCamera.value
  if (!oLayer) return [oDoc.w * fZoom, 0, 0, oDoc.w * fZoom, fLeft, fTop]
  const aPath = ontoDoc(standOf(oLayer, fAspect.value), fAspect.value)
  const { frame: oFrame } = oLayer
  const at = (x: number, y: number): Spot => toStage(oCamera.value, oDoc, follow(aPath, (x - oFrame.x) / oFrame.w, (y - oFrame.y) / oFrame.h))
  const [oZero, oAcross, oDown] = [at(0, 0), at(1, 0), at(0, 1)]
  return [oAcross.x - oZero.x, oAcross.y - oZero.y, oDown.x - oZero.x, oDown.y - oZero.y, oZero.x, oZero.y]
}
function onGrid([a, b, c, d, e, f]: Grid, { x, y }: Spot): [number, number] {
  const fSize = a * d - b * c
  return [Number(((d * (x - e) - c * (y - f)) / fSize).toFixed(5)), Number(((a * (y - f) - b * (x - e)) / fSize).toFixed(5))]
}
const unitOn = ([a, b]: Grid): number => Math.hypot(a, b)

function startInk(oEvent: PointerEvent, oSpot: Spot): Act {
  const { view: sView, brush: sBrush, shape: sShape, colour: sColour, opacity: iOpacity, filled: bFilled, sizes: mSizes } = oDesk.ink
  const oDoc = oSession.doc.value
  if (sView === 'rub') {
    const oLayer = drawingIn(oDesk, oDoc, layer.value, true)
    if (!oLayer) {
      say('No hay nada dibujado que borrar')
      return { kind: 'rest' }
    }
    const oGrid = gridOf(oLayer)
    return { kind: 'rub', layer: oLayer, grid: oGrid, mark: { kind: 'rub', points: onGrid(oGrid, oSpot), size: mSizes.rub / unitOn(oGrid) } }
  }
  if (sView === 'cover') {
    const oLayer = coverIn(oDesk, oDoc)
    const { x, y } = toDoc(oCamera.value, oDoc, oSpot)
    return { kind: 'cover', layer: oLayer, mask: oLayer?.mask ?? { from: 'none', strokes: [], inverse: false }, from: { x, y }, stroke: { points: [x, y], size: mSizes.cover / (oDoc.w * oCamera.value.zoom), soft: 0, shows: true, ...(oDesk.ink.way !== 'brush' && { area: true }) } }
  }
  const oLayer = sView === 'brush' ? drawingIn(oDesk, oDoc, layer.value) : undefined
  const oGrid = gridOf(oLayer)
  const [x, y] = onGrid(oGrid, oSpot)
  const oLooks = { colour: sColour, opacity: iOpacity, size: mSizes[sView] / unitOn(oGrid) }
  const oMark: LineInk | ShapeInk = sView === 'brush' ? { kind: 'line', brush: sBrush, points: [x, y], ...(sBrush === 'brush' && { press: [0.5] }), ...oLooks } : { kind: 'shape', shape: sShape, ax: x, ay: y, bx: x, by: y, filled: bFilled && sShape !== 'line' && sShape !== 'arrow', ...oLooks }
  return { kind: 'ink', layer: oLayer, grid: oGrid, mark: oMark, time: oEvent.timeStamp, press: 0.5 }
}
const showInk = ({ layer: oLayer, grid: aInto, mark: oMark }: Act & { kind: 'ink' }): void => oPreview.value?.drawLive({ mark: oMark, above: oLayer?.id, into: aInto, opacity: (oLayer?.opacity ?? 100) / 100, blend: oLayer?.blend ?? 'normal' })
const pointsOf = (oEvent: PointerEvent): PointerEvent[] => (oEvent.getCoalescedEvents?.().length ? oEvent.getCoalescedEvents() : [oEvent])
function moveInk(oDoing: Act & { kind: 'ink' | 'rub' }, oEvent: PointerEvent): void {
  const { grid: oGrid, mark: oMark } = oDoing
  if (oMark.kind === 'shape') {
    const [bx, by] = onGrid(oGrid, spotOf(oEvent))
    oDoing.mark = snapShape({ ...oMark, bx, by })
    return showInk(oDoing as Act & { kind: 'ink' })
  }
  for (const oPoint of pointsOf(oEvent)) {
    const [x, y] = onGrid(oGrid, spotOf(oPoint))
    const fFar = Math.hypot(x - oMark.points.at(-2)!, y - oMark.points.at(-1)!) * unitOn(oGrid)
    if (fFar < 1.2) continue
    oMark.points.push(x, y)
    if (oDoing.kind === 'ink' && oMark.kind === 'line' && oMark.press) {
      oDoing.press = pressOf(oDoing.press, fFar, oPoint.timeStamp - oDoing.time, 1, oPoint.pointerType === 'pen' ? oPoint.pressure : undefined)
      oMark.press.push(Number(oDoing.press.toFixed(3)))
    }
    if (oDoing.kind === 'ink') oDoing.time = oPoint.timeStamp
  }
  if (oDoing.kind === 'rub') oPreview.value?.rubLive(oDoing.layer, oDoing.mark)
  else showInk(oDoing)
}
function endInk(oDoing: Act & { kind: 'ink' }, bMoved: boolean, oSpot: Spot, fTime: number): void {
  const oDoc = oSession.doc.value
  oPreview.value?.drawLive(null)
  const { layer: oLayer, mark: oMark } = oDoing
  if (oMark.kind === 'shape' && (!bMoved || Math.hypot(oMark.bx - oMark.ax, oMark.by - oMark.ay) * unitOn(oDoing.grid) < 8)) return tap(1, oSpot, fTime)
  if (oLayer) {
    oSession.edit(changeLayer(oDoc, oLayer.id, redraw(oLayer, [...oLayer.marks, oMark], oDoc)), 'Dibujar')
    oSession.selected.value = oLayer.id
    return
  }
  const oNew = startDrawing(freeName(oDoc, oMark.kind === 'shape' ? SHAPES.find(({ id: sId }) => sId === oMark.shape)!.name : 'Dibujo'), oMark, oDoc)
  oSession.edit(addLayer(oDoc, oNew), oMark.kind === 'shape' ? `Dibujar: ${oNew.name.toLowerCase()}` : 'Dibujar')
  oSession.selected.value = oNew.id
  oDesk.ink.fresh = false
}

/** The layer that covers is not made until there is something to cover. */
function coverNow(oDoing: Act & { kind: 'cover' }): AdjustLayer {
  const oLayer = oDoing.layer ?? coverLayer('Censura', { kind: oDesk.ink.cover, size: oDesk.ink.covers[oDesk.ink.cover], colour: oDesk.ink.coverColour })
  if (!oDoing.layer) {
    const oDoc = oSession.doc.value
    oDoing.layer = { ...oLayer, name: freeName(oDoc, 'Censura') }
    oSession.edit(addLayer(oDoc, oDoing.layer), 'Censurar', `cover ${oTouch.time}`)
    oDoing.edited = true
    // What is painted from now on is painted on the mask that it has
    oDoing.mask = oDoing.layer.mask!
    oSession.selected.value = oDoing.layer.id
  }
  return oDoing.layer
}
const keepCover = (oLayer: AdjustLayer, oMask: Mask): void => oSession.edit(changeLayer(oSession.doc.value, oLayer.id, { mask: oMask }), 'Censurar', `cover ${oTouch.time}`)
function moveCover(oDoing: Act & { kind: 'cover' }, oEvent: PointerEvent): void {
  const oLayer = coverNow(oDoing)
  const oDoc = oSession.doc.value
  const { stroke: oStroke, mask: oMask, from: oFrom } = oDoing
  if (oStroke.area) {
    const { x, y } = toDoc(oCamera.value, oDoc, spotOf(oEvent))
    oDoing.edited = true
    oDoing.stroke = { ...oStroke, points: areaOf(oFrom, { x, y }, oDesk.ink.way === 'oval') }
    return keepCover(oLayer, { ...oMask, strokes: [...oMask.strokes, oDoing.stroke] })
  }
  const iFrom = oStroke.points.length / 2
  for (const oPoint of pointsOf(oEvent)) {
    const { x, y } = toDoc(oCamera.value, oDoc, spotOf(oPoint))
    if (Math.hypot(x - oStroke.points.at(-2)!, y - oStroke.points.at(-1)!) > oStroke.size * 0.04) oStroke.points.push(Number(x.toFixed(5)), Number(y.toFixed(5)))
  }
  if (oStroke.points.length / 2 > iFrom) oPreview.value?.paintLive(oLayer, oMask, oStroke, iFrom)
}
function areaOf(oFrom: Spot, oTo: Spot, bRound: boolean): number[] {
  if (!bRound) return [oFrom.x, oFrom.y, oTo.x, oFrom.y, oTo.x, oTo.y, oFrom.x, oTo.y]
  const fX = (oFrom.x + oTo.x) / 2
  const fY = (oFrom.y + oTo.y) / 2
  return Array.from({ length: 48 }, (_, i) => [fX + (Math.cos((i / 24) * Math.PI) * (oTo.x - oFrom.x)) / 2, fY + (Math.sin((i / 24) * Math.PI) * (oTo.y - oFrom.y)) / 2]).flat()
}
function endCover(oDoing: Act & { kind: 'cover' }): void {
  // A touch with the brush covers what is under it; one with an area covers nothing
  if (oDoing.stroke.area) return
  const oLayer = coverNow(oDoing)
  if (oDoing.stroke.points.length === 2) oPreview.value?.paintLive(oLayer, oDoing.mask, oDoing.stroke, 0)
  const oNew: Mask = { ...oDoing.mask, strokes: [...oDoing.mask.strokes, oDoing.stroke] }
  oPreview.value?.adopt(oLayer.id, oNew)
  keepCover(oLayer, oNew)
}

// ---- Putting the photo right -------------------------------------------------------------------

/** From a photo to the stage, with its width as unit both ways. */
function gridOfPhoto(oLayer: PhotoLayer): Grid {
  const aPath = ontoDoc(standOf(oLayer, fAspect.value), fAspect.value)
  const at = (x: number, y: number): Spot => toStage(oCamera.value, oSession.doc.value, follow(aPath, x, y * oLayer.ratio))
  const [oZero, oAcross, oDown] = [at(0, 0), at(1, 0), at(0, 1)]
  return [oAcross.x - oZero.x, oAcross.y - oZero.y, oDown.x - oZero.x, oDown.y - oZero.y, oZero.x, oZero.y]
}
function startErase(oSpot: Spot): Act {
  const oLayer = photoIn(oSession.doc.value, layer.value)
  if (!oLayer || (oDesk.erase.busy && oDesk.erase.way === 'fill')) return { kind: 'rest' }
  const { way: sWay, size: iSize, soft: iSoft, origin: oOrigin, away: oAway } = oDesk.erase
  const oGrid = gridOfPhoto(oLayer)
  const { x, y } = onLayer(oLayer, oSpot)
  const oPass: Pass = { points: [x, y], size: iSize / unitOn(oGrid), soft: sWay === 'clone' ? iSoft / 100 : 0 }
  if (sWay === 'fill') return { kind: 'erase', layer: oLayer, grid: oGrid, pass: oPass }
  if (!oOrigin) return { kind: 'erase', layer: oLayer, grid: oGrid, pass: oPass, sets: true }
  return { kind: 'erase', layer: oLayer, grid: oGrid, pass: oPass, away: oAway ?? { x: x - oOrigin.x, y: y - oOrigin.y } }
}
function showErase({ layer: oLayer, grid: aInto, pass: oPass, away: oAway }: Act & { kind: 'erase' }): void {
  if (oAway) oPreview.value?.cloneLive(oLayer, oPass, oAway, aInto)
  else oPreview.value?.drawLive({ mark: { kind: 'line', brush: 'pen', points: oPass.points.map((fValue, i) => (i % 2 ? fValue / oLayer.ratio : fValue)), size: oPass.size, colour: '#ff4fa8', opacity: 55 }, above: oLayer.id, into: aInto, opacity: 1, blend: 'normal' })
}
function moveErase(oDoing: Act & { kind: 'erase' }, oEvent: PointerEvent): void {
  if (oDoing.sets) return
  const { layer: oLayer, grid: oGrid, pass: oPass, away: oAway } = oDoing
  for (const oPoint of pointsOf(oEvent)) {
    const { x, y } = onLayer(oLayer, spotOf(oPoint))
    if (Math.hypot(x - oPass.points.at(-2)!, (y - oPass.points.at(-1)!) / oLayer.ratio) * unitOn(oGrid) > 1.5) oPass.points.push(Number(x.toFixed(5)), Number(y.toFixed(5)))
  }
  if (oAway) oSource.value = { x: oPass.points.at(-2)! - oAway.x, y: oPass.points.at(-1)! - oAway.y }
  showErase(oDoing)
}
function endErase(oDoing: Act & { kind: 'erase' }): void {
  const { layer: oLayer, pass: oPass, away: oAway, sets: bSets } = oDoing
  const [x, y] = oPass.points
  if (bSets) {
    oDesk.erase.origin = oSource.value = { x, y }
    return
  }
  showErase(oDoing)
  if (oAway) {
    oDesk.erase.away = oAway
    void copyOver(oSession, oDesk, oPreview.value, oLayer.id, oPass, oAway)
  } else void takeAway(oSession, oDesk, oPreview.value, oLayer, oPass)
}
/** Where it is being copied from, in fractions of the photo. */
const oSource = ref<Spot | null>(null)
watch(() => oDesk.erase.origin, (oSpot) => (oSource.value = oSpot))
const oCross = computed(() => {
  const oLayer = photoIn(oSession.doc.value, layer.value)
  if (!bErase.value || oDesk.erase.way !== 'clone' || !oSource.value || !oLayer) return null
  return toStage(oCamera.value, oSession.doc.value, follow(ontoDoc(standOf(oLayer, fAspect.value), fAspect.value), oSource.value.x, oSource.value.y))
})

const movable = (): Placed | null => (oFramed.value && !oFramed.value.locked ? oFramed.value : null)

function down(oEvent: PointerEvent): void {
  if (oEvent.button > 1 || original) return
  oRoot.value?.setPointerCapture(oEvent.pointerId)
  const oSpot = spotOf(oEvent)
  if (!mFingers.size) oTouch = { time: oEvent.timeStamp, most: 0, moved: false, at: oSpot }
  mFingers.set(oEvent.pointerId, oSpot)
  oSession.hold(true)
  oTouch.most = Math.max(oTouch.most, mFingers.size)
  cancelAnimationFrame(iMoving)
  oBefore = oSession.doc.value
  if (mFingers.size === 1) oAct = actOfOne(oEvent, oSpot)
  else if (mFingers.size === 2) {
    leaveStroke()
    oSession.settle()
    oBefore = oSession.doc.value
    const aAt = [...mFingers.values()] as [Spot, Spot]
    const oMiddle = { x: (aAt[0].x + aAt[1].x) / 2, y: (aAt[0].y + aAt[1].y) / 2 }
    const oLayer = movable()
    if (oAct.kind === 'cell') oCells.end(oAct, true)
    oAct = oLayer && isOn(oLayer, oMiddle, 24) ? { kind: 'pinchLayer', layer: oLayer, at: aAt } : (oCells.pinch(oMiddle, aAt) ?? { kind: 'pinchView', from: oCamera.value, at: aAt })
  } else oAct = { kind: 'rest' }
}
function actOfOne(oEvent: PointerEvent, oSpot: Spot): Act {
  const oPan: Act = { kind: 'pan', from: oCamera.value, at: oSpot }
  if (oDesk.picking) {
    oStill = oPreview.value?.still() ?? null
    sample(oSpot)
    return { kind: 'pick' }
  }
  if (bSpace || oEvent.button === 1) return oPan
  if (bMask.value && layer.value) {
    const oMask = layer.value.mask ?? EMPTY_MASK
    if (oDesk.brush.kind === 'ramp') return { kind: 'ramp', layer: layer.value, mask: oMask, from: oSpot }
    const { x, y } = onMask(layer.value, oSpot)
    return { kind: 'stroke', layer: layer.value, mask: oMask, stroke: { points: [x, y], size: oDesk.brush.size / fLayerWide.value, soft: oDesk.brush.soft / 100, shows: oDesk.brush.kind === 'show' } }
  }
  if (bErase.value) return startErase(oSpot)
  const oLayer = movable()
  if (bDraw.value && !(oLayer && (isOn(oLayer, oSpot, 12) || (oEvent.target as HTMLElement).dataset.corner))) return startInk(oEvent, oSpot)
  if (!oLayer || !isOn(oLayer, oSpot, 12)) {
    const oCell = bDraw.value ? null : !(oEvent.target as HTMLElement).dataset.corner && !(oEvent.target as HTMLElement).dataset.side && oCells.start(oSpot)
    if (oCell) return oCell
  }
  if (!oLayer) return oPan
  const { side: sSide } = (oEvent.target as HTMLElement).dataset
  if (sSide && oLayer.kind === 'text') return { kind: 'side', layer: oLayer, at: oSpot, side: Number(sSide) as 1 | -1 }
  if ((oEvent.target as HTMLElement).dataset.corner) return { kind: 'corner', layer: oLayer, at: oSpot, middle: toStage(oCamera.value, oSession.doc.value, oLayer.place) }
  return isOn(oLayer, oSpot, 12) ? { kind: 'move', layer: oLayer, at: oSpot } : oPan
}

// ---- Taking a colour ---------------------------------------------------------------------------

let oStill: HTMLCanvasElement | null = null
const oLoupe = reactive({ seen: false, x: 0, y: 0, colour: '' })
const oGlass = useTemplateRef('glass')
function sample({ x, y }: Spot): void {
  if (!oStill) return
  const fDots = oStill.width / oStage.value.w
  const iX = Math.max(0, Math.min(oStill.width - 1, Math.round(x * fDots)))
  const iY = Math.max(0, Math.min(oStill.height - 1, Math.round(y * fDots)))
  const [r, g, b] = oStill.getContext('2d')!.getImageData(iX, iY, 1, 1).data
  Object.assign(oLoupe, { seen: true, x, y, colour: `#${[r, g, b].map((iValue) => iValue.toString(16).padStart(2, '0')).join('')}` })
  const oPen = oGlass.value?.getContext('2d')
  if (!oPen) return
  oPen.imageSmoothingEnabled = false
  oPen.clearRect(0, 0, 11, 11)
  oPen.drawImage(oStill, iX - 5, iY - 5, 11, 11, 0, 0, 11, 11)
}
function endPick(bTake: boolean): void {
  if (bTake && oLoupe.colour) oDesk.picking?.(oLoupe.colour)
  oDesk.picking = null
  oLoupe.seen = false
  oLoupe.colour = ''
  oStill = null
}

/** The document as it was when the finger came down: what is done to a group is done to that one, and not little by little. */
let oBefore = oSession.doc.value
function movePlace(oLayer: Placed, oPlace: Place, sLabel: string): void {
  const bGroup = !!groupOf(oBefore, oLayer.id)
  oSession.edit(bGroup ? shiftGroup(oBefore, oLayer.id, shiftBetween(oLayer.place, oPlace)) : changeLayer(oSession.doc.value, oLayer.id, { place: oPlace }), bGroup ? sLabel.replace('la capa', 'el grupo') : sLabel, `place ${oLayer.id}`)
}
function move(oEvent: PointerEvent): void {
  const oSpot = spotOf(oEvent)
  if (fTip.value) Object.assign(oTip, oSpot, { seen: !bMask.value || oDesk.brush.kind !== 'ramp' })
  if (!mFingers.has(oEvent.pointerId)) return
  mFingers.set(oEvent.pointerId, oSpot)
  if (!oTouch.moved && Math.hypot(oSpot.x - oTouch.at.x, oSpot.y - oTouch.at.y) < 5 && mFingers.size === 1 && oAct.kind !== 'pick' && !(oAct.kind === 'cell' && oAct.lifted)) return
  if (!oTouch.moved && mFingers.size > 1 && oEvent.timeStamp - oTouch.time < 120) return
  oTouch.moved = true
  const oDoc = oSession.doc.value
  if (oAct.kind === 'pick') sample(oSpot)
  else if (oAct.kind === 'border' || oAct.kind === 'cell' || oAct.kind === 'pinchCell') oCells.move(oAct, oSpot, [...mFingers.values()])
  else if (oAct.kind === 'ink' || oAct.kind === 'rub') moveInk(oAct, oEvent)
  else if (oAct.kind === 'cover') moveCover(oAct, oEvent)
  else if (oAct.kind === 'erase') moveErase(oAct, oEvent)
  else if (oAct.kind === 'pan') {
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
  } else if (oAct.kind === 'side') {
    // Along the line that is written, whichever way it goes
    const { layer: oLayer, side: iSide } = oAct
    const fTurn = oLayer.place.turn
    const fPulled = ((oSpot.x - oAct.at.x) * Math.cos(fTurn) + (oSpot.y - oAct.at.y) * Math.sin(fTurn)) * iSide * (oLayer.place.flipX ? -1 : 1)
    const oNow = rewrapped(oLayer, oLayer.place.w + fPulled / (oDoc.w * oCamera.value.zoom), iSide, oDoc)
    oSession.edit(changeLayer(oDoc, oLayer.id, oNow), 'Ancho de línea', `side ${oLayer.id}`)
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
      const { x, y } = onMask(oLayer, spotOf(oPoint))
      const fFar = Math.hypot(x - oStroke.points.at(-2)!, y - oStroke.points.at(-1)!)
      if (fFar > Math.max(oStroke.size * 0.04, 0.0005)) oStroke.points.push(Number(x.toFixed(5)), Number(y.toFixed(5)))
    }
    if (oStroke.points.length / 2 > iFrom) oPreview.value?.paintLive(oLayer, oMask, oStroke, iFrom)
  } else if (oAct.kind === 'ramp') {
    oRamp.value = { a: oAct.from, b: oSpot }
    const oA = onMask(oAct.layer, oAct.from)
    const oB = onMask(oAct.layer, oSpot)
    oSession.edit(changeLayer(oDoc, oAct.layer.id, { mask: { ...oAct.mask, ramp: { ax: oA.x, ay: oA.y, bx: oB.x, by: oB.y } } }), 'Degradado de la máscara', `ramp ${oAct.layer.id} ${oTouch.time}`)
  }
}
/** A second finger says that it was not a stroke: what little there was goes away. */
function leaveStroke(): void {
  if (oAct.kind === 'stroke' && oAct.stroke.points.length > 2) oPreview.value?.spoil(oAct.layer.id)
  else if (oAct.kind === 'ink' || oAct.kind === 'erase') oPreview.value?.drawLive(null)
  else if (oAct.kind === 'rub') oPreview.value?.spoilInk(oAct.layer.id)
  else if (oAct.kind === 'cover' && oTouch.moved && oAct.layer) {
    oPreview.value?.spoil(oAct.layer.id)
    // What was covered with this finger, and the layer if it was made for it
    if (oAct.edited) oSession.undo()
  }
}
function up(oEvent: PointerEvent): void {
  if (!mFingers.delete(oEvent.pointerId)) return
  if (!mFingers.size) oSession.hold(false)
  const bCancelled = oEvent.type === 'pointercancel'
  if (oAct.kind === 'pick') {
    endPick(!bCancelled)
    oAct = { kind: 'rest' }
    return
  }
  if (oAct.kind === 'ink' || oAct.kind === 'rub' || oAct.kind === 'cover' || oAct.kind === 'erase') {
    const oDone = oAct
    if (bCancelled) leaveStroke()
    else if (oDone.kind === 'erase') endErase(oDone)
    else if (oDone.kind === 'ink') endInk(oDone, oTouch.moved, spotOf(oEvent), oEvent.timeStamp)
    else if (oDone.kind === 'cover') endCover(oDone)
    else oSession.edit(changeLayer(oSession.doc.value, oDone.layer.id, redraw(oDone.layer, [...oDone.layer.marks, oDone.mark], oSession.doc.value)), 'Borrar con la goma')
    oAct = { kind: 'rest' }
    oSession.settle()
    return
  }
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
  const bLifted = oAct.kind === 'cell' && oAct.lifted
  if (oAct.kind === 'cell') oCells.end(oAct, bCancelled)
  if (!mFingers.size) {
    if (!bLifted && !oTouch.moved && !bCancelled && oEvent.timeStamp - oTouch.time < 400) tap(oTouch.most, spotOf(oEvent), oEvent.timeStamp)
    oGuides.value = {}
    oRamp.value = null
    oSession.settle()
    // Smaller than whole is of no use to anyone: it goes back to its place
    if (!bFitted.value && !oDesk.wide && oCamera.value.zoom < fitCamera(oSession.doc.value, oStage.value).zoom * 1.06) fit()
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
  // In a collage the cells are touched, and enlarging it is done with two fingers
  if (isSharing(oDesk) && oCells.tap(oSpot)) return
  const bTwice = fTime - oLastTap.time < 320 && Math.hypot(oSpot.x - oLastTap.at.x, oSpot.y - oLastTap.at.y) < 30
  oLastTap = { time: bTwice ? 0 : fTime, at: oSpot }
  const aLayers = oSession.doc.value.layers
  const bText = oDesk.tool === 'text' && !oDesk.wide
  // With a shape in hand, what is touched is another one
  if (bDraw.value) {
    const oShape = [...aLayers].reverse().find((oLayer): oLayer is DrawLayer => oLayer.kind === 'draw' && !isOut(oSession.doc.value, oLayer) && !isStill(oSession.doc.value, oLayer) && isOn(oLayer, oSpot, 12))
    oSession.selected.value = (oShape ?? aLayers[0]).id
    return
  }
  const oHit = [...aLayers].reverse().find((oLayer): oLayer is Placed => isPlaced(oLayer) && !isOut(oSession.doc.value, oLayer) && (!isStill(oSession.doc.value, oLayer) || (bText && oLayer.kind === 'text')) && (!bText || oLayer.kind === 'text') && (oDesk.tool !== 'stickers' || oDesk.wide || oLayer.kind === 'sticker') && (oLayer.kind !== 'draw' || oDesk.wide || ['layers', 'film'].includes(oDesk.tool)) && isOn(oLayer, oSpot, oLayer.kind === 'text' ? 8 : 0))
  // Two touches on a text, or one on the one that is already in hand, are for writing it
  if (oHit?.kind === 'text' && (bTwice || (oDesk.open && oDesk.tool === 'text' && oHit.id === oSession.selected.value))) {
    bAsksWrite = true
    take(oHit)
    return
  }
  if (bTwice) {
    if (bFitted.value) zoomAt(oSpot, 2.5, true)
    else fit()
    return
  }
  // With everything closed, the photo is only being looked at
  if (!oDesk.open) return
  if (oDesk.gather && !oHit) return
  const oChosen = oHit ?? aLayers.find((oLayer) => oLayer.kind === 'photo')
  if (oChosen) take(oChosen)
}
function take(oLayer: Layer): void {
  const bLayers = oDesk.tool === 'layers' || oDesk.wide
  if (oDesk.gather) {
    if (canJoin(oLayer)) oDesk.gather = oDesk.gather.includes(oLayer.id) ? oDesk.gather.filter((sId) => sId !== oLayer.id) : [...oDesk.gather, oLayer.id]
    return
  }
  // One of a group is all of it, and touched again it is that one
  if (oLayer.group && bLayers && !bAsksWrite && oSession.selected.value !== oLayer.group && layer.value?.group !== oLayer.group) {
    oSession.selected.value = oLayer.group
    return
  }
  oSession.selected.value = oLayer.id
  if (oLayer.kind !== 'text') return
  oDesk.open = true
  if (oDesk.tool !== 'layers') oDesk.tool = 'text'
  if (bAsksWrite) oDesk.tool = 'text'
}
/** The keyboard is opened by the click that comes after the finger is lifted: before it, the phone would close it again. */
let bAsksWrite = false
function click(): void {
  if (!bAsksWrite) return
  bAsksWrite = false
  oDesk.write?.()
}

// ---- Life --------------------------------------------------------------------------------------

let oWatcher: ResizeObserver | undefined
onMounted(() => {
  const oShade = getComputedStyle(oRoot.value!).getPropertyValue('--stage-tone').split(',').map(Number) as [number, number, number]
  try {
    oPreview.value = new Preview(oCanvas.value!, oOver.value!, oShade, { missing: (sWhy) => say(sWhy, true), lost: () => emit('lost'), ready: () => (bLoading.value = oPreview.value?.loading ?? false) }, isWide(oSession.doc.value))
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
  // A stage that is new in the middle of a crop starts it again
  if (oDesk.crop) oDesk.crop = { ...oDesk.crop }
  bLoading.value = oPreview.value.loading
  addEventListener('keydown', holdSpace)
  addEventListener('keyup', holdSpace)
})
onBeforeUnmount(() => {
  oWatcher?.disconnect()
  oSession.hold(false)
  cancelAnimationFrame(iMoving)
  removeEventListener('keydown', holdSpace)
  removeEventListener('keyup', holdSpace)
  oPreview.value?.dispose()
  oPreview.value = null
})
function holdSpace(oEvent: KeyboardEvent): void {
  if (oEvent.code === 'Space' && !(oEvent.target as HTMLElement).closest('button, input, textarea')) {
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
watch(() => [oDesk.brush.size, oDesk.brush.soft, ...Object.values(oDesk.ink.sizes), oDesk.erase.size], () => fTip.value && Object.assign(oTip, { x: oStage.value.w / 2, y: oStage.value.h / 2, seen: true }))
watch([bMask, () => oDesk.ink.view, bDraw], () => (oTip.seen = false))
watch(() => bDraw.value || bErase.value, (bPaints) => !bPaints && oPreview.value?.restLive())

// ---- The photo of a cell -----------------------------------------------------------------------

const oCellPhoto = computed(() => photoAt(oSession.doc.value, oDesk.cell))
const oCellSpot = computed(() => {
  const oBox = oCells.box.value
  if (!oBox || oCells.ghost.seen) return null
  const iWide = !oCellPhoto.value ? 46 : oCellPhoto.value.clip?.sound ? 276 : 230
  const fTop = oBox.top - 52 >= 8 ? oBox.top - 52 : oBox.bottom + 56 <= oStage.value.h ? oBox.bottom + 8 : Math.max(8, oBox.top + 8)
  return { left: `${Math.max(8, Math.min(oStage.value.w - iWide - 8, (oBox.left + oBox.right) / 2 - iWide / 2))}px`, top: `${Math.min(oStage.value.h - 52, fTop)}px` }
})
function changeCell(sWhat: 'turn' | 'mirror' | 'size'): void {
  const oLayer = oCellPhoto.value
  if (oLayer) oSession.edit(changeLayer(oSession.doc.value, oLayer.id, { place: turnIn(oSession.doc.value, oLayer, sWhat) }), { turn: 'Girar', mirror: 'Voltear', size: 'Encajar' }[sWhat])
}
const sCellWhat = computed(() => (oCellPhoto.value?.clip ? 'el vídeo' : 'la foto'))
const bHeard = computed(() => !!oCellPhoto.value && heardIn(oSession.doc.value) === oCellPhoto.value)
function toggleSound(): void {
  const oLayer = oCellPhoto.value
  if (oLayer) oSession.edit({ ...oSession.doc.value, sound: bHeard.value ? { kind: 'none' } : { kind: 'layer', layer: oLayer.id } }, 'Cambiar el sonido')
}
function dropCellPhoto(): void {
  const oDoc = oSession.doc.value
  if (!oDoc.grid) return
  // The last one leaves its cell, or there would be no page
  oSession.edit(oDoc.grid.cells.length > 1 ? removeCell(oDoc, oDesk.cell) : removeLayer(oDoc, oCellPhoto.value?.id ?? ''), `Quitar ${sCellWhat.value}`)
  oDesk.cell = ''
}

const sWhat = computed(() => (oFramed.value?.kind === 'sticker' ? 'sticker' : 'texto'))
function copyText(): void {
  const oLayer = oFramed.value
  if (!oLayer) return
  const oDoc = oSession.doc.value
  const oCopy = copyOf(oLayer)
  oSession.edit(addLayer(oDoc, { ...oCopy, name: freeName(oDoc, oCopy.name) }, oLayer.id), `Duplicar el ${sWhat.value}`)
  oSession.selected.value = oCopy.id
}
function dropText(): void {
  const oLayer = oFramed.value
  if (!oLayer) return
  oSession.edit(removeLayer(oSession.doc.value, oLayer.id), `Borrar el ${sWhat.value}`)
  oSession.selected.value = oSession.doc.value.layers.find(({ kind: sKind }) => sKind === 'photo')?.id ?? ''
  say(`${oLayer.name}: borrado. Se recupera al deshacer`)
}
function toggleLock(): void {
  const oLayer = oFramed.value
  const oDoc = oSession.doc.value
  if (!oLayer) return
  const bLocked = oLayer.locked
  // What holds it still may be its group
  const oGroup = oSession.group.value ?? (groupOf(oDoc, oLayer.group)?.locked ? groupOf(oDoc, oLayer.group) : undefined)
  oSession.edit(oGroup ? changeGroup(oDoc, oGroup.id, { locked: !bLocked }) : changeLayer(oDoc, oLayer.id, { locked: !bLocked }), `${bLocked ? 'Desbloquear' : 'Bloquear'} ${oGroup ? 'el grupo' : 'la capa'}`)
}
defineExpose({ fit, zoomIn: () => zoomAt({ x: oStage.value.w / 2, y: oStage.value.h / 2 }, 1.4, true), zoomOut: () => zoomAt({ x: oStage.value.w / 2, y: oStage.value.h / 2 }, 1 / 1.4, true) })
</script>

<template>
  <div ref="root" class="stage" :class="{ masking: fTip }" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @pointerleave="oTip.seen = false" @click="click" @wheel.prevent="wheel" @contextmenu.prevent>
    <canvas ref="canvas" role="img" :aria-label="`${oSession.name.value}, ${oSession.doc.value.w} por ${oSession.doc.value.h} píxeles`" />
    <canvas ref="over" class="sheet" aria-hidden="true" width="1" height="1" />
    <p v-if="bLoading" class="wait" role="status">{{ oSession.whole.value.film ? 'Abriendo el vídeo…' : 'Abriendo la foto…' }}</p>

    <template v-if="!original && !oDesk.crop">
      <svg v-if="oCells.outline.value || oCells.target.value" class="lines" aria-hidden="true" :width="oStage.w" :height="oStage.h">
        <g :transform="oCells.corner.value"><path :d="oCells.outline.value" class="cell" /><path v-if="oCells.target.value" :d="oCells.target.value" class="cell aim" /></g>
      </svg>
      <span v-for="(oHandle, i) in oCells.handles.value" :key="i" class="side" aria-hidden="true" :style="{ transform: `translate(${oHandle.x}px, ${oHandle.y}px) rotate(${oHandle.turn}rad)` }" />
      <label v-for="oCell in oCells.empty.value" :key="oCell.id" class="empty" :style="{ transform: `translate(${oCell.x}px, ${oCell.y}px) translate(-50%, -50%)` }" @pointerdown.stop>
        <input class="only-read" type="file" :accept="MEDIA_TYPES" multiple aria-label="Poner una foto o un vídeo en este hueco" @change="fillCell(oSession, oCell.id, filesOf($event))" /><Icon name="plus" :size="26" />
      </label>
      <span v-for="oClip in oCells.clips.value" :key="oClip.id" class="long" aria-hidden="true" :style="{ transform: `translate(${oClip.x - 8}px, ${oClip.y - 32}px) translateX(-100%)` }"><svg viewBox="0 0 10 12" width="8" height="10"><path d="M1 0v12l9-6z" /></svg>{{ oClip.long }}</span>
      <div v-if="oCellSpot" class="acts" :style="oCellSpot" @pointerdown.stop>
        <template v-if="oCellPhoto">
          <label><input class="only-read" type="file" :accept="MEDIA_TYPES" :aria-label="`Cambiar ${sCellWhat} por otra cosa`" @change="fillCell(oSession, oDesk.cell, filesOf($event).slice(0, 1))" /><Icon name="photo" :size="19" /></label>
          <button type="button" :aria-label="`Girar ${sCellWhat}`" @click.stop="changeCell('turn')"><Icon name="turn" :size="19" /></button>
          <button type="button" :aria-label="`Voltear ${sCellWhat}`" @click.stop="changeCell('mirror')"><Icon name="mirror" :size="19" /></button>
          <button type="button" :aria-label="isCovering(oSession.doc.value, oCellPhoto) ? 'Que se vea entero' : 'Llenar el hueco'" @click.stop="changeCell('size')"><Icon :name="isCovering(oSession.doc.value, oCellPhoto) ? 'shrink' : 'grow'" :size="19" /></button>
          <button v-if="isMoving(oCellPhoto) && oCellPhoto.clip.sound" type="button" aria-label="Que suene este vídeo" :aria-pressed="bHeard" @click.stop="toggleSound"><Icon :name="bHeard ? 'sound' : 'mute'" :size="19" /></button>
        </template>
        <button type="button" :aria-label="oCellPhoto ? `Quitar ${sCellWhat}` : 'Quitar el hueco'" @click.stop="dropCellPhoto"><Icon name="bin" :size="19" /></button>
      </div>
      <img v-if="oCells.ghost.seen" class="ghost" :src="oCells.ghost.thumb" alt="" :style="{ transform: `translate(${oCells.ghost.x}px, ${oCells.ghost.y}px) translate(-50%, -60%)` }" />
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
          <span v-for="oSide in aSides" :key="oSide.side" class="side" aria-hidden="true" :data-side="oSide.side" :style="{ transform: `translate(${oSide.x}px, ${oSide.y}px) rotate(${oFramed.place.turn}rad)` }" />
        </template>
        <div v-if="bActs" class="acts" :style="oLockSpot!" @pointerdown.stop>
          <button v-if="oFramed.kind === 'text'" type="button" aria-label="Escribir" @click.stop="oDesk.write?.()"><Icon name="write" :size="19" /></button>
          <button type="button" :aria-label="`Duplicar el ${sWhat}`" @click.stop="copyText"><Icon name="copy" :size="19" /></button>
          <button type="button" :aria-label="`Borrar el ${sWhat}`" :disabled="oFramed.locked" @click.stop="dropText"><Icon name="bin" :size="19" /></button>
          <button type="button" :aria-label="`${oFramed.locked ? 'Desbloquear' : 'Bloquear'} el ${sWhat}`" :aria-pressed="oFramed.locked" @click.stop="toggleLock"><Icon :name="oFramed.locked ? 'locked' : 'unlocked'" :size="19" /></button>
        </div>
        <button v-else-if="!['layers', 'film'].includes(oDesk.tool) && !oDesk.wide" type="button" class="lock" :aria-pressed="oFramed.locked" :style="oLockSpot!" @pointerdown.stop @click="toggleLock">
          <Icon :name="oFramed.locked ? 'locked' : 'unlocked'" :size="17" />{{ oFramed.locked ? 'Bloqueada' : 'Bloquear' }}
        </button>
      </template>
      <span v-if="fTip && oTip.seen" class="tip" aria-hidden="true" :style="{ width: `${fTip}px`, height: `${fTip}px`, transform: `translate(${oTip.x}px, ${oTip.y}px) translate(-50%, -50%)` }" />
      <p v-if="oDesk.erase.busy && oDesk.erase.way === 'fill'" class="ask" role="status">Rellenando…</p>
      <svg v-if="oCross" class="lines" aria-hidden="true" :width="oStage.w" :height="oStage.h"><g :transform="`translate(${oCross.x} ${oCross.y})`"><path d="M-13 0h26M0 -13v26" class="under" /><path d="M-13 0h26M0 -13v26" class="over" /></g></svg>
      <template v-if="oDesk.picking">
        <p v-if="!oLoupe.seen" class="ask" role="status">Toca la foto y arrastra para coger un color</p>
        <div v-show="oLoupe.seen" class="loupe" aria-hidden="true" :style="{ borderColor: oLoupe.colour, transform: `translate(${oLoupe.x}px, ${oLoupe.y}px) translate(-50%, ${oLoupe.y > 130 ? '-128px' : '40px'})` }"><canvas ref="glass" width="11" height="11" /></div>
      </template>
      <button v-if="!bFitted" type="button" class="whole" @pointerdown.stop @click="fit()">Ver entera</button>
    </template>
    <slot />
  </div>
</template>

<style scoped>
.stage { --stage-tone: 0.118, 0.118, 0.118; position: relative; flex: 1; min-width: 0; min-height: 0; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.masking { cursor: none; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.sheet { pointer-events: none; }
.lines { position: absolute; inset: 0; pointer-events: none; }
polygon { fill: none; stroke: var(--accent); stroke-width: 2; }
polygon.still { stroke: #d0d0d0; stroke-dasharray: 7 6; }
line { stroke: var(--accent); stroke-width: 1.5; }
.under { stroke: #1a1a1a; stroke-width: 5; stroke-linecap: round; }
.over { stroke: #fff; stroke-width: 2.5; stroke-linecap: round; }
circle { fill: #1e1e1e; stroke: var(--accent); stroke-width: 2.5; }
circle.full { fill: #fff; }
.corner { position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; cursor: nwse-resize; }
.corner::after { content: ''; position: absolute; inset: 15px; background: #fff; border: 1px solid #c4157a; }
.side { position: absolute; left: -18px; top: -20px; width: 36px; height: 40px; cursor: ew-resize; }
.side::after { content: ''; position: absolute; left: 14.5px; top: 9px; width: 7px; height: 22px; border: 1px solid #c4157a; border-radius: 3px; background: #fff; }
.acts { position: absolute; display: flex; border-radius: var(--r-control); background: rgb(20 20 20 / 0.86); }
.acts button, .acts label { display: grid; place-items: center; width: 46px; height: 44px; cursor: pointer; }
.acts label:has(:focus-visible), .empty:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: -3px; }
.cell { fill: none; stroke: var(--accent); stroke-width: 2.5; }
.cell.aim { fill: rgb(255 79 168 / 0.25); stroke: #fff; }
.empty { position: absolute; left: 0; top: 0; display: grid; place-items: center; width: 52px; height: 52px; border-radius: 50%; background: rgb(20 20 20 / 0.82); cursor: pointer; }
.long { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px; border-radius: var(--r-control); background: rgb(20 20 20 / 0.72); font-size: 0.8125rem; font-weight: 600; font-variant-numeric: tabular-nums; pointer-events: none; }
.long path { fill: #fff; }
.ghost { position: absolute; left: 0; top: 0; width: 108px; height: 108px; object-fit: cover; border: 2px solid #fff; border-radius: var(--r-control); opacity: 0.92; pointer-events: none; }
.acts button:disabled { opacity: 0.35; }
.acts [aria-pressed='true'] { color: var(--accent-soft); }
.ask { position: absolute; left: 50%; top: 12px; transform: translateX(-50%); padding: 8px 14px; border-radius: var(--r-control); background: rgb(20 20 20 / 0.86); font-size: var(--t-small); font-weight: 600; white-space: nowrap; pointer-events: none; }
.loupe { position: absolute; left: 0; top: 0; width: 88px; height: 88px; overflow: hidden; border: 9px solid; border-radius: 50%; box-shadow: 0 0 0 2px #fff, 0 0 0 3px rgb(0 0 0 / 0.5); pointer-events: none; }
.loupe canvas { position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; }
.loupe::after { content: ''; position: absolute; left: 50%; top: 50%; width: 9px; height: 9px; transform: translate(-50%, -50%); box-shadow: 0 0 0 1px #fff, 0 0 0 2px rgb(0 0 0 / 0.6); }
.lock, .whole { position: absolute; display: flex; align-items: center; gap: 7px; height: 40px; padding: 0 12px; border-radius: var(--r-control); background: rgb(20 20 20 / 0.82); color: #fff; font-size: var(--t-small); font-weight: 600; }
.whole { left: 50%; bottom: 10px; transform: translateX(-50%); }
.tip { position: absolute; left: 0; top: 0; border: 1.5px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.6), inset 0 0 0 1px rgb(0 0 0 / 0.35); pointer-events: none; }
.wait { position: absolute; inset: 0; display: grid; place-items: center; color: var(--ink-soft); }
</style>
