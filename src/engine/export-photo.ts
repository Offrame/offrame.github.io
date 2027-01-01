/* Full size export, one layer at a time. Only the page being built and the layer in hand are in
   memory, so a project with thirty layers needs the same as one with two. */

import { roomOf } from '../collage/collage'
import { drawFixed, type OpenFix } from '../fill/patch'
import { penOf } from './colour'
import { intoLayer, overlap, seenThrough, tilesFor, WHOLE } from './recipe'
import { reachAround, smallSize, type Around, type Faded, type Look, type Renderer } from './renderer'
import { reachOf } from './tone'

/** A picture that is whole in memory: a photo that was opened, or a sheet that was painted. */
export type Whole = ImageBitmap | HTMLCanvasElement
export interface SourceLayer {
  /** Opened when its turn comes and closed straight after. What is painted, and not opened, is done as wide as it will
      be seen. Without it, the layer changes what is under it. */
  open?: (iWide: number) => Promise<Whole>
  /** What was put right in it, which goes on top of each piece. */
  fixes?: () => Promise<OpenFix[]>
  /** Paints the mask at the size that is asked for. One that is of the page does not go with the layer. */
  mask?: { paint: (iLongest: number) => OffscreenCanvas; inverse: boolean; page?: boolean }
  look: Look
  faded?: Faded
}
export type PhotoType = 'image/jpeg' | 'image/png' | 'image/webp'
export interface PhotoOutput {
  w: number
  h: number
  type: PhotoType
  quality?: number
}
const TILE = 2048
const MASK_SIDE = 4096
const breathe = (): Promise<void> => new Promise((fnResolve) => setTimeout(fnResolve))
export const release = (...aCanvases: (OffscreenCanvas | HTMLCanvasElement)[]): void => aCanvases.forEach((oCanvas) => (oCanvas.width = oCanvas.height = 1))
const shut = (oPicture?: Whole): void => (oPicture && 'close' in oPicture ? oPicture.close() : oPicture && release(oPicture))

/** What surrounds each point of a whole picture, whatever its size. */
export function aroundOf(oRenderer: Renderer, oPicture: Whole | OffscreenCanvas, fReach = 1, aFixes: OpenFix[] = []): Around {
  const { w: iWide, h: iHigh } = smallSize(oPicture.width, oPicture.height)
  const oSmall = new OffscreenCanvas(iWide, iHigh)
  drawFixed(penOf(oSmall, oRenderer.wide), oPicture, aFixes, { x: 0, y: 0, w: oPicture.width, h: oPicture.height }, iWide, iHigh)
  const oTexture = oRenderer.upload(oSmall)
  const oAround = oRenderer.around(oTexture, iWide, iHigh, fReach)
  oRenderer.forget(oTexture)
  release(oSmall)
  return oAround
}

/** A page that is to be changed, as it is now. */
export function pageAgain(oPage: OffscreenCanvas, bWide: boolean): OffscreenCanvas {
  const oCopy = new OffscreenCanvas(oPage.width, oPage.height)
  penOf(oCopy, bWide).drawImage(oPage, 0, 0)
  return oCopy
}
/** Of what a group has done to the page, only a part is left: the rest is what there was before it. */
export function fadeBack(oPage: OffscreenCanvas, oWas: OffscreenCanvas, fShare: number, bWide: boolean): void {
  const oPen = penOf(oPage, bWide)
  oPen.save()
  oPen.setTransform(1, 0, 0, 1, 0, 0)
  oPen.globalCompositeOperation = 'destination-in'
  oPen.fillStyle = `rgb(0 0 0 / ${fShare})`
  oPen.fillRect(0, 0, oPage.width, oPage.height)
  oPen.globalCompositeOperation = 'lighter'
  oPen.globalAlpha = 1 - fShare
  oPen.drawImage(oWas, 0, 0)
  oPen.restore()
  release(oWas)
}
/** Builds the whole picture. `sPaper` is the colour behind it; without one, what is see-through stays so. With a page that
    is already begun, it goes on from it. */
export async function composePhoto(oRenderer: Renderer, aLayers: SourceLayer[], oSize: { w: number; h: number }, sPaper?: string, onProgress: (fDone: number) => void = () => {}, oStop?: AbortSignal, iSide = TILE, oStart?: OffscreenCanvas): Promise<OffscreenCanvas> {
  let oPage = oStart ?? new OffscreenCanvas(oSize.w, oSize.h)
  if (sPaper) {
    const oPen = penOf(oPage, oRenderer.wide)
    oPen.fillStyle = sPaper
    oPen.fillRect(0, 0, oSize.w, oSize.h)
  }
  const fAspect = oSize.w / oSize.h
  const iLongest = Math.max(oSize.w, oSize.h)
  const aTiles = tilesFor(oSize.w, oSize.h, iSide)
  const oBack = new OffscreenCanvas(1, 1)
  const oPiece = new OffscreenCanvas(1, 1)
  let oTexture: WebGLTexture | undefined
  let iDone = 0
  let oFaded: { by: Faded; was: OffscreenCanvas } | undefined

  for (const oLayer of [...aLayers, undefined]) {
    oStop?.throwIfAborted()
    if (oFaded && oLayer?.faded?.id !== oFaded.by.id) {
      fadeBack(oPage, oFaded.was, oFaded.by.share, oRenderer.wide)
      oFaded = undefined
    }
    if (!oLayer) break
    if (oLayer.faded && !oFaded) oFaded = { by: oLayer.faded, was: pageAgain(oPage, oRenderer.wide) }
    const { tone: oTone, box: oBox } = oLayer.look
    const oPath = intoLayer(oLayer.look, fAspect)
    const oRoom = roomOf(oLayer.look, fAspect)
    const oWide = { w: oBox.w * oSize.w, h: oBox.h * oSize.h }
    const oPicture = await oLayer.open?.(Math.ceil(oWide.w))
    const aFixes = (await oLayer.fixes?.()) ?? []
    const fReach = reachAround(oLayer.look)
    const oAround = fReach ? aroundOf(oRenderer, oPicture ?? oPage, fReach, aFixes) : undefined
    const oMaskSheet = oLayer.mask?.paint(Math.min(MASK_SIDE, oLayer.mask.page ? iLongest : Math.ceil(Math.max(oWide.w, oWide.h))))
    const oMask = oMaskSheet && { texture: oRenderer.upload(oMaskSheet), inverse: oLayer.mask!.inverse, page: oLayer.mask!.page }
    if (oMaskSheet) release(oMaskSheet)
    // A picture that is shown smaller than it is gets shrunk with care first; the rest is left to the chip
    const fShrink = oPicture ? Math.min(1, oWide.w / oPicture.width) : 1
    // An adjustment that looks at the neighbours has to see them as they were, so it paints on a page of its own
    const iRim = oPicture || !reachOf(oTone) ? 0 : Math.ceil(reachOf(oTone) * iLongest) + 2
    const oNext = iRim ? new OffscreenCanvas(oSize.w, oSize.h) : oPage
    const oNextPen = penOf(oNext, oRenderer.wide)
    for (const oTile of aTiles) {
      const iLeft = Math.max(0, oTile.x - iRim)
      const iTop = Math.max(0, oTile.y - iRim)
      const iWide = Math.min(oSize.w, oTile.x + oTile.w + iRim) - iLeft
      const iHigh = Math.min(oSize.h, oTile.y + oTile.h + iRim) - iTop
      const oView = { x: iLeft / oSize.w, y: iTop / oSize.h, w: iWide / oSize.w, h: iHigh / oSize.h }
      // What falls outside its cell is not even looked at
      const oShown = overlap(oRoom, oView)
      const oSeen = oShown && seenThrough(oPath, oShown)
      if (oSeen) {
        const oPart = oPicture ? cut(oPicture, aFixes, oSeen, fShrink, reachOf(oTone), oPiece, oRenderer.wide) : WHOLE
        if (oPicture) oTexture = oRenderer.upload(oPiece, oTexture)
        oBack.width = iWide
        oBack.height = iHigh
        penOf(oBack, oRenderer.wide).drawImage(oPage, -iLeft, -iTop)
        oRenderer.resize(iWide, iHigh)
        oRenderer.draw([{ texture: oPicture && oTexture, look: oLayer.look, part: oPart, mask: oMask, around: oAround }], { view: oView, aspect: fAspect, backdrop: oBack })
        oNextPen.clearRect(oTile.x, oTile.y, oTile.w, oTile.h)
        oNextPen.drawImage(oRenderer.canvas, oTile.x - iLeft, oTile.y - iTop, oTile.w, oTile.h, oTile.x, oTile.y, oTile.w, oTile.h)
      }
      onProgress(++iDone / (aLayers.length * aTiles.length))
      await breathe()
      if (oStop?.aborted) break
    }
    if (oNext !== oPage) {
      release(oPage)
      oPage = oNext
    }
    shut(oPicture)
    aFixes.forEach(({ image: oImage }) => oImage.close())
    oRenderer.forget(oMask?.texture)
    oRenderer.forgetAround(oAround)
  }
  oRenderer.forget(oTexture)
  oRenderer.resize(1, 1)
  release(oBack, oPiece)
  if (oStop?.aborted) release(oPage, ...(oFaded ? [oFaded.was] : []))
  oStop?.throwIfAborted()
  return oPage
}
/** Puts in `oPiece` what is seen of a picture, in whole pixels and with enough around it for two pieces side by side
    to meet without a seam. Says which part of the picture it is. */
function cut(oPicture: Whole, aFixes: OpenFix[], oSeen: { x: number; y: number; w: number; h: number }, fShrink: number, fReach: number, oPiece: OffscreenCanvas, bWide: boolean): { x: number; y: number; w: number; h: number } {
  const iPad = Math.ceil(2 / fShrink + fReach * Math.max(oPicture.width, oPicture.height))
  const iLeft = Math.max(0, Math.floor(oSeen.x * oPicture.width) - iPad)
  const iTop = Math.max(0, Math.floor(oSeen.y * oPicture.height) - iPad)
  const iWide = Math.min(oPicture.width, Math.ceil((oSeen.x + oSeen.w) * oPicture.width) + iPad) - iLeft
  const iHigh = Math.min(oPicture.height, Math.ceil((oSeen.y + oSeen.h) * oPicture.height) + iPad) - iTop
  // A sheet that leans can show much more of itself than what fits: then the piece is made smaller
  const fScale = Math.min(fShrink, MASK_SIDE / Math.max(iWide, iHigh))
  oPiece.width = Math.max(1, Math.round(iWide * fScale))
  oPiece.height = Math.max(1, Math.round(iHigh * fScale))
  drawFixed(penOf(oPiece, bWide), oPicture, aFixes, { x: iLeft, y: iTop, w: iWide, h: iHigh }, oPiece.width, oPiece.height)
  return { x: iLeft / oPicture.width, y: iTop / oPicture.height, w: iWide / oPicture.width, h: iHigh / oPicture.height }
}

export async function exportPhoto(oRenderer: Renderer, aLayers: SourceLayer[], oOutput: PhotoOutput, onProgress?: (fDone: number) => void): Promise<Blob> {
  const oPage = await composePhoto(oRenderer, aLayers, oOutput, oOutput.type === 'image/jpeg' ? '#fff' : undefined, onProgress)
  const oBlob = await oPage.convertToBlob({ type: oOutput.type, quality: oOutput.quality })
  release(oPage)
  return oBlob
}
