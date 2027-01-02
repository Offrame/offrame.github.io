/* From what the person asks for to what the shader does. Everything here adds up: a filter and the adjustments
   on top of it are one single set of numbers, and a filter at half strength is half of each of them. */

import { PLAIN, type Curve, type Points, type Recipe } from './recipe'

export interface Tone {
  /** Stops of light. */
  gain: number
  bright: number
  contrast: number
  shadows: number
  highlights: number
  /** How much what is small stands out from what surrounds it. */
  detail: number
  glow: number
  saturation: number
  vibrance: number
  warm: number
  tint: number
  fade: number
  sharpen: number
  grain: number
  split: number
  vignette: number
  /** Black and white, and how much each colour counts in it. */
  mono: number
  monoRed: number
  monoGreen: number
  monoBlue: number
  /** Colour that is added to the dark and to the light. */
  lowRed: number
  lowGreen: number
  lowBlue: number
  highRed: number
  highGreen: number
  highBlue: number
  /** How much of what was found in the photo is corrected. */
  fix: number
  scan?: number[]
  bands?: number[]
  curve?: Float32Array<ArrayBuffer>
}
export type Dials = Exclude<keyof Tone, 'scan' | 'bands' | 'curve'>
export const SILENT: Tone = {
  gain: 0, bright: 0, contrast: 0, shadows: 0, highlights: 0, detail: 0, glow: 0, saturation: 0, vibrance: 0, warm: 0, tint: 0, fade: 0, sharpen: 0, grain: 0, split: 0, vignette: 0,
  mono: 0, monoRed: 0, monoGreen: 0, monoBlue: 0, lowRed: 0, lowGreen: 0, lowBlue: 0, highRed: 0, highGreen: 0, highBlue: 0, fix: 0,
}
const DIALS = Object.keys(SILENT) as Dials[]

/** Adds as many as there are, each one with its strength. */
export function mix(...aParts: [Partial<Tone>, number][]): Tone {
  const oAll: Tone = { ...SILENT }
  for (const [oPart, fShare] of aParts) {
    for (const sDial of DIALS) if (oPart[sDial]) oAll[sDial] += oPart[sDial]! * fShare
    if (oPart.scan) oAll.scan = oPart.scan
    if (oPart.bands) oAll.bands = oPart.bands.map((fValue, i) => (oAll.bands?.[i] ?? 0) + fValue * fShare)
    if (oPart.curve) oAll.curve = after(oAll.curve, oPart.curve, fShare)
  }
  return oAll
}

/** Arrangements with one touch. Each one is a mixture of the rest of the controls. */
const KITS: Partial<Record<keyof Recipe, { up: Partial<Tone>; down?: Partial<Tone> }>> = {
  lux: { up: { detail: 1, shadows: 0.32, highlights: -0.3, vibrance: 0.22 }, down: { detail: -0.7, shadows: -0.1, highlights: 0.1, vibrance: -0.1 } },
  ambience: { up: { shadows: 0.42, highlights: -0.42, vibrance: 0.5, detail: 0.28 }, down: { shadows: -0.35, highlights: 0.2, vibrance: -0.45, detail: -0.1 } },
  natural: { up: { shadows: 0.24, highlights: -0.24, vibrance: 0.34, detail: 0.2, contrast: 0.06, warm: 0.03 } },
  weak: { up: { gain: 0.55, bright: 0.42, shadows: 0.5, highlights: -0.3, vibrance: 0.22, detail: -0.05 } },
  backlight: { up: { shadows: 1, highlights: -0.62, bright: 0.12, detail: 0.22, vibrance: 0.15 } },
  glow: { up: { glow: 0.8, warm: 0.16, highRed: 0.05, highBlue: -0.04, lowBlue: 0.03, shadows: 0.14, contrast: 0.05 } },
}

const mKnown = new WeakMap<Recipe, Tone>()
export function toneOf(oRecipe: Recipe): Tone {
  const oKnown = mKnown.get(oRecipe)
  if (oKnown) return oKnown
  const at = (sDial: keyof Recipe): number => Math.max(-100, Math.min(100, (oRecipe[sDial] as number | undefined) ?? PLAIN[sDial as 'contrast'])) / 100
  const oOwn: Partial<Tone> = {
    gain: at('exposure') * 2, bright: at('brightness'), contrast: at('contrast'), shadows: at('shadow'), highlights: at('highlights'), detail: at('clarity') * 1.3, saturation: at('saturation'), vibrance: at('vibrance'),
    warm: at('warmth'), tint: at('tint'), fade: at('fade'), sharpen: at('sharpen'), grain: at('grain'), split: at('split'), vignette: at('vignette'), fix: at('fix'),
    scan: oRecipe.scan, bands: oRecipe.bands?.some(Boolean) ? oRecipe.bands.map((fValue) => fValue / 100) : undefined, curve: sheetOf(oRecipe.curve),
  }
  const aKits = Object.entries(KITS).flatMap(([sKit, { up: oUp, down: oDown }]): [Partial<Tone>, number][] => {
    const fAt = at(sKit as keyof Recipe)
    return fAt ? [[fAt > 0 || !oDown ? oUp : oDown, Math.abs(fAt)]] : []
  })
  const oTone = mix([oOwn, 1], ...aKits)
  mKnown.set(oRecipe, oTone)
  return oTone
}
export const isSilent = (oTone: Tone): boolean => DIALS.every((sDial) => !oTone[sDial]) && !oTone.bands && !oTone.curve
/** Whether it has to look at what surrounds each point, and not only at the point. */
export const looksAround = (oTone: Tone): boolean => !!(oTone.shadows || oTone.highlights || oTone.detail || oTone.glow)
/** How far from a point it looks, as a fraction of the longest side. */
export const SHARP_STEP = 1 / 1800
export const SPLIT_REACH = 0.012
export const reachOf = (oTone: Tone): number => Math.max(oTone.sharpen ? SHARP_STEP * 1.5 : 0, Math.abs(oTone.split) * SPLIT_REACH * 0.75)

// ---- Curves ------------------------------------------------------------------------------------

export const CURVE_STEPS = 256
const STRAIGHT: Points = [0, 0, 1, 1]
/** A smooth line through the points that never goes back on itself: a curve that did would turn light into dark. */
export function lineThrough(aPoints: Points = STRAIGHT): (fX: number) => number {
  const aX = aPoints.filter((_, i) => i % 2 === 0)
  const aY = aPoints.filter((_, i) => i % 2 === 1)
  const iLast = aX.length - 1
  const aSlopes = aX.slice(0, -1).map((fX, i) => (aY[i + 1] - aY[i]) / Math.max(1e-6, aX[i + 1] - fX))
  const aLean = aX.map((_, i) => (i === 0 ? (aSlopes[0] ?? 0) : i === iLast ? aSlopes[iLast - 1] : aSlopes[i - 1] * aSlopes[i] <= 0 ? 0 : (2 * aSlopes[i - 1] * aSlopes[i]) / (aSlopes[i - 1] + aSlopes[i])))
  return (fX) => {
    if (fX <= aX[0]) return aY[0]
    if (fX >= aX[iLast]) return aY[iLast]
    const i = aX.findIndex((fNext, iNext) => iNext > 0 && fX <= fNext) - 1
    const fWide = aX[i + 1] - aX[i]
    const t = (fX - aX[i]) / fWide
    const fOut = (2 * t ** 3 - 3 * t ** 2 + 1) * aY[i] + (t ** 3 - 2 * t ** 2 + t) * fWide * aLean[i] + (-2 * t ** 3 + 3 * t ** 2) * aY[i + 1] + (t ** 3 - t ** 2) * fWide * aLean[i + 1]
    return Math.max(0, Math.min(1, fOut))
  }
}
const mSheets = new WeakMap<Curve, Float32Array<ArrayBuffer> | undefined>()
function sheetOf(oCurve?: Curve): Float32Array<ArrayBuffer> | undefined {
  if (!oCurve || !Object.values(oCurve).some((aPoints) => aPoints?.length)) return undefined
  const oKnown = mSheets.get(oCurve)
  if (oKnown) return oKnown
  const all = lineThrough(oCurve.all)
  const aLines = [oCurve.red, oCurve.green, oCurve.blue].map((aPoints) => lineThrough(aPoints))
  const aSheet = new Float32Array(CURVE_STEPS * 4)
  for (let i = 0; i < CURVE_STEPS; i++) for (let c = 0; c < 4; c++) aSheet[i * 4 + c] = c < 3 ? aLines[c](all(i / (CURVE_STEPS - 1))) : 1
  mSheets.set(oCurve, aSheet)
  return aSheet
}
/** One curve behind another. */
function after(aFirst: Float32Array<ArrayBuffer> | undefined, aSecond: Float32Array<ArrayBuffer>, fShare: number): Float32Array<ArrayBuffer> {
  if (!aFirst && fShare === 1) return aSecond
  return aSecond.map((_, i) => {
    const c = i % 4
    if (c === 3) return 1
    const fIn = aFirst ? aFirst[i] : (i - c) / 4 / (CURVE_STEPS - 1)
    const fAt = Math.max(0, Math.min(1, fIn)) * (CURVE_STEPS - 1)
    const iAt = Math.min(CURVE_STEPS - 2, Math.floor(fAt))
    const fOut = aSecond[iAt * 4 + c] + (aSecond[iAt * 4 + 4 + c] - aSecond[iAt * 4 + c]) * (fAt - iAt)
    return fIn + (fOut - fIn) * fShare
  })
}

// ---- What a photo lacks ------------------------------------------------------------------------

/** Looks at a small copy of a photo: where its black and its white are, how dark it is and what colour tints it. */
export function scanOf(aPixels: Uint8ClampedArray): number[] {
  const aLight: number[] = []
  const aSum = [0, 0, 0]
  let iGrey = 0
  for (let i = 0; i < aPixels.length; i += 4) {
    if (aPixels[i + 3] < 128) continue
    const [fRed, fGreen, fBlue] = [aPixels[i] / 255, aPixels[i + 1] / 255, aPixels[i + 2] / 255]
    const fLight = 0.2126 * fRed + 0.7152 * fGreen + 0.0722 * fBlue
    aLight.push(fLight)
    // The cast is looked for in what should be grey: a strong colour is the colour of the thing, and so is that of grass in the shade
    const fMost = Math.max(fRed, fGreen, fBlue)
    const fApart = fMost - Math.min(fRed, fGreen, fBlue)
    if (fApart < 0.28 && fApart < fMost * 0.32 && fLight > 0.12 && fLight < 0.95) {
      aSum[0] += fRed
      aSum[1] += fGreen
      aSum[2] += fBlue
      iGrey++
    }
  }
  if (!aLight.length) return [0, 1, 1, 1, 1, 1]
  aLight.sort((fOne, fOther) => fOne - fOther)
  const at = (fShare: number): number => aLight[Math.min(aLight.length - 1, Math.floor(aLight.length * fShare))]
  const fLow = Math.min(0.09, at(0.004))
  const fHigh = Math.max(0.74, at(0.996))
  const fMiddle = Math.max(0.02, Math.min(0.98, (at(0.5) - fLow) / (fHigh - fLow)))
  const fBend = Math.max(0.74, Math.min(1.16, 1 + (Math.log(0.46) / Math.log(fMiddle) - 1) * 0.6))
  const fMean = (aSum[0] + aSum[1] + aSum[2]) / 3
  // Only part of it: a sunset is meant to be orange
  const aCast = iGrey > aLight.length * 0.05 ? aSum.map((fSum) => Math.max(0.82, Math.min(1.2, 1 + (fMean / fSum - 1) * 0.6))) : [1, 1, 1]
  return [fLow, fHigh, fBend, ...aCast].map((fValue) => Number(fValue.toFixed(4)))
}
