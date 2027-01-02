/* The time of a film: which pieces there are, when each one is seen and what is seen at an instant. Nothing here knows
   about the screen nor about videos: it goes from one document to another, as everything that can be undone. */

import { coverOf, resized, wholeOf } from '../collage/collage'
import { later, sung } from './cues'
import { gestured } from './gestures'
import { shakeBack } from './steady'
import { aspectOf, CENTRED, findLayer, freeName, newId, photoLayer, type Clip, type Doc, type Film, type Join, type Layer, type PhotoLayer, type Place, type Pose, type Span, type Take, type Tune } from '../project/model'

/** Instants a second. Everything begins and ends at one of them: what is seen while editing is what comes out. */
export const RATE = 30
const STEP = 1 / RATE
/** The shortest that something can be. */
export const SHORTEST = 3 * STEP
/** What a photo is seen for, and the instant that is captured of a video. */
export const PHOTO_SECONDS = 3
export const STILL_SECONDS = 5
/** The most pictures a second that a video going backwards has. */
export const MOST_BACK = 60
/** A frame begins right at the instant that is asked for, and for a rounding it would be the one before: it is asked for a little later. */
export const SURE = 0.002
export const onGrid = (fSeconds: number): number => Number((Math.round(fSeconds * RATE) / RATE).toFixed(4))

export type Piece = PhotoLayer & { take: Take }
export const isPiece = (oLayer?: Layer): oLayer is Piece => oLayer?.kind === 'photo' && !!oLayer.take && !oLayer.span
/** A video or a photo that is on top of the pieces. */
export const isOver = (oLayer?: Layer): oLayer is Piece & { span: Span } => oLayer?.kind === 'photo' && !!oLayer.take && !!oLayer.span
export const piecesOf = (oDoc: Doc): Piece[] => oDoc.layers.filter(isPiece)
export const lengthOf = ({ from: fFrom, to: fTo, speed: fSpeed }: Take): number => Math.max(STEP, onGrid((fTo - fFrom) / fSpeed))

export interface Slot extends Span {
  piece: Piece
  /** What it shares with the one before. */
  shared: number
}
const mSlots = new WeakMap<Layer[], Slot[]>()
/** When each piece is seen. */
export function slotsOf({ layers: aLayers }: Doc): Slot[] {
  const aKnown = mSlots.get(aLayers)
  if (aKnown) return aKnown
  const aSlots: Slot[] = []
  for (const oPiece of aLayers.filter(isPiece)) {
    const fLong = lengthOf(oPiece.take)
    const oBefore = aSlots.at(-1)
    // Each of them keeps at least half of it for itself
    const fShared = oBefore && oPiece.take.join ? onGrid(Math.min(oPiece.take.join.seconds, fLong / 2, (oBefore.to - oBefore.from - oBefore.shared) / 2)) : 0
    const fFrom = onGrid((oBefore?.to ?? 0) - fShared)
    aSlots.push({ piece: oPiece, from: fFrom, to: onGrid(fFrom + fLong), shared: fShared })
  }
  mSlots.set(aLayers, aSlots)
  return aSlots
}
/** How long the film is. */
export const filmSeconds = (oDoc: Doc): number => slotsOf(oDoc).at(-1)?.to ?? 0
/** The last instant that has a picture. */
export const lastInstant = (oDoc: Doc): number => Math.max(0, onGrid(filmSeconds(oDoc) - STEP))
/** When a layer is seen. */
export function spanOf(oDoc: Doc, oLayer: Layer): Span {
  const fEnd = filmSeconds(oDoc)
  if (isPiece(oLayer)) return slotsOf(oDoc).find(({ piece: oPiece }) => oPiece.id === oLayer.id) ?? { from: 0, to: 0 }
  if (!oLayer.span) return { from: 0, to: fEnd }
  return { from: oLayer.span.from, to: Math.min(fEnd, isOver(oLayer) ? onGrid(oLayer.span.from + lengthOf(oLayer.take)) : oLayer.span.to) }
}
const HAIR = 1e-3
const isIn = ({ from: fFrom, to: fTo }: Span, fTime: number): boolean => fTime >= fFrom - HAIR && fTime < fTo - HAIR
/** The piece that an instant is of. In the middle of a change, the one that is seen more. */
export function slotAt(oDoc: Doc, fTime: number): Slot | undefined {
  const aSlots = slotsOf(oDoc)
  const aIn = aSlots.filter((oSlot) => isIn(oSlot, fTime))
  if (aIn.length < 2) return aIn[0] ?? aSlots.at(-1)
  return fTime < aIn[1].from + aIn[1].shared / 2 ? aIn[0] : aIn[1]
}
/** The instant of its video that a layer shows `fLocal` seconds after it has begun to be seen. */
export const sourceAt = ({ from: fFrom, to: fTo, speed: fSpeed }: Take, fLocal: number): number => Math.max(0, Math.min(fTo - STEP / 2, fFrom + fLocal * fSpeed))

// ---- How a layer is at an instant --------------------------------------------------------------

const ease = (fShare: number): number => fShare * fShare * (3 - 2 * fShare)
const between = (fOne: number, fOther: number, fShare: number): number => fOne + (fOther - fOne) * fShare
function placeBetween(oOne: Place, oOther: Place, fShare: number): Place {
  // It turns the short way round
  const fTurn = Math.atan2(Math.sin(oOther.turn - oOne.turn), Math.cos(oOther.turn - oOne.turn))
  // What grows does so at a pace that the eye sees as even
  const fWide = oOne.w > 0 && oOther.w > 0 ? oOne.w * (oOther.w / oOne.w) ** fShare : between(oOne.w, oOther.w, fShare)
  return { ...oOne, x: between(oOne.x, oOther.x, fShare), y: between(oOne.y, oOther.y, fShare), w: fWide, turn: oOne.turn + fTurn * fShare }
}
/** The layer as it is `fLocal` seconds after it has begun to be seen. */
export function posed<T extends Layer>(oLayer: T, fLocal: number): T {
  const { poses: aPoses } = oLayer
  if (!aPoses?.length) return oLayer
  const iNext = aPoses.findIndex(({ at: fAt }) => fAt > fLocal + HAIR)
  const [oWas, oNext] = [aPoses[(iNext < 0 ? aPoses.length : iNext) - 1] ?? aPoses[0], aPoses[iNext] ?? aPoses.at(-1)!]
  const fShare = oNext.at > oWas.at ? ease(Math.max(0, Math.min(1, (fLocal - oWas.at) / (oNext.at - oWas.at)))) : 0
  const oOwn = { opacity: between(oWas.opacity, oNext.opacity, fShare) }
  return (oWas.place && oNext.place ? { ...oLayer, ...oOwn, place: placeBetween(oWas.place, oNext.place, fShare) } : { ...oLayer, ...oOwn }) as T
}
/** What there is at an instant, as a document of its own: whatever edits it does not have to know that there is time. */
/** With `bRuns`, as it is seen while the film runs: each thing comes in and goes away, and the word that is being said has its own colour. It is
    for seeing it, not for changing it. */
export function seenAt(oWhole: Doc, fTime: number, bRuns = false): Doc {
  if (!oWhole.film) return oWhole
  const aIn = slotsOf(oWhole).filter((oSlot) => isIn(oSlot, fTime))
  const aLayers = oWhole.layers.flatMap((oLayer) => {
    const oSpan = spanOf(oWhole, oLayer)
    if (!isIn(oSpan, fTime)) return []
    const fLocal = fTime - oSpan.from
    return [bRuns ? gestured(posed(sung(oLayer, fLocal), fLocal), fLocal, oSpan.to - oSpan.from) : posed(oLayer, fLocal)]
  })
  const oIs = aIn[1]
  const oNow: Film['now'] = oIs && { was: aIn[0].piece.id, is: oIs.piece.id, kind: oIs.piece.take.join!.kind, share: Math.max(0, Math.min(1, (fTime - oIs.from + STEP / 2) / oIs.shared)) }
  return { ...oWhole, layers: aLayers, film: oNow ? { ...oWhole.film, now: oNow } : oWhole.film }
}
/** Puts back in the film what has been done to what was seen of it at an instant. */
export function weave(oWhole: Doc, oWas: Doc, oIs: Doc, fTime: number): Doc {
  const mWas = new Map(oWas.layers.map((oLayer) => [oLayer.id, oLayer]))
  const mIs = new Map(oIs.layers.map((oLayer) => [oLayer.id, oLayer]))
  const mOwn = new Map(oWhole.layers.map((oLayer) => [oLayer.id, oLayer]))
  const back = (oLayer: Layer): Layer => {
    const [oOwn, oBefore] = [mOwn.get(oLayer.id), mWas.get(oLayer.id)]
    if (!oOwn || !oBefore) return withTime(oWhole, oLayer, fTime)
    if (oLayer === oBefore) return oOwn
    if (!oOwn.poses?.length) return oLayer
    // One that moves by itself is changed at that instant, and is as it was at the others
    const oKept = { ...oLayer, opacity: oOwn.opacity, poses: oOwn.poses, ...('place' in oOwn && { place: oOwn.place }) } as Layer
    const bPlaced = 'place' in oLayer && oLayer.place !== (oBefore as PhotoLayer).place
    if (!bPlaced && oLayer.opacity === oBefore.opacity) return oLayer.poses === oBefore.poses ? oKept : { ...oKept, poses: oLayer.poses }
    return withPose(oKept, { at: onGrid(fTime - spanOf(oWhole, oOwn).from), opacity: oLayer.opacity, ...('place' in oLayer && { place: oLayer.place }) })
  }
  // Those that are seen take, in their new order, the places that they had; those that are new go on top of the one under them
  const aKnown = oIs.layers.filter(({ id: sId }) => mOwn.has(sId))
  let iKnown = 0
  const aLayers = oWhole.layers.flatMap((oLayer) => {
    if (!mWas.has(oLayer.id)) return [oLayer]
    const oNext = aKnown[iKnown++]
    return oNext ? [back(oNext)] : []
  })
  oIs.layers.forEach((oLayer, i) => {
    if (mOwn.has(oLayer.id)) return
    const sUnder = oIs.layers.slice(0, i).findLast(({ id: sId }) => aLayers.some((oOne) => oOne.id === sId))?.id
    aLayers.splice(aLayers.findIndex(({ id: sId }) => sId === sUnder) + 1, 0, back(oLayer))
  })
  const { now: _, ...oFilm } = oIs.film ?? oWhole.film!
  const oNew: Doc = { ...oIs, layers: tidyPile(aLayers), film: oIs.film === oWas.film ? oWhole.film : oFilm }
  // The film cannot be left without any piece
  if (!oNew.layers.some(isPiece)) return oWhole
  return oWas.layers.some((oLayer) => isPiece(oLayer) && !mIs.has(oLayer.id)) ? carry(oWhole, oNew) : oNew
}
/** What is put in a film without saying when. What covers, and what changes the light of all there is under it, is for all of it. */
function withTime(oWhole: Doc, oLayer: Layer, fTime: number): Layer {
  if (oLayer.span || isPiece(oLayer) || oLayer.kind === 'adjust') return oLayer
  const fEnd = filmSeconds(oWhole)
  const fFrom = onGrid(Math.max(0, Math.min(fTime, fEnd - 1)))
  return { ...oLayer, span: { from: fFrom, to: onGrid(Math.min(fEnd, fFrom + PHOTO_SECONDS)) } }
}
/** The pieces are always under everything else. */
const tidyPile = (aLayers: Layer[]): Layer[] => (aLayers.some((oLayer, i) => isPiece(oLayer) && i && !isPiece(aLayers[i - 1])) ? [...aLayers.filter(isPiece), ...aLayers.filter((oLayer) => !isPiece(oLayer))] : aLayers)

// ---- Poses -------------------------------------------------------------------------------------

const withPose = <T extends Layer>(oLayer: T, oPose: Pose): T => ({ ...oLayer, poses: [...(oLayer.poses ?? []).filter(({ at: fAt }) => Math.abs(fAt - oPose.at) > STEP / 2), oPose].sort((oOne, oOther) => oOne.at - oOther.at) })
const change = (oDoc: Doc, sId: string, make: (oLayer: Layer) => Layer): Doc => ({ ...oDoc, layers: oDoc.layers.map((oLayer) => (oLayer.id === sId ? make(oLayer) : oLayer)) })
/** The pose that a layer has at that very instant, if any. */
export function poseAt(oDoc: Doc, oLayer: Layer, fTime: number): Pose | undefined {
  const fLocal = fTime - spanOf(oDoc, oLayer).from
  return oLayer.poses?.find(({ at: fAt }) => Math.abs(fAt - fLocal) <= STEP / 2)
}
/** Notes how a layer is at an instant or, if it was already noted, forgets it. */
export function togglePose(oDoc: Doc, sId: string, fTime: number): Doc {
  const oLayer = findLayer(oDoc, sId)
  if (!oLayer) return oDoc
  const oHas = poseAt(oDoc, oLayer, fTime)
  const fLocal = onGrid(fTime - spanOf(oDoc, oLayer).from)
  const oNow = posed(oLayer, fLocal)
  const oAs = { opacity: oNow.opacity, ...('place' in oNow && { place: oNow.place }) }
  if (!oHas) return change(oDoc, sId, (oOne) => withPose(oOne, { at: fLocal, ...oAs }))
  const aLeft = oLayer.poses!.filter((oPose) => oPose !== oHas)
  // Without any other, it stays as it is now
  return change(oDoc, sId, ({ poses: _, ...oOne }) => (aLeft.length ? { ...oOne, poses: aLeft } : { ...oOne, ...oAs }) as Layer)
}
export const clearPoses = (oDoc: Doc, sId: string, fTime: number): Doc => change(oDoc, sId, (oLayer) => {
  const { poses: _, ...oRest } = posed(oLayer, fTime - spanOf(oDoc, oLayer).from)
  return oRest as Layer
})
const shifted = (aPoses: Pose[] | undefined, fBy: number, fTimes = 1): { poses?: Pose[] } => (aPoses?.length ? { poses: aPoses.map((oPose) => ({ ...oPose, at: onGrid((oPose.at + fBy) * fTimes) })) } : {})

// ---- What goes on top, when what is under it changes -------------------------------------------

/** Keeps each thing that is on top over the same instant of the same piece. */
export function carry(oWas: Doc, oIs: Doc): Doc {
  const aWas = slotsOf(oWas)
  const mIs = new Map(slotsOf(oIs).map((oSlot) => [oSlot.piece.id, oSlot]))
  const fEnd = filmSeconds(oIs)
  const whereNow = (fTime: number): number => {
    const iAt = Math.max(0, aWas.findLastIndex(({ from: fFrom }) => fFrom <= fTime + HAIR))
    const oAt = aWas[iAt]
    const oNow = oAt && mIs.get(oAt.piece.id)
    if (oNow) {
      // By the instant of the video, in case it has been cut or goes faster
      const fSource = oAt.piece.take.from + (fTime - oAt.from) * oAt.piece.take.speed
      const { take: oTake } = oNow.piece
      const fLocal = oTake === oAt.piece.take || !oNow.piece.clip ? fTime - oAt.from : (fSource - oTake.from) / oTake.speed
      return oNow.from + Math.max(0, Math.min(oNow.to - oNow.from, fLocal))
    }
    // The piece has gone: to where it was
    const oBefore = aWas.slice(0, iAt).findLast(({ piece: oPiece }) => mIs.has(oPiece.id))
    return oBefore ? mIs.get(oBefore.piece.id)!.to : 0
  }
  return {
    ...oIs,
    layers: oIs.layers.map((oLayer) => {
      if (!oLayer.span || findLayer(oWas, oLayer.id)?.span !== oLayer.span) return oLayer
      const { from: fFrom, to: fTo } = oLayer.span
      const fNow = onGrid(Math.max(0, Math.min(fEnd - SHORTEST, whereNow(fFrom))))
      return Math.abs(fNow - fFrom) < STEP / 2 ? oLayer : { ...oLayer, span: { from: fNow, to: onGrid(fNow + fTo - fFrom) } }
    }),
  }
}

// ---- Editing the pieces ------------------------------------------------------------------------

export interface Brought {
  picture: string
  ratio: number
  clip?: Clip
}
/** Whole inside the page. */
const fitted = (fRatio: number, fAspect: number): Place => ({ ...CENTRED, w: Math.min(1, fRatio / fAspect) })
function pieceFrom(oDoc: Doc, { picture: sPicture, ratio: fRatio, clip: oClip }: Brought): Piece {
  return { ...photoLayer(freeName(oDoc, oClip ? 'Vídeo' : 'Foto'), sPicture, fRatio, fitted(fRatio, aspectOf(oDoc))), ...(oClip && { clip: oClip }), take: { from: 0, to: onGrid(oClip ? oClip.seconds : PHOTO_SECONDS), speed: 1, volume: 100 } }
}

// ---- On the page -------------------------------------------------------------------------------

/** How wide a piece has to be to be seen whole, or to leave nothing of the page to be seen. */
export const widthFor = ({ ratio: fRatio, place: { turn: fTurn } }: Pick<Piece, 'ratio' | 'place'>, fAspect: number, bCover: boolean): number => (bCover ? coverOf : wholeOf)({ x: 0, y: 0, w: fAspect, h: 1 }, fRatio, fTurn) / fAspect
const isNear = (fOne: number, fOther: number): boolean => Math.abs(fOne / fOther - 1) < 0.002
/** Whether a piece is in the middle and as large as it can be without losing anything of it, or fills the page. */
export function fittingOf(oPiece: Piece, fAspect: number): 'whole' | 'cover' | 'free' {
  const { place: { x, y, w } } = oPiece
  if (Math.abs(x - 0.5) > 0.002 || Math.abs(y - 0.5) > 0.002) return 'free'
  return isNear(w, widthFor(oPiece, fAspect, false)) ? 'whole' : isNear(w, widthFor(oPiece, fAspect, true)) ? 'cover' : 'free'
}
/** A page with another shape and the same short side. What was fitted to it is fitted again. */
export function reshape(oDoc: Doc, fRatio: number): Doc {
  const fShort = Math.min(oDoc.w, oDoc.h)
  const even = (fSide: number): number => Math.max(2, Math.round(fSide / 2) * 2)
  const oSize = fRatio < 1 ? { w: even(fShort), h: even(fShort / fRatio) } : { w: even(fShort * fRatio), h: even(fShort) }
  const fWas = aspectOf(oDoc)
  const fAspect = oSize.w / oSize.h
  const oNew = resized(oDoc, oSize)
  return { ...oNew, layers: oNew.layers.map((oLayer, i) => {
    const oBefore = oDoc.layers[i]
    const sFitting = isPiece(oBefore) ? fittingOf(oBefore, fWas) : 'free'
    return sFitting === 'free' || !isPiece(oLayer) ? oLayer : { ...oLayer, place: { ...oLayer.place, w: widthFor(oLayer, fAspect, sFitting === 'cover') } }
  }) }
}
const LONGEST_PAGE = 3840
/** A film with the shape and the size of the first thing in it. */
export function newFilm(aBrought: (Brought & { w?: number; h?: number })[]): Doc {
  const { ratio: fRatio, w = 1080 * Math.max(1, fRatio), h = w / fRatio } = aBrought[0]
  const fScale = Math.min(1, LONGEST_PAGE / Math.max(w, h))
  const even = (fSide: number): number => Math.max(2, Math.round((fSide * fScale) / 2) * 2)
  const oDoc: Doc = { w: even(w), h: even(h), back: { kind: 'colour', colour: '#000000' }, layers: [], film: { volume: 100, tunes: [] } }
  return insertPieces(oDoc, aBrought, 0)
}
/** Puts them in front of the piece that has that number. */
export function insertPieces(oDoc: Doc, aBrought: Brought[], iAt: number): Doc {
  let oNew = oDoc
  aBrought.forEach((oOne, i) => {
    const aPieces = piecesOf(oNew)
    const oPiece = pieceFrom(oNew, oOne)
    oNew = { ...oNew, layers: [...aPieces.slice(0, iAt + i), oPiece, ...aPieces.slice(iAt + i), ...oNew.layers.filter((oLayer) => !isPiece(oLayer))] }
  })
  return carry(oDoc, oNew)
}
/** The cut between two pieces that is nearest to an instant, as the number of the piece that comes after it. */
export function cutNear(oDoc: Doc, fTime: number): number {
  const aCuts = [0, ...slotsOf(oDoc).map(({ to: fTo }) => fTo)]
  return aCuts.reduce((iBest, fCut, i) => (Math.abs(fCut - fTime) < Math.abs(aCuts[iBest] - fTime) ? i : iBest), 0)
}
/** One that is on top of the pieces, from an instant on. */
export function layOver(oDoc: Doc, oBrought: Brought, fTime: number): { doc: Doc; layer: Layer } {
  const oPiece = pieceFrom(oDoc, oBrought)
  const fAspect = aspectOf(oDoc)
  const fFrom = onGrid(Math.max(0, Math.min(fTime, filmSeconds(oDoc) - SHORTEST)))
  const oLayer: Layer = { ...oPiece, place: { ...CENTRED, w: Math.min(0.5, (0.5 * oBrought.ratio) / fAspect) }, span: { from: fFrom, to: onGrid(fFrom + lengthOf(oPiece.take)) } }
  return { doc: { ...oDoc, layers: [...oDoc.layers, oLayer] }, layer: oLayer }
}
/** Two pieces where there was one. What was done to it goes with both, and the change that it had with the first. */
export function splitAt(oDoc: Doc, sId: string, fTime: number): { doc: Doc; second: string } | null {
  const oLayer = findLayer(oDoc, sId)
  if (!oLayer) return null
  const oSpan = spanOf(oDoc, oLayer)
  const fLocal = onGrid(fTime - oSpan.from)
  if (fLocal < SHORTEST - HAIR || oSpan.to - oSpan.from - fLocal < SHORTEST - HAIR) return null
  const sSecond = newId()
  const oSecond = { ...oLayer, id: sSecond, name: freeName(oDoc, oLayer.name.replace(/ \d+$/, '')), ...splitPoses(oLayer, fLocal, 1) } as Layer
  const oFirst = { ...oLayer, ...splitPoses(oLayer, fLocal, 0) } as Layer
  if (oLayer.span) {
    oFirst.span = { from: oSpan.from, to: onGrid(fTime) }
    // Where it has been cut, it neither goes away nor comes
    delete oFirst.leave
    delete oSecond.enter
    oSecond.span = { from: onGrid(fTime), to: oLayer.span.to }
    Object.assign(oSecond, later(oLayer, fLocal))
  }
  if (oLayer.kind === 'photo' && oLayer.take) {
    const { join: _, fadeIn: _in, ...oRest } = oLayer.take
    const { fadeOut: _out, ...oStart } = oLayer.take
    const fCut = Number((oLayer.take.from + fLocal * oLayer.take.speed).toFixed(4))
    ;(oFirst as Piece).take = { ...oStart, to: fCut }
    ;(oSecond as Piece).take = { ...oRest, from: oLayer.clip ? fCut : 0, to: oLayer.clip ? oLayer.take.to : Number((oLayer.take.to - fCut).toFixed(4)) }
  }
  return { doc: { ...oDoc, layers: oDoc.layers.flatMap((oOne) => (oOne.id === sId ? [oFirst, oSecond] : [oOne])) }, second: sSecond }
}
/** Each half has the poses that fall in it, and how it was at the cut. */
function splitPoses(oLayer: Layer, fLocal: number, iHalf: 0 | 1): { poses?: Pose[] } {
  if (!oLayer.poses?.length) return {}
  const oCut = posed(oLayer, fLocal)
  const oPose: Pose = { at: iHalf ? 0 : fLocal, opacity: oCut.opacity, ...('place' in oCut && { place: oCut.place }) }
  const aOwn = oLayer.poses.filter(({ at: fAt }) => (iHalf ? fAt > fLocal + HAIR : fAt < fLocal - HAIR)).map((oOne) => (iHalf ? { ...oOne, at: onGrid(oOne.at - fLocal) } : oOne))
  return { poses: iHalf ? [oPose, ...aOwn] : [...aOwn, oPose] }
}
/** Pulls from one of its ends until it is that long, for as far as the video goes. */
export function trim(oDoc: Doc, sId: string, sEdge: 'start' | 'end', fLong: number): Doc {
  const oLayer = findLayer(oDoc, sId)
  if (!oLayer) return oDoc
  const fWanted = onGrid(Math.max(SHORTEST, fLong))
  if (oLayer.kind === 'photo' && oLayer.take) {
    const { take: oTake, clip: oClip } = oLayer
    const fMost = oClip ? oClip.seconds : Infinity
    const fLess = oClip ? (sEdge === 'start' ? oTake.to : fMost - oTake.from) / oTake.speed : Infinity
    const fReal = onGrid(Math.min(fWanted, Math.floor(fLess * RATE + 0.01) / RATE))
    const fUsed = fReal * oTake.speed
    const oNew: Take = sEdge === 'end' || !oClip ? { ...oTake, to: Number((oTake.from + fUsed).toFixed(4)) } : { ...oTake, from: Number(Math.max(0, oTake.to - fUsed).toFixed(4)) }
    const fGone = lengthOf(oTake) - lengthOf(oNew)
    const oNext = { ...oLayer, take: oNew, ...(sEdge === 'start' && shifted(oLayer.poses, -fGone)), ...(oLayer.span && { span: sEdge === 'start' ? { from: onGrid(oLayer.span.from + fGone), to: oLayer.span.to } : { from: oLayer.span.from, to: onGrid(oLayer.span.to - fGone) } }) }
    if (oNext.span && oNext.span.from < 0) return oDoc
    return settle(oDoc, change(oDoc, sId, () => oNext), isPiece(oLayer))
  }
  const oSpan = spanOf(oDoc, oLayer)
  const fEnd = filmSeconds(oDoc)
  if (sEdge === 'end') return change(oDoc, sId, (oOne) => ({ ...oOne, span: { from: oSpan.from, to: onGrid(Math.min(fEnd, oSpan.from + fWanted)) } }))
  const fFrom = onGrid(Math.max(0, oSpan.to - fWanted))
  return change(oDoc, sId, (oOne) => ({ ...oOne, span: { from: fFrom, to: oSpan.to }, ...shifted(oOne.poses, oSpan.from - fFrom), ...later(oOne, fFrom - oSpan.from) }) as Layer)
}
const settle = (oWas: Doc, oIs: Doc, bCarry: boolean): Doc => (bCarry ? carry(oWas, oIs) : oIs)
export const moveOver = (oDoc: Doc, sId: string, fFrom: number): Doc => {
  const oLayer = findLayer(oDoc, sId)
  if (!oLayer || isPiece(oLayer)) return oDoc
  const { from: fWas, to: fTo } = spanOf(oDoc, oLayer)
  const fNow = onGrid(Math.max(0, Math.min(filmSeconds(oDoc) - SHORTEST, fFrom)))
  return change(oDoc, sId, (oOne) => ({ ...oOne, span: { from: fNow, to: onGrid(fNow + fTo - fWas) } }))
}
/** For all the film, whatever happens to it. Something with a video lasts what the video does. */
export const seenAlways = (oDoc: Doc, sId: string): Doc => change(oDoc, sId, (oLayer) => {
  if (isOver(oLayer)) return oLayer
  const { span: _, ...oRest } = oLayer
  return oRest as Layer
})
export function removePiece(oDoc: Doc, sId: string): Doc {
  const oLayer = findLayer(oDoc, sId)
  if (!oLayer || (isPiece(oLayer) && piecesOf(oDoc).length < 2)) return oDoc
  return settle(oDoc, { ...oDoc, layers: oDoc.layers.filter(({ id: sOne }) => sOne !== sId) }, isPiece(oLayer))
}
export function copyPiece(oDoc: Doc, sId: string): { doc: Doc; copy: string } {
  const oLayer = findLayer(oDoc, sId)!
  const sCopy = newId()
  const { from: fFrom, to: fTo } = spanOf(oDoc, oLayer)
  const oCopy = { ...oLayer, id: sCopy, name: freeName(oDoc, oLayer.name.replace(/ \d+$/, '')), ...(oLayer.span && { span: { from: fTo, to: onGrid(fTo * 2 - fFrom) } }) } as Layer
  if (isPiece(oCopy) && oCopy.take.join) oCopy.take = { ...oCopy.take, join: undefined }
  // Something at the end of the film has no room after it: the copy is in the same place
  if (oCopy.span && oCopy.span.from > filmSeconds(oDoc) - SHORTEST) oCopy.span = { from: fFrom, to: fTo }
  const oNew = { ...oDoc, layers: oDoc.layers.flatMap((oOne) => (oOne.id === sId ? [oOne, oCopy] : [oOne])) }
  return { doc: settle(oDoc, oNew, isPiece(oLayer)), copy: sCopy }
}
/** Takes a piece to another place among the others. `iTo` counts without it. */
export function movePiece(oDoc: Doc, sId: string, iTo: number): Doc {
  const aPieces = piecesOf(oDoc)
  const oPiece = aPieces.find(({ id: sOne }) => sOne === sId)
  if (!oPiece || aPieces.indexOf(oPiece) === iTo) return oDoc
  const aOthers = aPieces.filter((oOne) => oOne !== oPiece)
  aOthers.splice(iTo, 0, oPiece)
  // The first one comes after nobody
  const aNew = aOthers.map((oOne, i) => (i || !oOne.take.join ? oOne : { ...oOne, take: { ...oOne.take, join: undefined } }))
  return carry(oDoc, { ...oDoc, layers: [...aNew, ...oDoc.layers.filter((oLayer) => !isPiece(oLayer))] })
}
export function setTake(oDoc: Doc, sId: string, oChange: Partial<Take>): Doc {
  const oLayer = findLayer(oDoc, sId)
  if (oLayer?.kind !== 'photo' || !oLayer.take) return oDoc
  const oTake = { ...oLayer.take, ...oChange }
  const fTimes = oLayer.take.speed / oTake.speed
  return settle(oDoc, change(oDoc, sId, (oOne) => ({ ...oOne, take: oTake, ...(fTimes !== 1 && shifted(oOne.poses, 0, fTimes)), ...(oOne.span && { span: { from: oOne.span.from, to: onGrid(oOne.span.from + lengthOf(oTake)) } }) }) as Layer), isPiece(oLayer) && lengthOf(oTake) !== lengthOf(oLayer.take))
}
/** The same change between all of them. */
export function joinAll(oDoc: Doc, oJoin?: Join): Doc {
  const [oFirst] = piecesOf(oDoc)
  return carry(oDoc, { ...oDoc, layers: oDoc.layers.map((oLayer) => (isPiece(oLayer) && oLayer !== oFirst ? { ...oLayer, take: { ...oLayer.take, join: oJoin } } : oLayer)) })
}
export const setJoin = (oDoc: Doc, sId: string, oJoin?: Join): Doc => carry(oDoc, change(oDoc, sId, (oLayer) => (isPiece(oLayer) ? { ...oLayer, take: { ...oLayer.take, join: oJoin } } : oLayer)))
/** The other way round. `oBack` is what is used of its video, from the end to the beginning. */
export const turnBack = (oDoc: Doc, sId: string, oBack: Clip): Doc =>
  change(oDoc, sId, (oLayer) => {
    if (oLayer.kind !== 'photo' || !oLayer.take || !oLayer.clip) return oLayer
    const { from: fFrom, to: fTo } = oLayer.take
    const { shake: oShake, figure: oFigure, ...oRest } = oLayer
    const oMoved = oShake && { shake: shakeBack(oShake, fFrom, fTo, 1 / Math.min(MOST_BACK, oLayer.clip.rate || RATE)) }
    return { ...oRest, ...oMoved, clip: oBack, ahead: { clip: oLayer.clip, to: fTo, ...(oShake && { shake: oShake }), ...(oFigure && { figure: oFigure }) }, take: { ...oLayer.take, from: 0, to: Math.min(oBack.seconds, Number((fTo - fFrom).toFixed(4))) } }
  })
/** As it was recorded. */
export const turnAhead = (oDoc: Doc, sId: string): Doc =>
  change(oDoc, sId, (oLayer) => {
    if (oLayer.kind !== 'photo' || !oLayer.take || !oLayer.ahead) return oLayer
    const { ahead: { clip: oClip, to: fStart, shake: oShake, figure: oFigure }, shake: _shake, figure: _figure, ...oRest } = oLayer
    const { from: fFrom, to: fTo } = oLayer.take
    return { ...oRest, ...(oShake && { shake: oShake }), ...(oFigure && { figure: oFigure }), clip: oClip, take: { ...oLayer.take, from: Number(Math.max(0, fStart - fTo).toFixed(4)), to: Number((fStart - fFrom).toFixed(4)) } }
  })
/** Another video, or a photo, in the place of one. It is seen for as long, if there is so much of it. */
export const swapPiece = (oDoc: Doc, sId: string, oBrought: Brought): Doc => {
  const oWas = findLayer(oDoc, sId)
  if (oWas?.kind !== 'photo' || !oWas.take) return oDoc
  const { clip: _clip, ahead: _ahead, shake: _shake, figure: _figure, ...oRest } = oWas
  const fAspect = aspectOf(oDoc)
  const sFitting = isPiece(oWas) ? fittingOf(oWas, fAspect) : 'free'
  const oNew: Piece = { ...oRest, take: oWas.take, picture: oBrought.picture, ratio: oBrought.ratio, ...(oBrought.clip && { clip: oBrought.clip }) }
  const fLong = lengthOf(oWas.take)
  const oOwn = { ...oWas.take, steady: undefined, calm: undefined }
  oNew.take = oBrought.clip ? { ...oOwn, from: 0, to: onGrid(Math.min(oBrought.clip.seconds, fLong * oWas.take.speed)) } : { ...oOwn, from: 0, to: fLong, speed: 1 }
  if (sFitting !== 'free') oNew.place = { ...oWas.place, w: widthFor(oNew, fAspect, sFitting === 'cover') }
  return settle(oDoc, change(oDoc, sId, () => oNew), isPiece(oWas))
}
/** A photo of an instant, between the two halves of the piece that it is of. */
export function holdAt(oDoc: Doc, sId: string, fTime: number, oStill: Brought): { doc: Doc; still: string } {
  const oPiece = piecesOf(oDoc).find(({ id: sOne }) => sOne === sId)!
  const { join: _, fadeIn: _in, fadeOut: _out, steady: _steady, calm: _calm, ...oTake } = oPiece.take
  const { clip: _clip, ahead: _ahead, shake: _shake, figure: _figure, poses: _poses, ...oLooks } = posed(oPiece, fTime - spanOf(oDoc, oPiece).from)
  const oNew: Piece = { ...oLooks, id: newId(), name: freeName(oDoc, 'Foto'), picture: oStill.picture, ratio: oStill.ratio, take: { ...oTake, from: 0, to: STILL_SECONDS, speed: 1 } }
  const oHalves = splitAt(oDoc, sId, fTime)
  // Right at one of its ends there are no halves
  const oSplit = oHalves?.doc ?? oDoc
  const bAfter = !!oHalves || fTime - spanOf(oDoc, oPiece).from > SHORTEST
  return { doc: carry(oDoc, { ...oSplit, layers: oSplit.layers.flatMap((oLayer) => (oLayer.id !== sId ? [oLayer] : bAfter ? [oLayer, oNew] : [oNew, oLayer])) }), still: oNew.id }
}

// ---- Sounds ------------------------------------------------------------------------------------

export const tuneLength = ({ from: fFrom, to: fTo }: Tune): number => onGrid(fTo - fFrom)
const changeTunes = (oDoc: Doc, make: (aTunes: Tune[]) => Tune[]): Doc => ({ ...oDoc, film: { ...oDoc.film!, tunes: make(oDoc.film!.tunes) } })
export function addTune(oDoc: Doc, sName: string, oClip: Clip, fTime: number): { doc: Doc; tune: string } {
  const oTune: Tune = { id: newId(), name: sName, clip: oClip, at: onGrid(Math.min(fTime, Math.max(0, filmSeconds(oDoc) - SHORTEST))), from: 0, to: onGrid(oClip.seconds), volume: 100, fadeIn: 0, fadeOut: 0 }
  return { doc: changeTunes(oDoc, (aTunes) => [...aTunes, oTune]), tune: oTune.id }
}
export const setTune = (oDoc: Doc, sId: string, oChange: Partial<Tune>): Doc => changeTunes(oDoc, (aTunes) => aTunes.map((oTune) => (oTune.id === sId ? { ...oTune, ...oChange } : oTune)))
export const removeTune = (oDoc: Doc, sId: string): Doc => changeTunes(oDoc, (aTunes) => aTunes.filter((oTune) => oTune.id !== sId))
export function trimTune(oDoc: Doc, sId: string, sEdge: 'start' | 'end', fLong: number): Doc {
  const oTune = oDoc.film!.tunes.find((oOne) => oOne.id === sId)
  if (!oTune) return oDoc
  const fWanted = Math.max(SHORTEST, fLong)
  if (sEdge === 'end') return setTune(oDoc, sId, { to: onGrid(Math.min(oTune.clip.seconds, oTune.from + fWanted)) })
  const fFrom = onGrid(Math.max(0, oTune.to - fWanted, oTune.from - oTune.at))
  return setTune(oDoc, sId, { from: fFrom, at: onGrid(oTune.at + fFrom - oTune.from) })
}
export function splitTune(oDoc: Doc, sId: string, fTime: number): { doc: Doc; second: string } | null {
  const oTune = oDoc.film!.tunes.find((oOne) => oOne.id === sId)
  const fLocal = oTune ? onGrid(fTime - oTune.at) : 0
  if (!oTune || fLocal < SHORTEST - HAIR || tuneLength(oTune) - fLocal < SHORTEST - HAIR) return null
  const sSecond = newId()
  const oSecond = { ...oTune, id: sSecond, at: onGrid(oTune.at + fLocal), from: onGrid(oTune.from + fLocal), fadeIn: 0 }
  return { doc: changeTunes(oDoc, (aTunes) => aTunes.flatMap((oOne) => (oOne === oTune ? [{ ...oTune, to: onGrid(oTune.from + fLocal), fadeOut: 0 }, oSecond] : [oOne]))), second: sSecond }
}

// ---- Lanes -------------------------------------------------------------------------------------

/** Shares out in lanes what is seen at the same time, so that nothing covers anything. */
export function lanesOf<T>(aThings: T[], spanFor: (oThing: T) => Span): T[][] {
  const aLanes: { end: number; things: T[] }[] = []
  for (const oThing of [...aThings].sort((oOne, oOther) => spanFor(oOne).from - spanFor(oOther).from)) {
    const { from: fFrom, to: fTo } = spanFor(oThing)
    const oLane = aLanes.find(({ end: fEnd }) => fEnd <= fFrom + HAIR)
    if (oLane) {
      oLane.things.push(oThing)
      oLane.end = fTo
    } else aLanes.push({ end: fTo, things: [oThing] })
  }
  return aLanes.map(({ things: aOwn }) => aOwn)
}
