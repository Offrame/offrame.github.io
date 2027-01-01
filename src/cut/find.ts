/* Finds where something ends in a photo, without any trained model: it learns the colours of what is inside and of what
   is outside, and looks for the line between the two that goes by the edges. Everything is done on a small copy; a
   second step brings the line to the edges of a larger one. */

import { split } from './flow'
import { learn, oddness } from './models'

export interface Pixels {
  w: number
  h: number
  data: Uint8ClampedArray
}
/** What is known of each point: nothing, that it is out or that it is in. */
export const UNKNOWN = 0
export const OUT = 1
export const IN = 2

/** How much it costs to go between each point and its neighbours: little where there is an edge. */
function linksOf({ w, h, data: aData }: Pixels): Float32Array {
  const aLinks = new Float32Array(w * h * 4)
  const aStep = [1, w, w + 1, w - 1]
  let fSum = 0
  let iAll = 0
  const each = (fn: (i: number, iWay: number, fFar: number) => void): void => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        for (let iWay = 0; iWay < 4; iWay++) {
          if ((iWay !== 1 && iWay !== 3 && x === w - 1) || (iWay === 3 && !x) || (iWay && y === h - 1)) continue
          const i = (y * w + x) * 4
          const j = i + aStep[iWay] * 4
          fn(y * w + x, iWay, (aData[i] - aData[j]) ** 2 + (aData[i + 1] - aData[j + 1]) ** 2 + (aData[i + 2] - aData[j + 2]) ** 2)
        }
  }
  each((_i, _iWay, fFar) => {
    fSum += fFar
    iAll++
  })
  const fSoft = 1 / Math.max(1e-3, (2 * fSum) / iAll)
  each((i, iWay, fFar) => (aLinks[i * 4 + iWay] = (50 * Math.exp(-fSoft * fFar) + 1) / (iWay > 1 ? Math.SQRT2 : 1)))
  return aLinks
}
const SURE = 1e4

/** Splits what is not known. `aGuess` says what is thought to be in to begin with; each round learns from the one before.
    `aLean` is what there is to think that each point is in before looking at its colour, and `counts` which ones teach. */
export function settle(oPixels: Pixels, aKnown: Uint8Array, aGuess: Uint8Array, iRounds: number, aLean?: Float32Array, counts: (i: number) => boolean = () => true): Uint8Array {
  const { w, h, data: aData } = oPixels
  const iCount = w * h
  const aLinks = linksOf(oPixels)
  let aNow: Uint8Array = aGuess.map((iValue, i) => (aKnown[i] === IN ? 1 : aKnown[i] === OUT ? 0 : iValue))
  const aOwn = new Float32Array(iCount)
  const aOther = new Float32Array(iCount)
  for (let iRound = 0; iRound < iRounds; iRound++) {
    const aWas = aNow
    const oIn = learn(aData, iCount, (i) => aWas[i] === 1)
    const oOut = learn(aData, iCount, (i) => aWas[i] === 0 && counts(i))
    if (!oIn || !oOut) return aNow
    for (let i = 0; i < iCount; i++) {
      const [r, g, b] = [aData[i * 4], aData[i * 4 + 1], aData[i * 4 + 2]]
      aOwn[i] = aKnown[i] === IN ? SURE : aKnown[i] === OUT ? 0 : oddness(oOut, r, g, b) + (aLean?.[i] ?? 0)
      aOther[i] = aKnown[i] === OUT ? SURE : aKnown[i] === IN ? 0 : oddness(oIn, r, g, b)
    }
    aNow = split(w, h, aOwn, aOther, aLinks)
    let iChanged = 0
    for (let i = 0; i < iCount; i++) if (aNow[i] !== aWas[i]) iChanged++
    if (iChanged < iCount * 0.001) break
  }
  return aNow
}

/** Goes through each piece of what fulfils something, and says what points it has. */
function pieces(w: number, h: number, isIn: (i: number) => boolean, each: (aPoints: number[], bEdge: boolean) => void): void {
  const aSeen = new Uint8Array(w * h)
  for (let iStart = 0; iStart < w * h; iStart++) {
    if (aSeen[iStart] || !isIn(iStart)) continue
    const aPoints = [iStart]
    aSeen[iStart] = 1
    let bEdge = false
    for (let iAt = 0; iAt < aPoints.length; iAt++) {
      const i = aPoints[iAt]
      const x = i % w
      const y = (i - x) / w
      if (!x || !y || x === w - 1 || y === h - 1) bEdge = true
      const look = (j: number): void => {
        if (!aSeen[j] && isIn(j)) {
          aSeen[j] = 1
          aPoints.push(j)
        }
      }
      if (x) look(i - 1)
      if (x < w - 1) look(i + 1)
      if (y) look(i - w)
      if (y < h - 1) look(i + w)
    }
    each(aPoints, bEdge)
  }
}
/** Takes away the crumbs and fills the small holes. */
export function tidy(aIn: Uint8Array, w: number, h: number): Uint8Array {
  const aClean = aIn.slice()
  const aFound: number[][] = []
  pieces(w, h, (i) => aIn[i] === 1, (aPoints) => aFound.push(aPoints))
  const iLargest = Math.max(0, ...aFound.map((aPoints) => aPoints.length))
  for (const aPoints of aFound) if (aPoints.length < iLargest * 0.06) for (const i of aPoints) aClean[i] = 0
  pieces(w, h, (i) => aClean[i] === 0, (aPoints, bEdge) => {
    if (!bEdge && aPoints.length < iLargest * 0.008) for (const i of aPoints) aClean[i] = 1
  })
  return aClean
}

/** What there is inside a line that was drawn around it. What is outside is out for sure. */
export function findAround(oPixels: Pixels, aInside: Uint8Array): Uint8Array {
  const { w, h } = oPixels
  const aKnown = aInside.map((iValue, i) => (iValue && oPixels.data[i * 4 + 3] > 20 ? UNKNOWN : OUT))
  // With nothing to compare it to there is nothing to look for: everything that was surrounded is taken
  if (!aKnown.includes(OUT)) return aInside.slice()
  const fSize = Math.sqrt(aInside.reduce((iSum, iValue) => iSum + iValue, 0))
  // What touches the line is most likely what is behind: whoever draws it leaves some air
  const aGuess = worn(aInside, w, h, Math.max(1, Math.round(fSize * 0.05)))
  // And the further in, the more likely it is what was wanted
  const aDeep = farFrom((i) => !aInside[i], w, h)
  const aLean = aDeep.map((fDeep) => 5.5 * Math.min(1, fDeep / (fSize * 0.22)) - 1.2)
  // What is behind is learnt from what is near: further away there may be other things like the one that is wanted
  const aNear = farFrom((i) => aInside[i] === 1, w, h)
  const aFound = tidy(settle(oPixels, aKnown, aGuess, 5, aLean, (i) => aNear[i] < Math.max(5, fSize * 0.22)), w, h)
  // If it finds almost nothing, it has not understood it: what was drawn is better
  const iWanted = aInside.reduce((iSum, iValue) => iSum + iValue, 0)
  return aFound.reduce((iSum, iValue) => iSum + iValue, 0) < iWanted * 0.04 ? aInside.slice() : aFound
}
/** Takes off as many points as it is asked from the edge of something. */
function worn(aIn: Uint8Array, w: number, h: number, iTimes: number): Uint8Array {
  let aNow = aIn
  for (let iTime = 0; iTime < iTimes; iTime++) {
    const aWas = aNow
    aNow = aWas.map((iValue, i) => (iValue && i % w && (i + 1) % w && i >= w && i < w * (h - 1) && aWas[i - 1] && aWas[i + 1] && aWas[i - w] && aWas[i + w] ? 1 : 0))
  }
  return aNow.includes(1) ? aNow : aIn
}

/** Adds to what there was, or takes from it, what goes with the stroke of a brush. It only looks around the stroke, and
    what is not joined to it does not change. */
export function findUnder(oPixels: Pixels, aWas: Uint8Array, aStroke: Uint8Array, bAdd: boolean): Uint8Array {
  const { w, h, data: aData } = oPixels
  let iLeft = w
  let iTop = h
  let iRight = 0
  let iBottom = 0
  aStroke.forEach((iValue, i) => {
    if (!iValue) return
    iLeft = Math.min(iLeft, i % w)
    iRight = Math.max(iRight, i % w)
    iTop = Math.min(iTop, Math.floor(i / w))
    iBottom = Math.max(iBottom, Math.floor(i / w))
  })
  if (iRight < iLeft) return aWas
  const iRoom = Math.round(Math.max(Math.max(w, h) * 0.14, Math.min(iRight - iLeft, iBottom - iTop) * 1.5))
  iLeft = Math.max(0, iLeft - iRoom)
  iTop = Math.max(0, iTop - iRoom)
  iRight = Math.min(w - 1, iRight + iRoom)
  iBottom = Math.min(h - 1, iBottom + iRoom)
  const iWide = iRight - iLeft + 1
  const iHigh = iBottom - iTop + 1
  const oPart: Pixels = { w: iWide, h: iHigh, data: new Uint8ClampedArray(iWide * iHigh * 4) }
  const aKnown = new Uint8Array(iWide * iHigh)
  const aGuess = new Uint8Array(iWide * iHigh)
  for (let y = 0; y < iHigh; y++) {
    const iRow = (y + iTop) * w + iLeft
    oPart.data.set(aData.subarray(iRow * 4, (iRow + iWide) * 4), y * iWide * 4)
    for (let x = 0; x < iWide; x++) {
      const i = y * iWide + x
      const bIn = aWas[iRow + x] === 1
      if (aStroke[iRow + x]) aKnown[i] = bAdd ? IN : OUT
      // What was already on the side that grows does not go back
      else if (bIn === bAdd) aKnown[i] = bAdd ? IN : OUT
      aGuess[i] = bAdd ? (aStroke[iRow + x] || bIn ? 1 : 0) : bIn && !aStroke[iRow + x] ? 1 : 0
    }
  }
  // Learnt from the stroke alone: what was there already could be of any colour
  const aFound = near(oPart, aKnown, aGuess, (i) => aStroke[(Math.floor(i / iWide) + iTop) * w + iLeft + (i % iWide)] === 1, iRoom, bAdd)
  const aNew = aWas.slice()
  const iSide = bAdd ? 1 : 0
  pieces(iWide, iHigh, (i) => aFound[i] === iSide && (aWas[(Math.floor(i / iWide) + iTop) * w + iLeft + (i % iWide)] !== iSide || !!aStroke[(Math.floor(i / iWide) + iTop) * w + iLeft + (i % iWide)]), (aPoints) => {
    const at = (i: number): number => (Math.floor(i / iWide) + iTop) * w + iLeft + (i % iWide)
    if (aPoints.some((i) => aStroke[at(i)])) for (const i of aPoints) aNew[at(i)] = iSide
  })
  return aNew
}
/** What is not alike, for it to be worth looking for the line between the two. */
const ODD = 3.5
function near(oPart: Pixels, aKnown: Uint8Array, aGuess: Uint8Array, isStroke: (i: number) => boolean, iRoom: number, bAdd: boolean): Uint8Array {
  const { w, h, data: aData } = oPart
  const iCount = w * h
  const oUnder = learn(aData, iCount, isStroke)
  if (!oUnder) return aGuess
  const aOdd = new Float32Array(iCount)
  let fUsual = 0
  let iStroke = 0
  for (let i = 0; i < iCount; i++) {
    aOdd[i] = oddness(oUnder, aData[i * 4], aData[i * 4 + 1], aData[i * 4 + 2])
    if (isStroke(i)) {
      fUsual += aOdd[i]
      iStroke++
    }
  }
  fUsual /= iStroke
  // The other side is what is not alike. If everything is, there is only how far it goes to stop it
  const oRest = learn(aData, iCount, (i) => !isStroke(i) && aOdd[i] > fUsual + ODD && (aGuess[i] === 1) !== bAdd)
  const aFar = farFrom(isStroke, w, h)
  const aOwn = new Float32Array(iCount)
  const aOther = new Float32Array(iCount)
  for (let i = 0; i < iCount; i++) {
    const fRest = oRest ? oddness(oRest, aData[i * 4], aData[i * 4 + 1], aData[i * 4 + 2]) : fUsual + ODD
    // The further it is from the stroke, the less it has to do with it
    const fAway = 7 * (aFar[i] / iRoom) ** 2
    const [fLike, fUnlike] = [aOdd[i] + fAway, fRest]
    aOwn[i] = aKnown[i] === IN ? SURE : aKnown[i] === OUT ? 0 : bAdd ? fUnlike : fLike
    aOther[i] = aKnown[i] === OUT ? SURE : aKnown[i] === IN ? 0 : bAdd ? fLike : fUnlike
  }
  return split(w, h, aOwn, aOther, linksOf(oPart))
}
/** How many points there are from each one to the nearest that fulfils something. */
function farFrom(isIn: (i: number) => boolean, w: number, h: number): Float32Array {
  const aFar = Float32Array.from({ length: w * h }, (_, i) => (isIn(i) ? 0 : 1e6))
  const pull = (i: number, j: number, f: number): void => void (aFar[i] = Math.min(aFar[i], aFar[j] + f))
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (x) pull(i, i - 1, 1)
      if (y) pull(i, i - w, 1)
      if (x && y) pull(i, i - w - 1, 1.414)
      if (x < w - 1 && y) pull(i, i - w + 1, 1.414)
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x
      if (x < w - 1) pull(i, i + 1, 1)
      if (y < h - 1) pull(i, i + w, 1)
      if (x < w - 1 && y < h - 1) pull(i, i + w + 1, 1.414)
      if (x && y < h - 1) pull(i, i + w - 1, 1.414)
    }
  return aFar
}

// ---- Bringing it to the edges of a larger copy --------------------------------------------------

/** The sum of what there is around each point, which takes the same however far it reaches. */
function around(aValues: Float32Array, w: number, h: number, iReach: number): Float32Array {
  const aRows = new Float32Array(w * h)
  const aAll = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    let fSum = 0
    for (let x = -iReach; x < w; x++) {
      if (x + iReach < w) fSum += aValues[y * w + x + iReach]
      if (x - iReach - 1 >= 0) fSum -= aValues[y * w + x - iReach - 1]
      if (x >= 0) aRows[y * w + x] = fSum / (Math.min(w - 1, x + iReach) - Math.max(0, x - iReach) + 1)
    }
  }
  const aSums = new Float64Array(w)
  for (let y = -iReach; y < h; y++) {
    const iIn = y + iReach
    const iOut = y - iReach - 1
    for (let x = 0; x < w; x++) {
      if (iIn < h) aSums[x] += aRows[iIn * w + x]
      if (iOut >= 0) aSums[x] -= aRows[iOut * w + x]
      if (y >= 0) aAll[y * w + x] = aSums[x] / (Math.min(h - 1, y + iReach) - Math.max(0, y - iReach) + 1)
    }
  }
  return aAll
}
/** From yes or no on a small copy to how much on a larger one, going by the edges that there are in it: that is how hair
    and what is out of focus end up half see-through. Each colour is asked, and the answers are put together. */
export function refine(oLarge: Pixels, aIn: Uint8Array, iWide: number, iHigh: number): Uint8ClampedArray {
  const { w, h, data: aData } = oLarge
  const aRough = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const fY = Math.max(0, Math.min(iHigh - 1, ((y + 0.5) * iHigh) / h - 0.5))
    const iY = Math.min(iHigh - 2, Math.floor(fY))
    for (let x = 0; x < w; x++) {
      const fX = Math.max(0, Math.min(iWide - 1, ((x + 0.5) * iWide) / w - 0.5))
      const iX = Math.min(iWide - 2, Math.floor(fX))
      const i = iY * iWide + iX
      const a = fX - iX
      const b = fY - iY
      aRough[y * w + x] = (aIn[i] * (1 - a) + aIn[i + 1] * a) * (1 - b) + (aIn[i + iWide] * (1 - a) + aIn[i + iWide + 1] * a) * b
    }
  }
  const iReach = Math.max(2, Math.round((w / iWide) * 1.6))
  const aMean = around(aRough, w, h, iReach)
  const aSum = new Float32Array(w * h)
  const aTrust = new Float32Array(w * h)
  const aTone = new Float32Array(w * h)
  const aMixed = new Float32Array(w * h)
  for (let iPart = 0; iPart < 3; iPart++) {
    for (let i = 0; i < w * h; i++) aTone[i] = aData[i * 4 + iPart] / 255
    const aToneMean = around(aTone, w, h, iReach)
    for (let i = 0; i < w * h; i++) aMixed[i] = aTone[i] * aTone[i]
    const aSquare = around(aMixed, w, h, iReach)
    for (let i = 0; i < w * h; i++) aMixed[i] = aTone[i] * aRough[i]
    const aBoth = around(aMixed, w, h, iReach)
    const aSlope = new Float32Array(w * h)
    for (let i = 0; i < w * h; i++) aSlope[i] = (aBoth[i] - aToneMean[i] * aMean[i]) / (aSquare[i] - aToneMean[i] ** 2 + 0.0012)
    const aSlopes = around(aSlope, w, h, iReach)
    for (let i = 0; i < w * h; i++) aMixed[i] = aMean[i] - aSlope[i] * aToneMean[i]
    const aBases = around(aMixed, w, h, iReach)
    for (let i = 0; i < w * h; i++) {
      // The colour that tells both sides apart best has the most to say
      const fTrust = Math.abs(aSlopes[i]) + 0.02
      aSum[i] += (aSlopes[i] * aTone[i] + aBases[i]) * fTrust
      aTrust[i] += fTrust
    }
  }
  const aOut = new Uint8ClampedArray(w * h)
  for (let i = 0; i < w * h; i++) {
    // A little inwards, so that it does not take a rim of what was behind
    const f = Math.max(0, Math.min(1, (aSum[i] / aTrust[i] - 0.3) / 0.52))
    aOut[i] = 255 * f * f * (3 - 2 * f) + 0.5
  }
  return aOut
}
