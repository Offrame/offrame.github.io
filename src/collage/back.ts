/* What is behind everything in a project. It is painted small, because nothing in it has an edge. */

import { penOf } from '../engine/colour'
import type { Back } from '../project/model'

type Sheet = HTMLCanvasElement
const SIDE = 640
const sheet = (w: number, h: number): Sheet => {
  const oSheet = document.createElement('canvas')
  oSheet.width = Math.max(1, Math.round(w))
  oSheet.height = Math.max(1, Math.round(h))
  return oSheet
}

/** A photo that covers the page and is so out of focus that only its colours are left. Made very small and enlarged by
    doubling it, each time with its points blended, it comes out as smooth as with a real blur. */
function softened(oPhoto: CanvasImageSource & { width: number; height: number }, fAspect: number, iBlur: number, bWide: boolean): Sheet {
  const fLong = Math.max(3, 40 * (1 - iBlur / 100) ** 1.4 + 3)
  let oNow = sheet(fAspect >= 1 ? SIDE : SIDE * fAspect, fAspect >= 1 ? SIDE / fAspect : SIDE)
  const fScale = Math.max(oNow.width / oPhoto.width, oNow.height / oPhoto.height)
  penOf(oNow, bWide).drawImage(oPhoto, (oNow.width - oPhoto.width * fScale) / 2, (oNow.height - oPhoto.height * fScale) / 2, oPhoto.width * fScale, oPhoto.height * fScale)
  const resized = (w: number, h: number): void => {
    const oNext = sheet(w, h)
    const oPen = penOf(oNext, bWide)
    oPen.imageSmoothingQuality = 'high'
    // A little further out on every side, so that the rim has something to blend with
    oPen.drawImage(oNow, 0, 0, oNext.width, oNext.height)
    oNow.width = oNow.height = 1
    oNow = oNext
  }
  while (Math.max(oNow.width, oNow.height) > fLong * 2) resized(oNow.width / 2, oNow.height / 2)
  resized(fAspect >= 1 ? fLong : fLong * fAspect, fAspect >= 1 ? fLong / fAspect : fLong)
  while (Math.max(oNow.width, oNow.height) < SIDE) resized(oNow.width * 2, oNow.height * 2)
  return oNow
}
/** What is behind a piece of a film is the piece itself, which changes all the time: here, only what is there until it comes. */
function dark(): HTMLCanvasElement {
  const oSheet = sheet(1, 1)
  const oPen = oSheet.getContext('2d')!
  oPen.fillRect(0, 0, 1, 1)
  return oSheet
}
export function paintBack(oBack: Back, fAspect: number, bWide: boolean, oPhoto?: CanvasImageSource & { width: number; height: number }): Sheet {
  if (oBack.kind === 'soft') return oPhoto ? softened(oPhoto, fAspect, oBack.blur, bWide) : sheet(1, 1)
  if (oBack.kind === 'self') return dark()
  const bPlain = oBack.kind === 'colour'
  const oSheet = bPlain ? sheet(4, 4) : sheet(fAspect >= 1 ? SIDE : SIDE * fAspect, fAspect >= 1 ? SIDE / fAspect : SIDE)
  const oPen = penOf(oSheet, bWide)
  const { width: w, height: h } = oSheet
  if (oBack.kind === 'colour') oPen.fillStyle = oBack.colour
  else {
    const fTurn = (oBack.angle * Math.PI) / 180
    const fHalf = (Math.abs(Math.cos(fTurn)) * w + Math.abs(Math.sin(fTurn)) * h) / 2
    const oFade = oPen.createLinearGradient(w / 2 - Math.cos(fTurn) * fHalf, h / 2 - Math.sin(fTurn) * fHalf, w / 2 + Math.cos(fTurn) * fHalf, h / 2 + Math.sin(fTurn) * fHalf)
    oBack.colours.forEach((sColour, i) => oFade.addColorStop(i / Math.max(1, oBack.colours.length - 1), sColour))
    oPen.fillStyle = oFade
  }
  oPen.fillRect(0, 0, w, h)
  return oSheet
}
