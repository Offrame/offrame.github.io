/* Which words look different, and how that survives while they are being written. */

import type { Letters, Span, TextBody } from './style'

export interface Stretch {
  from: number
  to: number
}
/** Each word and where it is. */
export const wordsOf = (sText: string): (Stretch & { text: string })[] => [...sText.matchAll(/\S+/g)].map((oFound) => ({ from: oFound.index, to: oFound.index + oFound[0].length, text: oFound[0] }))

/** The stretches in which everything looks the same, from the first letter to the last. */
export function runsOf({ words: sText, style: oStyle, spans: aSpans }: TextBody, { from: iFrom, to: iTo }: Stretch = { from: 0, to: sText.length }): (Stretch & { letters: Letters })[] {
  const { font, weight, slant, size, caps, under, struck, fill } = oStyle
  const oBase: Letters = { font, weight, slant, size, caps, under, struck, fill }
  const aRuns: (Stretch & { letters: Letters })[] = []
  let iAt = iFrom
  for (const oSpan of aSpans) {
    const iStart = Math.max(oSpan.from, iAt)
    const iEnd = Math.min(oSpan.to, iTo)
    if (iEnd <= iStart) continue
    if (iStart > iAt) aRuns.push({ from: iAt, to: iStart, letters: oBase })
    aRuns.push({ from: iStart, to: iEnd, letters: { ...oBase, ...oSpan.own } })
    iAt = iEnd
  }
  if (iAt < iTo) aRuns.push({ from: iAt, to: iTo, letters: oBase })
  return aRuns
}
/** How the first letter of a stretch looks, which is what the controls show. */
export const lettersAt = (oBody: TextBody, oWhere?: Stretch): Letters => runsOf(oBody, oWhere && { from: oWhere.from, to: Math.max(oWhere.to, oWhere.from + 1) })[0]?.letters ?? runsOf({ ...oBody, words: ' ', spans: [] })[0].letters

/** In order, without gaps of nothing and with those that are alike joined. */
function tidy(aSpans: Span[], iLength: number): Span[] {
  const aClean: Span[] = []
  for (const oSpan of aSpans.map((oOne) => ({ ...oOne, from: Math.max(0, oOne.from), to: Math.min(iLength, oOne.to) })).sort((oOne, oOther) => oOne.from - oOther.from)) {
    if (oSpan.to <= oSpan.from || !Object.keys(oSpan.own).length) continue
    const oLast = aClean.at(-1)
    if (oLast && oLast.to === oSpan.from && JSON.stringify(oLast.own) === JSON.stringify(oSpan.own)) aClean[aClean.length - 1] = { ...oLast, to: oSpan.to }
    else aClean.push(oSpan)
  }
  return aClean
}

/** Gives a look to some words, or to all of them when none are said. */
export function wear(oBody: TextBody, aWhere: Stretch[], oOwn: Partial<Letters>): TextBody {
  if (!aWhere.length) {
    // What is asked of the whole text is for all of it: nobody keeps their own
    const aSpans = oBody.spans.map((oSpan) => ({ ...oSpan, own: Object.fromEntries(Object.entries(oSpan.own).filter(([sKey]) => !(sKey in oOwn))) as Partial<Letters> }))
    return { ...oBody, style: { ...oBody.style, ...oOwn }, spans: tidy(aSpans, oBody.words.length) }
  }
  let aSpans = oBody.spans
  for (const { from: iFrom, to: iTo } of aWhere) {
    const aNext: Span[] = []
    let iAt = iFrom
    for (const oSpan of aSpans) {
      if (oSpan.to <= iFrom || oSpan.from >= iTo) {
        aNext.push(oSpan)
        continue
      }
      const iStart = Math.max(iFrom, oSpan.from)
      const iEnd = Math.min(iTo, oSpan.to)
      if (oSpan.from < iFrom) aNext.push({ ...oSpan, to: iFrom })
      if (iStart > iAt) aNext.push({ from: iAt, to: iStart, own: oOwn })
      aNext.push({ from: iStart, to: iEnd, own: { ...oSpan.own, ...oOwn } })
      if (oSpan.to > iTo) aNext.push({ ...oSpan, from: iTo })
      iAt = iEnd
    }
    if (iAt < iTo) aNext.push({ from: iAt, to: iTo, own: oOwn })
    aSpans = tidy(aNext, oBody.words.length)
  }
  return { ...oBody, spans: aSpans }
}

/** Other words for the same text. What did not change keeps its look, and what is written inside a word takes the look of it. */
export function reword(oBody: TextBody, sNew: string): TextBody {
  const sOld = oBody.words
  if (sNew === sOld) return oBody
  let iSame = 0
  while (iSame < sOld.length && iSame < sNew.length && sOld[iSame] === sNew[iSame]) iSame++
  let iTail = 0
  while (iTail < sOld.length - iSame && iTail < sNew.length - iSame && sOld[sOld.length - 1 - iTail] === sNew[sNew.length - 1 - iTail]) iTail++
  const iGone = sOld.length - iTail
  const iMoved = sNew.length - sOld.length
  const sAdded = sNew.slice(iSame, sNew.length - iTail)
  const aSpans = oBody.spans.map((oSpan): Span => {
    const from = oSpan.from < iSame || (oSpan.from === iSame && iGone > iSame) ? oSpan.from : oSpan.from >= iGone ? oSpan.from + iMoved : iSame + sAdded.length
    // Going on with a word is still that word; a space ends it
    const bGoesOn = oSpan.to === iSame && iGone === iSame && !/^\s/.test(sAdded)
    const iStop = bGoesOn ? iSame + (sAdded.match(/^\S+/)?.[0].length ?? 0) : 0
    const to = bGoesOn ? iStop : oSpan.to <= iSame ? oSpan.to : oSpan.to >= iGone ? oSpan.to + iMoved : iSame
    return { ...oSpan, from, to }
  })
  return { ...oBody, words: sNew, spans: tidy(aSpans, sNew.length) }
}
