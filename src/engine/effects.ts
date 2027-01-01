/* What can be done with the shape of something: blur it, drag it along or make it grow. The blur is ours because each
   browser understands its own differently, and then what is seen would not be what comes out. */

import { penOf } from './colour'
import { borrow, giveBack, type Sheet } from './sheets'

type Pen = OffscreenCanvasRenderingContext2D

/** The shape of a sheet in a single colour. */
export function tinted(oFrom: Sheet, sColour: string, bLively: boolean): Sheet {
  const oSheet = borrow(oFrom.width, oFrom.height, bLively)
  const oPen = penOf(oSheet, bLively)
  oPen.drawImage(oFrom, 0, 0)
  oPen.globalCompositeOperation = 'source-in'
  oPen.fillStyle = sColour
  oPen.fillRect(0, 0, oSheet.width, oSheet.height)
  oPen.globalCompositeOperation = 'source-over'
  return oSheet
}
/** Drags a shape along. Each step doubles how far it has gone, so that a long way takes as few as a short one. */
export function extrude(oFrom: Sheet, sColour: string, oFar: { x: number; y: number }, bLively: boolean): Sheet {
  let oNow = tinted(oFrom, sColour, bLively)
  const iSteps = Math.ceil(Math.hypot(oFar.x, oFar.y))
  if (!iSteps) return oNow
  const oStep = { x: oFar.x / iSteps, y: oFar.y / iSteps }
  for (let iDone = 0; iDone < iSteps; ) {
    const iNext = Math.min(iDone + 1, iSteps - iDone)
    const oOther = borrow(oFrom.width, oFrom.height, bLively)
    const oPen = penOf(oOther, bLively)
    oPen.drawImage(oNow, 0, 0)
    oPen.drawImage(oNow, Math.round(oStep.x * iNext), Math.round(oStep.y * iNext))
    giveBack(oNow)
    oNow = oOther
    iDone += iNext
  }
  return oNow
}

/** Paints the blurred shape of a sheet. It is worked out in small, which for something blurred is the same. */
export function soften(oPen: Pen, oFrom: Sheet, fBlur: number, sColour: string, fOpacity: number, fGain: number, fX: number, fY: number): void {
  const fShrink = Math.max(1, fBlur / 1.7)
  const w = Math.max(1, Math.ceil(oFrom.width / fShrink))
  const h = Math.max(1, Math.ceil(oFrom.height / fShrink))
  const oSmall = shrunk(oFrom, w, h)
  const oSmallPen = oSmall.getContext('2d', { willReadFrequently: true })!
  const oPixels = oSmallPen.getImageData(0, 0, w, h)
  const aAlpha = new Float32Array(w * h)
  for (let i = 0; i < aAlpha.length; i++) aAlpha[i] = oPixels.data[i * 4 + 3]
  if (fBlur > 0.3) blur(aAlpha, w, h, fBlur / fShrink)
  const [iRed, iGreen, iBlue] = [1, 3, 5].map((i) => parseInt(sColour.slice(i, i + 2), 16))
  for (let i = 0; i < aAlpha.length; i++) {
    oPixels.data[i * 4] = iRed
    oPixels.data[i * 4 + 1] = iGreen
    oPixels.data[i * 4 + 2] = iBlue
    // Turning it up does not cut it off: it gets closer and closer to full
    oPixels.data[i * 4 + 3] = fGain === 1 ? aAlpha[i] + 0.5 : 255 * (1 - Math.exp((-aAlpha[i] / 255) * fGain)) + 0.5
  }
  oSmallPen.putImageData(oPixels, 0, 0)
  oPen.save()
  oPen.globalAlpha = fOpacity
  oPen.imageSmoothingQuality = 'high'
  oPen.drawImage(oSmall, fX, fY, oFrom.width, oFrom.height)
  oPen.restore()
}
/** A sheet that is read from all the time works better if it is always the same one. */
let oReader: Sheet | undefined
function shrunk(oFrom: Sheet, w: number, h: number): Sheet {
  oReader ??= document.createElement('canvas')
  let oNow = oFrom
  const aUsed: Sheet[] = []
  // By halves: to do it in one go is to leave out most of the points
  while (oNow.width > w * 2.2) {
    const oHalf = borrow(Math.ceil(oNow.width / 2), Math.ceil(oNow.height / 2), false)
    oHalf.getContext('2d')!.drawImage(oNow, 0, 0, oHalf.width, oHalf.height)
    aUsed.push(oHalf)
    oNow = oHalf
  }
  oReader.width = w
  oReader.height = h
  oReader.getContext('2d', { willReadFrequently: true })!.drawImage(oNow, 0, 0, w, h)
  giveBack(...aUsed)
  return oReader
}
/** Three averages in a row are, to the eye, a true blur. */
function blur(aValues: Float32Array, w: number, h: number, fBlur: number, bHold = false): void {
  const fIdeal = Math.sqrt((12 * fBlur * fBlur) / 3 + 1)
  const iLow = Math.floor(fIdeal) - (Math.floor(fIdeal) % 2 ? 0 : 1)
  const iFew = Math.round((12 * fBlur * fBlur - 3 * iLow * iLow - 12 * iLow - 9) / (-4 * iLow - 4))
  const aOther = new Float32Array(Math.max(w, h))
  for (let iPass = 0; iPass < 3; iPass++) {
    const iReach = ((iPass < iFew ? iLow : iLow + 2) - 1) / 2
    for (let y = 0; y < h; y++) average(aValues, aOther, y * w, 1, w, iReach, bHold)
    for (let x = 0; x < w; x++) average(aValues, aOther, x, w, h, iReach, bHold)
  }
}
function average(aValues: Float32Array, aOther: Float32Array, iStart: number, iStep: number, iCount: number, iReach: number, bHold: boolean): void {
  let fSum = 0
  // Out of the sheet there is nothing or, when that would not be true, what there is at its edge
  const at = (i: number): number => (i >= 0 && i < iCount ? aValues[iStart + i * iStep] : bHold ? aValues[iStart + (i < 0 ? 0 : iCount - 1) * iStep] : 0)
  for (let i = -iReach; i <= iReach; i++) fSum += at(i)
  for (let i = 0; i < iCount; i++) {
    aOther[i] = fSum / (iReach * 2 + 1)
    fSum += at(i + iReach + 1) - at(i - iReach)
  }
  for (let i = 0; i < iCount; i++) aValues[iStart + i * iStep] = aOther[i]
}

// ---- Growing -----------------------------------------------------------------------------------

/** How far each point is from a shape, worked out on a small copy: seen large it is still smooth. */
export interface Distance {
  w: number
  h: number
  /** In points of the small copy. */
  far: Float32Array
  /** Points of the small copy that the margin takes up on each side. */
  rim: number
}
export const DISTANCE_SIDE = 720
/** Exact distances, one line at a time: first down and then across. */
export function distanceFrom(oShape: Sheet, fRoom: number): Distance {
  const fScale = Math.min(1, DISTANCE_SIDE / Math.max(oShape.width, oShape.height))
  const iWide = Math.max(1, Math.round(oShape.width * fScale))
  const iHigh = Math.max(1, Math.round(oShape.height * fScale))
  const iRim = Math.ceil(fRoom * Math.max(iWide, iHigh)) + 2
  const w = iWide + iRim * 2
  const h = iHigh + iRim * 2
  const oSmall = shrunk(oShape, iWide, iHigh)
  const aPixels = oSmall.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, iWide, iHigh).data
  const aFar = new Float32Array(w * h).fill(1e9)
  for (let y = 0; y < iHigh; y++)
    for (let x = 0; x < iWide; x++) {
      const fIn = aPixels[(y * iWide + x) * 4 + 3] / 255
      // A point that is half full has the edge going through it
      if (fIn > 0.04) aFar[(y + iRim) * w + x + iRim] = Math.max(0, 0.5 - fIn) ** 2
    }
  const aLine = new Float64Array(Math.max(w, h))
  const aFeet = new Int32Array(aLine.length)
  const aEnds = new Float64Array(aLine.length + 1)
  const line = (iStart: number, iStep: number, iCount: number): void => {
    for (let i = 0; i < iCount; i++) aLine[i] = aFar[iStart + i * iStep]
    let iLast = 0
    aFeet[0] = 0
    aEnds[0] = -Infinity
    aEnds[1] = Infinity
    for (let i = 1; i < iCount; i++) {
      let fMeet = (aLine[i] + i * i - (aLine[aFeet[iLast]] + aFeet[iLast] ** 2)) / (2 * i - 2 * aFeet[iLast])
      while (fMeet <= aEnds[iLast]) {
        iLast--
        fMeet = (aLine[i] + i * i - (aLine[aFeet[iLast]] + aFeet[iLast] ** 2)) / (2 * i - 2 * aFeet[iLast])
      }
      aFeet[++iLast] = i
      aEnds[iLast] = fMeet
      aEnds[iLast + 1] = Infinity
    }
    let iFoot = 0
    for (let i = 0; i < iCount; i++) {
      while (aEnds[iFoot + 1] < i) iFoot++
      aFar[iStart + i * iStep] = (i - aFeet[iFoot]) ** 2 + aLine[aFeet[iFoot]]
    }
  }
  for (let x = 0; x < w; x++) line(x, w, h)
  for (let y = 0; y < h; y++) line(y * w, 1, w)
  for (let i = 0; i < aFar.length; i++) aFar[i] = Math.sqrt(aFar[i])
  // What is cut out by hand trembles: its outline does not have to
  blur(aFar, w, h, 1.4, true)
  return { w, h, far: aFar, rim: iRim }
}
/** Paints a shape grown by `fGrow`, as a fraction of its longest side. `oBox` is where the shape itself goes. */
export function paintGrown(oPen: Pen, { w: iFrom, h: iDown, far: aFar, rim: iRim }: Distance, fGrow: number, sColour: string, oBox: { x: number; y: number; w: number; h: number }): void {
  const fScale = oBox.w / (iFrom - iRim * 2)
  const fReach = fGrow * Math.max(iFrom - iRim * 2, iDown - iRim * 2)
  const iWide = Math.max(1, Math.round(iFrom * fScale))
  const iHigh = Math.max(1, Math.round(iDown * fScale))
  const oDots = new ImageData(iWide, iHigh)
  const [iRed, iGreen, iBlue] = [1, 3, 5].map((i) => parseInt(sColour.slice(i, i + 2), 16))
  for (let y = 0; y < iHigh; y++) {
    const fY = Math.max(0, Math.min(iDown - 1.001, (y + 0.5) / fScale - 0.5))
    const iY = Math.floor(fY)
    const b = fY - iY
    for (let x = 0; x < iWide; x++) {
      const fX = Math.max(0, Math.min(iFrom - 1.001, (x + 0.5) / fScale - 0.5))
      const iX = Math.floor(fX)
      const a = fX - iX
      const i = iY * iFrom + iX
      const fFar = (aFar[i] * (1 - a) + aFar[i + 1] * a) * (1 - b) + (aFar[i + iFrom] * (1 - a) + aFar[i + iFrom + 1] * a) * b
      const fIn = (fReach - fFar) * fScale + 0.5
      if (fIn <= 0) continue
      const j = (y * iWide + x) * 4
      oDots.data[j] = iRed
      oDots.data[j + 1] = iGreen
      oDots.data[j + 2] = iBlue
      oDots.data[j + 3] = Math.min(1, fIn) * 255
    }
  }
  const oSheet = borrow(iWide, iHigh, false)
  penOf(oSheet, false).putImageData(oDots, 0, 0)
  oPen.drawImage(oSheet, oBox.x - iRim * fScale, oBox.y - iRim * fScale)
  giveBack(oSheet)
}
