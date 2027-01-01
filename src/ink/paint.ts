/* Paints what was drawn, at any size. Each brush is a way of going over the same line, and all of them give the same
   result when the sheet is larger: what is random starts from the line itself. While a line is being made only a part of
   the sheet is painted again, and what does not reach that part is left out: the result is the same. */

import { penOf } from '../engine/colour'
import type { Box } from '../engine/recipe'
import { borrow, giveBack, sizeFor, type Sheet } from '../engine/sheets'
import { boundsOf, headOf, headSpots, LANDING, type Ink, type LineInk, type ShapeInk } from './ink'

type Pen = OffscreenCanvasRenderingContext2D
type Base = (oPen: Pen) => void

/** The whole of a drawing on a sheet as wide as it is asked for. */
export function paintInk(aMarks: Ink[], oFrame: Box, iWide: number, bLively: boolean, oInto: Sheet = document.createElement('canvas')): Sheet {
  const { w, h } = sizeFor(iWide, oFrame.w, oFrame.h)
  oInto.width = w
  oInto.height = h
  const oPen = penOf(oInto, bLively)
  const fX = w / oFrame.w
  const fY = h / oFrame.h
  for (const oMark of aMarks) paintMark(oPen, oMark, (oOn) => oOn.setTransform(fX, 0, 0, fY, -oFrame.x * fX, -oFrame.y * fY), bLively)
  return oInto
}

/** `base` takes the pen from the units of the drawing to the dots of the sheet. With `oNear`, in those same units, the
    only thing that matters is what is seen in it. */
export function paintMark(oPen: Pen, oMark: Ink, base: Base, bLively: boolean, oNear?: Box): void {
  oPen.save()
  base(oPen)
  oPen.lineJoin = oPen.lineCap = 'round'
  if (oMark.kind === 'rub') {
    oPen.globalCompositeOperation = 'destination-out'
    follow(oPen, oMark.points, oNear, oMark.size / 2)
    oPen.lineWidth = oMark.size
    oPen.stroke()
  } else {
    oPen.strokeStyle = oPen.fillStyle = oMark.colour
    oPen.globalAlpha = oMark.opacity / 100
    if (oMark.kind === 'shape') paintShape(oPen, oMark)
    else WAYS[oMark.brush](oPen, oMark, oNear, bLively)
  }
  oPen.restore()
}

/** A line that goes smoothly by the points that the hand left. The pieces of it that stay further than `fHalf` from
    what matters are jumped over. */
function follow(oPen: Pen, aPoints: number[], oNear?: Box, fHalf = 0): void {
  oPen.beginPath()
  let [fX, fY] = aPoints
  if (aPoints.length < 4) {
    oPen.moveTo(fX, fY)
    return oPen.lineTo(fX + 1e-5, fY)
  }
  let bDown = false
  for (let i = 2; i < aPoints.length; i += 2) {
    const bLast = i === aPoints.length - 2
    const [fMidX, fMidY] = [aPoints[i], aPoints[i + 1]]
    const fToX = bLast ? fMidX : (fMidX + aPoints[i + 2]) / 2
    const fToY = bLast ? fMidY : (fMidY + aPoints[i + 3]) / 2
    const bSeen = !oNear || (Math.max(fX, fMidX, fToX) + fHalf >= oNear.x && Math.min(fX, fMidX, fToX) - fHalf <= oNear.x + oNear.w && Math.max(fY, fMidY, fToY) + fHalf >= oNear.y && Math.min(fY, fMidY, fToY) - fHalf <= oNear.y + oNear.h)
    if (bSeen && !bDown) oPen.moveTo(fX, fY)
    if (bSeen && bLast) oPen.lineTo(fToX, fToY)
    else if (bSeen) oPen.quadraticCurveTo(fMidX, fMidY, fToX, fToY)
    bDown = bSeen
    fX = fToX
    fY = fToY
  }
}
/** Whether a dot can be seen in what matters. */
const isSeen = (x: number, y: number, fRadius: number, oNear?: Box): boolean => !oNear || (x + fRadius >= oNear.x && x - fRadius <= oNear.x + oNear.w && y + fRadius >= oNear.y && y - fRadius <= oNear.y + oNear.h)
/** Paints on a sheet apart, no larger than what it takes up, and brings it with the transparency that the pen has. */
function apart(oPen: Pen, { x, y, w, h }: Box, bLively: boolean, paint: (oOn: Pen) => void): void {
  const oInto = oPen.getTransform()
  const aSpots = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([fX, fY]) => [oInto.a * fX + oInto.c * fY + oInto.e, oInto.b * fX + oInto.d * fY + oInto.f])
  const aAcross = aSpots.map(([fX]) => fX)
  const aDown = aSpots.map(([, fY]) => fY)
  const iLeft = Math.max(0, Math.floor(Math.min(...aAcross)) - 2)
  const iTop = Math.max(0, Math.floor(Math.min(...aDown)) - 2)
  const iWide = Math.min(oPen.canvas.width, Math.ceil(Math.max(...aAcross)) + 2) - iLeft
  const iHigh = Math.min(oPen.canvas.height, Math.ceil(Math.max(...aDown)) + 2) - iTop
  if (iWide <= 0 || iHigh <= 0) return
  const oSheet = borrow(iWide, iHigh, bLively)
  const oOn = penOf(oSheet, bLively)
  oOn.setTransform(oInto.a, oInto.b, oInto.c, oInto.d, oInto.e - iLeft, oInto.f - iTop)
  oOn.lineJoin = oOn.lineCap = 'round'
  oOn.strokeStyle = oPen.strokeStyle
  oOn.fillStyle = oPen.fillStyle
  paint(oOn)
  oPen.setTransform(1, 0, 0, 1, 0, 0)
  oPen.drawImage(oSheet, iLeft, iTop)
  giveBack(oSheet)
}
/** What two boxes have in common, or nothing. */
function common(oOne: Box, oOther?: Box): Box {
  if (!oOther) return oOne
  const x = Math.max(oOne.x, oOther.x)
  const y = Math.max(oOne.y, oOther.y)
  return { x, y, w: Math.max(0, Math.min(oOne.x + oOne.w, oOther.x + oOther.w) - x), h: Math.max(0, Math.min(oOne.y + oOne.h, oOther.y + oOther.h) - y) }
}
/** Points close together along that same line, with how hard each was pressed. */
function walk({ points: aPoints, press: aPress }: LineInk, fStep: number, each: (x: number, y: number, fPress: number) => void): void {
  const pressed = (i: number): number => aPress?.[i] ?? 0.7
  each(aPoints[0], aPoints[1], pressed(0))
  let [fX, fY] = aPoints
  for (let i = 1; i < aPoints.length / 2; i++) {
    const bLast = i === aPoints.length / 2 - 1
    const fToX = bLast ? aPoints[i * 2] : (aPoints[i * 2] + aPoints[i * 2 + 2]) / 2
    const fToY = bLast ? aPoints[i * 2 + 1] : (aPoints[i * 2 + 1] + aPoints[i * 2 + 3]) / 2
    const fMidX = aPoints[i * 2]
    const fMidY = aPoints[i * 2 + 1]
    const iSteps = Math.max(1, Math.ceil((Math.hypot(fMidX - fX, fMidY - fY) + Math.hypot(fToX - fMidX, fToY - fMidY)) / fStep))
    for (let iStep = 1; iStep <= iSteps; iStep++) {
      const t = iStep / iSteps
      const a = (1 - t) ** 2
      const b = 2 * t * (1 - t)
      each(a * fX + b * fMidX + t * t * fToX, a * fY + b * fMidY + t * t * fToY, pressed(i - 1) + (pressed(i) - pressed(i - 1)) * t)
    }
    fX = fToX
    fY = fToY
  }
}
/** Always the same numbers for the same line. */
function chance(aPoints: number[]): () => number {
  let iSeed = Math.round(aPoints[0] * 1e5) ^ (Math.round(aPoints[1] * 1e5) << 9) ^ 0x9e3779b9
  return () => {
    iSeed = (iSeed + 0x6d2b79f5) | 0
    let t = Math.imul(iSeed ^ (iSeed >>> 15), 1 | iSeed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
/** A line that fades towards its edge, made of lines one inside another: where it crosses itself it does not get darker. */
function faded(oPen: Pen, oMark: LineInk, fWidest: number, shareAt: (fFromEdge: number) => number, iRings: number, oNear?: Box): void {
  const fFull = oPen.globalAlpha
  let fSoFar = 0
  follow(oPen, oMark.points, oNear, fWidest / 2)
  for (let i = 1; i <= iRings; i++) {
    const fWanted = shareAt(i / iRings) * fFull
    oPen.globalAlpha = Math.max(0, Math.min(1, 1 - (1 - fWanted) / (1 - fSoFar)))
    oPen.lineWidth = fWidest * (1 - (i - 0.5) / iRings)
    oPen.stroke()
    fSoFar = Math.min(0.9999, fWanted)
  }
  oPen.globalAlpha = fFull
}

const WAYS: Record<LineInk['brush'], (oPen: Pen, oMark: LineInk, oNear: Box | undefined, bLively: boolean) => void> = {
  pen: (oPen, oMark, oNear) => {
    follow(oPen, oMark.points, oNear, oMark.size / 2)
    oPen.lineWidth = oMark.size
    oPen.stroke()
  },
  marker: (oPen, oMark, oNear) => {
    follow(oPen, oMark.points, oNear, oMark.size / 2)
    oPen.globalAlpha *= 0.5
    oPen.lineCap = oMark.points.length < 4 ? 'round' : 'butt'
    oPen.lineWidth = oMark.size
    oPen.stroke()
  },
  dash: (oPen, oMark) => {
    // All of it always: where each dot falls depends on what comes before
    follow(oPen, oMark.points)
    oPen.setLineDash([oMark.size * 0.01, oMark.size * 1.9])
    oPen.lineWidth = oMark.size
    oPen.stroke()
  },
  brush: (oPen, oMark, oNear) => {
    // Thinner at both ends, as when a brush lands and leaves
    let fLong = 0
    for (let i = 2; i < oMark.points.length; i += 2) fLong += Math.hypot(oMark.points[i] - oMark.points[i - 2], oMark.points[i + 1] - oMark.points[i - 1])
    const fEnd = Math.min(fLong * 0.35, oMark.size * LANDING)
    oPen.beginPath()
    let fGone = 0
    let oWas: { x: number; y: number } | undefined
    walk(oMark, oMark.size * 0.07, (x, y, fPress) => {
      if (oWas) fGone += Math.hypot(x - oWas.x, y - oWas.y)
      oWas = { x, y }
      const fEdge = fEnd ? Math.min(1, fGone / fEnd, (fLong - fGone) / fEnd) : 1
      const fRadius = oMark.size * 0.5 * (0.35 + fPress * 1.1) * (0.12 + 0.88 * Math.sqrt(Math.max(0, fEdge)))
      if (!isSeen(x, y, fRadius, oNear)) return
      oPen.moveTo(x + fRadius, y)
      oPen.arc(x, y, fRadius, 0, Math.PI * 2)
    })
    oPen.fill()
  },
  soft: (oPen, oMark, oNear) => faded(oPen, oMark, oMark.size, (f) => f * f * (3 - 2 * f), 18, oNear),
  neon: (oPen, oMark, oNear) => {
    const fFull = oPen.globalAlpha
    oPen.globalAlpha = fFull * 0.85
    faded(oPen, oMark, oMark.size * 5, (f) => f ** 3, 22, oNear)
    oPen.globalAlpha = fFull
    follow(oPen, oMark.points, oNear, oMark.size / 2)
    oPen.lineWidth = oMark.size
    oPen.stroke()
    // The heart of the tube, which is almost white whatever its colour
    oPen.strokeStyle = '#ffffff'
    oPen.globalAlpha = fFull * 0.9
    oPen.lineWidth = oMark.size * 0.5
    oPen.stroke()
  },
  spray: (oPen, oMark, oNear) => {
    const next = chance(oMark.points)
    oPen.beginPath()
    walk(oMark, oMark.size * 0.16, (x, y) => {
      for (let i = 0; i < 14; i++) {
        const fFar = Math.sqrt(next()) * next() ** 0.35 * oMark.size * 0.72
        const fTurn = next() * Math.PI * 2
        const fRadius = oMark.size * (0.008 + next() * 0.014)
        const fX = x + Math.cos(fTurn) * fFar
        const fY = y + Math.sin(fTurn) * fFar
        if (!isSeen(fX, fY, fRadius, oNear)) continue
        oPen.moveTo(fX + fRadius, fY)
        oPen.arc(fX, fY, fRadius, 0, Math.PI * 2)
      }
    })
    oPen.fill()
  },
  chalk: (oPen, oMark, oNear, bLively) =>
    apart(oPen, common(boundsOf([oMark]), oNear), bLively, (oOn) => {
      follow(oOn, oMark.points, oNear, oMark.size * 0.55)
      oOn.lineWidth = oMark.size
      oOn.stroke()
      // What the paper does not take
      const oGrain = oOn.createPattern(grain(), 'repeat')!
      const fScale = (oMark.size / GRAIN) * 2.2
      oGrain.setTransform(new DOMMatrix([fScale, 0, 0, fScale, 0, 0]))
      oOn.globalCompositeOperation = 'destination-out'
      oOn.strokeStyle = oGrain
      oOn.lineWidth = oMark.size * 1.1
      oOn.stroke()
    }),
}
const GRAIN = 160
let oGrainSheet: Sheet | undefined
/** Specks of all sizes, always the same ones. */
function grain(): Sheet {
  if (oGrainSheet) return oGrainSheet
  oGrainSheet = document.createElement('canvas')
  oGrainSheet.width = oGrainSheet.height = GRAIN
  const oOn = oGrainSheet.getContext('2d')!
  const next = chance([0.5, 0.25])
  const oDots = oOn.createImageData(GRAIN, GRAIN)
  const aRough = Array.from({ length: 24 * 24 }, next)
  for (let i = 0; i < GRAIN * GRAIN; i++) {
    const x = ((i % GRAIN) / GRAIN) * 24
    const y = (Math.floor(i / GRAIN) / GRAIN) * 24
    const at = (iX: number, iY: number): number => aRough[(iX % 24) + (iY % 24) * 24]
    const fX = x % 1
    const fY = y % 1
    const fWide = (at(Math.floor(x), Math.floor(y)) * (1 - fX) + at(Math.floor(x) + 1, Math.floor(y)) * fX) * (1 - fY) + (at(Math.floor(x), Math.floor(y) + 1) * (1 - fX) + at(Math.floor(x) + 1, Math.floor(y) + 1) * fX) * fY
    oDots.data[i * 4 + 3] = Math.max(0, Math.min(255, (fWide * 0.55 + next() * 0.6 - 0.5) * 620))
  }
  oOn.putImageData(oDots, 0, 0)
  return oGrainSheet
}

// ---- Shapes ------------------------------------------------------------------------------------

function paintShape(oPen: Pen, oMark: ShapeInk): void {
  const { shape: sShape, ax, ay, bx, by, size: fSize, filled: bFilled } = oMark
  const x = Math.min(ax, bx)
  const y = Math.min(ay, by)
  const w = Math.max(1e-4, Math.abs(bx - ax))
  const h = Math.max(1e-4, Math.abs(by - ay))
  oPen.lineWidth = fSize
  oPen.beginPath()
  if (sShape === 'line') {
    oPen.moveTo(ax, ay)
    oPen.lineTo(bx, by)
    return oPen.stroke()
  }
  if (sShape === 'arrow') {
    const fTurn = Math.atan2(by - ay, bx - ax)
    const fHead = headOf(oMark)
    // The line ends inside the head, so that it does not stick out of its point
    oPen.moveTo(ax, ay)
    oPen.lineTo(bx - Math.cos(fTurn) * fHead * 0.7, by - Math.sin(fTurn) * fHead * 0.7)
    // All of it in one go: with some transparency, two that cross would be seen
    const oWhole = new Path2D()
    for (const [x, y] of headSpots(oMark)) oWhole.lineTo(x, y)
    oWhole.closePath()
    if (oPen.globalAlpha === 1) {
      oPen.stroke()
      oPen.lineWidth = fSize * 0.6
      oPen.fill(oWhole)
      return oPen.stroke(oWhole)
    }
    return apart(oPen, boundsOf([oMark]), false, (oOn) => {
      oOn.lineWidth = fSize
      oOn.beginPath()
      oOn.moveTo(ax, ay)
      oOn.lineTo(bx - Math.cos(fTurn) * fHead * 0.7, by - Math.sin(fTurn) * fHead * 0.7)
      oOn.stroke()
      oOn.lineWidth = fSize * 0.6
      oOn.fill(oWhole)
      oOn.stroke(oWhole)
    })
  }
  if (sShape === 'box') oPen.rect(x, y, w, h)
  else if (sShape === 'oval') oPen.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
  else if (sShape === 'triangle') polygon(oPen, [[x + w / 2, y], [x + w, y + h], [x, y + h]])
  else if (sShape === 'star') polygon(oPen, Array.from({ length: 10 }, (_, i) => [x + w / 2 + Math.sin((i * Math.PI) / 5) * (w / 2) * (i % 2 ? 0.42 : 1), y + h / 2 - Math.cos((i * Math.PI) / 5) * (h / 2) * (i % 2 ? 0.42 : 1)]))
  else if (sShape === 'heart') {
    oPen.moveTo(x + w / 2, y + h)
    oPen.bezierCurveTo(x - w * 0.12, y + h * 0.62, x - w * 0.06, y, x + w * 0.27, y)
    oPen.bezierCurveTo(x + w * 0.4, y, x + w / 2, y + h * 0.12, x + w / 2, y + h * 0.24)
    oPen.bezierCurveTo(x + w / 2, y + h * 0.12, x + w * 0.6, y, x + w * 0.73, y)
    oPen.bezierCurveTo(x + w * 1.06, y, x + w * 1.12, y + h * 0.62, x + w / 2, y + h)
    oPen.closePath()
  } else bubble(oPen, x, y, w, h)
  if (bFilled) oPen.fill()
  else oPen.stroke()
}
function polygon(oPen: Pen, aSpots: number[][]): void {
  aSpots.forEach(([x, y], i) => (i ? oPen.lineTo(x, y) : oPen.moveTo(x, y)))
  oPen.closePath()
}
function bubble(oPen: Pen, x: number, y: number, w: number, h: number): void {
  const fRound = Math.min(w, h) * 0.28
  const fTail = h * 0.26
  const fFoot = x + w * 0.24
  oPen.moveTo(x + fRound, y)
  oPen.arcTo(x + w, y, x + w, y + h, fRound)
  oPen.arcTo(x + w, y + h, x, y + h, fRound)
  oPen.lineTo(fFoot + w * 0.14, y + h)
  oPen.lineTo(fFoot - w * 0.03, y + h + fTail)
  oPen.lineTo(Math.max(x + fRound, fFoot), y + h)
  oPen.arcTo(x, y + h, x, y, fRound)
  oPen.arcTo(x, y, x + w, y, fRound)
  oPen.closePath()
}
