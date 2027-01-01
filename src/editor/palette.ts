/* The colours of a photo, for what is written on it: with them, a text looks as if it had always been there. */

const hex = (aColour: number[]): string => `#${aColour.map((fValue) => Math.round(fValue).toString(16).padStart(2, '0')).join('')}`
const apart = (aOne: number[], aOther: number[]): number => Math.hypot(...aOne.map((fValue, i) => fValue - aOther[i]))

/** The ones there are most of, without two that could be taken for the same. Lively ones count for more: there are few of
    them, and they are the ones that are looked for. */
export function paletteOf(aPixels: Uint8ClampedArray, iMost = 6): string[] {
  const mGroups = new Map<number, { sum: number[]; count: number }>()
  for (let i = 0; i < aPixels.length; i += 4) {
    if (aPixels[i + 3] < 200) continue
    const iName = ((aPixels[i] >> 5) << 6) | ((aPixels[i + 1] >> 5) << 3) | (aPixels[i + 2] >> 5)
    const oGroup = mGroups.get(iName) ?? { sum: [0, 0, 0], count: 0 }
    for (let iPart = 0; iPart < 3; iPart++) oGroup.sum[iPart] += aPixels[i + iPart]
    oGroup.count++
    mGroups.set(iName, oGroup)
  }
  const aGroups = [...mGroups.values()].map(({ sum: aSum, count: iCount }) => {
    const aColour = aSum.map((iSum) => iSum / iCount)
    const fLively = (Math.max(...aColour) - Math.min(...aColour)) / 255
    return { colour: aColour, weight: iCount * (0.25 + fLively * 1.6) }
  })
  // A colour that falls between two groups is one all the same
  const aWhole = aGroups.map(({ colour: aColour }) => ({ colour: aColour, weight: aGroups.reduce((fSum, oOther) => (apart(aColour, oOther.colour) < 40 ? fSum + oOther.weight : fSum), 0) }))
  const aChosen: number[][] = []
  for (const { colour: aColour } of aWhole.sort((oOne, oOther) => oOther.weight - oOne.weight)) {
    if (aChosen.length === iMost) break
    if (aChosen.every((aOther) => apart(aColour, aOther) > 52)) aChosen.push(aColour)
  }
  return aChosen.map(hex)
}
