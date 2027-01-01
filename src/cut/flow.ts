/* Splits a picture in two along the cheapest line there is between what belongs for sure to each side. It is the method
   of Boykov and Kolmogorov: two trees grow from both sides, and each time they touch, that way is filled up. */

const NONE = -1
const TERMINAL = -2
const ORPHAN = -3
/** In pairs, so that the way back of each one is the one next to it. */
const STEP_X = [1, -1, 0, 0, 1, -1, -1, 1]
const STEP_Y = [0, 0, 1, -1, 1, -1, 1, -1]

/** `own` is what each point loses if it goes to the back and `other` what it loses if it stays in front. `links` is what it
    costs to tell it from the one to its right, below, below to the right and below to the left. Says which stay in front. */
export function split(w: number, h: number, aOwn: Float32Array, aOther: Float32Array, aLinks: Float32Array): Uint8Array {
  const iCount = w * h
  const aRoom = new Float32Array(iCount * 8)
  const aEnds = new Float32Array(iCount)
  const aStep = STEP_X.map((iX, i) => iX + STEP_Y[i] * w)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      aEnds[i] = aOwn[i] - aOther[i]
      for (let iWay = 0; iWay < 8; iWay += 2) {
        const iX = x + STEP_X[iWay]
        const iY = y + STEP_Y[iWay]
        if (iX < 0 || iX >= w || iY >= h) continue
        const fLink = aLinks[i * 4 + iWay / 2]
        aRoom[i * 8 + iWay] = fLink
        aRoom[(i + aStep[iWay]) * 8 + iWay + 1] = fLink
      }
    }

  /** Which way each point hangs from its tree, whether that tree is the one at the back, and how far it is from its root. */
  const aHangs = new Int8Array(iCount).fill(NONE)
  const aBack = new Uint8Array(iCount)
  const aFar = new Int32Array(iCount)
  const aSeen = new Int32Array(iCount)
  let iTime = 0
  // Those that may still grow, in a ring: each can be in it only once
  const aQueue = new Int32Array(iCount + 1)
  const aWaits = new Uint8Array(iCount)
  let iHead = 0
  let iTail = 0
  const wake = (i: number): void => {
    if (aWaits[i]) return
    aWaits[i] = 1
    aQueue[iTail] = i
    iTail = iTail === iCount ? 0 : iTail + 1
  }
  for (let i = 0; i < iCount; i++) {
    if (!aEnds[i]) continue
    aBack[i] = aEnds[i] < 0 ? 1 : 0
    aHangs[i] = TERMINAL
    aFar[i] = 1
    wake(i)
  }

  const aOrphans: number[] = []
  const orphan = (i: number): void => {
    aHangs[i] = ORPHAN
    aOrphans.push(i)
  }

  /** Fills up the way that goes through a link that joins both trees. */
  const fill = (iFrom: number, iWay: number): void => {
    const iTo = iFrom + aStep[iWay]
    let fLeast = aRoom[iFrom * 8 + iWay]
    let i = iFrom
    while (aHangs[i] !== TERMINAL) {
      const iUp = aHangs[i]
      fLeast = Math.min(fLeast, aRoom[(i + aStep[iUp]) * 8 + (iUp ^ 1)])
      i += aStep[iUp]
    }
    fLeast = Math.min(fLeast, aEnds[i])
    i = iTo
    while (aHangs[i] !== TERMINAL) {
      const iUp = aHangs[i]
      fLeast = Math.min(fLeast, aRoom[i * 8 + iUp])
      i += aStep[iUp]
    }
    fLeast = Math.min(fLeast, -aEnds[i])

    aRoom[iFrom * 8 + iWay] -= fLeast
    aRoom[iTo * 8 + (iWay ^ 1)] += fLeast
    i = iFrom
    while (aHangs[i] !== TERMINAL) {
      const iUp = aHangs[i]
      const iNext = i + aStep[iUp]
      aRoom[i * 8 + iUp] += fLeast
      if ((aRoom[iNext * 8 + (iUp ^ 1)] -= fLeast) <= 1e-6) {
        aRoom[iNext * 8 + (iUp ^ 1)] = 0
        orphan(i)
      }
      i = iNext
    }
    if ((aEnds[i] -= fLeast) <= 1e-6) {
      aEnds[i] = 0
      orphan(i)
    }
    i = iTo
    while (aHangs[i] !== TERMINAL) {
      const iUp = aHangs[i]
      const iNext = i + aStep[iUp]
      aRoom[iNext * 8 + (iUp ^ 1)] += fLeast
      if ((aRoom[i * 8 + iUp] -= fLeast) <= 1e-6) {
        aRoom[i * 8 + iUp] = 0
        orphan(i)
      }
      i = iNext
    }
    if ((aEnds[i] += fLeast) >= -1e-6) {
      aEnds[i] = 0
      orphan(i)
    }
  }
  const isThere = (i: number, iWay: number): boolean => {
    const x = (i % w) + STEP_X[iWay]
    if (x < 0 || x >= w) return false
    const iTo = i + aStep[iWay]
    return iTo >= 0 && iTo < iCount
  }
  /** Looks for another place in its tree for one whose link was filled up. */
  const adopt = (i: number): void => {
    const iSide = aBack[i]
    let iBest = NONE
    let iLeast = Infinity
    for (let iWay = 0; iWay < 8; iWay++) {
      if (!isThere(i, iWay)) continue
      const iTo = i + aStep[iWay]
      if (aHangs[iTo] === NONE || aBack[iTo] !== iSide) continue
      if (!(iSide ? aRoom[i * 8 + iWay] : aRoom[iTo * 8 + (iWay ^ 1)])) continue
      // Only if it still leads to the root
      let iLong = 0
      let j = iTo
      for (;;) {
        if (aSeen[j] === iTime) {
          iLong += aFar[j]
          break
        }
        const iUp = aHangs[j]
        iLong++
        if (iUp === TERMINAL) {
          aSeen[j] = iTime
          aFar[j] = 1
          break
        }
        if (iUp === ORPHAN || iUp === NONE) {
          iLong = Infinity
          break
        }
        j += aStep[iUp]
      }
      if (iLong === Infinity) continue
      if (iLong < iLeast) {
        iLeast = iLong
        iBest = iWay
      }
      for (j = iTo; aSeen[j] !== iTime; j += aStep[aHangs[j]]) {
        aSeen[j] = iTime
        aFar[j] = iLong--
      }
    }
    if (iBest !== NONE) {
      aHangs[i] = iBest
      aSeen[i] = iTime
      aFar[i] = iLeast + 1
      return
    }
    // It has none: it is left out, and so are the ones that hang from it
    for (let iWay = 0; iWay < 8; iWay++) {
      if (!isThere(i, iWay)) continue
      const iTo = i + aStep[iWay]
      if (aHangs[iTo] === NONE || aBack[iTo] !== iSide) continue
      if (iSide ? aRoom[i * 8 + iWay] : aRoom[iTo * 8 + (iWay ^ 1)]) wake(iTo)
      if (aHangs[iTo] === (iWay ^ 1)) orphan(iTo)
    }
    aHangs[i] = NONE
  }

  while (iHead !== iTail) {
    const i = aQueue[iHead]
    if (aHangs[i] === NONE) {
      aWaits[i] = 0
      iHead = iHead === iCount ? 0 : iHead + 1
      continue
    }
    let iMet = NONE
    let iFrom = i
    const iSide = aBack[i]
    for (let iWay = 0; iWay < 8 && iMet === NONE; iWay++) {
      if (!isThere(i, iWay)) continue
      const iTo = i + aStep[iWay]
      if (!(iSide ? aRoom[iTo * 8 + (iWay ^ 1)] : aRoom[i * 8 + iWay])) continue
      if (aHangs[iTo] === NONE) {
        aBack[iTo] = iSide
        aHangs[iTo] = iWay ^ 1
        aSeen[iTo] = aSeen[i]
        aFar[iTo] = aFar[i] + 1
        wake(iTo)
      } else if (aBack[iTo] !== iSide) {
        iFrom = iSide ? iTo : i
        iMet = iSide ? iWay ^ 1 : iWay
      } else if (aSeen[iTo] <= aSeen[i] && aFar[iTo] > aFar[i]) {
        // A shorter way to the root
        aHangs[iTo] = iWay ^ 1
        aSeen[iTo] = aSeen[i]
        aFar[iTo] = aFar[i] + 1
      }
    }
    iTime++
    if (iMet === NONE) {
      aWaits[i] = 0
      iHead = iHead === iCount ? 0 : iHead + 1
      continue
    }
    fill(iFrom, iMet)
    for (let iNext = 0; iNext < aOrphans.length; iNext++) adopt(aOrphans[iNext])
    aOrphans.length = 0
  }
  const aFront = new Uint8Array(iCount)
  for (let i = 0; i < iCount; i++) aFront[i] = aHangs[i] !== NONE && !aBack[i] ? 1 : 0
  return aFront
}
