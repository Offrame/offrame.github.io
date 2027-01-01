/* Something cut out of a photo. The photo stays whole behind it, so that it comes out with all its detail, and what goes
   around it is worked out from its shape. */

import { penOf } from '../engine/colour'
import { DISTANCE_SIDE, distanceFrom, paintGrown, soften, type Distance } from '../engine/effects'
import { follow, ontoDoc, type Box } from '../engine/recipe'
import { borrow, giveBack, sizeFor, type Sheet } from '../engine/sheets'
import { aspectOf, standOf, stickerLayer, type Doc, type Placed, type StickerLayer } from '../project/model'

/** What a sticker has around it. Sizes are hundredths of its longest side. */
export interface Dress {
  outline?: { colour: string; width: number }
  shadow?: { colour: string; opacity: number; blur: number; far: number; angle: number }
}
export const CUT_SHADOW: NonNullable<Dress['shadow']> = { colour: '#000000', opacity: 45, blur: 30, far: 12, angle: 90 }
export const DRESSES: { id: string; name: string; dress: Dress }[] = [
  { id: 'bare', name: 'Sin nada', dress: {} },
  { id: 'sticker', name: 'Pegatina', dress: { outline: { colour: '#ffffff', width: 22 }, shadow: CUT_SHADOW } },
  { id: 'shadow', name: 'Con sombra', dress: { shadow: { ...CUT_SHADOW, opacity: 55, blur: 45, far: 20 } } },
]
const worth = { width: (i: number): number => i * 0.0012, blur: (i: number): number => i * 0.0008, far: (i: number): number => i * 0.0016 }
/** What sticks out of it on each side, as a fraction of its longest side. */
export function roomFor({ outline: oOutline, shadow: oShadow }: Dress): number {
  return (oOutline ? worth.width(oOutline.width) : 0) + (oShadow?.opacity ? worth.far(oShadow.far) + worth.blur(oShadow.blur) * 2.7 : 0) + (oOutline || oShadow ? 0.004 : 0)
}
/** The margin of the layer, in fractions of its width and of its height. */
export const marginFor = (oDress: Dress, fRatio: number): { x: number; y: number } => ({ x: (roomFor(oDress) * Math.max(fRatio, 1)) / fRatio, y: roomFor(oDress) * Math.max(fRatio, 1) })

/** What is cut out of a layer goes right on top of where it was; of any other photo, in the middle. */
export function newSticker(sName: string, oOwn: { picture: string; cut: string; part: Box; whole: number }, oDress: Dress, oDoc: Doc, oFrom?: Placed): StickerLayer {
  const { part: oPart, whole: fWhole } = oOwn
  const fRatio = (oPart.w / oPart.h) * fWhole
  const oShared = { picture: oOwn.picture, cut: oOwn.cut, part: oPart, ratio: fRatio, dress: oDress, margin: marginFor(oDress, fRatio) }
  const fAspect = aspectOf(oDoc)
  if (!oFrom) return stickerLayer(sName, oShared, { w: fRatio > fAspect ? 0.55 : (0.55 * fRatio) / fAspect })
  const { x, y } = follow(ontoDoc(standOf(oFrom, fAspect), fAspect), oPart.x + oPart.w / 2, oPart.y + oPart.h / 2)
  return { ...stickerLayer(sName, oShared, { ...oFrom.place, x, y, w: oFrom.place.w * oPart.w }), recipe: { ...oFrom.recipe, vignette: 0 }, filter: oFrom.filter }
}

type Source = CanvasImageSource & { width: number; height: number }
/** How far everything is from the shape of each cut. It takes a while, and while its outline is being chosen it does not change. */
const mDistances = new WeakMap<Source, { room: number; distance: Distance }>()
/** The whole sheet of a sticker, margins included, as wide as it is asked for. `oPart` is the piece of the picture that it
    is made of: all of it when it was already cut to size. */
export function paintSticker({ ratio: fRatio, dress: oDress, margin: oMargin }: Pick<StickerLayer, 'ratio' | 'dress' | 'margin'>, oPhoto: Source, oPart: Box, oCut: Source, iWide: number, bLively: boolean, oInto: Sheet = document.createElement('canvas')): Sheet {
  const fAcross = fRatio * (1 + oMargin.x * 2)
  const fDown = 1 + oMargin.y * 2
  const { scale: fScale, w, h } = sizeFor(iWide, fAcross, fDown)
  oInto.width = w
  oInto.height = h
  const oPen = penOf(oInto, bLively)
  const oBox = { x: fRatio * oMargin.x * fScale, y: oMargin.y * fScale, w: fRatio * fScale, h: fScale }
  const fLongest = Math.max(oBox.w, oBox.h)

  // What it is, without anything else
  const bodyAt = (fWide: number, fHigh: number): Sheet => {
    const oSheet = borrow(Math.max(1, Math.round(fWide)), Math.max(1, Math.round(fHigh)), bLively)
    const oOn = penOf(oSheet, bLively)
    oOn.drawImage(oPhoto, oPart.x * oPhoto.width, oPart.y * oPhoto.height, oPart.w * oPhoto.width, oPart.h * oPhoto.height, 0, 0, oSheet.width, oSheet.height)
    oOn.globalCompositeOperation = 'destination-in'
    oOn.drawImage(oCut, 0, 0, oSheet.width, oSheet.height)
    return oSheet
  }
  const oBody = bodyAt(oBox.w, oBox.h)

  // With its outline, which is part of what gives the shadow
  const oWhole = borrow(w, h, bLively)
  const oWholePen = penOf(oWhole, bLively)
  const { outline: oOutline, shadow: oShadow } = oDress
  if (oOutline?.width) {
    const fRoom = worth.width(oOutline.width)
    let oKept = mDistances.get(oCut)
    if (!oKept || oKept.room < fRoom) {
      // Always at the same size, or its outline would change a little with the size at which it was first seen
      const oShape = bodyAt((oBox.w / fLongest) * DISTANCE_SIDE, (oBox.h / fLongest) * DISTANCE_SIDE)
      oKept = { room: Math.max(fRoom * 1.5, 0.06), distance: distanceFrom(oShape, Math.max(fRoom * 1.5, 0.06)) }
      giveBack(oShape)
      mDistances.set(oCut, oKept)
    }
    paintGrown(oWholePen, oKept.distance, fRoom, oOutline.colour, oBox)
  }
  oWholePen.drawImage(oBody, oBox.x, oBox.y, oBox.w, oBox.h)
  if (oShadow?.opacity) {
    const fTurn = (oShadow.angle * Math.PI) / 180
    const fFar = worth.far(oShadow.far) * fLongest
    soften(oPen, oWhole, worth.blur(oShadow.blur) * fLongest, oShadow.colour, oShadow.opacity / 100, 1, Math.cos(fTurn) * fFar, Math.sin(fTurn) * fFar)
  }
  oPen.drawImage(oWhole, 0, 0)
  giveBack(oBody, oWhole)
  return oInto
}
