/* What colours there are in something: a few groups of them, each with its spread. It is what tells a red jacket from a
   red wall a little less red. */

const GROUPS = 5
const MOST_SAMPLES = 6000
export interface Model {
  groups: { share: number; middle: number[]; inverse: number[]; scale: number }[]
}

/** `isIn` says which points of the picture belong to it. Without any, there is nothing to learn. */
export function learn(aColours: Uint8ClampedArray, iCount: number, isIn: (i: number) => boolean): Model | null {
  let iAll = 0
  for (let i = 0; i < iCount; i++) if (isIn(i)) iAll++
  if (iAll < 12) return null
  const iGap = Math.max(1, Math.floor(iAll / MOST_SAMPLES))
  const aSamples: number[] = []
  let iSeen = 0
  for (let i = 0; i < iCount; i++) if (isIn(i) && iSeen++ % iGap === 0) aSamples.push(aColours[i * 4], aColours[i * 4 + 1], aColours[i * 4 + 2])
  const iSamples = aSamples.length / 3

  // To begin with, points that are far from each other
  const aMiddles: number[][] = [aSamples.slice(0, 3)]
  const aNear = new Float64Array(iSamples).fill(Infinity)
  while (aMiddles.length < GROUPS) {
    const [r, g, b] = aMiddles.at(-1)!
    let iFarthest = 0
    let fSum = 0
    for (let i = 0; i < iSamples; i++) {
      aNear[i] = Math.min(aNear[i], (aSamples[i * 3] - r) ** 2 + (aSamples[i * 3 + 1] - g) ** 2 + (aSamples[i * 3 + 2] - b) ** 2)
      fSum += aNear[i]
    }
    // Not the very farthest, which is usually a speck, but one among the far ones
    let fLeft = fSum * 0.7
    for (let i = 0; i < iSamples; i++) if ((fLeft -= aNear[i]) <= 0) { iFarthest = i; break }
    aMiddles.push(aSamples.slice(iFarthest * 3, iFarthest * 3 + 3))
  }
  const aGroup = new Uint8Array(iSamples)
  for (let iRound = 0; iRound < 8; iRound++) {
    const aSums = aMiddles.map(() => [0, 0, 0, 0])
    for (let i = 0; i < iSamples; i++) {
      let fLeast = Infinity
      for (let iOne = 0; iOne < GROUPS; iOne++) {
        const [r, g, b] = aMiddles[iOne]
        const fFar = (aSamples[i * 3] - r) ** 2 + (aSamples[i * 3 + 1] - g) ** 2 + (aSamples[i * 3 + 2] - b) ** 2
        if (fFar < fLeast) {
          fLeast = fFar
          aGroup[i] = iOne
        }
      }
      const aSum = aSums[aGroup[i]]
      for (let iPart = 0; iPart < 3; iPart++) aSum[iPart] += aSamples[i * 3 + iPart]
      aSum[3]++
    }
    aSums.forEach(([r, g, b, n], iOne) => n && (aMiddles[iOne] = [r / n, g / n, b / n]))
  }

  const aSpread = aMiddles.map(() => ({ count: 0, c: [0, 0, 0, 0, 0, 0] }))
  for (let i = 0; i < iSamples; i++) {
    const oOne = aSpread[aGroup[i]]
    const [r, g, b] = [0, 1, 2].map((iPart) => aSamples[i * 3 + iPart] - aMiddles[aGroup[i]][iPart])
    oOne.count++
    oOne.c[0] += r * r
    oOne.c[1] += r * g
    oOne.c[2] += r * b
    oOne.c[3] += g * g
    oOne.c[4] += g * b
    oOne.c[5] += b * b
  }
  return {
    groups: aSpread.flatMap(({ count: n, c: aSums }, iOne) => {
      if (!n) return []
      const [a, b, c, d, e, f] = aSums.map((fSum, i) => fSum / n + ([0, 3, 5].includes(i) ? 12 : 0))
      const fSize = a * (d * f - e * e) - b * (b * f - c * e) + c * (b * e - c * d)
      return [{ share: n / iSamples, middle: aMiddles[iOne], inverse: [(d * f - e * e) / fSize, (c * e - b * f) / fSize, (b * e - c * d) / fSize, (a * f - c * c) / fSize, (b * c - a * e) / fSize, (a * d - b * b) / fSize], scale: n / iSamples / Math.sqrt(fSize) }]
    }),
  }
}
/** How odd a colour would be in it: the more, the less it belongs there. */
export function oddness({ groups: aGroups }: Model, r: number, g: number, b: number): number {
  let fLikely = 1e-12
  for (const { middle: [fRed, fGreen, fBlue], inverse: [a, c, d, e, f, k], scale: fScale } of aGroups) {
    const x = r - fRed
    const y = g - fGreen
    const z = b - fBlue
    fLikely += fScale * Math.exp(-0.5 * (x * x * a + y * y * e + z * z * k + 2 * (x * y * c + x * z * d + y * z * f)))
  }
  return -Math.log(fLikely)
}
