/* How a camera has moved from one frame of a video to the next: some points that are easy to recognise are followed from one to the
   other, and what most of them agree on is the camera. What goes by on its own, such as a person, agrees with nobody. */

/** A frame in shades of grey, and the same one at half the size, and at half of that. */
export type Grey = { w: number; h: number; at: Float32Array }[]
const LEVELS = 3
export function greyOf(aPixels: ArrayLike<number>, w: number, h: number): Grey {
  const aFull = new Float32Array(w * h)
  for (let i = 0, p = 0; i < aFull.length; i++, p += 4) aFull[i] = 0.299 * aPixels[p] + 0.587 * aPixels[p + 1] + 0.114 * aPixels[p + 2]
  const aLevels: Grey = [{ w, h, at: aFull }]
  while (aLevels.length < LEVELS) {
    const { w: iWide, h: iHigh, at: aWas } = aLevels.at(-1)!
    const [iHalf, iLow] = [iWide >> 1, iHigh >> 1]
    const aHalf = new Float32Array(iHalf * iLow)
    for (let y = 0; y < iLow; y++)
      for (let x = 0; x < iHalf; x++) {
        const i = y * 2 * iWide + x * 2
        aHalf[y * iHalf + x] = (aWas[i] + aWas[i + 1] + aWas[i + iWide] + aWas[i + iWide + 1]) / 4
      }
    aLevels.push({ w: iHalf, h: iLow, at: aHalf })
  }
  return aLevels
}

/** Points of it that cannot be mistaken for the ones beside them, shared out over all of it: the best one of each square. */
export function marksOf([{ w, h, at: aLight }]: Grey, iAcross = 16): Float32Array {
  const iSide = Math.max(8, Math.round(w / iAcross))
  const EDGE = 9
  const aMarks: number[] = []
  for (let iTop = EDGE; iTop < h - EDGE; iTop += iSide)
    for (let iLeft = EDGE; iLeft < w - EDGE; iLeft += iSide) {
      let fBest = 60
      let iBest = -1
      for (let y = iTop; y < Math.min(h - EDGE, iTop + iSide); y += 2)
        for (let x = iLeft; x < Math.min(w - EDGE, iLeft + iSide); x += 2) {
          let [fXx, fYy, fXy] = [0, 0, 0]
          for (let dy = -2; dy <= 2; dy += 2)
            for (let dx = -2; dx <= 2; dx += 2) {
              const i = (y + dy) * w + x + dx
              const fAcross = aLight[i + 1] - aLight[i - 1]
              const fDown = aLight[i + w] - aLight[i - w]
              fXx += fAcross * fAcross
              fYy += fDown * fDown
              fXy += fAcross * fDown
            }
          // The smaller of the two directions: in a straight line one of them is nothing
          const fHalf = (fXx + fYy) / 2
          const fSure = fHalf - Math.sqrt(Math.max(0, fHalf * fHalf - fXx * fYy + fXy * fXy))
          if (fSure > fBest) {
            fBest = fSure
            iBest = y * w + x
          }
        }
      if (iBest >= 0) aMarks.push(iBest % w, Math.floor(iBest / w))
    }
  return new Float32Array(aMarks)
}

const REACH = 5
const SIDE = REACH * 2 + 1
const aPatch = new Float32Array(SIDE * SIDE)
const aAcross = new Float32Array(SIDE * SIDE)
const aDown = new Float32Array(SIDE * SIDE)
function between(aLight: Float32Array, w: number, h: number, x: number, y: number): number {
  const fX = Math.max(0, Math.min(w - 1.001, x))
  const fY = Math.max(0, Math.min(h - 1.001, y))
  const iX = fX | 0
  const iY = fY | 0
  const [fa, fb, i] = [fX - iX, fY - iY, iY * w + iX]
  const fTop = aLight[i] + (aLight[i + 1] - aLight[i]) * fa
  const fLow = aLight[i + w] + (aLight[i + w + 1] - aLight[i + w]) * fa
  return fTop + (fLow - fTop) * fb
}
/** Where each of those points is in another frame: two numbers for each, or nothing if it is lost. */
export function follow(oFrom: Grey, oTo: Grey, aMarks: Float32Array): Float32Array {
  const aFound = new Float32Array(aMarks.length).fill(NaN)
  for (let iMark = 0; iMark < aMarks.length; iMark += 2) {
    let [fMoveX, fMoveY] = [0, 0]
    let bLost = false
    for (let iLevel = LEVELS - 1; iLevel >= 0 && !bLost; iLevel--) {
      const { w, h, at: aWas } = oFrom[iLevel]
      const { at: aNow } = oTo[iLevel]
      const fSize = 1 / (1 << iLevel)
      const [fX, fY] = [(aMarks[iMark] + 0.5) * fSize - 0.5, (aMarks[iMark + 1] + 0.5) * fSize - 0.5]
      if (iLevel < LEVELS - 1) {
        fMoveX *= 2
        fMoveY *= 2
      }
      let [fXx, fYy, fXy] = [0, 0, 0]
      for (let dy = -REACH, i = 0; dy <= REACH; dy++)
        for (let dx = -REACH; dx <= REACH; dx++, i++) {
          const [x, y] = [fX + dx, fY + dy]
          aPatch[i] = between(aWas, w, h, x, y)
          aAcross[i] = (between(aWas, w, h, x + 1, y) - between(aWas, w, h, x - 1, y)) / 2
          aDown[i] = (between(aWas, w, h, x, y + 1) - between(aWas, w, h, x, y - 1)) / 2
          fXx += aAcross[i] * aAcross[i]
          fYy += aDown[i] * aDown[i]
          fXy += aAcross[i] * aDown[i]
        }
      const fWhole = fXx * fYy - fXy * fXy
      if (fWhole < 1) {
        bLost = iLevel === 0
        continue
      }
      let fOff = 0
      for (let iTry = 0; iTry < 10; iTry++) {
        let [fErrX, fErrY] = [0, 0]
        fOff = 0
        for (let dy = -REACH, i = 0; dy <= REACH; dy++)
          for (let dx = -REACH; dx <= REACH; dx++, i++) {
            const fApart = between(aNow, w, h, fX + dx + fMoveX, fY + dy + fMoveY) - aPatch[i]
            fErrX += fApart * aAcross[i]
            fErrY += fApart * aDown[i]
            fOff += Math.abs(fApart)
          }
        const fStepX = (fYy * fErrX - fXy * fErrY) / fWhole
        const fStepY = (fXx * fErrY - fXy * fErrX) / fWhole
        fMoveX -= fStepX
        fMoveY -= fStepY
        if (fStepX * fStepX + fStepY * fStepY < 1e-4) break
      }
      if (iLevel === 0) bLost = fOff / aPatch.length > 18
    }
    const { w, h } = oFrom[0]
    const [fX, fY] = [aMarks[iMark] + fMoveX, aMarks[iMark + 1] + fMoveY]
    if (bLost || !(fX > 1 && fY > 1 && fX < w - 2 && fY < h - 2)) continue
    aFound[iMark] = fX
    aFound[iMark + 1] = fY
  }
  return aFound
}

/** What moves one frame onto the next, around its middle: across and down in widths of it, the turn and how much larger it is. */
export interface Step {
  x: number
  y: number
  turn: number
  size: number
}
export const STILL: Step = { x: 0, y: 0, turn: 0, size: 1 }
/** Points that are this near to where they should be agree, in points of the small frame. */
const AGREES = 0.7
/** The step on which most of the points agree. With too few of them, none: it is another scene, or there is nothing to hold on to. */
export function stepOf(aFrom: Float32Array, aTo: Float32Array, w: number, h: number): Step | null {
  const aGood: number[] = []
  for (let i = 0; i < aTo.length; i += 2) if (!Number.isNaN(aTo[i])) aGood.push(i)
  if (aGood.length < 10) return null
  const [fMidX, fMidY] = [(w - 1) / 2, (h - 1) / 2]
  const from = (i: number): [number, number] => [aFrom[i] - fMidX, aFrom[i + 1] - fMidY]
  const to = (i: number): [number, number] => [aTo[i] - fMidX, aTo[i + 1] - fMidY]
  const agree = (fA: number, fB: number, fX: number, fY: number): number[] =>
    aGood.filter((i) => {
      const [[x, y], [u, v]] = [from(i), to(i)]
      return Math.hypot(fA * x - fB * y + fX - u, fB * x + fA * y + fY - v) < AGREES
    })
  // Two points make a step. The ones of the best pair decide it among them all
  let aBest: number[] = []
  let iSeed = 7
  const any = (): number => aGood[(iSeed = (iSeed * 16807) % 2147483647) % aGood.length]
  for (let iTry = 0; iTry < 90 && aBest.length < aGood.length * 0.9; iTry++) {
    const [iOne, iOther] = [any(), any()]
    const [[x1, y1], [x2, y2], [u1, v1], [u2, v2]] = [from(iOne), from(iOther), to(iOne), to(iOther)]
    const [dx, dy, du, dv] = [x2 - x1, y2 - y1, u2 - u1, v2 - v1]
    const fFar = dx * dx + dy * dy
    if (fFar < 400) continue
    const [fA, fB] = [(dx * du + dy * dv) / fFar, (dx * dv - dy * du) / fFar]
    const aAgreed = agree(fA, fB, u1 - fA * x1 + fB * y1, v1 - fB * x1 - fA * y1)
    if (aAgreed.length > aBest.length) aBest = aAgreed
  }
  if (aBest.length < Math.max(8, aGood.length * 0.25)) return null
  let oStep: [number, number, number, number] = [1, 0, 0, 0]
  for (let iRound = 0; iRound < 2; iRound++) {
    let [mx, my, mu, mv] = [0, 0, 0, 0]
    for (const i of aBest) {
      const [[x, y], [u, v]] = [from(i), to(i)]
      mx += x; my += y; mu += u; mv += v
    }
    const n = aBest.length
    mx /= n; my /= n; mu /= n; mv /= n
    let [fDot, fCross, fFar] = [0, 0, 0]
    for (const i of aBest) {
      const [[x, y], [u, v]] = [from(i), to(i)]
      fDot += (x - mx) * (u - mu) + (y - my) * (v - mv)
      fCross += (x - mx) * (v - mv) - (y - my) * (u - mu)
      fFar += (x - mx) ** 2 + (y - my) ** 2
    }
    const [fA, fB] = [fDot / fFar, fCross / fFar]
    oStep = [fA, fB, mu - fA * mx + fB * my, mv - fB * mx - fA * my]
    const aAgreed = agree(...oStep)
    if (aAgreed.length >= aBest.length) aBest = aAgreed
  }
  const [fA, fB, fX, fY] = oStep
  return { x: fX / w, y: fY / w, turn: Math.atan2(fB, fA), size: Math.hypot(fA, fB) }
}
