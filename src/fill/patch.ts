/* What is put right in a photo: small pieces that are kept apart and go on top of it. The photo itself is never touched,
   so that any of them can be taken off. */

import { penOf } from '../engine/colour'
import type { Box } from '../engine/recipe'
import { borrow, giveBack } from '../engine/sheets'
import type { Answer, Ask } from './worker'
import FillWorker from './worker?worker&inline'

type Pen = OffscreenCanvasRenderingContext2D
/** One that is open, and the part of the photo that it takes up. */
export interface OpenFix {
  image: ImageBitmap
  box: Box
}
export interface Patch {
  sheet: OffscreenCanvas
  box: Box
}
type Source = CanvasImageSource & { width: number; height: number }

/** Paints a piece of a photo with everything that was put right in it. `oFrom` is in points of the photo. */
export function drawFixed(oPen: Pen, oPhoto: Source, aFixes: OpenFix[], oFrom: Box, w: number, h: number): void {
  oPen.drawImage(oPhoto, oFrom.x, oFrom.y, oFrom.w, oFrom.h, 0, 0, w, h)
  const fX = w / oFrom.w
  const fY = h / oFrom.h
  for (const { image: oImage, box: oBox } of aFixes) oPen.drawImage(oImage, (oBox.x * oPhoto.width - oFrom.x) * fX, (oBox.y * oPhoto.height - oFrom.y) * fY, oBox.w * oPhoto.width * fX, oBox.h * oPhoto.height * fY)
}

/** A line of the finger over a photo, in fractions of it. */
export interface Pass {
  points: number[]
  /** Width of the brush, as a fraction of the width of the photo. */
  size: number
  /** From 0 to 1. */
  soft: number
}
/** Paints how much of each point is under the brush. Crossing it twice does not count twice. With `oNear`, only what reaches that part. */
export function paintPass(oPen: Pen, { points: aPoints, size: fSize, soft: fSoft }: Pass, w: number, h: number, bInside = false, fLeast = 1, oNear?: Box): void {
  oPen.lineJoin = oPen.lineCap = 'round'
  oPen.strokeStyle = oPen.fillStyle = '#fff'
  oPen.beginPath()
  const fHalf = Math.max(fLeast, fSize * w) / 2
  for (let i = 0; i < aPoints.length; i += 2) {
    const [x, y] = [aPoints[i] * w, aPoints[i + 1] * h]
    const [fX, fY] = i ? [aPoints[i - 2] * w, aPoints[i - 1] * h] : [x, y]
    const bFar = oNear && (Math.max(x, fX) + fHalf < oNear.x || Math.min(x, fX) - fHalf > oNear.x + oNear.w || Math.max(y, fY) + fHalf < oNear.y || Math.min(y, fY) - fHalf > oNear.y + oNear.h)
    if (bFar || !i) oPen.moveTo(x, y)
    else oPen.lineTo(x, y)
  }
  if (aPoints.length === 2) oPen.lineTo(aPoints[0] * w + w * 1e-5, aPoints[1] * h)
  const iRings = Math.max(1, Math.min(16, Math.round(fSoft * 16)))
  let fSoFar = 0
  for (let i = 1; i <= iRings; i++) {
    const t = i / iRings
    const fWanted = t * t * (3 - 2 * t)
    oPen.globalAlpha = Math.min(1, 1 - (1 - fWanted) / Math.max(1e-6, 1 - fSoFar))
    oPen.lineWidth = Math.max(fLeast, fSize * w * (1 - (fSoft * (i - 1)) / iRings))
    oPen.stroke()
    fSoFar = fWanted
  }
  oPen.globalAlpha = 1
  if (bInside) {
    oPen.closePath()
    oPen.fill()
  }
}
/** Whether a line closes on itself: then it goes around what has to go, instead of over it. */
export function goesAround({ points: aPoints, size: fSize }: Pass, fRatio: number): boolean {
  let fLong = 0
  let [fLeft, fTop, fRight, fBottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i < aPoints.length; i += 2) {
    const [x, y] = [aPoints[i], aPoints[i + 1] / fRatio]
    if (i) fLong += Math.hypot(x - aPoints[i - 2], y - aPoints[i - 1] / fRatio)
    fLeft = Math.min(fLeft, x)
    fRight = Math.max(fRight, x)
    fTop = Math.min(fTop, y)
    fBottom = Math.max(fBottom, y)
  }
  const fOpen = Math.hypot(aPoints[0] - aPoints.at(-2)!, (aPoints[1] - aPoints.at(-1)!) / fRatio)
  return fOpen < Math.max(fSize * 1.3, fLong * 0.12) && Math.min(fRight - fLeft, fBottom - fTop) > fSize * 2.2
}

const around = (aPoints: number[], fSide: number, fUp: number): Box => {
  const aX = aPoints.filter((_, i) => !(i % 2))
  const aY = aPoints.filter((_, i) => i % 2)
  const [x, y] = [Math.max(0, Math.min(...aX) - fSide), Math.max(0, Math.min(...aY) - fUp)]
  return { x, y, w: Math.min(1, Math.max(...aX) + fSide) - x, h: Math.min(1, Math.max(...aY) + fUp) - y }
}
const MOST_LOOKED = 5e6
const MOST_COPIED = 12e6

let oWorker: Worker | undefined
const mWaiting = new Map<number, (oAnswer: Answer) => void>()
let iAsks = 0
function ask(oAsk: Omit<Ask, 'id'>): Promise<Answer> {
  if (!oWorker) {
    oWorker = new FillWorker()
    oWorker.onmessage = ({ data: oAnswer }: MessageEvent<Answer>) => {
      mWaiting.get(oAnswer.id)?.(oAnswer)
      mWaiting.delete(oAnswer.id)
    }
    oWorker.onerror = (oError) => {
      for (const answer of mWaiting.values()) answer({ id: 0, failed: oError.message })
      mWaiting.clear()
      oWorker = undefined
    }
  }
  const iId = ++iAsks
  return new Promise((fnDone) => {
    mWaiting.set(iId, fnDone)
    oWorker!.postMessage({ ...oAsk, id: iId })
  })
}

/** What goes where the finger has been, made with what is around it. */
export async function fillPatch(oPhoto: Source, aFixes: OpenFix[], oPass: Pass, iSeed: number, bWide: boolean): Promise<Patch> {
  const fRatio = oPhoto.width / oPhoto.height
  const oHole = around(oPass.points, oPass.size * 0.6, oPass.size * 0.6 * fRatio)
  // There has to be enough around it to choose from, in points of the photo and not in fractions
  const fRoom = Math.max(oHole.w * oPhoto.width, oHole.h * oPhoto.height) * 0.85 + Math.max(oPhoto.width, oPhoto.height) * 0.05
  const fLeft = Math.max(0, oHole.x * oPhoto.width - fRoom)
  const fTop = Math.max(0, oHole.y * oPhoto.height - fRoom)
  const oLooked = { x: fLeft, y: fTop, w: Math.min(oPhoto.width, (oHole.x + oHole.w) * oPhoto.width + fRoom) - fLeft, h: Math.min(oPhoto.height, (oHole.y + oHole.h) * oPhoto.height + fRoom) - fTop }
  const fScale = Math.min(1, Math.sqrt(MOST_LOOKED / (oLooked.w * oLooked.h)))
  const w = Math.max(16, Math.round(oLooked.w * fScale))
  const h = Math.max(16, Math.round(oLooked.h * fScale))
  const oSheet = borrow(w, h, bWide)
  const oPen = penOf(oSheet, bWide)
  drawFixed(oPen, oPhoto, aFixes, oLooked, w, h)
  const oPixels = oPen.getImageData(0, 0, w, h)
  const oMask = borrow(w, h, false)
  const oMaskPen = penOf(oMask, false)
  oMaskPen.setTransform(1, 0, 0, 1, -oLooked.x * fScale, -oLooked.y * fScale)
  paintPass(oMaskPen, { ...oPass, size: oPass.size * 1.06, soft: 0.14 }, oPhoto.width * fScale, oPhoto.height * fScale, goesAround(oPass, fRatio))
  const aMask = oMaskPen.getImageData(0, 0, w, h).data
  const aHole = Uint8ClampedArray.from({ length: w * h }, (_, i) => aMask[i * 4 + 3])
  giveBack(oMask)
  const { data: aDone, failed: sFailed } = await ask({ pixels: { w, h, data: oPixels.data }, hole: aHole, seed: iSeed })
  if (sFailed) throw new Error(sFailed)
  if (!aDone) throw new Error('No hay bastante foto alrededor para rellenar eso. Prueba con una zona más pequeña.')

  // Only the hole: the rest is already in the photo
  const iX = Math.max(0, Math.floor((oHole.x * oPhoto.width - oLooked.x) * fScale))
  const iY = Math.max(0, Math.floor((oHole.y * oPhoto.height - oLooked.y) * fScale))
  const iWide = Math.min(w - iX, Math.ceil(oHole.w * oPhoto.width * fScale) + 1)
  const iHigh = Math.min(h - iY, Math.ceil(oHole.h * oPhoto.height * fScale) + 1)
  for (let i = 0; i < w * h; i++) aDone[i * 4 + 3] = aHole[i] ? oPixels.data[i * 4 + 3] : 0
  oPixels.data.set(aDone)
  const oPatch = new OffscreenCanvas(iWide, iHigh)
  penOf(oPatch, bWide).putImageData(oPixels, -iX, -iY)
  giveBack(oSheet)
  return { sheet: oPatch, box: { x: (oLooked.x + iX / fScale) / oPhoto.width, y: (oLooked.y + iY / fScale) / oPhoto.height, w: iWide / fScale / oPhoto.width, h: iHigh / fScale / oPhoto.height } }
}

/** The same photo moved by `oAway`, in fractions of it, only where the finger has been. */
export function clonePatch(oPhoto: Source, aFixes: OpenFix[], oPass: Pass, oAway: { x: number; y: number }, bWide: boolean): Patch {
  const oBox = around(oPass.points, oPass.size * 0.52, (oPass.size * 0.52 * oPhoto.width) / oPhoto.height)
  const fScale = Math.min(1, Math.sqrt(MOST_COPIED / (oBox.w * oPhoto.width * oBox.h * oPhoto.height)))
  const oPatch = new OffscreenCanvas(Math.max(1, Math.round(oBox.w * oPhoto.width * fScale)), Math.max(1, Math.round(oBox.h * oPhoto.height * fScale)))
  const oPen = penOf(oPatch, bWide)
  oPen.setTransform(oPatch.width / oBox.w, 0, 0, oPatch.height / oBox.h, (-oBox.x * oPatch.width) / oBox.w, (-oBox.y * oPatch.height) / oBox.h)
  const oMask = borrow(oPatch.width, oPatch.height, false)
  const oMaskPen = penOf(oMask, false)
  const fWhole = oPatch.width / oBox.w
  const fTall = oPatch.height / oBox.h
  oMaskPen.setTransform(1, 0, 0, 1, -oBox.x * fWhole, -oBox.y * fTall)
  paintPass(oMaskPen, oPass, fWhole, fTall)
  oPen.setTransform(1, 0, 0, 1, 0, 0)
  drawFixed(oPen, oPhoto, aFixes, { x: (oBox.x - oAway.x) * oPhoto.width, y: (oBox.y - oAway.y) * oPhoto.height, w: oBox.w * oPhoto.width, h: oBox.h * oPhoto.height }, oPatch.width, oPatch.height)
  oPen.globalCompositeOperation = 'destination-in'
  oPen.drawImage(oMask, 0, 0)
  giveBack(oMask)
  return { sheet: oPatch, box: oBox }
}
