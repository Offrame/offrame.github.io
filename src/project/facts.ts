/* What a photo says about itself: when, where and with what it was taken. Here it is read, to show it to the
   person, and written again only if they want to keep it. What a canvas saves carries none of this. */

export interface Facts {
  /** As cameras write it: 2026:08:14 18:32:10 */
  date?: string
  zone?: string
  maker?: string
  phone?: string
  place?: { north: number[]; northRef: string; east: number[]; eastRef: string }
}
/** What can be kept. The date is not one of them: a photo that is made now is from now. */
export type FactId = 'place' | 'phone'

/** This moment, as cameras write it. */
export function momentOf(oNow: Date): Pick<Facts, 'date' | 'zone'> {
  const two = (iValue: number): string => String(Math.floor(iValue)).padStart(2, '0')
  const iAhead = -oNow.getTimezoneOffset()
  return {
    date: `${oNow.getFullYear()}:${two(oNow.getMonth() + 1)}:${two(oNow.getDate())} ${two(oNow.getHours())}:${two(oNow.getMinutes())}:${two(oNow.getSeconds())}`,
    zone: `${iAhead < 0 ? '-' : '+'}${two(Math.abs(iAhead) / 60)}:${two(Math.abs(iAhead) % 60)}`,
  }
}

const TYPE_SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8]
const text = (aBytes: Uint8Array): string => String.fromCharCode(...aBytes)

/** Where the block of facts starts. Looked for by its mark, which is the same in JPG, HEIC, PNG and WebP. */
function findBlock(aBytes: Uint8Array): number {
  const iEnd = Math.min(aBytes.length, 4e6) - 14
  for (let i = 0; i < iEnd; i++) {
    const bExif = aBytes[i] === 0x45 && aBytes[i + 1] === 0x78 && aBytes[i + 2] === 0x69 && aBytes[i + 3] === 0x66
    const bPng = aBytes[i] === 0x65 && aBytes[i + 1] === 0x58 && aBytes[i + 2] === 0x49 && aBytes[i + 3] === 0x66
    if (!bExif && !bPng) continue
    for (const iSkip of [4, 6]) {
      const sOrder = text(aBytes.subarray(i + iSkip, i + iSkip + 2))
      if (sOrder === 'II' || sOrder === 'MM') return i + iSkip
    }
  }
  return -1
}

export function readFacts(aBytes: Uint8Array): Facts {
  const iStart = findBlock(aBytes)
  if (iStart < 0) return {}
  const oView = new DataView(aBytes.buffer, aBytes.byteOffset + iStart, aBytes.length - iStart)
  const bLittle = oView.getUint16(0) === 0x4949
  const short = (iAt: number): number => oView.getUint16(iAt, bLittle)
  const long = (iAt: number): number => oView.getUint32(iAt, bLittle)
  const shelf = (iAt: number): Map<number, { type: number; count: number; at: number }> => {
    const mTags = new Map<number, { type: number; count: number; at: number }>()
    for (let i = 0; i < short(iAt); i++) {
      const iEntry = iAt + 2 + i * 12
      const iType = short(iEntry + 2)
      const iCount = long(iEntry + 4)
      mTags.set(short(iEntry), { type: iType, count: iCount, at: (TYPE_SIZE[iType] ?? 1) * iCount <= 4 ? iEntry + 8 : long(iEntry + 8) })
    }
    return mTags
  }
  type Tags = ReturnType<typeof shelf>
  const word = (mTags: Tags, iTag: number): string | undefined => {
    const oTag = mTags.get(iTag)
    return oTag && (text(new Uint8Array(oView.buffer, oView.byteOffset + oTag.at, oTag.count)).replace(/\0[\s\S]*$/, '').trim() || undefined)
  }
  const shares = (mTags: Tags, iTag: number): number[] | undefined => {
    const oTag = mTags.get(iTag)
    return oTag && Array.from({ length: oTag.count * 2 }, (_, i) => long(oTag.at + i * 4))
  }
  try {
    const mMain = shelf(long(4))
    const oFacts: Facts = { maker: word(mMain, 0x010f), phone: word(mMain, 0x0110), date: word(mMain, 0x0132) }
    const oMore = mMain.get(0x8769)
    if (oMore) {
      const mMore = shelf(long(oMore.at))
      oFacts.date = word(mMore, 0x9003) ?? oFacts.date
      oFacts.zone = word(mMore, 0x9011)
    }
    const oWhere = mMain.get(0x8825)
    if (oWhere) {
      const mWhere = shelf(long(oWhere.at))
      const aNorth = shares(mWhere, 2)
      const aEast = shares(mWhere, 4)
      if (aNorth?.length === 6 && aEast?.length === 6) oFacts.place = { north: aNorth, northRef: word(mWhere, 1) ?? 'N', east: aEast, eastRef: word(mWhere, 3) ?? 'E' }
    }
    return Object.fromEntries(Object.entries(oFacts).filter(([, oValue]) => oValue !== undefined))
  } catch {
    // A block that is broken says nothing
    return {}
  }
}

export const only = ({ place: oPlace, maker: sMaker, phone: sPhone }: Facts, aKept: FactId[]): Facts => ({
  ...(aKept.includes('place') && oPlace && { place: oPlace }),
  ...(aKept.includes('phone') && { maker: sMaker, phone: sPhone }),
})

type Tag = [iTag: number, iType: 2 | 4 | 5, oValue: string | number | number[]]
/** The same block, with only what is given. */
function writeBlock(oFacts: Facts): Uint8Array {
  const aMain: Tag[] = []
  const aMore: Tag[] = []
  const aWhere: Tag[] = []
  if (oFacts.maker) aMain.push([0x010f, 2, oFacts.maker])
  if (oFacts.phone) aMain.push([0x0110, 2, oFacts.phone])
  if (oFacts.date) {
    aMain.push([0x0132, 2, oFacts.date])
    aMore.push([0x9003, 2, oFacts.date], [0x9004, 2, oFacts.date])
    if (oFacts.zone) aMore.push([0x9010, 2, oFacts.zone], [0x9011, 2, oFacts.zone])
  }
  if (oFacts.place) aWhere.push([1, 2, oFacts.place.northRef], [2, 5, oFacts.place.north], [3, 2, oFacts.place.eastRef], [4, 5, oFacts.place.east])
  const sizeOf = ([, , oValue]: Tag): number => (typeof oValue === 'string' ? oValue.length + 1 : typeof oValue === 'number' ? 4 : oValue.length * 4)
  const even = (iSize: number): number => iSize + (iSize % 2)
  const weigh = (aTags: Tag[]): number => 6 + aTags.length * 12 + aTags.reduce((iSum, oTag) => iSum + (sizeOf(oTag) > 4 ? even(sizeOf(oTag)) : 0), 0)
  // The pointers to the other two shelves are known once it is known what the first one weighs
  if (aMore.length) aMain.push([0x8769, 4, 0])
  if (aWhere.length) aMain.push([0x8825, 4, 0])
  const iMore = 8 + weigh(aMain)
  const iWhere = iMore + (aMore.length ? weigh(aMore) : 0)
  for (const oTag of aMain) if (oTag[1] === 4) oTag[2] = oTag[0] === 0x8769 ? iMore : iWhere
  const aBytes = new Uint8Array(iWhere + (aWhere.length ? weigh(aWhere) : 0))
  const oView = new DataView(aBytes.buffer)
  oView.setUint32(0, 0x4d4d002a)
  oView.setUint32(4, 8)
  const write = (aTags: Tag[], iAt: number): void => {
    oView.setUint16(iAt, aTags.length)
    let iFar = iAt + 6 + aTags.length * 12
    aTags.forEach((oTag, i) => {
      const [iTag, iType, oValue] = oTag
      const iEntry = iAt + 2 + i * 12
      const iSize = sizeOf(oTag)
      oView.setUint16(iEntry, iTag)
      oView.setUint16(iEntry + 2, iType)
      oView.setUint32(iEntry + 4, typeof oValue === 'string' ? iSize : typeof oValue === 'number' ? 1 : oValue.length / 2)
      const iValue = iSize > 4 ? iFar : iEntry + 8
      if (iSize > 4) {
        oView.setUint32(iEntry + 8, iFar)
        iFar += even(iSize)
      }
      if (typeof oValue === 'string') for (let iChar = 0; iChar < oValue.length; iChar++) aBytes[iValue + iChar] = oValue.charCodeAt(iChar)
      else if (typeof oValue === 'number') oView.setUint32(iValue, oValue)
      else oValue.forEach((iShare, iPlace) => oView.setUint32(iValue + iPlace * 4, iShare))
    })
  }
  write(aMain, 8)
  if (aMore.length) write(aMore, iMore)
  if (aWhere.length) write(aWhere, iWhere)
  return aBytes
}

/** Takes away whatever a JPG says about itself and, if there is something to keep, writes only that. */
export async function dressJpeg(oPhoto: Blob, oFacts: Facts): Promise<Blob> {
  const aBytes = new Uint8Array(await oPhoto.arrayBuffer())
  const aPieces: Uint8Array<ArrayBuffer>[] = [aBytes.subarray(0, 2)]
  if (Object.values(oFacts).some(Boolean)) {
    const aBlock = writeBlock(oFacts)
    const aHead = new Uint8Array(10 + aBlock.length)
    aHead.set([0xff, 0xe1, (aBlock.length + 8) >> 8, (aBlock.length + 8) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0])
    aHead.set(aBlock, 10)
    aPieces.push(aHead)
  }
  let iAt = 2
  // Pieces before the picture itself. 0xE1 is where facts and edits are written, 0xED the notes of Photoshop
  while (iAt + 4 < aBytes.length && aBytes[iAt] === 0xff && aBytes[iAt + 1] !== 0xda) {
    const iLength = 2 + aBytes[iAt + 2] * 256 + aBytes[iAt + 3]
    if (aBytes[iAt + 1] !== 0xe1 && aBytes[iAt + 1] !== 0xed) aPieces.push(aBytes.subarray(iAt, iAt + iLength))
    iAt += iLength
  }
  aPieces.push(aBytes.subarray(iAt))
  return new Blob(aPieces, { type: 'image/jpeg' })
}
