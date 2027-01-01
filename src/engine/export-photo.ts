/* Full size export, one layer at a time. Only the page being built and the layer in hand are in
   memory, so a project with thirty layers needs the same as one with two. */

import { intoLayer, seenThrough, tilesFor, type Look } from './recipe'
import type { Renderer } from './renderer'

export interface SourceLayer {
  /** Opened when its turn comes and closed straight after. Without it, the layer changes what is under it. */
  open?: () => Promise<ImageBitmap>
  /** Paints the mask at the size that is asked for. */
  mask?: { paint: (iLongest: number) => OffscreenCanvas; inverse: boolean }
  look: Look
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
const pen = (oCanvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D => {
  const oPen = oCanvas.getContext('2d')
  if (!oPen) throw new Error('No hay memoria para una foto de este tamaño.')
  oPen.imageSmoothingQuality = 'high'
  return oPen
}
const breathe = (): Promise<void> => new Promise((fnResolve) => setTimeout(fnResolve))
export const release = (...aCanvases: OffscreenCanvas[]): void => aCanvases.forEach((oCanvas) => (oCanvas.width = oCanvas.height = 1))

/** Builds the whole picture. `sPaper` is the colour behind it; without one, what is see-through stays so. */
export async function composePhoto(oRenderer: Renderer, aLayers: SourceLayer[], oSize: { w: number; h: number }, sPaper?: string, onProgress: (fDone: number) => void = () => {}, oStop?: AbortSignal): Promise<OffscreenCanvas> {
  const oPage = new OffscreenCanvas(oSize.w, oSize.h)
  const oPagePen = pen(oPage)
  if (sPaper) {
    oPagePen.fillStyle = sPaper
    oPagePen.fillRect(0, 0, oSize.w, oSize.h)
  }
  const fAspect = oSize.w / oSize.h
  const aTiles = tilesFor(oSize.w, oSize.h, TILE)
  const oBack = new OffscreenCanvas(1, 1)
  const oPiece = new OffscreenCanvas(1, 1)
  let oTexture: WebGLTexture | undefined
  let iDone = 0

  for (const oLayer of aLayers) {
    oStop?.throwIfAborted()
    const oPath = intoLayer(oLayer.look, fAspect)
    const oWide = { w: oLayer.look.box.w * oSize.w, h: oLayer.look.box.h * oSize.h }
    const oPicture = await oLayer.open?.()
    const oMaskSheet = oLayer.mask?.paint(Math.min(MASK_SIDE, Math.ceil(Math.max(oWide.w, oWide.h))))
    const oMask = oMaskSheet && { texture: oRenderer.upload(oMaskSheet), inverse: oLayer.mask!.inverse }
    if (oMaskSheet) release(oMaskSheet)
    // A picture that is shown smaller than it is gets shrunk with care first; the rest is left to the chip
    const fShrink = oPicture ? Math.min(1, oWide.w / oPicture.width) : 1
    for (const oTile of aTiles) {
      const oView = { x: oTile.x / oSize.w, y: oTile.y / oSize.h, w: oTile.w / oSize.w, h: oTile.h / oSize.h }
      const oSeen = seenThrough(oPath, oView)
      if (oSeen) {
        let oPart = oSeen
        if (oPicture) {
          // Whole pixels, and a little more than what is seen, so that two pieces side by side meet without a seam
          const iPad = Math.ceil(2 / fShrink)
          const iLeft = Math.max(0, Math.floor(oSeen.x * oPicture.width) - iPad)
          const iTop = Math.max(0, Math.floor(oSeen.y * oPicture.height) - iPad)
          const iWide = Math.min(oPicture.width, Math.ceil((oSeen.x + oSeen.w) * oPicture.width) + iPad) - iLeft
          const iHigh = Math.min(oPicture.height, Math.ceil((oSeen.y + oSeen.h) * oPicture.height) + iPad) - iTop
          oPart = { x: iLeft / oPicture.width, y: iTop / oPicture.height, w: iWide / oPicture.width, h: iHigh / oPicture.height }
          oPiece.width = Math.max(1, Math.round(iWide * fShrink))
          oPiece.height = Math.max(1, Math.round(iHigh * fShrink))
          pen(oPiece).drawImage(oPicture, iLeft, iTop, iWide, iHigh, 0, 0, oPiece.width, oPiece.height)
          oTexture = oRenderer.upload(oPiece, oTexture)
        }
        oBack.width = oTile.w
        oBack.height = oTile.h
        pen(oBack).drawImage(oPage, -oTile.x, -oTile.y)
        oRenderer.resize(oTile.w, oTile.h)
        oRenderer.draw([{ texture: oPicture && oTexture, look: oLayer.look, part: oPart, mask: oMask }], { view: oView, aspect: fAspect, backdrop: oBack })
        oPagePen.clearRect(oTile.x, oTile.y, oTile.w, oTile.h)
        oPagePen.drawImage(oRenderer.canvas, oTile.x, oTile.y)
      }
      onProgress(++iDone / (aLayers.length * aTiles.length))
      await breathe()
      if (oStop?.aborted) break
    }
    oPicture?.close()
    if (oMask) oRenderer.forget(oMask.texture)
  }
  if (oTexture) oRenderer.forget(oTexture)
  oRenderer.resize(1, 1)
  release(oBack, oPiece)
  if (oStop?.aborted) release(oPage)
  oStop?.throwIfAborted()
  return oPage
}

export async function exportPhoto(oRenderer: Renderer, aLayers: SourceLayer[], oOutput: PhotoOutput, onProgress?: (fDone: number) => void): Promise<Blob> {
  const oPage = await composePhoto(oRenderer, aLayers, oOutput, oOutput.type === 'image/jpeg' ? '#fff' : undefined, onProgress)
  const oBlob = await oPage.convertToBlob({ type: oOutput.type, quality: oOutput.quality })
  release(oPage)
  return oBlob
}
