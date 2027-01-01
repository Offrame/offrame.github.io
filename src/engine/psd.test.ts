import { describe, expect, it } from 'vitest'
import { packPlane } from './psd'

/** What any program that opens the file does. */
function unpack(aRows: Uint8Array, aCounts: Uint8Array, iWide: number): number[] {
  const aOut: number[] = []
  let i = 0
  for (let y = 0; y < aCounts.length / 2; y++) {
    const iEnd = i + ((aCounts[y * 2] << 8) | aCounts[y * 2 + 1])
    while (i < iEnd) {
      const iSays = aRows[i++]
      if (iSays > 128) for (let n = 257 - iSays, iValue = aRows[i++]; n > 0; n--) aOut.push(iValue)
      else for (let n = iSays + 1; n > 0; n--) aOut.push(aRows[i++])
    }
    expect(i).toBe(iEnd)
    expect(aOut.length).toBe((y + 1) * iWide)
  }
  return aOut
}
describe('packing the colours of a layer', () => {
  it('gives back exactly what it was given', () => {
    for (const [iWide, iHigh] of [[1, 1], [2, 3], [3, 2], [127, 2], [128, 2], [129, 3], [700, 5]])
      for (const make of [(i: number) => (i * 7919) % 251, () => 9, (i: number) => (i >> 2) & 255, (i: number) => (i % 130 < 128 ? 3 : i & 255), (i: number) => (i % 5 < 2 ? 1 : (i * 31) & 255)]) {
        const aPlane = Uint8Array.from({ length: iWide * iHigh }, (_, i) => make(i))
        const { counts: aCounts, rows: aRows } = packPlane(aPlane, iWide, iHigh)
        expect(unpack(aRows, aCounts, iWide)).toEqual([...aPlane])
      }
  })
})
