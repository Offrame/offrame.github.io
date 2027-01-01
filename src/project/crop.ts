/* Cropping takes nothing away: it changes the window through which the layers are seen, and the layers stay whole
   behind it. That is why a crop can always be opened again. */

import type { Box, Spot } from '../engine/recipe'
import { aspectOf, cornersOf, masksPage, type Doc, type Layer, type Mask, type PhotoLayer } from './model'

export interface Crop {
  /** The point of the document that is in the middle of the frame, in pixels. */
  at: Spot
  w: number
  h: number
  /** Quarters of a turn and, on top, what straightens it, in degrees. */
  quarters: number
  straight: number
  flip: boolean
  /** How much the photo underneath leans, for straightening what was taken from below. */
  leanX: number
  leanY: number
  /** Width divided by height, when it is fixed. */
  ratio: number | null
  /** Whether it has to stay within the photo, or within the page because the photo does not fill it. */
  within: 'photo' | 'page'
}
const floorOf = (oDoc: Doc): PhotoLayer | undefined => oDoc.layers.find((oLayer): oLayer is PhotoLayer => oLayer.kind === 'photo')
const turnOf = ({ quarters: iQuarters, straight: fStraight }: Crop): number => ((iQuarters * 90 + fStraight) * Math.PI) / 180
const spin = ({ x, y }: Spot, fTurn: number): Spot => ({ x: x * Math.cos(fTurn) - y * Math.sin(fTurn), y: x * Math.sin(fTurn) + y * Math.cos(fTurn) })

/** From the document to the plane in which the frame is straight, and back. Its origin is the middle of the document. */
export function toFlat(oDoc: Doc, oCrop: Crop, { x, y }: Spot): Spot {
  return spin({ x: (x - oDoc.w / 2) * (oCrop.flip ? -1 : 1), y: y - oDoc.h / 2 }, turnOf(oCrop))
}
export function fromFlat(oDoc: Doc, oCrop: Crop, oSpot: Spot): Spot {
  const { x, y } = spin(oSpot, -turnOf(oCrop))
  return { x: x * (oCrop.flip ? -1 : 1) + oDoc.w / 2, y: y + oDoc.h / 2 }
}

/** The four corners that the frame cannot go past, in that plane. */
function limitsOf(oDoc: Doc, oCrop: Crop): Spot[] {
  const oFloor = floorOf(oDoc)
  const aCorners = oCrop.within === 'photo' && oFloor ? cornersOf({ ...oFloor, place: { ...oFloor.place, leanX: oCrop.leanX, leanY: oCrop.leanY } }, aspectOf(oDoc)) : [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]
  return aCorners.map(({ x, y }) => toFlat(oDoc, oCrop, { x: x * oDoc.w, y: y * oDoc.h }))
}
const SLACK = 0.5
function isInside(aLimits: Spot[], oSpot: Spot): boolean {
  const aSides = aLimits.map((oFrom, i) => {
    const oTo = aLimits[(i + 1) % aLimits.length]
    return ((oTo.x - oFrom.x) * (oSpot.y - oFrom.y) - (oTo.y - oFrom.y) * (oSpot.x - oFrom.x)) / Math.max(1e-6, Math.hypot(oTo.x - oFrom.x, oTo.y - oFrom.y))
  })
  return aSides.every((fSide) => fSide >= -SLACK) || aSides.every((fSide) => fSide <= SLACK)
}
const fits = (aLimits: Spot[], { x, y, w, h }: Box): boolean => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].every(([fX, fY]) => isInside(aLimits, { x: fX, y: fY }))
/** The furthest that something can go from a place that is good to one that may not be. */
function furthest(isGood: (fShare: number) => boolean): number {
  if (isGood(1)) return 1
  let fGood = 0
  let fBad = 1
  for (let i = 0; i < 18; i++) {
    const fHalf = (fGood + fBad) / 2
    if (isGood(fHalf)) fGood = fHalf
    else fBad = fHalf
  }
  return fGood
}

export const frameOf = (oDoc: Doc, oCrop: Crop): Box => {
  const { x, y } = toFlat(oDoc, oCrop, oCrop.at)
  return { x: x - oCrop.w / 2, y: y - oCrop.h / 2, w: oCrop.w, h: oCrop.h }
}
const withFrame = (oDoc: Doc, oCrop: Crop, { x, y, w, h }: Box): Crop => ({ ...oCrop, at: fromFlat(oDoc, oCrop, { x: x + w / 2, y: y + h / 2 }), w, h })

export function startCrop(oDoc: Doc): Crop {
  const oFloor = floorOf(oDoc)
  const oCrop: Crop = { at: { x: oDoc.w / 2, y: oDoc.h / 2 }, w: oDoc.w, h: oDoc.h, quarters: 0, straight: 0, flip: false, leanX: oFloor?.place.leanX ?? 0, leanY: oFloor?.place.leanY ?? 0, ratio: null, within: 'photo' }
  return oFloor && fits(limitsOf(oDoc, oCrop), frameOf(oDoc, oCrop)) ? oCrop : { ...oCrop, within: 'page' }
}
/** What was asked for, made small enough not to show anything empty. */
export function fitCrop(oDoc: Doc, oCrop: Crop): Crop {
  const aLimits = limitsOf(oDoc, oCrop)
  const oFrame = frameOf(oDoc, oCrop)
  if (fits(aLimits, oFrame)) return oCrop
  const oMiddle = { x: aLimits.reduce((fSum, { x }) => fSum + x, 0) / 4, y: aLimits.reduce((fSum, { y }) => fSum + y, 0) / 4 }
  const oWish = { x: oFrame.x + oFrame.w / 2, y: oFrame.y + oFrame.h / 2 }
  // Right on the edge nothing would fit: the middle has to have some room around it
  const fRoom = Math.min(oFrame.w, oFrame.h) * 0.05
  const at = (fShare: number): Spot => ({ x: oMiddle.x + (oWish.x - oMiddle.x) * fShare, y: oMiddle.y + (oWish.y - oMiddle.y) * fShare })
  const around = ({ x, y }: Spot, w: number, h: number): Box => ({ x: x - w / 2, y: y - h / 2, w, h })
  const oCentre = at(furthest((fShare) => fits(aLimits, around(at(fShare), fRoom, fRoom))))
  const fScale = furthest((fShare) => fits(aLimits, around(oCentre, oFrame.w * fShare, oFrame.h * fShare)))
  return withFrame(oDoc, oCrop, around(oCentre, Math.max(8, oFrame.w * fScale - 1), Math.max(8, oFrame.h * fScale - 1)))
}
/** The frame goes as far as it can towards where it is taken, side by side when it is free. */
export function pullFrame(oDoc: Doc, oCrop: Crop, oFrom: Box, oTo: Box): Crop {
  const aLimits = limitsOf(oDoc, oCrop)
  const between = (oOne: Box, oOther: Box, fShare: number): Box => ({ x: oOne.x + (oOther.x - oOne.x) * fShare, y: oOne.y + (oOther.y - oOne.y) * fShare, w: oOne.w + (oOther.w - oOne.w) * fShare, h: oOne.h + (oOther.h - oOne.h) * fShare })
  const towards = (oOne: Box, oOther: Box): Box => between(oOne, oOther, furthest((fShare) => fits(aLimits, between(oOne, oOther, fShare))))
  if (oCrop.ratio && (oFrom.w !== oTo.w || oFrom.h !== oTo.h)) return withFrame(oDoc, oCrop, towards(oFrom, oTo))
  const oAcross = towards(oFrom, { ...oFrom, x: oTo.x, w: oTo.w })
  return withFrame(oDoc, oCrop, towards(oAcross, { ...oAcross, y: oTo.y, h: oTo.h }))
}
/** The largest frame with those proportions, around the same place. */
export function shapeCrop(oDoc: Doc, oCrop: Crop, fRatio: number | null): Crop {
  if (!fRatio) return { ...oCrop, ratio: null }
  const fBig = Math.hypot(oDoc.w, oDoc.h) * 2
  return fitCrop(oDoc, { ...oCrop, ratio: fRatio, w: fRatio >= 1 ? fBig : fBig * fRatio, h: fRatio >= 1 ? fBig / fRatio : fBig })
}

export const isSameCrop = (oDoc: Doc, oCrop: Crop): boolean => {
  const oStart = startCrop(oDoc)
  return Math.abs(oCrop.w - oStart.w) < 1 && Math.abs(oCrop.h - oStart.h) < 1 && !(oCrop.quarters % 4) && !oCrop.straight && !oCrop.flip && oCrop.leanX === oStart.leanX && oCrop.leanY === oStart.leanY
}
/** The document seen through the frame. `bLoose` leaves the size as it is, for rehearsing it on the screen. */
export function cropDoc(oDoc: Doc, oCrop: Crop, bLoose = false): Doc {
  const w = bLoose ? oCrop.w : Math.max(1, Math.floor(oCrop.w + 0.01))
  const h = bLoose ? oCrop.h : Math.max(1, Math.floor(oCrop.h + 0.01))
  const oFrame = frameOf(oDoc, oCrop)
  const fTurn = turnOf(oCrop)
  const move = (x: number, y: number): Spot => {
    const oFlat = toFlat(oDoc, oCrop, { x: x * oDoc.w, y: y * oDoc.h })
    return { x: (oFlat.x - oFrame.x - (oCrop.w - w) / 2) / w, y: (oFlat.y - oFrame.y - (oCrop.h - h) / 2) / h }
  }
  const oFloor = floorOf(oDoc)
  // Turned round, letters could not be read: what is written changes place and nothing else
  const moved = (oLayer: Layer): Layer => {
    const oMask = oLayer.mask && masksPage(oLayer) ? moveMask(oLayer.mask, move, oDoc.w / w) : oLayer.mask
    if (oLayer.kind === 'adjust') return oMask ? { ...oLayer, mask: oMask } : oLayer
    const { place: oWas } = oLayer
    const { leanX: fLeanX = 0, leanY: fLeanY = 0 } = oLayer === oFloor ? oCrop : oWas
    const oPlace = { ...oWas, ...move(oWas.x, oWas.y), w: (oWas.w * oDoc.w) / w, turn: (oCrop.flip ? -oWas.turn : oWas.turn) + fTurn, flipX: oCrop.flip && oLayer.kind === 'photo' ? !oWas.flipX : oWas.flipX, leanX: fLeanX, leanY: oCrop.flip ? -fLeanY : fLeanY }
    return { ...oLayer, ...(oMask && { mask: oMask }), place: { ...oPlace, turn: Math.atan2(Math.sin(oPlace.turn), Math.cos(oPlace.turn)) } }
  }
  return { ...oDoc, w, h, layers: oDoc.layers.map(moved) }
}
/** The mask of an adjustment is painted on the page, so it moves with it. */
export function moveMask(oMask: Mask, move: (x: number, y: number) => Spot, fScale: number): Mask {
  const oStart = oMask.ramp && move(oMask.ramp.ax, oMask.ramp.ay)
  const oEnd = oMask.ramp && move(oMask.ramp.bx, oMask.ramp.by)
  return {
    ...oMask,
    ramp: oStart && oEnd && { ax: oStart.x, ay: oStart.y, bx: oEnd.x, by: oEnd.y },
    strokes: oMask.strokes.map((oStroke) => ({
      ...oStroke,
      size: oStroke.size * fScale,
      points: oStroke.points.flatMap((_, i, aAll) => {
        if (i % 2) return []
        const { x, y } = move(aAll[i], aAll[i + 1])
        return [Number(x.toFixed(5)), Number(y.toFixed(5))]
      }),
    })),
  }
}
