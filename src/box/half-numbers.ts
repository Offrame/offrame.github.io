/* Numbers of half the size, as the graphics chip likes them. */

const oBench = new DataView(new ArrayBuffer(4))
/** For numbers of the usual sizes: the very small ones turn into nothing. */
export function toHalf(fValue: number): number {
  oBench.setFloat32(0, fValue)
  const iBits = oBench.getUint32(0)
  const iSign = (iBits >>> 16) & 0x8000
  const iPower = ((iBits >>> 23) & 0xff) - 112
  if (iPower <= 0) return iSign
  if (iPower >= 31) return iSign | 0x7c00
  return iSign | ((iPower << 10) + (((iBits & 0x7fffff) + 0x1000) >> 13))
}
export function fromHalf(iHalf: number): number {
  const iPower = (iHalf >>> 10) & 31
  const fPart = (iHalf & 1023) / 1024
  const fSize = iPower === 31 ? (fPart ? NaN : Infinity) : iPower ? 2 ** (iPower - 15) * (1 + fPart) : 2 ** -14 * fPart
  return iHalf & 0x8000 ? -fSize : fSize
}
