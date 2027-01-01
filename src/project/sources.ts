/* The layers of a project as whoever builds a large picture wants them: each one is opened, or painted, when its turn comes. */

import { paintBack } from '../collage/back'
import { lookIn } from '../collage/collage'
import { release } from '../engine/export-photo'
import type { NamedLayer } from '../engine/export-psd'
import { maskSheet } from '../engine/mask'
import { WHOLE } from '../engine/recipe'
import { SILENT } from '../engine/tone'
import { paintInk } from '../ink/paint'
import { paintSticker } from '../sticker/sticker'
import { openFonts } from '../text/fonts'
import { paintText } from '../text/paint'
import { fadedOf, groupOf, isOut } from './groups'
import { aspectOf, isWide, masksPage, picturesIn, sheetRatio, type Doc, type Layer, type StickerLayer, type TextLayer } from './model'
import { fillingFrom, openFixes, openPhoto } from './photos'

/** What is behind everything is of no layer. */
export type DocSource = NamedLayer & { layer?: Layer }
/** From back to front. With `bAll`, also the ones that are not seen, for a file that keeps them apart. */
export const sourcesOf = (oDoc: Doc, bAll = false): DocSource[] => [
  ...(oDoc.back ? [{ name: 'Fondo', hidden: false, look: { box: WHOLE, opacity: 1, blend: 'normal', tone: SILENT }, open: () => backOf(oDoc) } satisfies NamedLayer] : []),
  ...oDoc.layers.filter((oLayer) => bAll || (!isOut(oDoc, oLayer) && oLayer.opacity)).map((oLayer) => sourceOf(oDoc, oLayer)),
]
function sourceOf(oDoc: Doc, oLayer: Layer): DocSource {
  const bWide = isWide(oDoc)
  const oGroup = groupOf(oDoc, oLayer.group)
  return {
    layer: oLayer,
    name: oLayer.name,
    hidden: oLayer.hidden,
    group: oGroup && { id: oGroup.id, name: oGroup.name, hidden: oGroup.hidden, opacity: oGroup.opacity / 100 },
    faded: fadedOf(oDoc, oLayer),
    look: lookIn(oDoc, oLayer),
    open: oLayer.kind === 'photo' ? () => openPhoto(oLayer.picture) : oLayer.kind === 'text' ? (iWide) => textAt(oLayer, iWide, bWide) : oLayer.kind === 'draw' ? async (iWide) => paintInk(oLayer.marks, oLayer.frame, iWide, bWide) : oLayer.kind === 'sticker' ? (iWide) => stickerAt(oLayer, iWide, bWide) : undefined,
    fixes: oLayer.kind === 'photo' && oLayer.fixes?.length ? () => openFixes(oLayer.fixes) : undefined,
    mask: oLayer.mask && { paint: (iLongest) => maskSheet(oLayer.mask!, sheetRatio(oLayer, oDoc), iLongest), inverse: oLayer.mask.inverse, page: masksPage(oLayer) },
  }
}
async function backOf({ back: oBack, ...oDoc }: Doc): Promise<HTMLCanvasElement> {
  const oPhoto = oBack!.kind === 'soft' ? await openPhoto(oBack!.picture) : undefined
  const oSheet = paintBack(oBack!, aspectOf(oDoc), isWide(oDoc), oPhoto)
  oPhoto?.close()
  return oSheet
}
/** A text is not enlarged from what is seen: it is painted again at the size of the photo. */
async function textAt(oLayer: TextLayer, iWide: number, bWide: boolean): Promise<HTMLCanvasElement> {
  await openFonts(oLayer.text)
  const [sFilling] = picturesIn(oLayer)
  const oFilling = sFilling ? await fillingFrom(sFilling, Math.min(4096, iWide), bWide) : undefined
  const oSheet = paintText(oLayer.text, iWide, bWide, oFilling)
  if (oFilling) release(oFilling)
  return oSheet
}
async function stickerAt(oLayer: StickerLayer, iWide: number, bWide: boolean): Promise<HTMLCanvasElement> {
  const oCut = await openPhoto(oLayer.cut)
  const oPhoto = await openPhoto(oLayer.picture)
  const oSheet = paintSticker(oLayer, oPhoto, oLayer.part, oCut, iWide, bWide)
  oPhoto.close()
  oCut.close()
  return oSheet
}
