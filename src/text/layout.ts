/* Where each letter goes. Everything is in ems of the text, so that it is the same at any size: what is
   written down here is what is seen on the phone and what comes out in the exported photo. */

import type { Measure } from './fonts'
import { strokeOf } from './fonts'
import { runsOf, type Stretch } from './spans'
import type { Letters, TextBody } from './style'

/** One stretch of letters that is painted in one go. */
export interface Mark {
  text: string
  /** Where its baseline begins and the way it goes, in radians. */
  x: number
  y: number
  turn: number
  /** As far as the next one. */
  wide: number
  letters: Letters
  /** They have colours of their own, which nobody should change. */
  emoji: boolean
  /** The line it is in. */
  row: number
}
export interface Row {
  x: number
  y: number
  wide: number
  up: number
  down: number
}
export interface Arc {
  x: number
  /** Centre of the circle, and half of the angle that each row takes up. */
  y: number
  /** 1 when the letters are on the outside of it and -1 when they are inside. */
  side: 1 | -1
}
export interface Layout {
  marks: Mark[]
  rows: Row[]
  arc?: Arc
  /** The frame of the text, which goes from the top of its capitals to the bottom of its tails. */
  wide: number
  high: number
  /** How far the ink goes out of the frame. */
  over: { x: number; y: number }
}

const oLetters = new Intl.Segmenter('es', { granularity: 'grapheme' })
export const lettersOf = (sText: string): string[] => [...oLetters.segment(sText)].map(({ segment: sLetter }) => sLetter)
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u
const isEmoji = (sLetter: string): boolean => EMOJI.test(sLetter) && !/^[\d#*©®™]$/.test(sLetter)
const shown = ({ caps: bCaps }: Letters, sText: string): string => (bCaps ? sText.toLocaleUpperCase('es') : sText)

interface Piece {
  text: string
  letters: Letters
  emoji: boolean
  wide: number
  count: number
}

export function layoutOf(oBody: TextBody, measure: Measure): Layout {
  const { words: sText, style: oStyle, wrap: fWrap = Infinity } = oBody
  const fBetween = oStyle.letters / 100
  const widthOf = (sPiece: string, { font: sFont, weight: iWeight, size: iSize }: Letters): number => (measure(sPiece, sFont, iWeight).wide * iSize) / 100
  const wide = (oWhere: Stretch): number => runsOf(oBody, oWhere).reduce((fSum, { from: iFrom, to: iTo, letters: oOne }) => fSum + widthOf(shown(oOne, sText.slice(iFrom, iTo)), oOne) + (fBetween ? lettersOf(sText.slice(iFrom, iTo)).length * fBetween : 0), 0)

  // ---- Breaking it into lines
  const aLines: (Stretch & { last: boolean })[] = []
  let iParagraph = 0
  for (const sParagraph of sText.split('\n')) {
    let iStart = iParagraph
    let iEnd = iParagraph
    let fFilled = 0
    if (fWrap !== Infinity)
      for (const oToken of sParagraph.matchAll(/\s*\S+/g)) {
        const iFrom = iParagraph + oToken.index
        const iTo = iFrom + oToken[0].length
        const iWord = iTo - oToken[0].trimStart().length
        const fWide = wide({ from: iFrom, to: iTo })
        if (iEnd > iStart && fFilled + fWide - fBetween > fWrap + 1e-6) {
          aLines.push({ from: iStart, to: iEnd, last: false })
          iStart = iWord
          fFilled = wide({ from: iWord, to: iTo })
        } else fFilled += fWide
        iEnd = iTo
      }
    iParagraph += sParagraph.length
    aLines.push({ from: iStart, to: iParagraph, last: true })
    iParagraph++
  }

  // ---- What each line is made of
  const bJustified = oStyle.align === 'justify' && !oStyle.bend
  const aMeasured = aLines.map(({ from: iFrom, to: iTo, last: bLast }) => {
    const aPieces: Piece[] = []
    const aRuns = runsOf(oBody, { from: iFrom, to: iTo })
    for (const { from: iOne, to: iOther, letters: oOne } of aRuns) {
      // An emoji is painted in another way, and a justified line gives its spare room to the spaces
      let sHeld = ''
      let bHeld = false
      const drop = (): void => {
        if (!sHeld) return
        const sShown = bHeld ? sHeld : shown(oOne, sHeld)
        const iCount = lettersOf(sShown).length
        aPieces.push({ text: sShown, letters: oOne, emoji: bHeld, wide: widthOf(sShown, oOne) + iCount * fBetween, count: iCount })
        sHeld = ''
      }
      for (const sLetter of lettersOf(sText.slice(iOne, iOther))) {
        const bEmoji = isEmoji(sLetter)
        if (bEmoji !== bHeld || (bJustified && !bLast && /\s/.test(sLetter) !== /\s$/.test(sHeld))) drop()
        bHeld = bEmoji
        sHeld += sLetter
      }
      drop()
    }
    const aSeen = aRuns.length ? aRuns.map((oRun) => oRun.letters) : [runsOf({ ...oBody, words: ' ', spans: [] })[0].letters]
    const most = (pick: (oOne: Letters) => number): number => Math.max(...aSeen.map(pick))
    return {
      pieces: aPieces,
      last: bLast,
      wide: Math.max(0, aPieces.reduce((fSum, oPiece) => fSum + oPiece.wide, 0) - (aPieces.length ? fBetween : 0)),
      size: most((oOne) => oOne.size / 100),
      up: most((oOne) => (measure('H', oOne.font, oOne.weight).up * oOne.size) / 100),
      down: most((oOne) => (Math.max(0.02, measure('p', oOne.font, oOne.weight).down) * oOne.size) / 100),
    }
  })
  const fWide = Math.max(0.3, ...aMeasured.map((oLine) => oLine.wide))

  // ---- And where it goes
  const aRows: Row[] = []
  const aMarks: Mark[] = []
  let fY = 0
  aMeasured.forEach((oLine, iLine) => {
    fY = iLine ? fY + (oStyle.lines / 100) * oLine.size : oLine.up
    const fSpare = fWide - oLine.wide
    const iSpaces = bJustified && !oLine.last ? oLine.pieces.filter(({ text: sOne }) => /^\s+$/.test(sOne)).length : 0
    const fEach = iSpaces && fSpare > 0 ? fSpare / iSpaces : 0
    const fX = oStyle.align === 'center' ? fSpare / 2 : oStyle.align === 'right' ? fSpare : 0
    aRows.push({ x: fX, y: fY, wide: fEach ? fWide : oLine.wide, up: oLine.up, down: oLine.down })
    let fAt = fX
    for (const { text: sPiece, letters: oOne, emoji: bEmoji, wide: fPiece } of oLine.pieces) {
      const fReal = fPiece + (fEach && /^\s+$/.test(sPiece) ? fEach : 0)
      if (!fBetween && !oStyle.bend) aMarks.push({ text: sPiece, x: fAt, y: fY, turn: 0, wide: fReal, letters: oOne, emoji: bEmoji, row: iLine })
      else {
        // Letter by letter, each where it would be with the ones before it: that is what keeps them well spaced
        let sBefore = ''
        let fBefore = 0
        lettersOf(sPiece).forEach((sLetter, iLetter) => {
          sBefore += sLetter
          const fAfter = widthOf(sBefore, oOne)
          aMarks.push({ text: sLetter, x: fAt + fBefore + iLetter * fBetween, y: fY, turn: 0, wide: fAfter - fBefore + fBetween, letters: oOne, emoji: bEmoji, row: iLine })
          fBefore = fAfter
        })
      }
      fAt += fReal
    }
  })
  const fHigh = fY + aRows.at(-1)!.down
  return oStyle.bend ? bent(aMarks, aRows, fWide, fHigh, oStyle.bend, fBetween, measure) : { marks: aMarks, rows: aRows, wide: fWide, high: fHigh, over: overflow(aMarks, fWide, fHigh, measure) }
}

/** Takes the lines round a circle. The longest keeps its length; at the end of the control it goes all the way round,
    with the room of a space between its end and its beginning. */
function bent(aMarks: Mark[], aRows: Row[], fWide: number, fHigh: number, iBend: number, fBetween: number, measure: Measure): Layout {
  const iSide = iBend > 0 ? 1 : -1
  const fRound = (fWide + 0.35) / ((Math.abs(iBend) / 100) * Math.PI * 2)
  const fMiddle = aRows.reduce((oOne, oOther) => (oOther.wide > oOne.wide ? oOther : oOne)).y
  // A line that is further in than the centre would come out on the other side
  const roundOf = (fY: number): number => Math.max(0.25, fRound + (fMiddle - fY) * iSide)
  const aTurned = aMarks.map((oMark): Mark => {
    const fReal = roundOf(oMark.y)
    const fHalf = (oMark.wide - fBetween) / 2
    const fTurn = ((oMark.x + fHalf - fWide / 2) / fReal) * iSide
    const fX = Math.sin(fTurn) * fReal * iSide
    const fY = -Math.cos(fTurn) * fReal * iSide
    return { ...oMark, turn: fTurn, x: fX - Math.cos(fTurn) * fHalf, y: fY - Math.sin(fTurn) * fHalf }
  })
  const aSpots = aTurned.flatMap((oMark) => corners(oMark, 0, oMark.wide - fBetween, aRows[oMark.row].up, aRows[oMark.row].down))
  if (!aSpots.length) return { marks: [], rows: aRows, wide: fWide, high: fHigh, over: { x: 0, y: 0 } }
  const fLeft = Math.min(...aSpots.map(({ x }) => x))
  const fTop = Math.min(...aSpots.map(({ y }) => y))
  const wide = Math.max(0.3, Math.max(...aSpots.map(({ x }) => x)) - fLeft)
  const high = Math.max(0.3, Math.max(...aSpots.map(({ y }) => y)) - fTop)
  const marks = aTurned.map((oMark) => ({ ...oMark, x: oMark.x - fLeft, y: oMark.y - fTop }))
  return { marks, rows: aRows.map((oRow) => ({ ...oRow, x: oRow.x - fWide / 2, y: roundOf(oRow.y) })), arc: { x: -fLeft, y: -fTop, side: iSide }, wide, high, over: overflow(marks, wide, high, measure) }
}
/** The corners of what a mark takes up, turned as it is. */
function corners({ x, y, turn: fTurn }: Mark, fLeft: number, fRight: number, fUp: number, fDown: number): { x: number; y: number }[] {
  const fCos = Math.cos(fTurn)
  const fSin = Math.sin(fTurn)
  return [[fLeft, -fUp], [fRight, -fUp], [fLeft, fDown], [fRight, fDown]].map(([fX, fY]) => ({ x: x + fX * fCos - fY * fSin, y: y + fX * fSin + fY * fCos }))
}
function overflow(aMarks: Mark[], fWide: number, fHigh: number, measure: Measure): { x: number; y: number } {
  let x = 0
  let y = 0
  for (const oMark of aMarks) {
    const { font: sFont, weight: iWeight, size: iSize, slant: iSlant, under: bUnder } = oMark.letters
    const oInk = measure(oMark.text, sFont, iWeight)
    const fSize = iSize / 100
    const fLean = Math.tan((iSlant * Math.PI) / 180)
    const fExtra = strokeOf(sFont, iWeight).extra
    const fDown = Math.max(oInk.down, bUnder ? 0.2 : 0)
    for (const oSpot of corners(oMark, (oInk.left - fExtra - Math.max(0, fLean * fDown, -fLean * oInk.up)) * fSize, (oInk.right + fExtra + Math.max(0, fLean * oInk.up, -fLean * fDown)) * fSize, (oInk.up + fExtra) * fSize, (fDown + fExtra) * fSize)) {
      x = Math.max(x, -oSpot.x, oSpot.x - fWide)
      y = Math.max(y, -oSpot.y, oSpot.y - fHigh)
    }
  }
  return { x, y }
}
