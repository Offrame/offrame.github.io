/* Full size export, one layer at a time. Only the page being built and the layer in hand are in
   memory, so a project with thirty layers needs the same as one with two. */

import { overlap, tilesFor, type Look } from './recipe'
import type { Renderer } from './renderer'

export interface SourceLayer {
  /** Opened when its turn comes and closed straight after. */
  open: () => Promise<ImageBitmap>
  look: Look
}
export interface PhotoOutput {
  w: number
  h: number
  type: 'image/jpeg' | 'image/png' | 'image/webp'
  quality?: number
}
const TILE = 2048
const pen = (oCanvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D => {
  const oPen = oCanvas.getContext('2d')
  if (!oPen) throw new Error('No hay memoria para una foto de este tamaño.')
  oPen.imageSmoothingQuality = 'high'
  return oPen
}
const breathe = (): Promise<void> => new Promise((fnResolve) => setTimeout(fnResolve))

export async function exportPhoto(oRenderer: Renderer, aLayers: SourceLayer[], oOutput: PhotoOutput, onProgress: (fDone: number) => void = () => {}): Promise<Blob> {
  const oPage = new OffscreenCanvas(oOutput.w, oOutput.h)
  const oPagePen = pen(oPage)
  oPagePen.fillStyle = '#fff'
  oPagePen.fillRect(0, 0, oOutput.w, oOutput.h)
  const aTiles = tilesFor(oOutput.w, oOutput.h, TILE)
  const oBack = new OffscreenCanvas(1, 1)
  const oPiece = new OffscreenCanvas(1, 1)
  let oTexture: WebGLTexture | undefined
  let iDone = 0

  for (const oLayer of aLayers) {
    const oPicture = await oLayer.open()
    const { box: oBox } = oLayer.look
    for (const oTile of aTiles) {
      const oView = { x: oTile.x / oOutput.w, y: oTile.y / oOutput.h, w: oTile.w / oOutput.w, h: oTile.h / oOutput.h }
      const oShared = overlap(oView, oBox)
      if (oShared) {
        // A little more than the piece itself, so that two pieces side by side meet without a seam
        const fPadX = (2 / oPicture.width) * oBox.w
        const fPadY = (2 / oPicture.height) * oBox.h
        const oWider = overlap({ x: oShared.x - fPadX, y: oShared.y - fPadY, w: oShared.w + fPadX * 2, h: oShared.h + fPadY * 2 }, oBox) ?? oShared
        const oPart = { x: (oWider.x - oBox.x) / oBox.w, y: (oWider.y - oBox.y) / oBox.h, w: oWider.w / oBox.w, h: oWider.h / oBox.h }
        oPiece.width = Math.max(1, Math.round(oWider.w * oOutput.w))
        oPiece.height = Math.max(1, Math.round(oWider.h * oOutput.h))
        pen(oPiece).drawImage(oPicture, oPart.x * oPicture.width, oPart.y * oPicture.height, oPart.w * oPicture.width, oPart.h * oPicture.height, 0, 0, oPiece.width, oPiece.height)
        oBack.width = oTile.w
        oBack.height = oTile.h
        pen(oBack).drawImage(oPage, -oTile.x, -oTile.y)
        oRenderer.resize(oTile.w, oTile.h)
        oTexture = oRenderer.upload(oPiece, oTexture)
        oRenderer.draw([{ texture: oTexture, look: oLayer.look, part: oPart }], oView, oBack)
        oPagePen.drawImage(oRenderer.canvas, oTile.x, oTile.y)
      }
      onProgress(++iDone / (aLayers.length * aTiles.length))
      await breathe()
    }
    oPicture.close()
  }
  if (oTexture) oRenderer.forget(oTexture)
  oRenderer.resize(1, 1)
  for (const oCanvas of [oBack, oPiece]) oCanvas.width = oCanvas.height = 1
  const oBlob = await oPage.convertToBlob({ type: oOutput.type, quality: oOutput.quality })
  oPage.width = oPage.height = 1
  return oBlob
}
