<script setup lang="ts">
/* The line of time. What is under the line in the middle is what is being seen and what is in hand: the finger moves the film
   under it. It is painted on a sheet, because there may be hundreds of small pictures; what is touched is worked out from
   where it was painted. */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { filmSeconds, isPiece, lanesOf, lastInstant, moveOver, movePiece, onGrid, piecesOf, RATE, setTune, slotsOf, spanOf, trim, trimTune, tuneLength, type Piece } from '../film/strip'
import { PEAKS, Thumbs } from '../film/thumbs'
import { findLayer, KIND_TEXT, type Layer, type Span, type Tune } from '../project/model'
import { calm } from '../ui/calm'
import { clock } from '../ui/clock'
import Icon from '../ui/Icon.vue'
import { once } from '../ui/notice'
import { useDeck, useDesk, useSession } from './desk'

const { slim = false } = defineProps<{ slim?: boolean }>()
const oSession = useSession()
const oDesk = useDesk()
const oDeck = useDeck()

const oRoot = useTemplateRef('root')
const oSheet = useTemplateRef('sheet')
const iWide = ref(1)
/** Points of the screen that a second takes up. */
const fScale = ref(56)
const whole = oSession.whole
/** What is in the middle, when a finger is holding it still while something else is pulled. */
const fHeld = ref<number | null>(null)
const fMiddle = computed(() => fHeld.value ?? oDeck.time.value)
const xOf = (fTime: number): number => iWide.value / 2 + (fTime - fMiddle.value) * fScale.value

// ---- Where everything is -----------------------------------------------------------------------

const RULER = 16
const STRIP = 54
const SLIM = 44
const LANES = 54
const JOINS = 30
const TUNES = 26
const aOver = computed(() => whole.value.layers.filter((oLayer) => !isPiece(oLayer) && !!oLayer.span))
const aLanes = computed(() => lanesOf<Layer>(aOver.value, (oLayer) => spanOf(whole.value, oLayer)))
const spanOfTune = (oTune: Tune): Span => ({ from: oTune.at, to: oTune.at + tuneLength(oTune) })
const aTuneLanes = computed(() => lanesOf<Tune>(whole.value.film?.tunes ?? [], spanOfTune))
const yStrip = computed(() => (slim ? 0 : RULER + LANES))
const iHigh = computed(() => (slim ? SLIM : RULER + LANES + STRIP + JOINS + TUNES))
const iStrip = computed(() => (slim ? SLIM : STRIP))

interface Bar {
  id: string
  x: number
  y: number
  w: number
  h: number
}
/** Each lane is as high as there is room for. */
function barsIn<T extends { id: string }>(aOwn: T[][], spanFor: (oThing: T) => Span, fTop: number, fRoom: number, bFromBottom: boolean): (Bar & { thing: T })[] {
  const fEach = Math.min(bFromBottom ? 25 : 24, fRoom / Math.max(1, aOwn.length))
  return aOwn.flatMap((aLane, iLane) =>
    aLane.map((oThing) => {
      const { from: fFrom, to: fTo } = spanFor(oThing)
      return { id: oThing.id, thing: oThing, x: xOf(fFrom), y: bFromBottom ? fTop + fRoom - (iLane + 1) * fEach : fTop + iLane * fEach, w: Math.max(4, (fTo - fFrom) * fScale.value - 1), h: fEach - 2 }
    }),
  )
}
const aBars = computed(() => (slim ? [] : barsIn<Layer>(aLanes.value, (oLayer) => spanOf(whole.value, oLayer), RULER, LANES - 4, true)))
const aTuneBars = computed(() => (slim ? [] : barsIn<Tune>(aTuneLanes.value, spanOfTune, RULER + LANES + STRIP + JOINS, TUNES, false)))
const aSlots = computed(() => slotsOf(whole.value))
const aPieceBars = computed(() => aSlots.value.map(({ piece: oPiece, from: fFrom, to: fTo, shared: fShared }, i): Bar & { thing: Piece } => {
  // Where two are seen at once, each one is painted up to the middle
  const fLeft = fFrom + fShared / 2
  const fRight = fTo - (aSlots.value[i + 1]?.shared ?? 0) / 2
  return { id: oPiece.id, thing: oPiece, x: xOf(fLeft), y: yStrip.value, w: Math.max(2, (fRight - fLeft) * fScale.value - 1.5), h: iStrip.value }
}))
/** The change between each piece and the one before, where there is room to touch it. */
const aJoins = computed(() => (slim || oOrder.value ? [] : aSlots.value.slice(1).map(({ piece: oPiece, from: fFrom, shared: fShared }, i) => ({ id: oPiece.id, x: xOf(fFrom + fShared / 2), has: !!oPiece.take.join, tight: Math.min(aPieceBars.value[i].w, aPieceBars.value[i + 1].w) < 28 })).filter(({ x, tight: bTight }) => !bTight && x > -20 && x < iWide.value + 20)))
/** What is in hand: one of the videos, something on top or a sound. */
const oHand = computed<(Bar & { kind: 'layer' | 'tune' }) | null>(() => {
  if (slim || oOrder.value) return null
  if (oDesk.film.tune) {
    const oBar = aTuneBars.value.find(({ id: sId }) => sId === oDesk.film.tune)
    return oBar ? { ...oBar, kind: 'tune' } : null
  }
  const oBar = [...aPieceBars.value, ...aBars.value].find(({ id: sId }) => sId === oSession.selected.value)
  return oBar ? { ...oBar, kind: 'layer' } : null
})

// ---- Painting ----------------------------------------------------------------------------------

const oThumbs = new Thumbs(() => paintSoon())
let iFrame = 0
function paintSoon(): void {
  if (!iFrame) iFrame = requestAnimationFrame(paint)
}
/** What a tick of the ruler is worth, so that there is one every so often and it is a round number. */
const tickFor = (): number => [0.1, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((fEach) => fEach * fScale.value >= 62) ?? 900
function paint(): void {
  iFrame = 0
  const oCanvas = oSheet.value
  const oPen = oCanvas?.getContext('2d')
  if (!oCanvas || !oPen) return
  const fDots = Math.min(3, devicePixelRatio || 1)
  const [w, h] = [Math.round(iWide.value * fDots), Math.round(iHigh.value * fDots)]
  if (oCanvas.width !== w || oCanvas.height !== h) [oCanvas.width, oCanvas.height] = [w, h]
  oPen.setTransform(fDots, 0, 0, fDots, 0, 0)
  oPen.clearRect(0, 0, iWide.value, iHigh.value)
  oPen.textBaseline = 'middle'
  if (oOrder.value) return paintOrder(oPen)
  if (!slim) paintRuler(oPen)
  for (const oBar of aPieceBars.value) if (oBar.x < iWide.value && oBar.x + oBar.w > 0) paintPiece(oPen, oBar)
  for (const oBar of aBars.value) paintBar(oPen, oBar, oBar.thing.kind === 'text' ? oBar.thing.text.words.replace(/\s+/g, ' ') : oBar.thing.name || KIND_TEXT[oBar.thing.kind], oBar.id === oHand.value?.id)
  for (const oBar of aTuneBars.value) {
    paintBar(oPen, oBar, oBar.thing.name, oBar.id === oHand.value?.id, () => paintWave(oPen, oBar))
  }
  paintPoses(oPen)
}
function paintRuler(oPen: CanvasRenderingContext2D): void {
  const fEach = tickFor()
  const fEnd = filmSeconds(whole.value)
  oPen.font = '500 10px Archivo'
  oPen.textAlign = 'center'
  const fFirst = Math.max(0, Math.floor((fMiddle.value - iWide.value / 2 / fScale.value) / fEach) * fEach)
  for (let fAt = fFirst; fAt <= fEnd + 1e-6 && xOf(fAt) < iWide.value + 30; fAt += fEach) {
    oPen.fillStyle = '#a2a2a2'
    oPen.fillText(fEach < 1 ? `${fAt.toFixed(1)}`.replace('.', ',') : clock(fAt), xOf(fAt), RULER / 2)
    oPen.fillStyle = '#6a6a6a'
    if (fAt + fEach / 2 < fEnd) oPen.fillRect(xOf(fAt + fEach / 2) - 0.5, RULER / 2 - 2, 1, 4)
  }
}
function round(oPen: CanvasRenderingContext2D, { x, y, w, h }: Pick<Bar, 'x' | 'y' | 'w' | 'h'>, fCorner = 4): void {
  oPen.beginPath()
  oPen.roundRect(x, y, w, h, Math.min(fCorner, w / 2))
}
function paintPiece(oPen: CanvasRenderingContext2D, oBar: Bar & { thing: Piece }): void {
  const { thing: oPiece, x, y, w, h } = oBar
  const { take: oTake } = oPiece
  oPen.save()
  round(oPen, oBar)
  oPen.clip()
  oPen.fillStyle = '#3c3c3c'
  oPen.fillRect(x, y, w, h)
  const fEach = Math.max(18, Math.min(h * 2.2, h * oPiece.ratio))
  const fApart = (fEach / fScale.value) * oTake.speed
  const iFirst = Math.max(0, Math.floor(-x / fEach))
  for (let i = iFirst; i * fEach < w && x + i * fEach < iWide.value; i++) {
    const oSmall = oThumbs.at(oPiece, oTake.from + i * fApart, fApart)
    if (!oSmall) continue
    // Each one fills its place, and what does not fit is cut from its sides
    const fTimes = Math.max(fEach / oSmall.width, h / oSmall.height)
    const [fW, fH] = [fEach / fTimes, h / fTimes]
    oPen.drawImage(oSmall, (oSmall.width - fW) / 2, (oSmall.height - fH) / 2, fW, fH, x + i * fEach, y, fEach + 0.5, h)
  }
  const aSaid = [oTake.speed !== 1 && `${String(Number(oTake.speed.toFixed(2))).replace('.', ',')}×`, oPiece.ahead && 'Al revés', oPiece.clip?.sound && !oTake.volume && 'Sin sonido'].filter(Boolean)
  if (aSaid.length && w > 44 && !slim) {
    oPen.font = '600 10px Archivo'
    oPen.textAlign = 'left'
    const sSaid = aSaid.join('  ')
    const fLeft = Math.max(x, 0) + 6
    oPen.fillStyle = 'rgb(20 20 20 / 0.72)'
    oPen.fillRect(fLeft - 3, y + h - 17, oPen.measureText(sSaid).width + 6, 14)
    oPen.fillStyle = '#fff'
    oPen.fillText(sSaid, fLeft, y + h - 9.5)
  }
  oPen.restore()
  // What is as dark as the ground is seen all the same
  round(oPen, { x: x + 0.5, y: y + 0.5, w: w - 1, h: h - 1 })
  oPen.strokeStyle = 'rgb(255 255 255 / 0.13)'
  oPen.lineWidth = 1
  oPen.stroke()
}
function paintBar(oPen: CanvasRenderingContext2D, oBar: Bar, sName: string, bOn: boolean, under?: () => void): void {
  const { x, y, w, h } = oBar
  if (x > iWide.value || x + w < 0) return
  oPen.save()
  round(oPen, oBar, 3)
  oPen.clip()
  oPen.fillStyle = bOn ? '#e9e9e9' : '#565656'
  oPen.fillRect(x, y, w, h)
  under?.()
  if (h >= 13) {
    oPen.font = '600 11px Archivo'
    oPen.textAlign = 'left'
    oPen.fillStyle = bOn ? '#1a1a1a' : '#f0f0f0'
    oPen.fillText(sName, Math.max(x, 0) + (bOn ? 16 : 7), y + h / 2 + 0.5)
  }
  oPen.restore()
}
function paintWave(oPen: CanvasRenderingContext2D, { thing: oTune, x, y, w, h, id: sId }: Bar & { thing: Tune }): void {
  const aWave = oThumbs.wave(oTune.clip)
  if (!aWave) return
  oPen.fillStyle = sId === oHand.value?.id ? 'rgb(0 0 0 / 0.16)' : 'rgb(255 255 255 / 0.2)'
  for (let fAt = Math.max(0, -x); fAt < w && x + fAt < iWide.value; fAt += 3) {
    const fLoud = (aWave[Math.floor((oTune.from + fAt / fScale.value) * PEAKS)] ?? 0) * Math.min(1.4, oTune.volume / 100)
    const fTall = Math.max(1, Math.min(1, fLoud) * (h - 2))
    oPen.fillRect(x + fAt, y + h - fTall, 2, fTall)
  }
}
/** The instants at which how the layer in hand is has been noted. */
function paintPoses(oPen: CanvasRenderingContext2D): void {
  const oLayer = findLayer(whole.value, oSession.selected.value)
  const oBar = oHand.value
  if (!oLayer?.poses?.length || !oBar || oBar.kind !== 'layer') return
  const { from: fFrom, to: fTo } = spanOf(whole.value, oLayer)
  const fY = oBar.y + oBar.h / 2
  for (const { at: fAt } of oLayer.poses) {
    if (fAt < -1e-3 || fFrom + fAt > fTo + 1e-3) continue
    const fX = xOf(fFrom + fAt)
    oPen.beginPath()
    oPen.moveTo(fX, fY - 6)
    oPen.lineTo(fX + 6, fY)
    oPen.lineTo(fX, fY + 6)
    oPen.lineTo(fX - 6, fY)
    oPen.closePath()
    oPen.fillStyle = Math.abs(fFrom + fAt - oDeck.time.value) < 0.5 / RATE ? '#ff4fa8' : '#fff'
    oPen.fill()
    oPen.strokeStyle = '#1a1a1a'
    oPen.lineWidth = 1.2
    oPen.stroke()
  }
}

// ---- Changing places ---------------------------------------------------------------------------

/** While a piece is carried, all of them are squares, so that the whole film is within reach. */
const SQUARE = 54
const oOrder = shallowRef<{ id: string; x: number; to: number; left: number } | null>(null)
function paintOrder(oPen: CanvasRenderingContext2D): void {
  const { id: sId, x: fX, to: iTo, left: fLeft } = oOrder.value!
  const aOthers = piecesOf(whole.value).filter((oPiece) => oPiece.id !== sId)
  const square = (oPiece: Piece, fAt: number, bUp: boolean): void => {
    const oSmall = oThumbs.at(oPiece, oPiece.take.from, 8)
    const fSide = bUp ? SQUARE + 6 : SQUARE
    const fTop = yStrip.value - (bUp ? 6 : 0)
    oPen.save()
    round(oPen, { x: fAt, y: fTop, w: fSide, h: fSide })
    oPen.clip()
    oPen.fillStyle = '#4a4a4a'
    oPen.fillRect(fAt, fTop, fSide, fSide)
    if (oSmall) {
      const fCut = Math.min(oSmall.width, oSmall.height)
      oPen.drawImage(oSmall, (oSmall.width - fCut) / 2, (oSmall.height - fCut) / 2, fCut, fCut, fAt, fTop, fSide, fSide)
    }
    oPen.restore()
    if (!bUp) return
    round(oPen, { x: fAt, y: fTop, w: fSide, h: fSide })
    oPen.strokeStyle = '#ff4fa8'
    oPen.lineWidth = 2.5
    oPen.stroke()
  }
  aOthers.forEach((oPiece, i) => square(oPiece, fLeft + (i + (i >= iTo ? 1 : 0)) * (SQUARE + 4), false))
  const oCarried = piecesOf(whole.value).find((oPiece) => oPiece.id === sId)
  if (oCarried) square(oCarried, fX - SQUARE / 2 - 3, true)
}
function startOrder(sId: string, fX: number): void {
  const iFrom = piecesOf(whole.value).findIndex((oPiece) => oPiece.id === sId)
  oOrder.value = { id: sId, x: fX, to: iFrom, left: fX - SQUARE / 2 - iFrom * (SQUARE + 4) }
  slide()
}
/** Near one side of the screen, the others go by. */
let iSliding = 0
function slide(): void {
  const { value: oNow } = oOrder
  if (!oNow) return
  const iAll = piecesOf(whole.value).length
  const fPush = oNow.x < 44 ? (44 - oNow.x) / 6 : oNow.x > iWide.value - 44 ? (iWide.value - 44 - oNow.x) / 6 : 0
  const fLeft = Math.max(iWide.value - 40 - iAll * (SQUARE + 4), Math.min(40, oNow.left + fPush))
  const fNext = fPush ? fLeft : oNow.left
  oOrder.value = { ...oNow, left: fNext, to: Math.max(0, Math.min(iAll - 1, Math.floor((oNow.x - fNext) / (SQUARE + 4)))) }
  iSliding = requestAnimationFrame(slide)
}

// ---- Fingers -----------------------------------------------------------------------------------

type Act =
  | { kind: 'rest' }
  | { kind: 'slide'; time: number; x: number }
  | { kind: 'pinch'; far: number; scale: number }
  | { kind: 'pull'; what: 'layer' | 'tune'; id: string; edge: 'start' | 'end'; x: number; span: Span; middle: number; was: typeof whole.value; piece: boolean }
  | { kind: 'carry'; what: 'layer' | 'tune'; id: string; x: number; span: Span; was: typeof whole.value }
  | { kind: 'order' }
const mFingers = new Map<number, { x: number; y: number }>()
let oAct: Act = { kind: 'rest' }
let oDown = { x: 0, y: 0, time: 0, moved: false }
let iLong = 0
let iGliding = 0
let aTrail: { x: number; time: number }[] = []

const spotOf = (oEvent: PointerEvent): { x: number; y: number } => {
  const oEdge = oRoot.value!.getBoundingClientRect()
  return { x: oEvent.clientX - oEdge.left, y: oEvent.clientY - oEdge.top }
}
const isOn = ({ x, y, w, h }: Bar, oSpot: { x: number; y: number }, fRoom = 0): boolean => oSpot.x >= x - fRoom && oSpot.x <= x + w + fRoom && oSpot.y >= y - fRoom / 2 && oSpot.y <= y + h + fRoom / 2
function hitAt(oSpot: { x: number; y: number }): { what: 'layer' | 'tune'; id: string } | null {
  const oTune = aTuneBars.value.find((oBar) => isOn(oBar, oSpot, 4))
  if (oTune) return { what: 'tune', id: oTune.id }
  const oBar = aBars.value.find((oOne) => isOn(oOne, oSpot, 2)) ?? aPieceBars.value.find((oOne) => isOn(oOne, oSpot))
  return oBar ? { what: 'layer', id: oBar.id } : null
}
function down(oEvent: PointerEvent): void {
  if (oEvent.button) return
  const oSpot = spotOf(oEvent)
  cancelAnimationFrame(iGliding)
  clearTimeout(iLong)
  oRoot.value!.setPointerCapture(oEvent.pointerId)
  mFingers.set(oEvent.pointerId, oSpot)
  oDeck.stop()
  if (mFingers.size === 2 && oAct.kind !== 'order') {
    const [oOne, oOther] = [...mFingers.values()]
    oAct = { kind: 'pinch', far: Math.max(20, Math.abs(oOne.x - oOther.x)), scale: fScale.value }
    oDown.moved = true
    return
  }
  if (mFingers.size > 1) return
  oDown = { ...oSpot, time: oEvent.timeStamp, moved: false }
  aTrail = [{ x: oSpot.x, time: oEvent.timeStamp }]
  const { edge: sEdge } = (oEvent.target as HTMLElement).dataset
  if (sEdge && oHand.value) {
    const { id: sId, kind: sWhat } = oHand.value
    const oLayer = findLayer(whole.value, sId)
    oSession.hold(true)
    oAct = { kind: 'pull', what: sWhat, id: sId, edge: sEdge as 'start' | 'end', x: oSpot.x, span: spanFor(sWhat, sId), middle: fMiddle.value, was: whole.value, piece: isPiece(oLayer) }
    fHeld.value = fMiddle.value
    return
  }
  oAct = { kind: 'slide', time: oDeck.time.value, x: oSpot.x }
  const oHit = slim ? null : hitAt(oSpot)
  if (!oHit) return
  iLong = window.setTimeout(() => {
    if (oDown.moved || oAct.kind !== 'slide') return
    oSession.hold(true)
    oDown.moved = true
    take(oHit, false)
    if (oHit.what === 'layer' && isPiece(findLayer(whole.value, oHit.id))) {
      if (piecesOf(whole.value).length < 2) return
      oAct = { kind: 'order' }
      startOrder(oHit.id, oSpot.x)
    } else {
      oAct = { kind: 'carry', what: oHit.what, id: oHit.id, x: oSpot.x, span: spanFor(oHit.what, oHit.id), was: whole.value }
      fHeld.value = fMiddle.value
    }
  }, 320)
}
function spanFor(sWhat: 'layer' | 'tune', sId: string): Span {
  const oTune = sWhat === 'tune' && whole.value.film?.tunes.find((oOne) => oOne.id === sId)
  const oLayer = findLayer(whole.value, sId)
  return oTune ? spanOfTune(oTune) : oLayer ? { ...spanOf(whole.value, oLayer) } : { from: 0, to: 0 }
}
/** Close to the cut of a piece, or to the line in the middle, it stays there. */
function snap(fTime: number, sOwn: string): number {
  const aMarks = [0, oDeck.time.value, ...aSlots.value.filter(({ piece: oPiece }) => oPiece.id !== sOwn).flatMap(({ from: fFrom, to: fTo }) => [fFrom, fTo])]
  const fNear = aMarks.reduce((fBest, fMark) => (Math.abs(fMark - fTime) < Math.abs(fBest - fTime) ? fMark : fBest), Infinity)
  return Math.abs(fNear - fTime) * fScale.value < 7 ? fNear : fTime
}
function pull(oDoing: Act & { kind: 'pull' }, fBy: number): void {
  const { what: sWhat, id: sId, edge: sEdge, span: oWas, was: oDoc, middle: fMid, piece: bPiece } = oDoing
  const fMoved = fBy / fScale.value
  const fEdge = sEdge === 'start' ? oWas.from + fMoved : oWas.to + fMoved
  const fLong = oWas.to - oWas.from
  const fWanted = bPiece ? fLong + (sEdge === 'start' ? -fMoved : fMoved) : sEdge === 'start' ? oWas.to - snap(fEdge, sId) : snap(fEdge, sId) - oWas.from
  const oNew = sWhat === 'tune' ? trimTune(oDoc, sId, sEdge, fWanted) : trim(oDoc, sId, sEdge, fWanted)
  oSession.editWhole(oNew, 'Recortar', `pull ${sId} ${oDown.time}`)
  const oNow = spanFor(sWhat, sId)
  // What is pulled from its beginning stays put at its end, although everything after it comes closer
  if (bPiece && sEdge === 'start') fHeld.value = fMid - (fLong - (oNow.to - oNow.from))
  if (sWhat === 'layer') {
    oDeck.time.value = sEdge === 'start' ? oNow.from : Math.max(oNow.from, oNow.to - 1 / RATE)
    oSession.look(oDeck.time.value)
    void oDeck.refresh()
  }
}
function carry(oDoing: Act & { kind: 'carry' }, fBy: number): void {
  const { what: sWhat, id: sId, span: oWas, was: oDoc } = oDoing
  const fRaw = oWas.from + fBy / fScale.value
  const fEnd = oWas.to - oWas.from
  const fStart = snap(fRaw, sId)
  const fFrom = onGrid(Math.max(0, fStart !== fRaw ? fStart : snap(fRaw + fEnd, sId) - fEnd))
  oSession.editWhole(sWhat === 'tune' ? setTune(oDoc, sId, { at: Math.min(fFrom, Math.max(0, filmSeconds(oDoc) - 0.1)) }) : moveOver(oDoc, sId, fFrom), 'Mover en el tiempo', `carry ${sId} ${oDown.time}`)
}
function move(oEvent: PointerEvent): void {
  if (!mFingers.has(oEvent.pointerId)) return
  const oSpot = spotOf(oEvent)
  mFingers.set(oEvent.pointerId, oSpot)
  if (!oDown.moved && Math.hypot(oSpot.x - oDown.x, oSpot.y - oDown.y) < 6) return
  if (!oDown.moved) clearTimeout(iLong)
  oDown.moved = true
  if (oAct.kind === 'pinch' && mFingers.size === 2) {
    const [oOne, oOther] = [...mFingers.values()]
    zoom(oAct.scale * (Math.max(20, Math.abs(oOne.x - oOther.x)) / oAct.far))
  } else if (oAct.kind === 'slide') {
    aTrail = [...aTrail.filter(({ time: fTime }) => oEvent.timeStamp - fTime < 90), { x: oSpot.x, time: oEvent.timeStamp }]
    oDeck.seek(oAct.time - (oSpot.x - oAct.x) / fScale.value)
  } else if (oAct.kind === 'pull') pull(oAct, oSpot.x - oAct.x)
  else if (oAct.kind === 'carry') carry(oAct, oSpot.x - oAct.x)
  else if (oAct.kind === 'order' && oOrder.value) oOrder.value = { ...oOrder.value, x: oSpot.x }
}
function up(oEvent: PointerEvent): void {
  if (!mFingers.delete(oEvent.pointerId)) return
  clearTimeout(iLong)
  const bCancelled = oEvent.type === 'pointercancel'
  if (mFingers.size) {
    // The finger that stays goes on moving the film from where it is
    if (oAct.kind === 'pinch') oAct = { kind: 'slide', time: oDeck.time.value, x: [...mFingers.values()][0].x }
    return
  }
  const oDone = oAct
  oAct = { kind: 'rest' }
  oSession.hold(false)
  if (oDone.kind === 'order' && oOrder.value) {
    const { id: sId, to: iTo } = oOrder.value
    oOrder.value = null
    cancelAnimationFrame(iSliding)
    if (!bCancelled) oSession.editWhole(movePiece(whole.value, sId, iTo), 'Cambiar de sitio')
    oDeck.seek(spanFor('layer', sId).from)
  } else if (oDone.kind === 'pull' || oDone.kind === 'carry') {
    oSession.settle()
    settle()
  } else if (oDone.kind === 'slide') {
    if (!oDown.moved && !bCancelled) tap(oDown)
    else glide(oEvent.timeStamp)
  }
  paintSoon()
}
/** What was held still goes back to following the line. */
function settle(): void {
  const fFrom = fHeld.value
  if (fFrom === null) return
  const fTo = oDeck.time.value
  const fStart = performance.now()
  const step = (fNow: number): void => {
    const fShare = calm() ? 1 : Math.min(1, Math.max(0, fNow - fStart) / 200)
    fHeld.value = fShare < 1 ? fFrom + (fTo - fFrom) * (1 - (1 - fShare) ** 3) : null
    if (fShare < 1) iGliding = requestAnimationFrame(step)
  }
  iGliding = requestAnimationFrame(step)
}
/** It goes on for a little as it was going. */
function glide(fNow: number): void {
  const [oFirst, oLast] = [aTrail[0], aTrail.at(-1)!]
  const fPace = oLast.time > oFirst.time && fNow - oLast.time < 60 ? (oLast.x - oFirst.x) / (oLast.time - oFirst.time) : 0
  if (Math.abs(fPace) < 0.25 || calm()) return
  let fSpeed = fPace
  let fLast = performance.now()
  const step = (fThen: number): void => {
    const fGone = Math.min(40, Math.max(0, fThen - fLast))
    fLast = fThen
    oDeck.seek(oDeck.time.value - (fSpeed * fGone) / fScale.value)
    fSpeed *= Math.exp(-fGone / 260)
    if (Math.abs(fSpeed) > 0.03 && oDeck.time.value > 0 && oDeck.time.value < lastInstant(whole.value)) iGliding = requestAnimationFrame(step)
  }
  iGliding = requestAnimationFrame(step)
}
function tap(oSpot: { x: number; y: number }): void {
  const oHit = slim ? null : hitAt(oSpot)
  if (oHit) return take(oHit, true)
  // Anywhere else, the line goes to where it was touched
  travel(oDeck.time.value + (oSpot.x - iWide.value / 2) / fScale.value)
}
/** What is touched is taken in hand and, if it is not under the line, the line goes to it. */
function take({ what: sWhat, id: sId }: { what: 'layer' | 'tune'; id: string }, bGo: boolean): void {
  const oSpan = spanFor(sWhat, sId)
  const bUnder = oDeck.time.value >= oSpan.from - 1e-3 && oDeck.time.value < oSpan.to - 1e-3
  oDesk.film.tune = sWhat === 'tune' ? sId : ''
  if (bGo && !bUnder) oDeck.seek(oDeck.time.value < oSpan.from ? oSpan.from : oSpan.to - 1 / RATE)
  if (sWhat === 'layer') {
    if (!bUnder && !bGo) oDeck.seek(oSpan.from)
    oSession.selected.value = sId
  }
  paintSoon()
}
function travel(fTo: number): void {
  const fFrom = oDeck.time.value
  const fEnd = Math.max(0, Math.min(lastInstant(whole.value), fTo))
  if (calm()) return oDeck.seek(fEnd)
  const fStart = performance.now()
  const step = (fNow: number): void => {
    const fShare = Math.min(1, Math.max(0, fNow - fStart) / 220)
    oDeck.seek(fFrom + (fEnd - fFrom) * (1 - (1 - fShare) ** 3))
    if (fShare < 1) iGliding = requestAnimationFrame(step)
  }
  iGliding = requestAnimationFrame(step)
}
function zoom(fTo: number): void {
  // At the least, the whole film fits; at the most, each frame can be told apart
  const fLeast = Math.max(1.5, Math.min(56, (iWide.value * 0.8) / Math.max(1, filmSeconds(whole.value))))
  fScale.value = Math.max(fLeast, Math.min(420, fTo))
}
function wheel(oEvent: WheelEvent): void {
  if (oEvent.ctrlKey || oEvent.metaKey) return zoom(fScale.value * Math.exp(-oEvent.deltaY * 0.01))
  oDeck.seek(oDeck.time.value + (oEvent.deltaX || oEvent.deltaY) / fScale.value)
}
function key(oEvent: KeyboardEvent): void {
  const fBy = { ArrowLeft: -1, ArrowRight: 1 }[oEvent.key]
  if (!fBy) return
  oEvent.preventDefault()
  oEvent.stopPropagation()
  oDeck.seek(oDeck.time.value + (fBy / RATE) * (oEvent.shiftKey ? 10 : 1))
}
function openJoin(sId: string): void {
  const oSlot = aSlots.value.find(({ piece: oPiece }) => oPiece.id === sId)
  if (!oSlot) return
  Object.assign(oDesk.film, { view: 'join', join: sId, tune: '' })
  Object.assign(oDesk, { tool: 'film', open: true })
  oDeck.seek(oSlot.from + oSlot.shared / 2)
}

// ---- Life --------------------------------------------------------------------------------------

let oWatcher: ResizeObserver | undefined
onMounted(() => {
  oWatcher = new ResizeObserver(([{ contentRect: oRoom }]) => {
    iWide.value = Math.max(1, oRoom.width)
    paintSoon()
  })
  oWatcher.observe(oRoot.value!)
  if (!slim) once('timeline', `Mantén pulsada una pieza para cambiarla de sitio, y ${oDesk.wide ? 'usa la rueda con Ctrl' : 'junta o separa dos dedos'} para ver más o menos tiempo`)
  void document.fonts.load('600 11px Archivo').then(paintSoon)
})
onBeforeUnmount(() => {
  oWatcher?.disconnect()
  cancelAnimationFrame(iFrame)
  cancelAnimationFrame(iGliding)
  cancelAnimationFrame(iSliding)
  clearTimeout(iLong)
  oThumbs.close()
})
watch([aPieceBars, aBars, aTuneBars, oHand, oOrder, () => slim, () => oDeck.time.value], paintSoon)
const sNow = computed(() => `Segundo ${oDeck.time.value.toFixed(1).replace('.', ',')} de ${filmSeconds(whole.value).toFixed(1).replace('.', ',')}`)
const sayLong = ({ from: fFrom, to: fTo }: Span): string => `${(fTo - fFrom).toFixed(1).replace('.', ',')} segundos`
</script>

<template>
  <div ref="root" class="time" :style="{ height: `${iHigh}px` }" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @wheel.prevent="wheel" @contextmenu.prevent>
    <canvas ref="sheet" aria-hidden="true" />
    <template v-if="oHand">
      <span class="hand" aria-hidden="true" :style="{ transform: `translate(${oHand.x}px, ${oHand.y}px)`, width: `${oHand.w}px`, height: `${oHand.h}px` }" />
      <span class="edge" aria-hidden="true" data-edge="start" :style="{ transform: `translate(${oHand.x - 15}px, ${oHand.y - 3}px)`, height: `${oHand.h + 6}px` }" />
      <span class="edge end" aria-hidden="true" data-edge="end" :style="{ transform: `translate(${oHand.x + oHand.w - 15}px, ${oHand.y - 3}px)`, height: `${oHand.h + 6}px` }" />
    </template>
    <button v-for="oJoin in aJoins" :key="oJoin.id" type="button" class="join" :class="{ has: oJoin.has, on: oDesk.film.view === 'join' && oDesk.film.join === oJoin.id }" aria-label="Cambio entre las dos piezas" :style="{ transform: `translate(${oJoin.x - 22}px, ${yStrip + iStrip}px)` }" @pointerdown.stop @click.stop="openJoin(oJoin.id)"><span><Icon :name="oJoin.has ? 'change' : 'plus'" :size="15" :weight="2.2" /></span></button>
    <span v-if="!oOrder" class="needle" aria-hidden="true" />
    <input type="range" class="only-read" aria-label="Momento del vídeo" min="0" :max="filmSeconds(whole)" step="0.1" :value="oDeck.time.value" :aria-valuetext="sNow" @keydown="key" @input="oDeck.seek(Number(($event.target as HTMLInputElement).value))" />
    <ul v-if="!slim" class="only-read" aria-label="Lo que hay en el vídeo">
      <li v-for="oSlot in aSlots" :key="oSlot.piece.id"><button type="button" :aria-pressed="!oDesk.film.tune && oSession.selected.value === oSlot.piece.id" @click="take({ what: 'layer', id: oSlot.piece.id }, true)">{{ oSlot.piece.name }}, {{ sayLong(oSlot) }}</button></li>
      <li v-for="oLayer in aOver" :key="oLayer.id"><button type="button" :aria-pressed="!oDesk.film.tune && oSession.selected.value === oLayer.id" @click="take({ what: 'layer', id: oLayer.id }, true)">{{ oLayer.name }}, encima, {{ sayLong(spanOf(whole, oLayer)) }}</button></li>
      <li v-for="oTune in whole.film?.tunes" :key="oTune.id"><button type="button" :aria-pressed="oDesk.film.tune === oTune.id" @click="take({ what: 'tune', id: oTune.id }, true)">{{ oTune.name }}, sonido, {{ sayLong(spanOfTune(oTune)) }}</button></li>
    </ul>
  </div>
</template>

<style scoped>
.time { position: relative; flex: none; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; cursor: grab; }
.time:active { cursor: grabbing; }
.time:has(> input:focus-visible) { outline: 2px solid var(--focus); outline-offset: -2px; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.needle { position: absolute; left: 50%; top: 0; bottom: 0; width: 2px; margin-left: -1px; border-radius: 1px; background: #fff; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.45); pointer-events: none; }
.hand { position: absolute; left: 0; top: 0; border-radius: 4px; box-shadow: 0 0 0 2px var(--accent); pointer-events: none; }
.edge { position: absolute; left: 0; top: 0; width: 30px; cursor: ew-resize; }
.edge::before { content: ''; position: absolute; top: 3px; bottom: 3px; left: 13px; width: 11px; border-radius: 4px 0 0 4px; background: var(--accent); }
.edge.end::before { left: 6px; border-radius: 0 4px 4px 0; }
.edge::after { content: ''; position: absolute; top: 50%; left: 17.5px; width: 2px; height: 12px; margin-top: -6px; max-height: 60%; border-radius: 1px; background: #1a1a1a; }
.edge.end::after { left: 10.5px; }
.join { position: absolute; left: 0; top: 0; display: grid; place-items: center; width: 44px; height: 30px; }
.join span { display: grid; place-items: center; width: 24px; height: 20px; border-radius: var(--r-control); background: #4a4a4a; color: #ededed; }
.join.has span { background: #e9e9e9; color: #1a1a1a; }
.join.on span { background: var(--accent); color: var(--accent-ink); }
</style>
