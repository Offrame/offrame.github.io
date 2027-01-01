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
export const isPlain = (oRecipe: Recipe): boolean => Object.values(oRecipe).every((fValue) => !fValue)

/** In the order the shader knows them. The names are the ones of the web standard, which are also Photoshop's. */
export const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'color', 'luminosity'] as const
export type Blend = (typeof BLENDS)[number]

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
  /** Turn around the centre of the box, in radians. */
  turn?: number
  flipX?: boolean
  flipY?: boolean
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

/** Takes a point of the document to a point of the layer: x' = a·x + c·y + e, y' = b·x + d·y + f.
    `fAspect` is the width of the document divided by its height: a turn is only a turn in real proportions. */
export type Path = [a: number, b: number, c: number, d: number, e: number, f: number]
export function intoLayer({ box: oBox, turn: fTurn = 0, flipX: bFlipX, flipY: bFlipY }: Pick<Look, 'box' | 'turn' | 'flipX' | 'flipY'>, fAspect: number): Path {
  const fCos = Math.cos(fTurn)
  const fSin = Math.sin(fTurn)
  const fWide = (bFlipX ? -1 : 1) / (oBox.w * fAspect)
  const fHigh = (bFlipY ? -1 : 1) / oBox.h
  const fMiddleX = (oBox.x + oBox.w / 2) * fAspect
  const fMiddleY = oBox.y + oBox.h / 2
  return [
    fCos * fAspect * fWide, -fSin * fAspect * fHigh,
    fSin * fWide, fCos * fHigh,
    0.5 - (fCos * fMiddleX + fSin * fMiddleY) * fWide, 0.5 - (fCos * fMiddleY - fSin * fMiddleX) * fHigh,
  ]
}
export const follow = ([a, b, c, d, e, f]: Path, x: number, y: number): { x: number; y: number } => ({ x: a * x + c * y + e, y: b * x + d * y + f })

/** The piece of a layer that is seen through a piece of the document, or null when none of it is. */
export function seenThrough(oPath: Path, oView: Box): Box | null {
  const aCorners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([fX, fY]) => follow(oPath, oView.x + fX * oView.w, oView.y + fY * oView.h))
  const aX = aCorners.map((oCorner) => oCorner.x)
  const aY = aCorners.map((oCorner) => oCorner.y)
  return overlap(WHOLE, { x: Math.min(...aX), y: Math.min(...aY), w: Math.max(...aX) - Math.min(...aX), h: Math.max(...aY) - Math.min(...aY) })
}
