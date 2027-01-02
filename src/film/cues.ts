/* The subtitles of a film. Each one is a text like any other, seen while it is being said; what they have in common is that all of
   those of a set look alike: what is changed in one is changed in all of them, except for its words and the colour of its voice. */

import { aspectOf, newId, type Doc, type Layer, type TextLayer } from '../project/model'
import { emOf, newText, remake } from '../text/layer'
import { wear, wordsOf } from '../text/spans'
import { BACKING, BASE, type TextStyle } from '../text/style'

/** What is said, and when each of its words is. In seconds of the film. */
export interface Heard {
  from: number
  to: number
  text: string
  who?: number
  beats: [number, number][]
}
/** A colour for each voice. All of them are read well over black. */
export const INKS = ['#ffffff', '#ffd84d', '#7fe3ff', '#ff9ed2', '#a6f59a', '#ffb27a']
/** The one of the word that is being said. */
export const LIT = '#ffd84d'
const LOOK: TextStyle = { ...BASE, backing: { ...BACKING, shape: 'block', opacity: 62, room: 26, round: 22 } }
/** Height of the letters and width of the lines, against the short side of the page. */
const [LETTER, ROOM] = [0.062, 0.86]
const isCue = (oLayer: Layer): oLayer is TextLayer & { cue: NonNullable<TextLayer['cue']> } => oLayer.kind === 'text' && !!oLayer.cue
export const cuesIn = (oDoc: Doc) => oDoc.layers.filter(isCue)

/** The set of subtitles for what has been heard, in the look of the ones that there were. */
export function cuesFrom(aHeard: Heard[], oDoc: Doc, fEnd: number): TextLayer[] {
  const oModel = cuesIn(oDoc)[0]
  const sSet = newId()
  const fEm = (LETTER * Math.min(oDoc.w, oDoc.h)) / oDoc.w
  const grid = (fTime: number): number => Math.round(fTime * 30) / 30
  return aHeard.flatMap(({ from: fFrom, to: fTo, text: sText, who: iWho, beats: aBeats }) => {
    const oSpan = { from: grid(fFrom), to: grid(Math.min(fEnd, fTo)) }
    if (oSpan.to - oSpan.from < 0.09) return []
    const oCue = { id: sSet, beats: aBeats.map(([fStart, fStop]): [number, number] => [Number((fStart - oSpan.from).toFixed(2)), Number((fStop - oSpan.from).toFixed(2))]), ...(iWho !== undefined && { who: iWho }), ...(oModel?.cue.lit && { lit: oModel.cue.lit }) }
    const oPlain = newText(sText, LOOK, oDoc, { x: 0.5, y: 0.82 })
    const oFirst = remake({ ...oPlain, place: { ...oPlain.place, w: oPlain.wide * fEm } }, { ...oPlain.text, wrap: ROOM / fEm }, oDoc)
    const oDressed = oModel ? dress(oFirst, oModel, oDoc, false) : oFirst
    return [{ ...oDressed, cue: oCue, span: oSpan, ...(iWho !== undefined && { text: { ...oDressed.text, style: { ...oDressed.text.style, fill: { kind: 'colour' as const, colour: INKS[iWho % INKS.length] } } } }) }]
  })
}

// ---- All at once -------------------------------------------------------------------------------

/** The same look, the same size and the same place. The colour is of the voice. */
function dress(oLayer: TextLayer, oModel: TextLayer, oDoc: Doc, bColour: boolean): TextLayer {
  const { text: { style: oStyle, wrap: fWrap }, place: oWhere } = oModel
  const fEm = emOf(oModel)
  const { fill: oFill, ...oRest } = oStyle
  const oBody = { ...oLayer.text, style: { ...oRest, fill: bColour ? oFill : oLayer.text.style.fill }, wrap: fWrap }
  const oMade = remake({ ...oLayer, place: { ...oWhere, w: fEm * oLayer.wide } }, oBody, oDoc)
  // All of them begin, end or have their middle at the same point
  const fSide = oStyle.align === 'left' || oStyle.align === 'justify' ? 1 : oStyle.align === 'right' ? -1 : 0
  const fAlong = ((oMade.place.w - oWhere.w) / 2) * fSide * (oWhere.flipX ? -1 : 1)
  const oPlace = { ...oMade.place, x: oWhere.x + Math.cos(oWhere.turn) * fAlong, y: oWhere.y + Math.sin(oWhere.turn) * fAlong * aspectOf(oDoc) }
  return { ...oMade, place: oPlace, opacity: oModel.opacity, blend: oModel.blend, enter: oModel.enter, leave: oModel.leave, loop: oModel.loop }
}
/** Gives to all those of its set how one of them looks. */
export function spread(oDoc: Doc, sId: string): Doc {
  const oModel = oDoc.layers.find((oLayer) => oLayer.id === sId)
  if (!oModel || !isCue(oModel)) return oDoc
  return { ...oDoc, layers: oDoc.layers.map((oLayer) => (oLayer !== oModel && isCue(oLayer) && oLayer.cue.id === oModel.cue.id ? { ...dress(oLayer, oModel, oDoc, oLayer.cue.who === oModel.cue.who), cue: { ...oLayer.cue, lit: oModel.cue.lit } } : oLayer)) }
}
/** The subtitle whose look has just changed, if there is one. */
export function cueChanged(oWas: Doc, oIs: Doc): string {
  for (const oLayer of oIs.layers) {
    if (!isCue(oLayer)) continue
    const oBefore = oWas.layers.find(({ id: sId }) => sId === oLayer.id)
    if (!oBefore || oBefore === oLayer || !isCue(oBefore)) continue
    const { place: oOne, text: oText } = oBefore
    const { place: oOther, text: oNew } = oLayer
    const bMoved = oOne.x !== oOther.x || oOne.y !== oOther.y || oOne.turn !== oOther.turn || oOne.flipX !== oOther.flipX || oOne.flipY !== oOther.flipY || Math.abs(emOf(oBefore) / emOf(oLayer) - 1) > 1e-4
    // Writing in one may make it wider, and that is of its own
    if (oText.style !== oNew.style || oText.wrap !== oNew.wrap || oBefore.opacity !== oLayer.opacity || oBefore.blend !== oLayer.blend || oBefore.cue.lit !== oLayer.cue.lit || (bMoved && oText.words === oNew.words)) return oLayer.id
  }
  return ''
}

// ---- The word that is being said ---------------------------------------------------------------

const mSung = new WeakMap<TextLayer, Map<number, TextLayer>>()
/** A subtitle with the word that is being said in its own colour. The same one for as long as it is said: it is painted once. */
export function sung(oLayer: Layer, fTime: number): Layer {
  if (!isCue(oLayer) || !oLayer.cue.lit) return oLayer
  const { cue: { beats: aBeats, lit: sLit }, text: oText } = oLayer
  const iBeat = aBeats.findLastIndex(([fFrom]) => fTime >= fFrom - 0.02)
  if (iBeat < 0) return oLayer
  const mOwn = mSung.get(oLayer) ?? new Map<number, TextLayer>()
  mSung.set(oLayer, mOwn)
  const oKnown = mOwn.get(iBeat)
  if (oKnown) return oKnown
  const aWords = wordsOf(oText.words)
  // If its words have been written again, each one takes its share of the time
  const oWord = aWords[aWords.length === aBeats.length ? iBeat : Math.min(aWords.length - 1, Math.floor(((iBeat + 0.5) / aBeats.length) * aWords.length))]
  // On a voice that already is of that colour it could not be told
  const sColour = oText.style.fill.kind === 'colour' && oText.style.fill.colour === sLit ? INKS[0] : sLit
  const oNew = oWord ? { ...oLayer, text: wear(oText, [{ from: oWord.from, to: oWord.to }], { fill: { kind: 'colour', colour: sColour } }) } : oLayer
  mOwn.set(iBeat, oNew)
  return oNew
}
/** The beats of one whose beginning has gone that much later. */
export const later = (oLayer: Layer, fBy: number): Partial<TextLayer> => (isCue(oLayer) && fBy ? { cue: { ...oLayer.cue, beats: oLayer.cue.beats.map(([fFrom, fTo]): [number, number] => [Number((fFrom - fBy).toFixed(2)), Number((fTo - fBy).toFixed(2))]) } } : {})
