/* Who says what, once each piece of voice is a list of numbers that is alike when the person is the same one: the
   pieces are put together by how much they look like each other. It does not know who anyone is. */

import type { Told, Word } from './talk'

/** What someone says without a pause, in pieces that are short enough not to have two voices. */
const LONGEST = 2.6
const PAUSE = 0.35
export interface Piece {
  first: number
  last: number
  from: number
  to: number
}
export function turnsOf(aWords: Word[]): Piece[] {
  const aOut: Piece[] = []
  for (const [i, { from: fFrom, to: fTo, text: sText }] of aWords.entries()) {
    const oLast = aOut.at(-1)
    const bEnded = !!i && /[.?!…]$/.test(aWords[i - 1].text)
    if (oLast && !bEnded && fFrom - oLast.to < PAUSE && fTo - oLast.from < LONGEST && sText) Object.assign(oLast, { last: i, to: fTo })
    else aOut.push({ first: i, last: i, from: fFrom, to: fTo })
  }
  return aOut
}

export type Voice = Float32Array
const alike = (a: Voice, b: Voice): number => a.reduce((fSum, fOne, i) => fSum + fOne * b[i], 0)
export function whole(aVoices: Voice[], aWeights: number[]): Voice {
  const aSum = new Float32Array(aVoices[0].length)
  for (const [i, aVoice] of aVoices.entries()) for (let j = 0; j < aSum.length; j++) aSum[j] += aVoice[j] * aWeights[i]
  const fSize = Math.hypot(...aSum) || 1
  return aSum.map((fOne) => fOne / fSize)
}
/** Under this, they are two people. */
const SAME = 0.48
/** Less than this, in seconds, is a cough or a word on its own: not another person. */
const PERSON = 1.5
/** The most people that are told apart. */
const MOST = 6
/** Puts together the two groups that look most alike, and again, until there is only one. On the way it goes through
    having six people, five, four… and through the moment in which the ones that are left no longer look alike. */
export function group(aVoices: Voice[], aSeconds: number[]): Told {
  let aGroups = aVoices.map((_, i) => [i])
  const meanOf = (aOne: number[]): Voice => whole(aOne.map((i) => aVoices[i]), aOne.map((i) => aSeconds[i]))
  const secondsOf = (aOne: number[]): number => aOne.reduce((fSum, i) => fSum + aSeconds[i], 0)
  const peopleOf = (): number[][] => {
    const aLarge = aGroups.filter((aOne) => secondsOf(aOne) >= PERSON)
    return aLarge.length ? aLarge : [aVoices.map((_, i) => i)]
  }
  /** Each piece goes with the person that it looks most like, and they are numbered in the order in which they begin to talk. */
  const share = (aPeople: number[][]): number[] => {
    const aMeans = aPeople.map(meanOf)
    const aWho = aVoices.map((aVoice) => aMeans.reduce((iBest, aMean, i) => (alike(aVoice, aMean) > alike(aVoice, aMeans[iBest]) ? i : iBest), 0))
    const aOrder = [...new Set(aWho)]
    return aWho.map((iWho) => aOrder.indexOf(iWho))
  }
  const aBy: number[][] = []
  let aFound: number[][] | null = null
  while (true) {
    const aMeans = aGroups.map(meanOf)
    let [fBest, iOne, iOther] = [-Infinity, 0, 0]
    for (let i = 0; i < aGroups.length; i++)
      for (let j = i + 1; j < aGroups.length; j++) {
        const fAlike = alike(aMeans[i], aMeans[j])
        if (fAlike > fBest) [fBest, iOne, iOther] = [fAlike, i, j]
      }
    const aPeople = peopleOf()
    // The last time that there are so many is the one in which each of them has the most said
    if (aPeople.length <= MOST) aBy[aPeople.length - 1] = share(aPeople)
    if (fBest < SAME) aFound ??= aPeople
    if (aGroups.length < 2) break
    aGroups[iOne] = [...aGroups[iOne], ...aGroups[iOther]]
    aGroups.splice(iOther, 1)
  }
  const aOwn = share(aFound!)
  const iFound = new Set(aOwn).size
  if (iFound <= MOST) aBy[iFound - 1] = aOwn
  return { found: Math.min(iFound, MOST), by: aBy }
}
