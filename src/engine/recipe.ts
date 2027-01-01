/* A recipe is what the person asked for, in the same units they see: from -100 to 100.
   It knows nothing about how it is drawn, so photos, video and a future native app can share it. */

export interface Recipe {
  exposure: number
  contrast: number
  shadow: number
  saturation: number
  warmth: number
  fade: number
  vignette: number
}
export const PLAIN: Recipe = { exposure: 0, contrast: 0, shadow: 0, saturation: 0, warmth: 0, fade: 0, vignette: 0 }

export type Blend = 'normal' | 'multiply' | 'screen' | 'overlay'
export const BLENDS: Blend[] = ['normal', 'multiply', 'screen', 'overlay']

/** Where something sits, as fractions of the document: it does not depend on the size it is drawn at. */
export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export const WHOLE: Box = { x: 0, y: 0, w: 1, h: 1 }

export interface Look {
  box: Box
  opacity: number
  blend: Blend
  recipe: Recipe
}

/** The numbers the shader works with. Everything is 0 or 1 when nothing is asked for. */
export interface Strengths {
  gain: number
  contrast: number
  lift: number
  saturation: number
  warmth: number
  fade: number
  vignette: number
}
const share = (fValue: number): number => Math.max(-100, Math.min(100, fValue)) / 100
export const strengthsOf = (oRecipe: Recipe): Strengths => ({
  gain: 2 ** (share(oRecipe.exposure) * 2),
  contrast: 1 + share(oRecipe.contrast) * (oRecipe.contrast > 0 ? 0.9 : 0.6),
  lift: share(oRecipe.shadow) * 0.5,
  saturation: 1 + share(oRecipe.saturation),
  warmth: share(oRecipe.warmth) * 0.18,
  fade: Math.max(0, share(oRecipe.fade)) * 0.3,
  vignette: share(oRecipe.vignette) * 0.8,
})

/** The part of the document that two boxes share, or null when they do not touch. */
export function overlap(oOne: Box, oOther: Box): Box | null {
  const fLeft = Math.max(oOne.x, oOther.x)
  const fTop = Math.max(oOne.y, oOther.y)
  const fRight = Math.min(oOne.x + oOne.w, oOther.x + oOther.w)
  const fBottom = Math.min(oOne.y + oOne.h, oOther.y + oOther.h)
  return fRight > fLeft && fBottom > fTop ? { x: fLeft, y: fTop, w: fRight - fLeft, h: fBottom - fTop } : null
}

/** Splits a picture into pieces the graphics chip can take, in whole pixels. */
export function tilesFor(iWide: number, iHigh: number, iSide: number): Box[] {
  const aTiles: Box[] = []
  for (let iTop = 0; iTop < iHigh; iTop += iSide)
    for (let iLeft = 0; iLeft < iWide; iLeft += iSide) aTiles.push({ x: iLeft, y: iTop, w: Math.min(iSide, iWide - iLeft), h: Math.min(iSide, iHigh - iTop) })
  return aTiles
}
