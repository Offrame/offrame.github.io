/* A design that is used again with other photos: what is written, drawn and adjusted stays, and the photos change. */

import { addPhotos, celled, putPhoto, resized, type Ready } from './collage'
import { aspectOf, CENTRED, coverWidth, fitLimits, type Doc, type Layer, type Mask, type PhotoLayer } from '../project/model'

/** The photos that can be changed: first the ones in cells, as they are read, and then the rest from back to front. */
export function slotsOf(oDoc: Doc): PhotoLayer[] {
  const aCells = (oDoc.grid?.cells ?? []).map(({ id: sId }) => sId)
  const aInCells = celled(oDoc).sort((oOne, oOther) => aCells.indexOf(oOne.cell!) - aCells.indexOf(oOther.cell!))
  return [...aInCells, ...oDoc.layers.filter((oLayer): oLayer is PhotoLayer => oLayer.kind === 'photo' && !oLayer.cell)]
}
/** A fade goes over any photo. What was painted by hand was painted over what there was in one. */
const withoutStrokes = (oMask?: Mask): Mask | undefined => (oMask?.ramp ? { ...oMask, strokes: [] } : undefined)
/** The photo that everything else stands on, which fills the page. */
const isFloor = (oDoc: Doc, oLayer: PhotoLayer): boolean => !oDoc.grid && oDoc.layers.find(({ kind: sKind }) => sKind === 'photo') === oLayer && !oLayer.place.turn && oLayer.place.w > 0.98

function change(oDoc: Doc, oLayer: PhotoLayer, oReady: Ready): Doc {
  const { picture: sPicture, ratio: fRatio, clip: oClip, w: iWide = 0, h: iHigh = 0 } = oReady
  // Here the corrections stay: they are made again for the new photo
  if (oLayer.cell) return { ...oDoc, layers: putPhoto(oDoc, oLayer.cell, oReady).layers.map((oOne) => (oOne.id === oLayer.id ? { ...oOne, recipe: { ...oLayer.recipe, scan: undefined }, mask: withoutStrokes(oLayer.mask) } : oOne)) }
  const oNew: PhotoLayer = { ...oLayer, picture: sPicture, clip: oClip, ratio: fRatio, fixes: undefined, mask: withoutStrokes(oLayer.mask), recipe: { ...oLayer.recipe, scan: undefined } }
  const put = (oTo: Doc, oChanged: PhotoLayer): Doc => ({ ...oTo, layers: oTo.layers.map((oOne) => (oOne.id === oLayer.id ? oChanged : oOne)) })
  if (!isFloor(oDoc, oLayer)) return put(oDoc, { ...oNew, place: { ...oLayer.place, w: oLayer.place.w * Math.sqrt(fRatio / oLayer.ratio) } })
  // A page that was the whole photo is the whole new one. One that had been cropped keeps its shape
  const bWhole = Math.abs(Math.log(oLayer.ratio / aspectOf(oDoc))) < 0.01 && iWide > 0
  const oPage = bWhole ? resized(oDoc, fitLimits(iWide, iHigh)) : oDoc
  const { flipX: bFlipX, flipY: bFlipY } = oLayer.place
  return put(oPage, { ...oNew, place: { ...CENTRED, flipX: bFlipX, flipY: bFlipY, w: coverWidth(fRatio, aspectOf(oPage)) } })
}
/** Puts new photos in a design, in order. With more photos than there were, a collage grows; with fewer, the last ones stay. */
export function reuse(oDoc: Doc, aPhotos: Ready[]): Doc {
  const aSlots = slotsOf(oDoc)
  const mNew = new Map<string, string>()
  let oNew = oDoc
  aSlots.slice(0, aPhotos.length).forEach((oSlot, i) => {
    mNew.set(oSlot.picture, aPhotos[i].picture)
    oNew = change(oNew, oSlot, aPhotos[i])
  })
  const bFloor = aSlots.slice(0, aPhotos.length).some((oSlot) => isFloor(oDoc, oSlot))
  const keep = (oLayer: Layer): Layer[] => {
    if (oLayer.kind === 'photo') return [oLayer]
    // What was cut out of a photo that is no longer there, or covered something in it, goes with it
    if (oLayer.kind === 'sticker' && mNew.has(oLayer.picture)) return []
    if (bFloor && oLayer.kind === 'adjust' && oLayer.cover) return []
    return [bFloor && oLayer.mask ? { ...oLayer, mask: withoutStrokes(oLayer.mask) } : oLayer]
  }
  oNew = { ...oNew, ...(aPhotos.some(({ lively: bLively }) => bLively) && { wide: true }), layers: oNew.layers.flatMap(keep) }
  if (oNew.back?.kind === 'soft' && mNew.has(oNew.back.picture)) oNew = { ...oNew, back: { ...oNew.back, picture: mNew.get(oNew.back.picture)! } }
  return aPhotos.length > aSlots.length && oNew.grid ? addPhotos(oNew, aPhotos.slice(aSlots.length)) : oNew
}
