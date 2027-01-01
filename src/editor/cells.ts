/* The fingers on a collage: a border is dragged, a photo is moved inside its cell or, held for a moment, to another one. */

import { computed, reactive, watch, type ComputedRef, type Ref, type ShallowRef } from 'vue'
import { coverOf, hold, photoAt, settled, shapeOf, shapesIn, swapCells, regrid, wholeOf } from '../collage/collage'
import { bordersOf, boxOf, isInside, joinCells, joined, pathOf, slide, type Border, type Cell } from '../collage/grid'
import { aspectOf, changeLayer, movingIn, type Doc, type PhotoLayer, type Place } from '../project/model'
import type { Session } from '../project/session'
import { clock } from '../ui/clock'
import { say } from '../ui/notice'
import { canMove, isSharing, type Desk } from './desk'
import type { Preview } from './preview'
import { pinchPlace, toDoc, toStage, type Camera, type Spot } from './view'

export type CellAct =
  | { kind: 'border'; cells: Cell[]; border: Border; at: Spot; goals: number[] }
  | { kind: 'cell'; cell: string; layer?: PhotoLayer; at: Spot; timer: number; lifted: boolean }
  | { kind: 'pinchCell'; layer: PhotoLayer; at: [Spot, Spot] }
const REACH = 17
const LIFT_AFTER = 340

export interface Cells {
  /** The outline of the cell in hand, in points of the stage, and the ones that it is going to change places with. */
  outline: ComputedRef<string>
  target: ComputedRef<string>
  /** Where the page begins on the stage, which is what the outlines are measured from. */
  corner: ComputedRef<string>
  handles: ComputedRef<{ x: number; y: number; turn: number }[]>
  /** The cells without a photo. */
  empty: ComputedRef<{ id: string; x: number; y: number }[]>
  /** The ones with a video, and how long it is. */
  clips: ComputedRef<{ id: string; x: number; y: number; long: string }[]>
  box: ComputedRef<{ left: number; top: number; right: number; bottom: number } | null>
  ghost: { seen: boolean; x: number; y: number; thumb: string; over: string }
  start: (oSpot: Spot) => CellAct | null
  pinch: (oMiddle: Spot, aAt: [Spot, Spot]) => CellAct | null
  move: (oAct: CellAct, oSpot: Spot, aFingers: Spot[]) => void
  end: (oAct: CellAct, bCancelled: boolean) => void
  tap: (oSpot: Spot) => boolean
  isSeen: (oLayer: PhotoLayer, oSpot: Spot) => boolean
}

export function useCells(oSession: Session, oDesk: Desk, oPreview: ShallowRef<Preview | null>, oCamera: Ref<Camera>): Cells {
  const doc = (): Doc => oSession.doc.value
  /** From the stage to the page, in heights of it. */
  const real = (oSpot: Spot): Spot => {
    const { x, y } = toDoc(oCamera.value, doc(), oSpot)
    return { x: x * aspectOf(doc()), y }
  }
  const sHeld = computed(() => {
    if (!doc().grid || !oDesk.open || oDesk.crop || oDesk.cut || oDesk.apart) return ''
    if (oDesk.tool === 'grid') return oDesk.cell
    const oLayer = oSession.layer.value
    return ['adjust', 'filters', 'erase', 'layers'].includes(oDesk.tool) && oLayer?.kind === 'photo' ? (oLayer.cell ?? '') : ''
  })
  const path = (sCell: string): string => {
    const oShape = shapesIn(doc()).get(sCell)
    return oShape ? pathOf(oShape, doc().h * oCamera.value.zoom) : ''
  }
  const oGhost = reactive({ seen: false, x: 0, y: 0, thumb: '', over: '' })
  const outline = computed(() => path(sHeld.value))
  const target = computed(() => (oGhost.seen && oGhost.over ? path(oGhost.over) : ''))
  const corner = computed(() => `translate(${oCamera.value.x} ${oCamera.value.y})`)

  const borders = (): Border[] => (doc().grid ? bordersOf(doc().grid!.cells) : [])
  const handles = computed(() => {
    const { grid: oGrid } = doc()
    if (!oGrid || !isSharing(oDesk) || oGhost.seen) return []
    const iHeld = oGrid.cells.findIndex(({ id: sId }) => sId === oDesk.cell)
    return borders()
      .filter(({ corners: aCorners }) => iHeld < 0 || aCorners.some(([iCell]) => iCell === iHeld))
      .map(({ a: oA, b: oB }) => {
        const [oFrom, oTo] = [toStage(oCamera.value, doc(), oA), toStage(oCamera.value, doc(), oB)]
        return { x: (oFrom.x + oTo.x) / 2, y: (oFrom.y + oTo.y) / 2, turn: Math.atan2(oTo.y - oFrom.y, oTo.x - oFrom.x) - Math.PI / 2 }
      })
  })
  const empty = computed(() => {
    const oNow = doc()
    const fAspect = aspectOf(oNow)
    return [...shapesIn(oNow)].flatMap(([sId, { points: aPoints }]) => {
      if (photoAt(oNow, sId)) return []
      const { x, y, w, h } = boxOf(aPoints)
      return [{ id: sId, ...toStage(oCamera.value, oNow, { x: (x + w / 2) / fAspect, y: y + h / 2 }) }]
    })
  })
  const clips = computed(() => {
    const oNow = doc()
    if (!isSharing(oDesk) || oGhost.seen) return []
    const fAspect = aspectOf(oNow)
    return movingIn(oNow).flatMap((oLayer) => {
      const oShape = shapeOf(oNow, oLayer)
      if (!oShape) return []
      const { x, y, w, h } = boxOf(oShape.points)
      return [{ id: oLayer.id, long: clock(oLayer.clip.seconds), ...toStage(oCamera.value, oNow, { x: (x + w) / fAspect, y: y + h }) }]
    })
  })
  const box = computed(() => {
    const oShape = isSharing(oDesk) ? shapesIn(doc()).get(oDesk.cell) : undefined
    if (!oShape) return null
    const { x, y, w, h } = boxOf(oShape.points)
    const fAspect = aspectOf(doc())
    const [oA, oB] = [toStage(oCamera.value, doc(), { x: x / fAspect, y }), toStage(oCamera.value, doc(), { x: (x + w) / fAspect, y: y + h })]
    return { left: oA.x, top: oA.y, right: oB.x, bottom: oB.y }
  })

  const cellAt = (oSpot: Spot): string => {
    const oAt = real(oSpot)
    // What is under the finger may be the gap between two: then it is of neither
    return [...shapesIn(doc())].find(([, { points: aPoints }]) => isInside(aPoints, oAt))?.[0] ?? ''
  }
  function borderAt(oSpot: Spot): Border | undefined {
    const far = ({ a: oA, b: oB }: Border): number => {
      const [oFrom, oTo] = [toStage(oCamera.value, doc(), oA), toStage(oCamera.value, doc(), oB)]
      const fX = oTo.x - oFrom.x
      const fY = oTo.y - oFrom.y
      const fAlong = Math.max(0, Math.min(1, ((oSpot.x - oFrom.x) * fX + (oSpot.y - oFrom.y) * fY) / (fX * fX + fY * fY)))
      return Math.hypot(oSpot.x - oFrom.x - fX * fAlong, oSpot.y - oFrom.y - fY * fAlong)
    }
    return borders()
      .map((oBorder) => ({ oBorder, far: far(oBorder) }))
      .filter((oOne) => oOne.far < REACH)
      .sort((oOne, oOther) => oOne.far - oOther.far)[0]?.oBorder
  }
  /** Where a photo is, kept so that it covers its cell. */
  function put(oLayer: PhotoLayer, oPlace: Place, sLabel: string): void {
    const oShape = shapeOf(doc(), oLayer)
    if (!oShape) return
    const oBox = boxOf(oShape.points)
    const fAspect = aspectOf(doc())
    const fCover = coverOf(oBox, oLayer.ratio, oPlace.turn) / fAspect
    // When it almost covers, it covers
    const oNear = Math.abs(oPlace.w / fCover - 1) < 0.035 ? { ...oPlace, w: fCover } : oPlace
    oSession.edit(changeLayer(doc(), oLayer.id, { place: hold(oNear, oLayer.ratio, oBox, fAspect) }), sLabel, `place ${oLayer.id}`)
  }

  function start(oSpot: Spot): CellAct | null {
    const { grid: oGrid } = doc()
    if (!oGrid) return null
    const bSharing = isSharing(oDesk)
    const oBorder = bSharing && borderAt(oSpot)
    if (oBorder) {
      const at = (oOne: Border): number[] => (oOne.axis === oBorder.axis ? (oOne.axis === 'x' ? [oOne.a.x, oOne.b.x] : [oOne.a.y, oOne.b.y]) : [])
      const bStraight = oBorder.axis === 'x' ? oBorder.a.x === oBorder.b.x : oBorder.a.y === oBorder.b.y
      return { kind: 'border', cells: oGrid.cells, border: oBorder, at: oSpot, goals: bStraight ? [1 / 2, 1 / 3, 2 / 3, 1 / 4, 3 / 4, ...borders().filter((oOne) => oOne.a !== oBorder.a).flatMap(at)] : [] }
    }
    const sCell = cellAt(oSpot)
    const oLayer = sCell ? photoAt(doc(), sCell) : undefined
    const bFree = !!oLayer && !oLayer.locked && !oLayer.hidden
    // With the layers in hand, only the photo that is chosen moves
    if (!sCell || (!bSharing && !(bFree && canMove(oDesk, oLayer) && oSession.selected.value === oLayer.id))) return null
    const oAct: CellAct & { kind: 'cell' } = { kind: 'cell', cell: sCell, layer: bFree ? oLayer : undefined, at: oSpot, timer: 0, lifted: false }
    if (bSharing && oLayer && oGrid.cells.length > 1) oAct.timer = window.setTimeout(() => void lift(oAct), LIFT_AFTER)
    return oAct
  }
  async function lift(oAct: CellAct & { kind: 'cell' }): Promise<void> {
    oAct.lifted = true
    navigator.vibrate?.(12)
    const sThumb = (await oPreview.value?.thumbOf(photoAt(doc(), oAct.cell)!)) ?? ''
    if (oAct.lifted) Object.assign(oGhost, { seen: true, x: oAct.at.x, y: oAct.at.y, thumb: sThumb, over: '' })
  }
  function pinch(oMiddle: Spot, aAt: [Spot, Spot]): CellAct | null {
    const sCell = doc().grid ? cellAt(oMiddle) : ''
    const oLayer = sCell ? photoAt(doc(), sCell) : undefined
    if (!oLayer || oLayer.locked || oLayer.hidden) return null
    return isSharing(oDesk) || (canMove(oDesk, oLayer) && oSession.selected.value === oLayer.id) ? { kind: 'pinchCell', layer: oLayer, at: aAt } : null
  }
  function move(oAct: CellAct, oSpot: Spot, aFingers: Spot[]): void {
    const oNow = doc()
    const { zoom: fZoom } = oCamera.value
    if (oAct.kind === 'border') {
      const bAcross = oAct.border.axis === 'x'
      const fLong = (bAcross ? oNow.w : oNow.h) * fZoom
      const fBy = (bAcross ? oSpot.x - oAct.at.x : oSpot.y - oAct.at.y) / fLong
      const fFrom = bAcross ? oAct.border.a.x : oAct.border.a.y
      const fGoal = oAct.goals.find((fOne) => Math.abs(fOne - fFrom - fBy) * fLong < 6)
      const aCells = slide(oAct.cells, oAct.border, fGoal === undefined ? fBy : fGoal - fFrom)
      oSession.edit(regrid(oNow, { ...oNow.grid!, cells: aCells }), 'Mover el borde', 'border')
    } else if (oAct.kind === 'pinchCell') {
      if (aFingers.length !== 2) return
      // In a cell, two fingers only enlarge: turning it a little by accident is easier than wanting to
      put(oAct.layer, { ...pinchPlace({ ...oAct.layer.place, turn: 0 }, oNow, fZoom, oAct.at, aFingers.length === 2 ? level(oAct.at, aFingers as [Spot, Spot]) : oAct.at), turn: oAct.layer.place.turn }, 'Encuadrar')
    } else if (oAct.lifted) {
      const sOver = cellAt(oSpot)
      Object.assign(oGhost, { x: oSpot.x, y: oSpot.y, over: sOver === oAct.cell ? '' : sOver })
    } else {
      clearTimeout(oAct.timer)
      if (!oAct.layer) return
      const { place: oWas } = oAct.layer
      if (oDesk.tool === 'grid') oDesk.cell = oAct.cell
      put(oAct.layer, { ...oWas, x: oWas.x + (oSpot.x - oAct.at.x) / (oNow.w * fZoom), y: oWas.y + (oSpot.y - oAct.at.y) / (oNow.h * fZoom) }, 'Encuadrar')
    }
  }
  /** The same two fingers, as far apart as they are, but without the turn that they have made. */
  function level([oA, oB]: [Spot, Spot], [oC, oD]: [Spot, Spot]): [Spot, Spot] {
    const fLong = Math.hypot(oD.x - oC.x, oD.y - oC.y)
    const fTurn = Math.atan2(oB.y - oA.y, oB.x - oA.x)
    const oMiddle = { x: (oC.x + oD.x) / 2, y: (oC.y + oD.y) / 2 }
    const [fX, fY] = [(Math.cos(fTurn) * fLong) / 2, (Math.sin(fTurn) * fLong) / 2]
    return [{ x: oMiddle.x - fX, y: oMiddle.y - fY }, { x: oMiddle.x + fX, y: oMiddle.y + fY }]
  }
  function end(oAct: CellAct, bCancelled: boolean): void {
    if (oAct.kind !== 'cell') return
    clearTimeout(oAct.timer)
    if (oAct.lifted && oGhost.over && !bCancelled) {
      oSession.edit(swapCells(doc(), oAct.cell, oGhost.over), 'Intercambiar dos fotos')
      oDesk.cell = oGhost.over
    }
    oAct.lifted = false
    Object.assign(oGhost, { seen: false, over: '', thumb: '' })
  }
  function tap(oSpot: Spot): boolean {
    const { grid: oGrid } = doc()
    if (!oGrid || !isSharing(oDesk)) return false
    const sCell = cellAt(oSpot)
    if (oDesk.joining && sCell && oDesk.cell && sCell !== oDesk.cell) {
      oDesk.joining = false
      const [oOne, oOther] = [oDesk.cell, sCell].map((sId) => oGrid.cells.find((oCell) => oCell.id === sId)!)
      if (!joined(oOne, oOther)) {
        say('Esos dos huecos no encajan en uno solo. Tienen que compartir un lado entero')
        return true
      }
      const sGone = photoAt(doc(), sCell)?.id
      // If only the other one has a photo, it is the one that stays
      const bMoves = !photoAt(doc(), oDesk.cell) && !!sGone
      const oFrom = bMoves ? swapCells(doc(), oDesk.cell, sCell) : doc()
      const oBare = { ...oFrom, layers: oFrom.layers.filter((oLayer) => bMoves || oLayer.id !== sGone) }
      oSession.edit(regrid(oBare, { ...oGrid, cells: joinCells(oGrid.cells, oDesk.cell, sCell) }), 'Unir dos huecos')
      return true
    }
    oDesk.joining = false
    oDesk.cell = sCell === oDesk.cell ? '' : sCell
    const oLayer = oDesk.cell ? photoAt(doc(), oDesk.cell) : undefined
    if (oLayer) oSession.selected.value = oLayer.id
    return true
  }
  // What is chosen in the list, or comes back when undoing, is also what is in hand here
  watch([oSession.doc, () => oDesk.tool], () => {
    const { grid: oGrid } = doc()
    if (!oGrid) return
    if (oDesk.cell && !oGrid.cells.some(({ id: sId }) => sId === oDesk.cell)) oDesk.cell = ''
    if (oDesk.tool !== 'grid') oDesk.joining = false
  })
  return {
    outline, target, corner, handles, empty, clips, box, ghost: oGhost, start, pinch, move, end, tap,
    isSeen: (oLayer, oSpot) => {
      const oShape = shapeOf(doc(), oLayer)
      return !oShape || isInside(oShape.points, real(oSpot))
    },
  }
}
/** What can be done to the photo of a cell with one touch. */
export function turnIn(oDoc: Doc, oLayer: PhotoLayer, sWhat: 'turn' | 'mirror' | 'size'): Place {
  const oBox = boxOf(shapeOf(oDoc, oLayer)!.points)
  const fAspect = aspectOf(oDoc)
  const { place: oPlace, ratio: fRatio } = oLayer
  if (sWhat === 'mirror') return { ...oPlace, flipX: !oPlace.flipX }
  if (sWhat === 'turn') return settled({ ...oPlace, turn: Math.atan2(Math.sin(oPlace.turn + Math.PI / 2), Math.cos(oPlace.turn + Math.PI / 2)) }, fRatio, oBox, fAspect)
  return settled(oPlace, fRatio, oBox, fAspect, isCovering(oDoc, oLayer))
}
export function isCovering(oDoc: Doc, oLayer: PhotoLayer): boolean {
  const oShape = shapeOf(oDoc, oLayer)
  if (!oShape) return true
  const oBox = boxOf(oShape.points)
  const fCover = coverOf(oBox, oLayer.ratio, oLayer.place.turn)
  return oLayer.place.w * aspectOf(oDoc) > (fCover + wholeOf(oBox, oLayer.ratio, oLayer.place.turn)) / 2 || fCover / wholeOf(oBox, oLayer.ratio, oLayer.place.turn) < 1.01
}
