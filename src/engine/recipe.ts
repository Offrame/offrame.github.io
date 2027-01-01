/* A recipe is what the person asked for, in the same units they see: from -100 to 100.
   It knows nothing about how it is drawn, so photos, video and a future native app can share it. */

/** Points of a curve, from left to right, as fractions: what goes in and what comes out. */
export type Points = number[]
export interface Curve {
  all?: Points
  red?: Points
  green?: Points
  blue?: Points
}
export interface Recipe {
  // Light
  brightness: number
  contrast: number
  exposure: number
  lux: number
  highlights: number
  shadow: number
  ambience: number
  // Colour
  saturation: number
  warmth: number
  tint: number
  vibrance: number
  fade: number
  /** Three numbers for each of the eight families of colour: hue, saturation and light. */
  bands?: number[]
  curve?: Curve
  // Detail
  sharpen: number
  clarity: number
  grain: number
  split: number
  vignette: number
  // Lighting: each one is an arrangement with one touch
  natural: number
  weak: number
  backlight: number
  fix: number
  glow: number
  /** What was found in the photo when it was corrected: black, white, middle and the cast of each colour. */
  scan?: number[]
}
export type Dial = { [K in keyof Recipe]-?: Recipe[K] extends number ? K : never }[keyof Recipe]
export const PLAIN: Recipe = {
  brightness: 0, contrast: 0, exposure: 0, lux: 0, highlights: 0, shadow: 0, ambience: 0,
  saturation: 0, warmth: 0, tint: 0, vibrance: 0, fade: 0,
  sharpen: 0, clarity: 0, grain: 0, split: 0, vignette: 0,
  natural: 0, weak: 0, backlight: 0, fix: 0, glow: 0,
}
/** Projects that were saved when there were fewer controls. */
export const complete = (oRecipe: Partial<Recipe>): Recipe => ({ ...PLAIN, ...oRecipe })
export const hasCurve = (oCurve?: Curve): boolean => !!oCurve && Object.values(oCurve).some((aPoints) => aPoints?.length)
export const isPlain = ({ bands: aBands, curve: oCurve, scan: _, ...oDials }: Recipe): boolean => Object.values(oDials).every((fValue) => !fValue) && !aBands?.some(Boolean) && !hasCurve(oCurve)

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

export interface Spot {
  x: number
  y: number
}
export interface Stand {
  box: Box
  /** Turn around the centre of the box, in radians. */
  turn?: number
  flipX?: boolean
  flipY?: boolean
  /** Leaning back or to one side, as a sheet that is not seen head on. From -1 to 1. */
  leanX?: number
  leanY?: number
  /** The side by which the depth of the leaning is measured, in heights of the document. Without it, the longest of the box. */
  deep?: number
}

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

/** Nine numbers, by rows, that take a point of one plane to a point of another, perspective included. */
export type Path = [number, number, number, number, number, number, number, number, number]
const times = (a: Path, b: Path): Path => Array.from({ length: 9 }, (_, i) => a[i - (i % 3)] * b[i % 3] + a[i - (i % 3) + 1] * b[(i % 3) + 3] + a[i - (i % 3) + 2] * b[(i % 3) + 6]) as Path
export function invert([a, b, c, d, e, f, g, h, i]: Path): Path {
  const A = e * i - f * h
  const B = f * g - d * i
  const C = d * h - e * g
  const fSize = a * A + b * B + c * C
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((fValue) => fValue / fSize) as Path
}
/** How far back a sheet can lean, in radians. */
const MOST_LEAN = 0.62
/** Takes a point of the layer, in fractions of it, to where it is in the document.
    `fAspect` is the width of the document divided by its height: a turn is only a turn in real proportions. */
export function ontoDoc({ box: oBox, turn: fTurn = 0, flipX: bFlipX, flipY: bFlipY, leanX: fLeanX = 0, leanY: fLeanY = 0, deep: fDeep }: Stand, fAspect: number): Path {
  const fWide = oBox.w * fAspect
  const fHigh = oBox.h
  // From fractions to a sheet that is centred, in heights of the document
  const aSheet: Path = [(bFlipX ? -1 : 1) * fWide, 0, (bFlipX ? 0.5 : -0.5) * fWide, 0, (bFlipY ? -1 : 1) * fHigh, (bFlipY ? 0.5 : -0.5) * fHigh, 0, 0, 1]
  const fBack = fLeanX * MOST_LEAN
  const fSide = fLeanY * MOST_LEAN
  const fFar = (fDeep ?? Math.max(fWide, fHigh)) * 1.5
  const aLean: Path = [Math.cos(fSide), 0, 0, Math.sin(fSide) * Math.sin(fBack), Math.cos(fBack), 0, (-Math.sin(fSide) * Math.cos(fBack)) / fFar, Math.sin(fBack) / fFar, 1]
  const fCos = Math.cos(fTurn)
  const fSin = Math.sin(fTurn)
  const aPlace: Path = [fCos / fAspect, -fSin / fAspect, oBox.x + oBox.w / 2, fSin, fCos, oBox.y + oBox.h / 2, 0, 0, 1]
  return times(aPlace, times(aLean, aSheet))
}
/** And back: from the document to the layer. */
export const intoLayer = (oStand: Stand, fAspect: number): Path => invert(ontoDoc(oStand, fAspect))
export function follow([a, b, c, d, e, f, g, h, i]: Path, x: number, y: number): Spot {
  const fDeep = g * x + h * y + i
  return { x: (a * x + b * y + c) / fDeep, y: (d * x + e * y + f) / fDeep }
}
export const CORNERS: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]

/** The piece of a layer that is seen through a piece of the document, or null when none of it is. */
export function seenThrough(oPath: Path, oView: Box): Box | null {
  const aSpots = CORNERS.map(([fX, fY]): [number, number] => [oView.x + fX * oView.w, oView.y + fY * oView.h])
  // Beyond the horizon of a sheet that leans there is no arithmetic: all of it is taken
  if (aSpots.some(([fX, fY]) => oPath[6] * fX + oPath[7] * fY + oPath[8] <= 0.02)) return WHOLE
  const aCorners = aSpots.map(([fX, fY]) => follow(oPath, fX, fY))
  const aX = aCorners.map((oCorner) => oCorner.x)
  const aY = aCorners.map((oCorner) => oCorner.y)
  return overlap(WHOLE, { x: Math.min(...aX), y: Math.min(...aY), w: Math.max(...aX) - Math.min(...aX), h: Math.max(...aY) - Math.min(...aY) })
}
