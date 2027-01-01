/* What is drawn by hand. It is kept as it was done, line by line, and not as a picture: it can be made larger, rubbed
   out and undone for as long as the project lasts. Its units are the ones of the sheet it is drawn on, where 1 is
   the width that the page had when it was started. */

import { follow, ontoDoc, type Box } from '../engine/recipe'
import { aspectOf, drawLayer, standOf, type Doc, type DrawLayer } from '../project/model'

export const BRUSHES = [
  { id: 'pen', name: 'Lápiz' }, { id: 'brush', name: 'Pincel' }, { id: 'marker', name: 'Rotulador' }, { id: 'neon', name: 'Neón' },
  { id: 'soft', name: 'Suave' }, { id: 'chalk', name: 'Tiza' }, { id: 'spray', name: 'Espray' }, { id: 'dash', name: 'Puntos' },
] as const
export type BrushId = (typeof BRUSHES)[number]['id']
export const SHAPES = [
  { id: 'arrow', name: 'Flecha' }, { id: 'line', name: 'Línea' }, { id: 'box', name: 'Cuadro' }, { id: 'oval', name: 'Círculo' },
  { id: 'bubble', name: 'Bocadillo' }, { id: 'heart', name: 'Corazón' }, { id: 'star', name: 'Estrella' }, { id: 'triangle', name: 'Triángulo' },
] as const
export type ShapeId = (typeof SHAPES)[number]['id']

interface Looks {
  colour: string
  /** Width of the line. */
  size: number
  /** From 0 to 100. */
  opacity: number
}
export interface LineInk extends Looks {
  kind: 'line'
  brush: BrushId
  points: number[]
  /** How hard each point was pressed, from 0 to 1, for the brushes to which it matters. */
  press?: number[]
}
export interface ShapeInk extends Looks {
  kind: 'shape'
  shape: ShapeId
  ax: number
  ay: number
  bx: number
  by: number
  filled: boolean
}
/** It takes away what there is under it in its own layer. */
export interface RubInk {
  kind: 'rub'
  points: number[]
  size: number
}
export type Ink = LineInk | ShapeInk | RubInk

/** Along how many times its width a brush lands and leaves. */
export const LANDING = 2.4
/** How many times its own width each brush reaches. */
const REACH: Record<BrushId, number> = { pen: 1, brush: 1.5, marker: 1, neon: 5, soft: 1, chalk: 1.05, spray: 1.5, dash: 1 }
/** Length of the head of an arrow. */
export const headOf = ({ ax, ay, bx, by, size: fSize }: ShapeInk): number => Math.min(Math.hypot(bx - ax, by - ay) * 0.6, fSize * 4.2)

/** The point of an arrow and its two wings. */
export function headSpots(oMark: ShapeInk): [number, number][] {
  const fTurn = Math.atan2(oMark.by - oMark.ay, oMark.bx - oMark.ax)
  const fHead = headOf(oMark)
  return [[oMark.bx, oMark.by], ...[0.5, -0.5].map((fSide): [number, number] => [oMark.bx - Math.cos(fTurn + fSide) * fHead, oMark.by - Math.sin(fTurn + fSide) * fHead])]
}

/** What a stroke takes up, with its width. What is rubbed out takes up nothing. */
export function boundsOf(aMarks: Ink[]): Box {
  let fLeft = Infinity
  let fTop = Infinity
  let fRight = -Infinity
  let fBottom = -Infinity
  const reach = (x: number, y: number, fHalf: number): void => {
    fLeft = Math.min(fLeft, x - fHalf)
    fTop = Math.min(fTop, y - fHalf)
    fRight = Math.max(fRight, x + fHalf)
    fBottom = Math.max(fBottom, y + fHalf)
  }
  for (const oMark of aMarks) {
    if (oMark.kind === 'rub') continue
    if (oMark.kind === 'line') {
      const fHalf = (oMark.size * REACH[oMark.brush]) / 2
      for (let i = 0; i < oMark.points.length; i += 2) reach(oMark.points[i], oMark.points[i + 1], fHalf)
    } else if (oMark.shape === 'arrow') {
      reach(oMark.ax, oMark.ay, oMark.size / 2)
      for (const [x, y] of headSpots(oMark)) reach(x, y, oMark.size * 0.32)
    } else {
      const fHalf = oMark.size * (oMark.shape === 'star' || oMark.shape === 'triangle' ? 0.9 : 0.55)
      reach(oMark.ax, oMark.ay, fHalf)
      reach(oMark.bx, oMark.by, fHalf)
      // The tail of a bubble hangs under it
      if (oMark.shape === 'bubble') reach((oMark.ax + oMark.bx) / 2, Math.max(oMark.ay, oMark.by) + Math.abs(oMark.by - oMark.ay) * 0.3, fHalf)
    }
  }
  if (fLeft === Infinity) return { x: 0, y: 0, w: 0.01, h: 0.01 }
  return { x: fLeft, y: fTop, w: Math.max(1e-4, fRight - fLeft), h: Math.max(1e-4, fBottom - fTop) }
}

/** What is seen differently on the sheet when a line that had `iShown` points has the ones that it has now. */
export function grownIn(oMark: LineInk | RubInk, iShown: number): Box {
  const { points: aPoints, size: fSize } = oMark
  const fHalf = (fSize * (oMark.kind === 'line' ? REACH[oMark.brush] : 1)) / 2
  // The last piece went straight to where the finger was, and now it bends
  let iFrom = Math.max(0, iShown - 2)
  if (oMark.kind === 'line' && oMark.brush === 'brush') {
    // And the end was thinner, as the start also is while there is not enough of it
    const far = (i: number): number => Math.hypot(aPoints[i * 2] - aPoints[i * 2 - 2], aPoints[i * 2 + 1] - aPoints[i * 2 - 1])
    let fLong = 0
    for (let i = iShown - 1; i > 0; i--) {
      if (fLong < fSize * LANDING) iFrom = Math.min(iFrom, i - 1)
      fLong += far(i)
    }
    if (fLong * 0.35 < fSize * LANDING) iFrom = 0
  }
  let [fLeft, fTop] = [aPoints[iFrom * 2], aPoints[iFrom * 2 + 1]]
  let [fRight, fBottom] = [fLeft, fTop]
  for (let i = iFrom * 2; i < aPoints.length; i += 2) {
    fLeft = Math.min(fLeft, aPoints[i])
    fRight = Math.max(fRight, aPoints[i])
    fTop = Math.min(fTop, aPoints[i + 1])
    fBottom = Math.max(fBottom, aPoints[i + 1])
  }
  return { x: fLeft - fHalf, y: fTop - fHalf, w: fRight - fLeft + fHalf * 2, h: fBottom - fTop + fHalf * 2 }
}

/** A layer that begins with something drawn on the page. */
export function startDrawing(sName: string, oMark: Ink, oDoc: Doc): DrawLayer {
  const oFrame = boundsOf([oMark])
  return drawLayer(sName, { marks: [oMark], frame: oFrame, ratio: oFrame.w / oFrame.h }, { x: oFrame.x + oFrame.w / 2, y: (oFrame.y + oFrame.h / 2) * aspectOf(oDoc), w: oFrame.w })
}
/** The same layer with other strokes. What was already drawn does not move on the page, however it is turned. */
export function redraw(oLayer: DrawLayer, aMarks: Ink[], oDoc: Doc): DrawLayer {
  const { frame: oWas, place: oPlace } = oLayer
  const oFrame = boundsOf(aMarks)
  const fAspect = aspectOf(oDoc)
  const { x, y } = follow(ontoDoc(standOf(oLayer, fAspect), fAspect), (oFrame.x + oFrame.w / 2 - oWas.x) / oWas.w, (oFrame.y + oFrame.h / 2 - oWas.y) / oWas.h)
  return { ...oLayer, marks: aMarks, frame: oFrame, ratio: oFrame.w / oFrame.h, place: { ...oPlace, x, y, w: (oPlace.w * oFrame.w) / oWas.w } }
}
/** One that leans cannot grow without changing its slope: what is added to it goes apart. */
export const canGrow = ({ place: { leanX: fBack = 0, leanY: fSide = 0 } }: DrawLayer): boolean => !fBack && !fSide
/** Widths of the page that one unit of the sheet takes up now. */
export const unitOf = (oLayer: DrawLayer): number => oLayer.place.w / oLayer.frame.w
/** A layer that is a single shape can be changed after it is made. */
export const shapeOf = (oLayer?: { kind: string; marks?: Ink[] }): ShapeInk | undefined => (oLayer?.kind === 'draw' && oLayer.marks?.length === 1 && oLayer.marks[0].kind === 'shape' ? oLayer.marks[0] : undefined)

/** Brings what is almost a square, or almost straight, to what was meant. */
export function snapShape(oMark: ShapeInk): ShapeInk {
  const fWide = oMark.bx - oMark.ax
  const fHigh = oMark.by - oMark.ay
  const fFar = Math.hypot(fWide, fHigh)
  if (oMark.shape === 'line' || oMark.shape === 'arrow') {
    const fTurn = Math.atan2(fHigh, fWide)
    const fNear = Math.round(fTurn / (Math.PI / 4)) * (Math.PI / 4)
    return Math.abs(fTurn - fNear) < 0.05 ? { ...oMark, bx: oMark.ax + Math.cos(fNear) * fFar, by: oMark.ay + Math.sin(fNear) * fFar } : oMark
  }
  const fSide = Math.max(Math.abs(fWide), Math.abs(fHigh))
  if (oMark.shape === 'bubble' || Math.abs(Math.abs(fWide) - Math.abs(fHigh)) > fSide * 0.07) return oMark
  return { ...oMark, bx: oMark.ax + Math.sign(fWide || 1) * fSide, by: oMark.ay + Math.sign(fHigh || 1) * fSide }
}

/** How hard it was pressed. Fingers do not say, so it is told from how fast they go, as ink does on paper. */
export function pressOf(fWas: number, fFar: number, fTime: number, fUnit: number, fReal?: number): number {
  const fAsked = fReal ?? Math.max(0.28, 1 - Math.min(1, fFar / fUnit / Math.max(1, fTime) / 2.2) * 0.75)
  return fWas + (fAsked - fWas) * 0.25
}
