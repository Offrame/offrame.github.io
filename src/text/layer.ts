/* A text as a layer of a project. Changing its words or its look changes how much it takes up, and here it is
   decided what stays still when that happens: its size, and the side on which it is aligned. */

import { aspectOf, textLayer, type Doc, type Place, type TextLayer } from '../project/model'
import { layoutFor, marginOf } from './paint'
import { BASE, type TextBody, type TextStyle } from './style'

const measured = (oBody: TextBody): Pick<TextLayer, 'text' | 'ratio' | 'wide' | 'margin'> => {
  const oLayout = layoutFor(oBody)
  return { text: oBody, ratio: oLayout.wide / oLayout.high, wide: oLayout.wide, margin: marginOf(oBody, oLayout) }
}
/** Height of its letters, as a fraction of the width of the document. */
export const emOf = (oLayer: TextLayer): number => oLayer.place.w / oLayer.wide

/** What a text is called in the list, for as long as nobody gives it a name. */
export const nameOf = (sWords: string): string => sWords.replace(/\s+/g, ' ').trim().slice(0, 28) || 'Texto'

export const START = 0.115
const ROOM = 0.88
export function newText(sWords: string, oStyle: TextStyle = BASE, oDoc: Doc, oPlace: Partial<Place> = {}): TextLayer {
  const fEm = (START * Math.min(oDoc.w, oDoc.h)) / oDoc.w
  const oOwn = measured({ words: sWords, style: oStyle, spans: [], wrap: ROOM / fEm })
  return textLayer(nameOf(sWords), oOwn, { ...oPlace, w: oOwn.wide * fEm })
}

/** The layer with another text, or the same one with another look. */
export function remake(oLayer: TextLayer, oBody: TextBody, oDoc: Doc): TextLayer {
  const oOwn = measured(oBody)
  const fWide = emOf(oLayer) * oOwn.wide
  const { place: oWas, text: oText } = oLayer
  const sAlign = oBody.style.bend ? 'center' : oBody.style.align
  // The side on which it is aligned does not move
  const fShift = ((fWide - oWas.w) / 2) * (sAlign === 'left' || sAlign === 'justify' ? 1 : sAlign === 'right' ? -1 : 0)
  const oPlace = { ...oWas, w: fWide, ...(oText.style.align === oBody.style.align && shifted(oWas, fShift, aspectOf(oDoc))) }
  return { ...oLayer, ...oOwn, place: oPlace, name: oLayer.name === nameOf(oText.words) ? nameOf(oBody.words) : oLayer.name }
}
/** Moves it along the line it is written on. */
export const shifted = ({ x, y, turn: fTurn, flipX: bFlip }: Place, fAlong: number, fAspect: number): { x: number; y: number } => {
  const fReal = bFlip ? -fAlong : fAlong
  return { x: x + Math.cos(fTurn) * fReal, y: y + Math.sin(fTurn) * fReal * fAspect }
}
/** Another size for its letters. Its lines go on being as long as they could be, so that they do not leave the page. */
export function resized(oLayer: TextLayer, fEm: number, oDoc: Doc): TextLayer {
  const { text: oText, place: oPlace, wide: fWide } = oLayer
  return remake({ ...oLayer, place: { ...oPlace, w: fEm * fWide } }, { ...oText, wrap: oText.wrap && (oText.wrap * emOf(oLayer)) / fEm }, oDoc)
}
/** Breaks its lines at another width, leaving the side that is not being pulled where it is. */
export function rewrapped(oLayer: TextLayer, fWide: number, iSide: 1 | -1, oDoc: Doc): TextLayer {
  const oMade = remake({ ...oLayer, text: { ...oLayer.text } }, { ...oLayer.text, wrap: Math.max(0.5, fWide / emOf(oLayer)) }, oDoc)
  return { ...oMade, place: { ...oMade.place, ...shifted(oLayer.place, ((oMade.place.w - oLayer.place.w) / 2) * iSide, aspectOf(oDoc)) } }
}
