/* What a project is made of. Everything here is plain data and never changes in place: each edit gives
   a new document that shares with the old one whatever did not change. That is what makes undoing free. */

import { canBeWide } from '../engine/colour'
import { filterById } from '../engine/filters'
import { BLENDS, CORNERS, follow, ontoDoc, PLAIN, WHOLE, type Blend, type Box, type Recipe, type Spot, type Stand } from '../engine/recipe'
import type { Cover, Look } from '../engine/renderer'
import type { Grid } from '../collage/grid'
import type { Ink } from '../ink/ink'
import type { Dress } from '../sticker/sticker'
import type { Fill, TextBody } from '../text/style'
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
  /** It is not a line but everything that its points go around. */
  area?: boolean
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
  /** The group that it is in. All of those of a group are together in the pile. */
  group?: string
  /** In a film, when it is seen. Without it, from beginning to end or, if it is one of its pieces, when its turn comes. */
  span?: Span
  /** In a film, how it is at some instants. Between one and the next it goes little by little. */
  poses?: Pose[]
  /** And how it comes in, how it goes away and how it moves all the time that it is there. */
  enter?: Gesture
  leave?: Gesture
  loop?: LoopId
}
export type GestureId = 'fade' | 'pop' | 'grow' | 'rise' | 'fall' | 'left' | 'right' | 'spin'
export type LoopId = 'beat' | 'float' | 'swing'
export interface Gesture {
  kind: GestureId
  seconds: number
}
/** From one instant of the film to another, in seconds. */
export interface Span {
  from: number
  to: number
}
/** Seconds are counted from when the layer begins to be seen. */
export interface Pose {
  at: number
  place?: Place
  opacity: number
}
export type JoinId = 'fade' | 'black' | 'white' | 'left' | 'right' | 'up' | 'down' | 'cover' | 'wipe' | 'circle' | 'zoom' | 'spin' | 'blur' | 'mosaic'
/** How a piece of a film takes the place of the one before, and for how long the two of them are seen. */
export interface Join {
  kind: JoinId
  seconds: number
}
/** What is used of a video, in seconds of the video, and how. Of a photo, `to` is for how long it is seen. */
export interface Take {
  from: number
  to: number
  /** How many seconds of the video go by in one. */
  speed: number
  /** From 0 to 200. */
  volume: number
  fadeIn?: number
  fadeOut?: number
  join?: Join
  /** How still it is made, from 0 to 100, once it is known how its camera moved. */
  steady?: number
  /** How much of its noise is taken away, from 0 to 100. */
  calm?: number
}
/** How the camera of a video moved: at some instants of it, in thousandths of a second, where it was, how it was turned and how close. */
export interface Shake {
  times: number[]
  /** Four for each instant. */
  path: number[]
}
/** Layers that are hidden, held still and faded at once. */
export interface Group {
  id: string
  name: string
  hidden: boolean
  locked: boolean
  /** From 0 to 100. */
  opacity: number
}
/** A piece that goes on top of a photo, and the part of it that it takes up. */
export interface Fix {
  picture: string
  box: Box
}
export interface PhotoLayer extends LayerBase {
  kind: 'photo'
  picture: string
  /** What was rubbed out or copied in it, from first to last. */
  fixes?: Fix[]
  /** Width divided by height. */
  ratio: number
  place: Place
  /** In a collage, the cell that it is seen through. */
  cell?: string
  /** It moves: its picture is only the first instant of a video. */
  clip?: Clip
  /** In a film, the part of it that is used. Without a span of its own, it is one of the pieces that go one after another. */
  take?: Take
  /** The same video as it was recorded, when what is seen is it going backwards, and the second of it at which the other one begins. */
  ahead?: { clip: Clip; to: number; shake?: Shake; figure?: Figure }
  shake?: Shake
  /** What has been followed in it. */
  figure?: Figure
}
/** Something that has been followed in a video, from one second of it on. */
export interface Figure {
  /** Its shape at each instant: white where it is, and black around it. */
  clip: Clip
  from: number
  /** Where it is, thirty times a second: see `figure.ts`. */
  track: number[]
  /** What is around it is taken away. */
  alone?: boolean
  /** The camera goes after it, and how near it gets: from 0 to 100. Without it, it does not. */
  near?: number
}
/** A video or a sound, kept in pieces so that it never has to be whole in memory. */
export interface Clip {
  parts: string[]
  /** In bytes. */
  size: number
  type: string
  seconds: number
  sound: boolean
  /** Pictures a second. */
  rate?: number
}
/** What is heard: nothing, one of the videos, or the sound of another one that is not seen. */
export type Sound = { kind: 'none' } | { kind: 'layer'; layer: string } | { kind: 'file'; name: string; clip: Clip }
/** A sound of a film that is of none of its videos. */
export interface Tune {
  id: string
  name: string
  clip: Clip
  /** At which second of the film it begins. */
  at: number
  /** What is used of it. */
  from: number
  to: number
  /** From 0 to 200. */
  volume: number
  fadeIn: number
  fadeOut: number
}
/** What a project has when its layers go by in time. Its pieces are the layers at the bottom, in the order in which they are seen. */
export interface Film {
  /** Of the sound of all the videos at once, from 0 to 200. */
  volume: number
  tunes: Tune[]
  /** The change from one piece to another that is going on. Only in what is seen at an instant. */
  now?: { was: string; is: string; kind: JoinId; share: number }
}
export interface AdjustLayer extends LayerBase {
  kind: 'adjust'
  /** It does not change the light of what is under it: it covers it, so that it cannot be made out. */
  cover?: Cover
}
/** Words. Its place is the one of the frame that the letters fill; what sticks out of it, such as a shadow, goes apart,
    so that giving it one does not move the text. */
export interface TextLayer extends LayerBase {
  kind: 'text'
  text: TextBody
  /** Width of the frame divided by its height, and how many ems wide it is. */
  ratio: number
  wide: number
  /** What sticks out of the frame, sideways and up and down, in ems. */
  margin: { x: number; y: number }
  place: Place
  cue?: Cue
}
/** It is one of the subtitles of a film. Those of a set look alike. */
export interface Cue {
  /** The set. */
  id: string
  /** Whose voice it is. */
  who?: number
  /** When each word is said, in seconds from when it begins to be seen. */
  beats: [number, number][]
  /** The colour of the word that is being said, if it has one of its own. */
  lit?: string
}
/** What is drawn by hand. Its frame is as large as what there is in it, in the units of the drawing. */
export interface DrawLayer extends LayerBase {
  kind: 'draw'
  marks: Ink[]
  frame: Box
  ratio: number
  place: Place
}
/** Something cut out of a photo. The photo is kept whole, and the cut apart. */
export interface StickerLayer extends LayerBase {
  kind: 'sticker'
  picture: string
  /** The picture that says how much of each point there is. */
  cut: string
  /** The piece of the photo that it takes up. */
  part: Box
  ratio: number
  dress: Dress
  /** What sticks out of its frame, in fractions of its width and of its height. */
  margin: { x: number; y: number }
  place: Place
}
export type Placed = PhotoLayer | TextLayer | DrawLayer | StickerLayer
export type Layer = Placed | AdjustLayer
export const isPlaced = (oLayer?: Layer): oLayer is Placed => !!oLayer && oLayer.kind !== 'adjust'
/** Light and filters are for these. What is written, drawn or covered has its own colours. */
export const takesLight = (oLayer?: Layer): boolean => oLayer?.kind === 'photo' || oLayer?.kind === 'sticker' || (oLayer?.kind === 'adjust' && !oLayer.cover)
/** The mask of a photo goes with it. Any other stays on the page: what is in front of a text does not move when the text does. */
export const masksPage = (oLayer: Layer): boolean => oLayer.kind !== 'photo'

/** A background: a colour, one that turns into another, a photo of the project out of focus or, in a film, each piece behind itself. */
export type Back = Extract<Fill, { kind: 'colour' | 'blend' }> | { kind: 'soft'; picture: string; blur: number } | { kind: 'self'; blur: number }
export interface Doc {
  w: number
  h: number
  /** With the livelier colours of the photo it started from. */
  wide?: boolean
  /** What is behind everything. Without it, nothing: what is see-through stays so. */
  back?: Back
  /** How the page is shared out, when it is a collage. */
  grid?: Grid
  /** From back to front. */
  layers: Layer[]
  groups?: Group[]
  /** Without it, the first video that has any. */
  sound?: Sound
  /** It is a film: its layers go by in time. */
  film?: Film
}

export const KIND_TEXT: Record<Layer['kind'], string> = { photo: 'Foto', text: 'Texto', draw: 'Dibujo', sticker: 'Sticker', adjust: 'Ajuste' }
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
export const textLayer = (sName: string, oOwn: Pick<TextLayer, 'text' | 'ratio' | 'wide' | 'margin'>, oPlace: Partial<Place>): TextLayer => ({ ...fresh(sName), kind: 'text', ...oOwn, place: { ...CENTRED, ...oPlace } })
export const drawLayer = (sName: string, oOwn: Pick<DrawLayer, 'marks' | 'frame' | 'ratio'>, oPlace: Partial<Place>): DrawLayer => ({ ...fresh(sName), kind: 'draw', ...oOwn, place: { ...CENTRED, ...oPlace } })
export const stickerLayer = (sName: string, oOwn: Pick<StickerLayer, 'picture' | 'cut' | 'part' | 'ratio' | 'dress' | 'margin'>, oPlace: Partial<Place>): StickerLayer => ({ ...fresh(sName), kind: 'sticker', ...oOwn, place: { ...CENTRED, ...oPlace } })
export const adjustLayer = (sName: string): AdjustLayer => ({ ...fresh(sName), kind: 'adjust' })
/** It begins covering nothing: what it covers is painted. */
export const coverLayer = (sName: string, oCover: Cover): AdjustLayer => ({ ...adjustLayer(sName), cover: oCover, mask: { from: 'none', strokes: [], inverse: false } })
/** The photo a project starts with. It begins locked: it is the floor everything else stands on. */
export const newDoc = (sPicture: string, iWide: number, iHigh: number, bLively = false): Doc => ({ ...fitLimits(iWide, iHigh), ...(bLively && { wide: true }), layers: [{ ...photoLayer('Foto', sPicture, iWide / iHigh), locked: true }] })

export const isWide = (oDoc: Doc): boolean => !!oDoc.wide && canBeWide()
export const aspectOf = (oDoc: Doc): number => oDoc.w / oDoc.h
/** Height of a layer as a fraction of the document. */
export const heightOf = (oLayer: Placed, fAspect: number): number => (oLayer.place.w * fAspect) / oLayer.ratio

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
/** Where the frame of a layer is. */
export function standOf(oLayer: Layer, fAspect: number): Stand {
  if (oLayer.kind === 'adjust') return { box: WHOLE }
  const { x: fX, y: fY, w: fWide, ...oRest } = oLayer.place
  const fHigh = heightOf(oLayer, fAspect)
  return { box: { x: fX - fWide / 2, y: fY - fHigh / 2, w: fWide, h: fHigh }, ...oRest }
}
/** And where what is painted of it is, which for a text or a sticker is more than its frame. */
export function lookOf(oLayer: Layer, fAspect: number): Look {
  const oStand = standOf(oLayer, fAspect)
  const oShared = { opacity: oLayer.opacity / 100, blend: oLayer.blend, tone: toneOfLayer(oLayer), ...(oLayer.kind === 'adjust' && oLayer.cover && { cover: oLayer.cover }) }
  if (oLayer.kind !== 'text' && oLayer.kind !== 'sticker') return { ...oStand, ...oShared }
  const { x, y, w, h } = oStand.box
  const fEm = oLayer.kind === 'text' ? w / oLayer.wide : 0
  const fSide = oLayer.margin.x * (fEm || w)
  const fOver = oLayer.margin.y * (fEm * fAspect || h)
  return { ...oStand, ...oShared, box: { x: x - fSide, y: y - fOver, w: w + fSide * 2, h: h + fOver * 2 }, deep: Math.max(w * fAspect, h) }
}
/** Where the corners of a layer are, in fractions of the document. */
export function cornersOf(oLayer: Placed, fAspect: number): Spot[] {
  const oPath = ontoDoc(standOf(oLayer, fAspect), fAspect)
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
export const changeLayer = (oDoc: Doc, sId: string, oChange: Partial<LayerBase> | Partial<PhotoLayer> | Partial<TextLayer> | Partial<DrawLayer> | Partial<StickerLayer> | Partial<AdjustLayer>): Doc => ({
  ...oDoc,
  layers: oDoc.layers.map((oLayer) => (oLayer.id === sId ? ({ ...oLayer, ...oChange } as Layer) : oLayer)),
})
export function addLayer(oDoc: Doc, oLayer: Layer, sAbove?: string): Doc {
  const iAt = oDoc.layers.findIndex(({ id: sId }) => sId === sAbove)
  const aLayers = [...oDoc.layers]
  // On top of one that is in a group, it is in that group too
  const sGroup = oDoc.layers[iAt]?.group
  aLayers.splice(iAt < 0 ? aLayers.length : iAt + 1, 0, sGroup && !(oLayer.kind === 'photo' && oLayer.cell) ? { ...oLayer, group: sGroup } : oLayer)
  return { ...oDoc, layers: aLayers }
}
export const removeLayer = (oDoc: Doc, sId: string): Doc => tidy({ ...oDoc, layers: oDoc.layers.filter((oLayer) => oLayer.id !== sId) })
/** Groups that nobody is in any more go away. */
export function tidy(oDoc: Doc): Doc {
  const aLeft = oDoc.groups?.filter(({ id: sId }) => oDoc.layers.some(({ group: sGroup }) => sGroup === sId))
  if (!aLeft || aLeft.length === oDoc.groups!.length) return oDoc
  const { groups: _, ...oRest } = oDoc
  return aLeft.length ? { ...oRest, groups: aLeft } : oRest
}
export function copyOf(oLayer: Layer): Layer {
  const oCopy = { ...oLayer, id: newId(), name: `${oLayer.name.replace(/ copia( \d+)?$/, '')} copia`, locked: false }
  // Two photos do not fit in one cell: the copy is a photo on top of the page
  if (oCopy.kind === 'photo') delete oCopy.cell
  delete oCopy.group
  // A little to one side, so that it can be seen that there are two
  return isPlaced(oCopy) && oCopy.place.w < 1 ? { ...oCopy, place: { ...oCopy.place, x: oCopy.place.x + 0.03, y: oCopy.place.y + 0.03 } } : oCopy
}
/** A name that is not taken yet: Foto, Foto 2, Foto 3. */
export function freeName(oDoc: Doc, sBase: string): string {
  const aTaken = new Set(oDoc.layers.map((oLayer) => oLayer.name))
  if (!aTaken.has(sBase)) return sBase
  let iNumber = 2
  while (aTaken.has(`${sBase} ${iNumber}`)) iNumber++
  return `${sBase} ${iNumber}`
}
/** The photo that fills the letters of a text, for each of its looks. */
const fillsOf = ({ style: oStyle, spans: aSpans }: TextBody): string[] => [oStyle.fill, ...aSpans.flatMap(({ own: oOwn }) => oOwn.fill ?? [])].flatMap((oFill) => (oFill.kind === 'picture' ? [oFill.picture] : []))
export const picturesIn = (oLayer: Layer): string[] => (oLayer.kind === 'photo' ? [oLayer.picture, ...(oLayer.fixes ?? []).map((oFix) => oFix.picture), ...(oLayer.clip?.parts ?? []), ...(oLayer.ahead?.clip.parts ?? []), ...(oLayer.figure?.clip.parts ?? []), ...(oLayer.ahead?.figure?.clip.parts ?? [])] : oLayer.kind === 'sticker' ? [oLayer.picture, oLayer.cut] : oLayer.kind === 'text' ? fillsOf(oLayer.text) : [])
/** What a photo looks like: the same one with something put right in it is another. */
export const faceOf = ({ picture: sPicture, fixes: aFixes = [] }: PhotoLayer): string => [sPicture, ...aFixes.map((oFix) => oFix.picture)].join('+')
export const picturesOf = (aDocs: Doc[]): Set<string> => new Set(aDocs.flatMap((oDoc) => [...oDoc.layers.flatMap(picturesIn), ...(oDoc.back?.kind === 'soft' ? [oDoc.back.picture] : []), ...(oDoc.sound?.kind === 'file' ? oDoc.sound.clip.parts : []), ...(oDoc.film?.tunes.flatMap(({ clip: oClip }) => oClip.parts) ?? [])]))
/** The same for what the project has apart from its layers. */
export const renameShared = <T extends Pick<Doc, 'back' | 'sound' | 'film'>>(oDoc: T, rename: (sPicture: string) => string): T => ({
  ...oDoc,
  ...(oDoc.back?.kind === 'soft' && { back: { ...oDoc.back, picture: rename(oDoc.back.picture) } }),
  ...(oDoc.sound?.kind === 'file' && { sound: { ...oDoc.sound, clip: { ...oDoc.sound.clip, parts: oDoc.sound.clip.parts.map(rename) } } }),
  ...(oDoc.film && { film: { ...oDoc.film, tunes: oDoc.film.tunes.map((oTune) => ({ ...oTune, clip: { ...oTune.clip, parts: oTune.clip.parts.map(rename) } })) } }),
})
/** The same layer with other names for its pictures. */
export function renamePictures(oLayer: Layer, rename: (sPicture: string) => string): Layer {
  const renamedClip = (oClip: Clip): Clip => ({ ...oClip, parts: oClip.parts.map(rename) })
  const renamedFigure = (oFigure?: Figure) => oFigure && { figure: { ...oFigure, clip: renamedClip(oFigure.clip) } }
  if (oLayer.kind === 'photo') return { ...oLayer, picture: rename(oLayer.picture), ...(oLayer.clip && { clip: renamedClip(oLayer.clip) }), ...renamedFigure(oLayer.figure), ...(oLayer.ahead && { ahead: { ...oLayer.ahead, clip: renamedClip(oLayer.ahead.clip), ...renamedFigure(oLayer.ahead.figure) } }), ...(oLayer.fixes && { fixes: oLayer.fixes.map((oFix) => ({ ...oFix, picture: rename(oFix.picture) })) }) }
  if (oLayer.kind === 'sticker') return { ...oLayer, picture: rename(oLayer.picture), cut: rename(oLayer.cut) }
  if (oLayer.kind !== 'text') return oLayer
  const renamed = (oFill: Fill): Fill => (oFill.kind === 'picture' ? { ...oFill, picture: rename(oFill.picture) } : oFill)
  const { style: oStyle, spans: aSpans } = oLayer.text
  return { ...oLayer, text: { ...oLayer.text, style: { ...oStyle, fill: renamed(oStyle.fill) }, spans: aSpans.map((oSpan) => (oSpan.own.fill ? { ...oSpan, own: { ...oSpan.own, fill: renamed(oSpan.own.fill) } } : oSpan)) } }
}

// ---- What moves --------------------------------------------------------------------------------

export type Moving = PhotoLayer & { clip: Clip }
export const isMoving = (oLayer?: Layer): oLayer is Moving => oLayer?.kind === 'photo' && !!oLayer.clip
/** The videos that are seen. */
export const movingIn = (oDoc: Doc): Moving[] => oDoc.layers.filter((oLayer): oLayer is Moving => isMoving(oLayer) && !oLayer.hidden)
/** As long as the longest: the short ones begin again. */
export const secondsOf = (oDoc: Doc): number => movingIn(oDoc).reduce((fMost, { clip: { seconds: fSeconds } }) => Math.max(fMost, fSeconds), 0)
/** Which layer is heard, if what is heard is one of them. */
export function heardIn(oDoc: Doc): Moving | undefined {
  const { sound: oSound } = oDoc
  if (oSound?.kind === 'none' || oSound?.kind === 'file') return undefined
  const aWith = movingIn(oDoc).filter(({ clip: oClip }) => oClip.sound)
  return (oSound && aWith.find(({ id: sId }) => sId === oSound.layer)) ?? aWith[0]
}
export const soundOf = (oDoc: Doc): Clip | undefined => (oDoc.sound?.kind === 'file' ? oDoc.sound.clip : heardIn(oDoc)?.clip)

export const EMPTY_MASK: Mask = { from: 'all', strokes: [], inverse: false }
