/* Several layers made into one photo: what is seen of them, at the size of the page and with its transparency. */

import { composePhoto, release } from '../engine/export-photo'
import type { Box } from '../engine/recipe'
import { Renderer } from '../engine/renderer'
import { cropDoc, startCrop } from './crop'
import { boxAround, groupOf, isOut, membersOf, replaceLayers } from './groups'
import { fitLimits, isMoving, isPlaced, isWide, newId, photoLayer, type Doc, type PhotoLayer } from './model'
import { takePhoto } from './photos'
import { sourcesOf } from './sources'

/** What sticks out of the page is kept, as long as it is not further than this from it. */
const BEYOND = 0.5
const HAIR = 1e-4
const FINE = 2400
/** The part of the page, in whole pixels, where there is something of those layers. */
function roomFor(oDoc: Doc, oBox: Box): Box {
  const [iLeft, iTop] = [Math.floor(Math.max(-BEYOND, oBox.x) * oDoc.w - HAIR), Math.floor(Math.max(-BEYOND, oBox.y) * oDoc.h - HAIR)]
  const iRight = Math.ceil(Math.min(1 + BEYOND, oBox.x + oBox.w) * oDoc.w + HAIR)
  const iBottom = Math.ceil(Math.min(1 + BEYOND, oBox.y + oBox.h) * oDoc.h + HAIR)
  return { x: iLeft, y: iTop, w: Math.max(1, iRight - iLeft), h: Math.max(1, iBottom - iTop) }
}
/** Makes the photo and gives the document with it in the place of the others. */
export async function merge(oDoc: Doc, aIds: string[], sName: string, sOwner: string, onProgress?: (fDone: number) => void): Promise<{ doc: Doc; layer: PhotoLayer; kept: Promise<void> }> {
  const aOwn = oDoc.layers.filter((oLayer) => aIds.includes(oLayer.id))
  const aSeen = aOwn.filter((oLayer) => !isOut(oDoc, oLayer))
  const [oFirst] = aSeen
  if (aSeen.some(isMoving)) throw new Error('Un vídeo no se puede fusionar: dejaría de moverse.')
  // A group that is not whole goes on being one, and it is what fades it
  const sGroup = aOwn.every(({ group: sOwn }) => sOwn === aOwn[0].group) ? aOwn[0].group : undefined
  const bWhole = !!sGroup && membersOf(oDoc, sGroup).length === aOwn.length
  // Shadows and outlines stick out of the frame
  const oBox = boxAround(oDoc, aSeen.filter(isPlaced), true)
  if (!oBox) throw new Error(aSeen.length ? 'Un ajuste solo se puede fusionar con las capas que cambia.' : 'Todo lo que has elegido está oculto.')
  // With the photo of the bottom, the result is as large as the page: what cannot be seen of it is not worth keeping
  const bFloor = oFirst === oDoc.layers[0] && oFirst.kind === 'photo'
  const oRoom = bFloor ? { x: 0, y: 0, w: oDoc.w, h: oDoc.h } : roomFor(oDoc, oBox)
  const { groups: aGroups, back: _back, grid: _grid, ...oBare } = oDoc
  const oPart: Doc = { ...oBare, layers: aSeen, ...(bWhole && { groups: aGroups }) }
  const oView = cropDoc(oPart, { ...startCrop(oPart), at: { x: oRoom.x + oRoom.w / 2, y: oRoom.y + oRoom.h / 2 }, w: oRoom.w, h: oRoom.h })
  // On a small page, letters and drawings would lose on the screen what they have
  const fScale = Math.max(1, Math.min(2, FINE / Math.max(oDoc.w, oDoc.h)))
  const oRenderer = new Renderer(undefined, isWide(oDoc))
  try {
    const oPage = await composePhoto(oRenderer, sourcesOf(oView), fitLimits(Math.round(oRoom.w * fScale), Math.round(oRoom.h * fScale)), undefined, onProgress)
    const oBlob = await oPage.convertToBlob({ type: 'image/png' })
    release(oPage)
    const oPicture = await takePhoto(new File([oBlob], 'fusion.png', { type: 'image/png' }), newId(), sOwner)
    const oLayer: PhotoLayer = { ...photoLayer(sName, oPicture.id, oRoom.w / oRoom.h, { x: (oRoom.x + oRoom.w / 2) / oDoc.w, y: (oRoom.y + oRoom.h / 2) / oDoc.h, w: oRoom.w / oDoc.w }), locked: bFloor && oFirst.locked }
    return { doc: replaceLayers(oDoc, aIds, oLayer), layer: oLayer, kept: oPicture.kept }
  } finally {
    oRenderer.dispose()
  }
}
/** What the result will be called. */
export const mergedName = (oDoc: Doc, aIds: string[]): string => {
  const aOwn = oDoc.layers.filter((oLayer) => aIds.includes(oLayer.id))
  const oGroup = groupOf(oDoc, aOwn[0]?.group)
  return oGroup && aOwn.every(({ group: sGroup }) => sGroup === oGroup.id) && membersOf(oDoc, oGroup.id).length === aOwn.length ? oGroup.name : aOwn[0] === oDoc.layers[0] ? aOwn[0].name : 'Fusión'
}
