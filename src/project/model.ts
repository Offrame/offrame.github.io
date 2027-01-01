/* What a project is made of. Everything here is plain data and never changes in place: each edit gives
   a new document that shares with the old one whatever did not change. That is what makes undoing free. */

import { canBeWide } from '../engine/colour'
import { filterById } from '../engine/filters'
import { BLENDS, CORNERS, follow, ontoDoc, PLAIN, type Blend, type Recipe, type Spot } from '../engine/recipe'
import type { Look } from '../engine/renderer'
import { mix, toneOf, type Tone } from '../engine/tone'

/** Where a picture sits: its centre and its width as fractions of the document. The height follows from its proportions. */
export interface Place {
  x: number
  y: number
  w: number
  turn: number
  flipX: boolean
  flipY: boolean
  /** Leaning back or to one side, from -1 to 1: for straightening what was photographed from below. */
  leanX?: number
  leanY?: number
}
/** A filter on a layer. One that the person made goes along whole: deleting it from the list changes no photo. */
export interface Worn {
  id: string
  /** From 0 to 100. */
  amount: number
  own?: OwnFilter
}
export interface OwnFilter {
  name: string
  recipe: Recipe
  /** The filter that was under those adjustments. */
  under?: Worn
}
/** One pass of the brush, in fractions of the layer. Kept as a path, so it is as sharp as the size it is exported at. */
export interface Stroke {
  points: number[]
  /** Width of the brush, as a fraction of the width of the layer. */
  size: number
  soft: number
  shows: boolean
}
export interface Ramp {
  ax: number
  ay: number
  bx: number
  by: number
}
export interface Mask {
  /** What there is before any stroke. */
  from: 'all' | 'none'
  ramp?: Ramp
  strokes: Stroke[]
  inverse: boolean
}
interface LayerBase {
  id: string
  name: string
  hidden: boolean
  locked: boolean
  /** From 0 to 100. */
  opacity: number
  blend: Blend
  recipe: Recipe
  filter?: Worn
  mask?: Mask
}
export interface PhotoLayer extends LayerBase {
  kind: 'photo'
  picture: string
  /** Width divided by height. */
  ratio: number
  place: Place
}
export interface AdjustLayer extends LayerBase {
  kind: 'adjust'
}
export type Layer = PhotoLayer | AdjustLayer

export interface Doc {
  w: number
  h: number
  /** With the livelier colours of the photo it started from. */
  wide?: boolean
  /** From back to front. */
  layers: Layer[]
}

export const KIND_TEXT: Record<Layer['kind'], string> = { photo: 'Foto', adjust: 'Ajuste' }
export const BLEND_TEXT: Record<Blend, string> = {
  normal: 'Normal', multiply: 'Multiplicar', screen: 'Trama', overlay: 'Superponer', darken: 'Oscurecer', lighten: 'Aclarar', 'color-dodge': 'Sobreexponer',
  'color-burn': 'Subexponer', 'hard-light': 'Luz fuerte', 'soft-light': 'Luz suave', difference: 'Diferencia', color: 'Color', luminosity: 'Luminosidad',
}
export const BLEND_LIST = BLENDS.map((sBlend) => ({ id: sBlend, name: BLEND_TEXT[sBlend] }))

/** Largest picture that every recent phone can take: iOS stops at 67 million pixels. */
const MOST_PIXELS = 64e6
const LONGEST = 16384
export function fitLimits(iWide: number, iHigh: number): { w: number; h: number } {
  const fScale = Math.min(1, LONGEST / Math.max(iWide, iHigh), Math.sqrt(MOST_PIXELS / (iWide * iHigh)))
  return { w: Math.max(1, Math.floor(iWide * fScale)), h: Math.max(1, Math.floor(iHigh * fScale)) }
}

export const newId = (): string => crypto.randomUUID()
export const CENTRED: Place = { x: 0.5, y: 0.5, w: 1, turn: 0, flipX: false, flipY: false }
const fresh = (sName: string): LayerBase => ({ id: newId(), name: sName, hidden: false, locked: false, opacity: 100, blend: 'normal', recipe: { ...PLAIN } })

export const photoLayer = (sName: string, sPicture: string, fRatio: number, oPlace: Partial<Place> = {}): PhotoLayer => ({ ...fresh(sName), kind: 'photo', picture: sPicture, ratio: fRatio, place: { ...CENTRED, ...oPlace } })
export const adjustLayer = (sName: string): AdjustLayer => ({ ...fresh(sName), kind: 'adjust' })
/** The photo a project starts with. It begins locked: it is the floor everything else stands on. */
export const newDoc = (sPicture: string, iWide: number, iHigh: number, bLively = false): Doc => ({ ...fitLimits(iWide, iHigh), ...(bLively && { wide: true }), layers: [{ ...photoLayer('Foto', sPicture, iWide / iHigh), locked: true }] })

export const isWide = (oDoc: Doc): boolean => !!oDoc.wide && canBeWide()
export const aspectOf = (oDoc: Doc): number => oDoc.w / oDoc.h
/** Height of a picture as a fraction of the document. */
export const heightOf = (oLayer: PhotoLayer, fAspect: number): number => (oLayer.place.w * fAspect) / oLayer.ratio

export const toneOfWorn = ({ id: sId, amount: iAmount, own: oOwn }: Worn): Tone =>
  oOwn ? mix([mix(...(oOwn.under ? [[toneOfWorn(oOwn.under), 1] as [Tone, number]] : []), [toneOf(oOwn.recipe), 1]), iAmount / 100]) : mix([filterById(sId)?.tone ?? {}, iAmount / 100])
const mTones = new WeakMap<Layer, Tone>()
/** The filter first and, on top of it, what has been adjusted by hand. */
export function toneOfLayer(oLayer: Layer): Tone {
  const oKnown = mTones.get(oLayer)
  if (oKnown) return oKnown
  const oTone = oLayer.filter ? mix([toneOfWorn(oLayer.filter), 1], [toneOf(oLayer.recipe), 1]) : toneOf(oLayer.recipe)
  mTones.set(oLayer, oTone)
  return oTone
}
export function lookOf(oLayer: Layer, fAspect: number): Look {
  const oShared = { opacity: oLayer.opacity / 100, blend: oLayer.blend, tone: toneOfLayer(oLayer) }
  if (oLayer.kind === 'adjust') return { ...oShared, box: { x: 0, y: 0, w: 1, h: 1 } }
  const { x: fX, y: fY, w: fWide, ...oRest } = oLayer.place
  const fHigh = heightOf(oLayer, fAspect)
  return { ...oShared, box: { x: fX - fWide / 2, y: fY - fHigh / 2, w: fWide, h: fHigh }, ...oRest }
}
/** Where the corners of a picture are, in fractions of the document. */
export function cornersOf(oLayer: PhotoLayer, fAspect: number): Spot[] {
  const oPath = ontoDoc(lookOf(oLayer, fAspect), fAspect)
  return CORNERS.map(([fX, fY]) => follow(oPath, fX, fY))
}
/** Proportions of the sheet that a mask is painted on. */
export const sheetRatio = (oLayer: Layer, oDoc: Doc): number => (oLayer.kind === 'photo' ? oLayer.ratio : aspectOf(oDoc))

/** A picture that is added shows whole, with some air around it. */
export function placeInside(fRatio: number, fAspect: number, fShare = 0.7): Partial<Place> {
  return { w: fRatio > fAspect ? fShare : (fShare * fRatio) / fAspect }
}
/** Width with which a picture covers the whole document. */
export const coverWidth = (fRatio: number, fAspect: number): number => Math.max(1, fRatio / fAspect)

// ---- Edits -------------------------------------------------------------------------------------

export const findLayer = (oDoc: Doc, sId: string): Layer | undefined => oDoc.layers.find((oLayer) => oLayer.id === sId)
export const changeLayer = (oDoc: Doc, sId: string, oChange: Partial<LayerBase> | Partial<PhotoLayer>): Doc => ({
  ...oDoc,
  layers: oDoc.layers.map((oLayer) => (oLayer.id === sId ? ({ ...oLayer, ...oChange } as Layer) : oLayer)),
})
export function addLayer(oDoc: Doc, oLayer: Layer, sAbove?: string): Doc {
  const iAt = oDoc.layers.findIndex(({ id: sId }) => sId === sAbove)
  const aLayers = [...oDoc.layers]
  aLayers.splice(iAt < 0 ? aLayers.length : iAt + 1, 0, oLayer)
  return { ...oDoc, layers: aLayers }
}
export const removeLayer = (oDoc: Doc, sId: string): Doc => ({ ...oDoc, layers: oDoc.layers.filter((oLayer) => oLayer.id !== sId) })
export function moveLayer(oDoc: Doc, sId: string, iTo: number): Doc {
  const iFrom = oDoc.layers.findIndex((oLayer) => oLayer.id === sId)
  const iGoal = Math.max(0, Math.min(oDoc.layers.length - 1, iTo))
  if (iFrom < 0 || iFrom === iGoal) return oDoc
  const aLayers = [...oDoc.layers]
  aLayers.splice(iGoal, 0, ...aLayers.splice(iFrom, 1))
  return { ...oDoc, layers: aLayers }
}
export function copyOf(oLayer: Layer): Layer {
  const oCopy = { ...oLayer, id: newId(), name: `${oLayer.name.replace(/ copia( \d+)?$/, '')} copia`, locked: false }
  // A little to one side, so that it can be seen that there are two
  return oCopy.kind === 'photo' && oCopy.place.w < 1 ? { ...oCopy, place: { ...oCopy.place, x: oCopy.place.x + 0.03, y: oCopy.place.y + 0.03 } } : oCopy
}
/** A name that is not taken yet: Foto, Foto 2, Foto 3. */
export function freeName(oDoc: Doc, sBase: string): string {
  const aTaken = new Set(oDoc.layers.map((oLayer) => oLayer.name))
  if (!aTaken.has(sBase)) return sBase
  let iNumber = 2
  while (aTaken.has(`${sBase} ${iNumber}`)) iNumber++
  return `${sBase} ${iNumber}`
}
export const picturesOf = (aDocs: Doc[]): Set<string> => new Set(aDocs.flatMap((oDoc) => oDoc.layers.flatMap((oLayer) => (oLayer.kind === 'photo' ? [oLayer.picture] : []))))

export const EMPTY_MASK: Mask = { from: 'all', strokes: [], inverse: false }
