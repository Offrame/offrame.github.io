/* Turns the strokes of a mask into a grey sheet: white shows, black hides. It is painted again at whatever
   size is needed, so that the edge is as fine in the exported photo as in the original. */

import type { Mask, Stroke } from '../project/model'

type Pen = OffscreenCanvasRenderingContext2D
const TIP = 256

/** The tip of the brush: a dot that fades out towards its edge. */
const mTips = new Map<string, OffscreenCanvas>()
function tipOf(fSoft: number, bShows: boolean, fRadius: number): OffscreenCanvas {
  // Even the hardest brush needs one pixel of fade, or its edge comes out in steps
  const fInner = Math.round(Math.max(0, Math.min(1 - fSoft, 1 - 1.5 / Math.max(fRadius, 1.5))) * 50) / 50
  const sName = `${fInner} ${bShows}`
  const oKept = mTips.get(sName)
  if (oKept) return oKept
  const oTip = new OffscreenCanvas(TIP, TIP)
  const oPen = oTip.getContext('2d')!
  const grey = (fShare: number): string => {
    const iValue = Math.round(255 * (bShows ? fShare : 1 - fShare))
    return `rgb(${iValue},${iValue},${iValue})`
  }
  const oFade = oPen.createRadialGradient(TIP / 2, TIP / 2, 0, TIP / 2, TIP / 2, TIP / 2)
  oFade.addColorStop(0, grey(1))
  for (let i = 0; i <= 8; i++) oFade.addColorStop(fInner + (1 - fInner) * (i / 8), grey((1 + Math.cos((Math.PI * i) / 8)) / 2))
  oPen.fillStyle = grey(0)
  oPen.fillRect(0, 0, TIP, TIP)
  oPen.fillStyle = oFade
  oPen.fillRect(0, 0, TIP, TIP)
  if (mTips.size > 40) mTips.clear()
  mTips.set(sName, oTip)
  return oTip
}

/** Paints from one point of a stroke to its end. Each dot only ever adds: going over the same place twice changes nothing. */
export function paintStroke(oPen: Pen, { points: aPoints, size: fSize, soft: fSoft, shows: bShows, area: bArea }: Stroke, iFrom = 0): void {
  const { width: iWide, height: iHigh } = oPen.canvas
  if (bArea) {
    oPen.fillStyle = bShows ? '#fff' : '#000'
    oPen.beginPath()
    for (let i = 0; i < aPoints.length; i += 2) oPen.lineTo(aPoints[i] * iWide, aPoints[i + 1] * iHigh)
    oPen.closePath()
    return oPen.fill()
  }
  const fRadius = Math.max(0.75, (fSize * iWide) / 2)
  const oTip = tipOf(fSoft, bShows, fRadius)
  oPen.globalCompositeOperation = bShows ? 'lighten' : 'darken'
  const dot = (fX: number, fY: number): void => oPen.drawImage(oTip, fX - fRadius, fY - fRadius, fRadius * 2, fRadius * 2)
  const fGap = Math.max(0.5, fRadius * 0.16)
  const iFirst = Math.max(0, iFrom - 1) * 2
  let fX = aPoints[iFirst] * iWide
  let fY = aPoints[iFirst + 1] * iHigh
  dot(fX, fY)
  for (let i = iFirst + 2; i < aPoints.length; i += 2) {
    const fNextX = aPoints[i] * iWide
    const fNextY = aPoints[i + 1] * iHigh
    const iDots = Math.ceil(Math.hypot(fNextX - fX, fNextY - fY) / fGap)
    for (let iDot = 1; iDot <= iDots; iDot++) dot(fX + ((fNextX - fX) * iDot) / iDots, fY + ((fNextY - fY) * iDot) / iDots)
    fX = fNextX
    fY = fNextY
  }
  oPen.globalCompositeOperation = 'source-over'
}

export function paintMask(oSheet: OffscreenCanvas, { from: sFrom, ramp: oRamp, strokes: aStrokes }: Mask): Pen {
  const oPen = oSheet.getContext('2d', { alpha: false })!
  const { width: iWide, height: iHigh } = oSheet
  oPen.globalCompositeOperation = 'source-over'
  if (oRamp) {
    const oFade = oPen.createLinearGradient(oRamp.ax * iWide, oRamp.ay * iHigh, oRamp.bx * iWide, oRamp.by * iHigh)
    for (let i = 0; i <= 10; i++) {
      // An even ramp is seen as having two edges: this one eases in and out
      const iValue = Math.round(255 * ((1 + Math.cos((Math.PI * i) / 10)) / 2))
      oFade.addColorStop(i / 10, `rgb(${iValue},${iValue},${iValue})`)
    }
    oPen.fillStyle = oFade
  } else oPen.fillStyle = sFrom === 'all' ? '#fff' : '#000'
  oPen.fillRect(0, 0, iWide, iHigh)
  for (const oStroke of aStrokes) paintStroke(oPen, oStroke)
  return oPen
}

/** The sheet of a mask, with its longest side as asked. Making one takes longer than painting it: another one can be given. */
export function maskSheet(oMask: Mask, fRatio: number, iLongest: number, oSheet = new OffscreenCanvas(1, 1)): OffscreenCanvas {
  const iWide = Math.max(1, Math.round(fRatio >= 1 ? iLongest : iLongest * fRatio))
  const iHigh = Math.max(1, Math.round(fRatio >= 1 ? iLongest / fRatio : iLongest))
  if (oSheet.width !== iWide) oSheet.width = iWide
  if (oSheet.height !== iHigh) oSheet.height = iHigh
  paintMask(oSheet, oMask)
  return oSheet
}
