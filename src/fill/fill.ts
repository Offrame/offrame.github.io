/* Fills a hole in a photo with what there is around it, and nothing else: no model, no invented things. It looks for
   pieces of the photo that go on with what the hole interrupts, from a tiny copy to a larger one, and in the end it copies
   them from the photo itself, so that they have all of its detail. */

export interface Pixels {
  w: number
  h: number
  /** Red, green, blue and how much there is of each point. */
  data: Uint8ClampedArray
}
const HALF = 3
const SIDE = HALF * 2 + 1
/** Longest side of the copy on which the pieces are looked for. */
const WORK = 380

interface Level {
  w: number
  h: number
  /** Three numbers for each point. */
  colours: Float32Array
  hole: Uint8Array
}
/** Always the same numbers for the same seed: another one gives another way of filling it. */
function dice(iSeed: number): () => number {
  let i = iSeed | 0
  return () => {
    i = (i + 0x6d2b79f5) | 0
    let t = Math.imul(i ^ (i >>> 15), 1 | i)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A smaller copy, made only from what is not in the hole. */
function shrink({ w, h, colours: aFrom, hole: aHole }: Level, iWide: number, iHigh: number): Level {
  const aColours = new Float32Array(iWide * iHigh * 3)
  const aLess = new Uint8Array(iWide * iHigh)
  for (let y = 0; y < iHigh; y++)
    for (let x = 0; x < iWide; x++) {
      const iLeft = Math.floor((x * w) / iWide)
      const iRight = Math.max(iLeft + 1, Math.floor(((x + 1) * w) / iWide))
      const iTop = Math.floor((y * h) / iHigh)
      const iBottom = Math.max(iTop + 1, Math.floor(((y + 1) * h) / iHigh))
      let r = 0
      let g = 0
      let b = 0
      let n = 0
      for (let iY = iTop; iY < iBottom; iY++)
        for (let iX = iLeft; iX < iRight; iX++) {
          const i = iY * w + iX
          if (aHole[i]) continue
          r += aFrom[i * 3]
          g += aFrom[i * 3 + 1]
          b += aFrom[i * 3 + 2]
          n++
        }
      const i = y * iWide + x
      // With a part of it in the hole it is in the hole: what is known has to be known for sure
      if (n < (iRight - iLeft) * (iBottom - iTop)) aLess[i] = 1
      if (n) {
        aColours[i * 3] = r / n
        aColours[i * 3 + 1] = g / n
        aColours[i * 3 + 2] = b / n
      }
    }
  return { w: iWide, h: iHigh, colours: aColours, hole: aLess }
}
/** The first filling, on the smallest copy: from the edge inwards, ring by ring, each point like the middle of the piece
    that goes best with what is already known around it. Begun anywhere else, the middle of a large hole could end up
    being any other thing of the photo. `fSpice` mixes things up a little, to get another answer. */
function peel({ w, h, colours: aColours, hole: aHole }: Level, aList: Int32Array, aFrom: Int32Array, next: () => number, fSpice: number): void {
  const aLeft = aHole.slice()
  const aTaste = Float32Array.from(aList, () => 1 + next() * fSpice)
  for (;;) {
    const aRing: number[] = []
    for (let i = 0; i < w * h; i++) {
      if (!aLeft[i]) continue
      const x = i % w
      if ((x && !aLeft[i - 1]) || (x < w - 1 && !aLeft[i + 1]) || (i >= w && !aLeft[i - w]) || (i < w * (h - 1) && !aLeft[i + w])) aRing.push(i)
    }
    if (!aRing.length) return
    const aNew = aRing.map((i) => {
      const x = i % w
      const y = (i - x) / w
      const aKnown: [number, number, number, number][] = []
      for (let iY = -HALF; iY <= HALF; iY++)
        for (let iX = -HALF; iX <= HALF; iX++) {
          const j = i + iY * w + iX
          if (x + iX >= 0 && x + iX < w && y + iY >= 0 && y + iY < h && !aLeft[j]) aKnown.push([iY * w + iX, aColours[j * 3], aColours[j * 3 + 1], aColours[j * 3 + 2]])
        }
      let fBest = Infinity
      let iBest = aList[0]
      aList.forEach((j, n) => {
        let f = 0
        for (let k = 0; k < aKnown.length && f < fBest; k++) {
          const [iStep, r, g, b] = aKnown[k]
          const iAt = (j + iStep) * 3
          f += ((r - aColours[iAt]) ** 2 + (g - aColours[iAt + 1]) ** 2 + (b - aColours[iAt + 2]) ** 2) * aTaste[n]
        }
        if (f < fBest) {
          fBest = f
          iBest = j
        }
      })
      return iBest
    })
    aRing.forEach((i, n) => {
      for (let iPart = 0; iPart < 3; iPart++) aColours[i * 3 + iPart] = aColours[aNew[n] * 3 + iPart]
      aFrom[i] = aNew[n]
      aLeft[i] = 0
    })
  }
}

interface Field {
  /** Which points have a piece around them that touches the hole. */
  spots: Int32Array
  /** For each point, the middle of the piece that is most like its own, and how unlike it still is. */
  from: Int32Array
  far: Float32Array
}
/** Where a piece can be taken from: whole and without any of the hole in it. */
function sourcesOf({ w, h, hole: aHole }: Level): Uint8Array {
  const aGood = new Uint8Array(w * h)
  // How many points of the hole there are above and to the left of each one
  const aSums = new Int32Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) aSums[(y + 1) * (w + 1) + x + 1] = aHole[y * w + x] + aSums[y * (w + 1) + x + 1] + aSums[(y + 1) * (w + 1) + x] - aSums[y * (w + 1) + x]
  for (let y = HALF; y < h - HALF; y++)
    for (let x = HALF; x < w - HALF; x++) {
      const [iTop, iBottom, iLeft, iRight] = [(y - HALF) * (w + 1), (y + HALF + 1) * (w + 1), x - HALF, x + HALF + 1]
      aGood[y * w + x] = aSums[iBottom + iRight] - aSums[iTop + iRight] - aSums[iBottom + iLeft] + aSums[iTop + iLeft] ? 0 : 1
    }
  return aGood
}
function spotsOf({ w, h }: Level, aGood: Uint8Array): Int32Array {
  const aSpots: number[] = []
  for (let y = HALF; y < h - HALF; y++) for (let x = HALF; x < w - HALF; x++) if (!aGood[y * w + x]) aSpots.push(y * w + x)
  return Int32Array.from(aSpots)
}
/** How unlike two pieces are. What is known for sure has more to say than what is only thought. It stops as soon as it is
    clear that it is not better than what there was. */
function unlike(aColours: Float32Array, aTrust: Float32Array, w: number, iOne: number, iOther: number, fAsked: number, fWhole: number): number {
  let fSum = 0
  const fMost = fAsked / fWhole
  for (let y = -HALF; y <= HALF; y++) {
    const iRow = iOne + y * w - HALF
    let i = iRow * 3
    let j = (iOther + y * w - HALF) * 3
    for (let n = 0; n < SIDE; n++) {
      const r = aColours[i++] - aColours[j++]
      const g = aColours[i++] - aColours[j++]
      const b = aColours[i++] - aColours[j++]
      fSum += (r * r + g * g + b * b) * aTrust[iRow + n]
    }
    if (fSum >= fMost) return fSum * fWhole
  }
  return fSum * fWhole
}
function search({ w, h, colours: aColours }: Level, aTrust: Float32Array, aGood: Uint8Array, aList: Int32Array, { spots: aSpots, from: aFrom, far: aFar }: Field, iRounds: number, next: () => number): void {
  // Of two that are as good, the nearest: what goes on behind something is usually what is next to it
  const fAway = (SIDE * SIDE * 3 * 55) / Math.max(w, h)
  // In the middle of the hole nothing is sure, but some things are more so than others: what counts is how they compare
  const aWhole = new Float32Array(w * h)
  for (const i of aSpots) {
    let f = 0
    for (let y = -HALF; y <= HALF; y++) for (let x = -HALF; x <= HALF; x++) f += aTrust[i + y * w + x]
    aWhole[i] = (SIDE * SIDE) / f
  }
  const away = (i: number, j: number): number => (Math.abs((i % w) - (j % w)) + Math.abs(Math.floor(i / w) - Math.floor(j / w))) * fAway
  for (const i of aSpots) aFar[i] = away(i, aFrom[i]) + unlike(aColours, aTrust, w, i, aFrom[i], Infinity, aWhole[i])
  const tryOne = (i: number, j: number): void => {
    if (j < 0 || j >= w * h || !aGood[j] || j === aFrom[i]) return
    const fSoFar = away(i, j)
    if (fSoFar >= aFar[i]) return
    const f = fSoFar + unlike(aColours, aTrust, w, i, j, aFar[i] - fSoFar, aWhole[i])
    if (f < aFar[i]) {
      aFar[i] = f
      aFrom[i] = j
    }
  }
  for (let iRound = 0; iRound < iRounds; iRound++) {
    const bBack = iRound % 2 === 1
    const iWay = bBack ? 1 : -1
    for (let n = 0; n < aSpots.length; n++) {
      const i = aSpots[bBack ? aSpots.length - 1 - n : n]
      // What is good for the one next to it, moved by one, is most likely good for this one too
      if (aFrom[i + iWay] >= 0) tryOne(i, aFrom[i + iWay] - iWay)
      if (aFrom[i + iWay * w] >= 0) tryOne(i, aFrom[i + iWay * w] - iWay * w)
      const x = aFrom[i] % w
      const y = (aFrom[i] - x) / w
      for (let fReach = Math.max(w, h); fReach >= 1; fReach /= 2) {
        const iX = Math.round(x + (next() * 2 - 1) * fReach)
        const iY = Math.round(y + (next() * 2 - 1) * fReach)
        if (iX >= HALF && iX < w - HALF && iY >= HALF && iY < h - HALF) tryOne(i, iY * w + iX)
      }
      if (aFar[i] > 1500 * SIDE) tryOne(i, aList[Math.floor(next() * aList.length)])
    }
  }
}
/** Each point of the hole becomes what the pieces that cover it say, the surer ones louder. */
function agree({ w, colours: aColours, hole: aHole }: Level, { spots: aSpots, from: aFrom, far: aFar }: Field, aTrust: Float32Array): void {
  const aSum = new Float32Array(aColours.length)
  const aAll = new Float32Array(aHole.length)
  // What is usual here decides what counts as alike
  const aSorted = Float32Array.from(aSpots, (i) => aFar[i]).sort()
  const fUsual = Math.max(60, aSorted[Math.floor(aSorted.length * 0.6)] ?? 60)
  for (const i of aSpots) {
    const fSay = Math.exp(-aFar[i] / (2 * fUsual)) * aTrust[i] + 1e-6
    for (let y = -HALF; y <= HALF; y++)
      for (let x = -HALF; x <= HALF; x++) {
        const iTo = i + y * w + x
        if (!aHole[iTo]) continue
        const j = (aFrom[i] + y * w + x) * 3
        aSum[iTo * 3] += aColours[j] * fSay
        aSum[iTo * 3 + 1] += aColours[j + 1] * fSay
        aSum[iTo * 3 + 2] += aColours[j + 2] * fSay
        aAll[iTo] += fSay
      }
  }
  for (let i = 0; i < aHole.length; i++) if (aHole[i] && aAll[i]) for (let iPart = 0; iPart < 3; iPart++) aColours[i * 3 + iPart] = aSum[i * 3 + iPart] / aAll[i]
}
/** What is further into the hole is known less. */
function trustOf({ w, h, hole: aHole }: Level): Float32Array {
  const aTrust = Float32Array.from(aHole, (iValue) => (iValue ? 0 : 1))
  const pull = (i: number, j: number): void => void (aTrust[i] = Math.max(aTrust[i], aTrust[j] * 0.7))
  for (let iRound = 0; iRound < 2; iRound++) {
    for (let i = w; i < w * h; i++) {
      pull(i, i - w)
      if (i % w) pull(i, i - 1)
    }
    for (let i = w * (h - 1) - 1; i >= 0; i--) {
      pull(i, i + w)
      if ((i + 1) % w) pull(i, i + 1)
    }
  }
  return aTrust
}

interface Attempt {
  level: Level
  field: Field
}
/** From one copy to the next one, a little larger, or from nothing in the smallest. */
function climb(oClean: Level, oBefore: Attempt | null, iTimes: number, next: () => number, fSpice: number): Attempt | null {
  const oLevel: Level = { ...oClean, colours: oClean.colours.slice() }
  const { w, h, colours: aColours, hole: aHole } = oLevel
  const aGood = sourcesOf(oLevel)
  const aSpots = spotsOf(oLevel, aGood)
  const aList = Int32Array.from(aGood.keys()).filter((i) => aGood[i] === 1)
  if (!aList.length) return null
  const any = (): number => aList[Math.floor(next() * aList.length)]
  const oField: Field = { spots: aSpots, from: new Int32Array(w * h).fill(-1), far: new Float32Array(w * h) }
  if (!oBefore) {
    peel(oLevel, aList, oField.from, next, fSpice)
    for (const i of aSpots) if (oField.from[i] < 0) oField.from[i] = any()
  } else {
    const { level: oWas, field: oOld } = oBefore
    const fX = oWas.w / w
    const fY = oWas.h / h
    for (const i of aSpots) {
      const x = i % w
      const y = (i - x) / w
      const iX = Math.max(HALF, Math.min(oWas.w - HALF - 1, Math.floor(x * fX)))
      const iY = Math.max(HALF, Math.min(oWas.h - HALF - 1, Math.floor(y * fY)))
      const iOld = oOld.from[iY * oWas.w + iX]
      let iNew = -1
      if (iOld >= 0) {
        // As far from it as it was on the small copy
        const iToX = Math.round(x + ((iOld % oWas.w) - iX) / fX)
        const iToY = Math.round(y + (Math.floor(iOld / oWas.w) - iY) / fY)
        if (iToX >= HALF && iToX < w - HALF && iToY >= HALF && iToY < h - HALF && aGood[iToY * w + iToX]) iNew = iToY * w + iToX
      }
      oField.from[i] = iNew >= 0 ? iNew : any()
    }
    // To begin with, what those pieces say
    for (let i = 0; i < w * h; i++) {
      if (!aHole[i]) continue
      const j = Math.min(oWas.h - 1, Math.floor(Math.floor(i / w) * fY)) * oWas.w + Math.min(oWas.w - 1, Math.floor((i % w) * fX))
      for (let iPart = 0; iPart < 3; iPart++) aColours[i * 3 + iPart] = oWas.colours[j * 3 + iPart]
    }
  }
  const aTrust = trustOf(oLevel)
  for (let iTime = 0; iTime < iTimes; iTime++) {
    search(oLevel, aTrust, aGood, aList, oField, oBefore ? 3 : 5, next)
    agree(oLevel, oField, aTrust)
  }
  search(oLevel, aTrust, aGood, aList, oField, 2, next)
  return { level: oLevel, field: oField }
}
const unease = ({ field: { spots: aSpots, far: aFar } }: Attempt): number => aSpots.reduce((fSum, i) => fSum + aFar[i], 0) / aSpots.length

/** Says, for each point of the hole, which point of the photo goes in it. Nothing when there is nowhere to copy from. */
function match(oBase: Level, next: () => number, bFirst: boolean): Int32Array | null {
  const aLevels = [oBase]
  // Until the hole is so small that a single piece covers it
  while (Math.min(aLevels[0].w, aLevels[0].h) > 30 && thickness(aLevels[0]) > HALF + 2) {
    const { w, h } = aLevels[0]
    const oLess = shrink(aLevels[0], Math.max(16, Math.round(w / 1.7)), Math.max(16, Math.round(h / 1.7)))
    if (sourcesOf(oLess).reduce((iSum, iValue) => iSum + iValue, 0) < 30) break
    aLevels.unshift(oLess)
  }
  // On the small copies it takes nothing, so several ways are tried there and only the best one goes on
  const iEarly = Math.max(1, aLevels.length - 2)
  let oBest: Attempt | null = null
  for (const fSpice of bFirst ? [0, 0.35, 0.8, 1.6] : [0.9, 1.8]) {
    let oNow: Attempt | null = null
    for (let iLevel = 0; iLevel < iEarly; iLevel++) oNow = climb(aLevels[iLevel], oNow, oNow ? 5 : 8, next, fSpice)
    if (oNow && (!oBest || unease(oNow) < unease(oBest))) oBest = oNow
  }
  for (let iLevel = iEarly; iLevel < aLevels.length && oBest; iLevel++) oBest = climb(aLevels[iLevel], oBest, iLevel === aLevels.length - 1 ? 4 : 6, next, 0)
  if (!oBest) return null

  // Each point goes with the surest of the pieces that cover it: larger pieces that go together, and fewer joins
  const { level: { w, h, hole: aHole }, field: { spots: aSpots, from: aFrom, far: aFar } } = oBest
  const aBest = new Float32Array(w * h).fill(Infinity)
  const aTo = new Int32Array(w * h).fill(-1)
  for (const i of aSpots)
    for (let y = -HALF; y <= HALF; y++)
      for (let x = -HALF; x <= HALF; x++) {
        const j = i + y * w + x
        if (!aHole[j]) continue
        // Its edges say less than its middle
        const f = aFar[i] + (x * x + y * y) * 90
        if (f < aBest[j]) {
          aBest[j] = f
          aTo[j] = aFrom[i] + y * w + x
        }
      }
  return aTo
}
/** What has to be added to what was copied for it to go on from the light of what is around it, without any step where it
    begins or where two pieces meet. What is kept of them is how they change, and not how light they are. */
function even({ w, h, colours: aColours, hole: aHole }: Level, aFrom: Int32Array): Float32Array {
  const aSpots: number[] = []
  for (let i = 0; i < w * h; i++) if (aHole[i] && aFrom[i] >= 0) aSpots.push(i)
  const aWanted = aColours.slice()
  const aCopied = aColours.slice()
  for (const i of aSpots) for (let iPart = 0; iPart < 3; iPart++) aWanted[i * 3 + iPart] = aCopied[i * 3 + iPart] = aColours[aFrom[i] * 3 + iPart]
  // How much each point should differ from each of its neighbours: as much as they did where they were
  const aSides: { i: number; near: number[]; sum: number[] }[] = aSpots.map((i) => {
    const x = i % w
    const aNear = [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w < w * h ? i + w : -1].filter((j) => j >= 0 && (!aHole[j] || aFrom[j] >= 0))
    const aSum = [0, 0, 0]
    for (const j of aNear) {
      const iSame = aFrom[i] + j - i
      const bIn = iSame >= 0 && iSame < w * h && !aHole[iSame]
      const iBack = aHole[j] ? aFrom[j] + i - j : -1
      const bBack = iBack >= 0 && iBack < w * h && !aHole[iBack]
      for (let iPart = 0; iPart < 3; iPart++) {
        const fOne = bIn ? aColours[aFrom[i] * 3 + iPart] - aColours[iSame * 3 + iPart] : 0
        const fOther = bBack ? aColours[iBack * 3 + iPart] - aColours[aFrom[j] * 3 + iPart] : fOne
        aSum[iPart] += bIn ? (fOne + fOther) / 2 : fOther
      }
    }
    return { i, near: aNear, sum: aSum }
  })
  const fPush = 1.92
  for (let iRound = 0; iRound < 260; iRound++)
    for (const { i, near: aNear, sum: aSum } of aSides) {
      if (!aNear.length) continue
      for (let iPart = 0; iPart < 3; iPart++) {
        let f = aSum[iPart]
        for (const j of aNear) f += aWanted[j * 3 + iPart]
        aWanted[i * 3 + iPart] += fPush * (f / aNear.length - aWanted[i * 3 + iPart])
      }
    }
  // Only the light is put right. If it asks for more, it is because there is something in the way that should not reach in
  for (const i of aSpots) for (let iPart = 0; iPart < 3; iPart++) aWanted[i * 3 + iPart] = Math.max(-30, Math.min(30, aWanted[i * 3 + iPart] - aCopied[i * 3 + iPart]))
  for (let i = 0; i < w * h; i++) if (!aHole[i] || aFrom[i] < 0) aWanted.fill(0, i * 3, i * 3 + 3)
  return aWanted
}
/** How many points there are from the edge of the hole to its middle. */
function thickness({ w, h, hole: aHole }: Level): number {
  let aNow = aHole
  for (let iDeep = 0; ; iDeep++) {
    if (!aNow.includes(1) || iDeep > 40) return iDeep
    const aWas = aNow
    aNow = aWas.map((iValue, i) => (iValue && i % w && (i + 1) % w && i >= w && i < w * (h - 1) && aWas[i - 1] && aWas[i + 1] && aWas[i - w] && aWas[i + w] ? 1 : 0))
  }
}

/** The same photo with the hole filled. `aHole` says how much of each point has to go: where it is half, it is mixed. */
export function fill({ w, h, data: aData }: Pixels, aHole: Uint8ClampedArray, iSeed = 1): Uint8ClampedArray | null {
  const fScale = Math.min(1, WORK / Math.max(w, h))
  const oWhole: Level = { w, h, colours: new Float32Array(w * h * 3), hole: Uint8Array.from(aHole, (iValue, i) => (iValue || aData[i * 4 + 3] < 250 ? 1 : 0)) }
  for (let i = 0; i < w * h; i++) for (let iPart = 0; iPart < 3; iPart++) oWhole.colours[i * 3 + iPart] = aData[i * 4 + iPart]
  const oSmall = fScale < 1 ? shrink(oWhole, Math.max(16, Math.round(w * fScale)), Math.max(16, Math.round(h * fScale))) : oWhole
  const aFrom = match(oSmall, dice(iSeed), iSeed === 1)
  if (!aFrom) return null
  const aLight = even(oSmall, aFrom)
  const { w: iWide, h: iHigh } = oSmall
  const fX = w / iWide
  const fY = h / iHigh
  const aOut = new Uint8ClampedArray(aData)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (!aHole[i]) continue
      // Between the four points of the copy around it: where two pieces meet, one fades into the other
      const fLeft = Math.max(0, Math.min(iWide - 1, (x + 0.5) / fX - 0.5))
      const fTop = Math.max(0, Math.min(iHigh - 1, (y + 0.5) / fY - 0.5))
      let r = 0
      let g = 0
      let b = 0
      let fAll = 0
      for (let n = 0; n < 4; n++) {
        const iX = Math.min(iWide - 1, Math.floor(fLeft) + (n % 2))
        const iY = Math.min(iHigh - 1, Math.floor(fTop) + (n >> 1))
        const iAt = iY * iWide + iX
        const iFrom = aFrom[iAt]
        if (iFrom < 0) continue
        const fSay = (1 - Math.abs(fLeft - iX)) * (1 - Math.abs(fTop - iY))
        if (fSay <= 0) continue
        const iToX = Math.round(x + ((iFrom % iWide) - iX) * fX)
        const iToY = Math.round(y + (Math.floor(iFrom / iWide) - iY) * fY)
        if (iToX < 0 || iToX >= w || iToY < 0 || iToY >= h) continue
        const j = (iToY * w + iToX) * 4
        r += (aData[j] + aLight[iAt * 3]) * fSay
        g += (aData[j + 1] + aLight[iAt * 3 + 1]) * fSay
        b += (aData[j + 2] + aLight[iAt * 3 + 2]) * fSay
        fAll += fSay
      }
      if (!fAll) continue
      const fMix = aHole[i] / 255
      aOut[i * 4] = aData[i * 4] * (1 - fMix) + (r / fAll) * fMix
      aOut[i * 4 + 1] = aData[i * 4 + 1] * (1 - fMix) + (g / fAll) * fMix
      aOut[i * 4 + 2] = aData[i * 4 + 2] * (1 - fMix) + (b / fAll) * fMix
    }
  return aOut
}
