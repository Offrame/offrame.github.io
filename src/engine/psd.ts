/* A file with its layers apart, in the way that Photoshop keeps them. It is written a layer at a time, and each one is
   packed and put away before the next is made: with all of them in memory, a phone would close the page. */

import type { Blend } from './recipe'

const KEYS: Record<Blend, string> = {
  normal: 'norm', multiply: 'mul ', screen: 'scrn', overlay: 'over', darken: 'dark', lighten: 'lite', 'color-dodge': 'div ', 'color-burn': 'idiv', 'hard-light': 'hLit', 'soft-light': 'sLit', difference: 'diff', color: 'colr', luminosity: 'lum ',
}
/** In dots of the page. */
export interface Area {
  left: number
  top: number
  right: number
  bottom: number
}
export interface PsdLayer {
  name: string
  /** From 0 to 1. */
  opacity: number
  blend: Blend
  hidden: boolean
  area: Area
  /** Red, green, blue and how much of it there is, each one already packed. */
  planes: Packed[]
  mask?: { area: Area; plane: Packed }
  /** It is not a layer, but where a group begins or ends. Its end goes first, because the pile is written from the bottom. */
  edge?: 'folder' | 'end'
}
const NOWHERE: Area = { left: 0, top: 0, right: 0, bottom: 0 }
const NOTHING: Packed = { size: 2, blob: new Blob([new Uint8Array(2)]) }
/** What goes around the layers of a group. */
export const edgeOf = (sEdge: 'folder' | 'end', oGroup: { name: string; opacity: number; hidden: boolean }): PsdLayer => ({
  ...(sEdge === 'end' ? { name: '</Layer group>', opacity: 1, hidden: false } : { name: oGroup.name, opacity: oGroup.opacity, hidden: oGroup.hidden }),
  blend: 'normal', area: NOWHERE, planes: [NOTHING, NOTHING, NOTHING, NOTHING], edge: sEdge,
})
export interface Packed {
  size: number
  blob: Blob
}

/** Numbers as the format wants them: the largest part first. */
class Writer {
  private aBytes: number[] = []
  get size(): number {
    return this.aBytes.length
  }
  byte(...aValues: number[]): this {
    for (const iValue of aValues) this.aBytes.push(iValue & 255)
    return this
  }
  short(iValue: number): this {
    return this.byte(iValue >> 8, iValue)
  }
  long(iValue: number): this {
    return this.byte(iValue >>> 24, iValue >>> 16, iValue >>> 8, iValue)
  }
  word(sText: string): this {
    return this.byte(...[...sText].map((sLetter) => sLetter.charCodeAt(0)))
  }
  add(oOther: Writer | Uint8Array): this {
    for (const iValue of oOther instanceof Writer ? oOther.aBytes : oOther) this.aBytes.push(iValue)
    return this
  }
  /** Filled up so that it ends where the format likes things to end. */
  even(iStep: number): this {
    while (this.aBytes.length % iStep) this.aBytes.push(0)
    return this
  }
  get bytes(): Uint8Array<ArrayBuffer> {
    return new Uint8Array(this.aBytes)
  }
}

/** Packs a row: what repeats is written once with how many times, and the rest as it is. Returns where it ends. */
function packRow(aFrom: Uint8Array, iStart: number, iEnd: number, aTo: Uint8Array, iTo: number): number {
  let i = iStart
  while (i < iEnd) {
    let iRun = 1
    while (i + iRun < iEnd && iRun < 128 && aFrom[i + iRun] === aFrom[i]) iRun++
    if (iRun > 2) {
      aTo[iTo++] = 257 - iRun
      aTo[iTo++] = aFrom[i]
      i += iRun
      continue
    }
    const iFirst = i
    // As it is, until there are three alike
    while (i < iEnd && i - iFirst < 128 && !(i + 2 < iEnd && aFrom[i] === aFrom[i + 1] && aFrom[i] === aFrom[i + 2])) i++
    aTo[iTo++] = i - iFirst - 1
    aTo.set(aFrom.subarray(iFirst, i), iTo)
    iTo += i - iFirst
  }
  return iTo
}
/** One colour of a picture, packed: first how long each row is and then the rows. */
export function packPlane(aPlane: Uint8Array, iWide: number, iHigh: number): { counts: Uint8Array<ArrayBuffer>; rows: Uint8Array<ArrayBuffer> } {
  const aCounts = new Uint8Array(iHigh * 2)
  const aRows = new Uint8Array(iHigh * (iWide + Math.ceil(iWide / 128) + 1))
  let iAt = 0
  for (let y = 0; y < iHigh; y++) {
    const iNext = packRow(aPlane, y * iWide, (y + 1) * iWide, aRows, iAt)
    aCounts[y * 2] = (iNext - iAt) >> 8
    aCounts[y * 2 + 1] = iNext - iAt
    iAt = iNext
  }
  return { counts: aCounts, rows: aRows.slice(0, iAt) }
}
/** The same, with what says that it is packed, as a layer wants it. */
function packed(aPlane: Uint8Array, iWide: number, iHigh: number): Packed {
  const { counts: aCounts, rows: aRows } = packPlane(aPlane, iWide, iHigh)
  const oBlob = new Blob([new Uint8Array([0, 1]), aCounts, aRows])
  return { size: oBlob.size, blob: oBlob }
}
const breathe = (): Promise<void> => new Promise((fnDone) => setTimeout(fnDone))
export const isArea = ({ left: iLeft, top: iTop, right: iRight, bottom: iBottom }: Area): boolean => iRight > iLeft && iBottom > iTop

type Pen = OffscreenCanvasRenderingContext2D
/** Takes a picture out of a page, colour by colour. */
export async function planesOf(oPen: Pen, { left: iLeft, top: iTop, right: iRight, bottom: iBottom }: Area, aWhich: number[] = [0, 1, 2, 3]): Promise<Packed[]> {
  const [w, h] = [iRight - iLeft, iBottom - iTop]
  const { data: aPixels } = oPen.getImageData(iLeft, iTop, w, h)
  const aPlane = new Uint8Array(w * h)
  const aPlanes: Packed[] = []
  for (const iWhich of aWhich) {
    for (let i = 0, j = iWhich; i < aPlane.length; i++, j += 4) aPlane[i] = aPixels[j]
    aPlanes.push(packed(aPlane, w, h))
    await breathe()
  }
  return aPlanes
}
/** What one page has that the other does not: the rest of it is made see-through. Says where it is. */
export function onlyNew(oPen: Pen, oBefore: Pen, w: number, h: number): Area {
  const BAND = Math.max(1, Math.floor(4e6 / w))
  const oArea: Area = { left: w, top: h, right: 0, bottom: 0 }
  for (let y = 0; y < h; y += BAND) {
    const iRows = Math.min(BAND, h - y)
    const oNow = oPen.getImageData(0, y, w, iRows)
    const aNow = new Uint32Array(oNow.data.buffer)
    const aWas = new Uint32Array(oBefore.getImageData(0, y, w, iRows).data.buffer)
    for (let i = 0; i < aNow.length; i++) {
      if (aNow[i] === aWas[i]) {
        aNow[i] = 0
        continue
      }
      const iColumn = i % w
      const iRow = y + (i - iColumn) / w
      if (iColumn < oArea.left) oArea.left = iColumn
      if (iColumn >= oArea.right) oArea.right = iColumn + 1
      if (iRow < oArea.top) oArea.top = iRow
      if (iRow >= oArea.bottom) oArea.bottom = iRow + 1
    }
    oPen.putImageData(oNow, 0, y)
  }
  return oArea
}

/** The description of the livelier colours of a phone, taken from a picture that the browser itself has made. */
export async function profileOf(): Promise<Uint8Array | null> {
  const oCanvas = new OffscreenCanvas(8, 8)
  const oPen = oCanvas.getContext('2d', { colorSpace: 'display-p3' })
  oPen?.fillRect(0, 0, 8, 8)
  const aBytes = new Uint8Array(await (await oCanvas.convertToBlob({ type: 'image/jpeg' })).arrayBuffer())
  for (let i = 2; i + 4 < aBytes.length && aBytes[i] === 0xff && aBytes[i + 1] !== 0xda; i += 2 + ((aBytes[i + 2] << 8) | aBytes[i + 3])) {
    if (aBytes[i + 1] === 0xe2 && String.fromCharCode(...aBytes.subarray(i + 4, i + 15)) === 'ICC_PROFILE') return aBytes.slice(i + 18, i + 2 + ((aBytes[i + 2] << 8) | aBytes[i + 3]))
  }
  return null
}

const areaBytes = (oTo: Writer, { top: iTop, left: iLeft, bottom: iBottom, right: iRight }: Area): Writer => oTo.long(iTop).long(iLeft).long(iBottom).long(iRight)
function recordOf({ name: sName, opacity: fOpacity, blend: sBlend, hidden: bHidden, area: oArea, planes: aPlanes, mask: oMask, edge: sEdge }: PsdLayer): Writer {
  const oRecord = areaBytes(new Writer(), oArea).short(aPlanes.length + (oMask ? 1 : 0))
  // How much there is of it goes first, and then its colours
  oRecord.short(-1).long(aPlanes[3].size)
  for (let i = 0; i < 3; i++) oRecord.short(i).long(aPlanes[i].size)
  if (oMask) oRecord.short(-2).long(oMask.plane.size)
  oRecord.word('8BIM').word(KEYS[sBlend]).byte(Math.round(fOpacity * 255), 0, bHidden ? 10 : 8, 0)
  const oMore = new Writer()
  if (oMask) areaBytes(oMore.long(20), oMask.area).byte(0, 0, 0, 0)
  else oMore.long(0)
  oMore.long(0)
  // The name twice: once with the letters of long ago and once with all of them
  const sPlain = sName.normalize('NFD').replace(/[^\x20-\x7e]/g, '').slice(0, 60)
  oMore.add(new Writer().byte(sPlain.length).word(sPlain).even(4))
  const aLetters = [...Array(sName.length).keys()].map((i) => sName.charCodeAt(i))
  const oName = new Writer().long(aLetters.length)
  for (const iLetter of aLetters) oName.short(iLetter)
  oName.even(4)
  oMore.word('8BIM').word('luni').long(oName.size).add(oName)
  // What is in a group is mixed with what is under it, as if there were no group
  if (sEdge) oMore.word('8BIM').word('lsct').long(12).long(sEdge === 'folder' ? 1 : 3).word('8BIM').word('pass')
  return oRecord.long(oMore.size).add(oMore)
}

/** Puts the file together. `oPen` is the page with everything in its place, for the programs that do not know of layers. */
export async function writePsd(aLayers: PsdLayer[], oPen: Pen, w: number, h: number, aProfile: Uint8Array | null): Promise<Blob> {
  const oHead = new Writer().word('8BPS').short(1).long(0).short(0).short(4).long(h).long(w).short(8).short(3).long(0)
  const oNotes = new Writer()
  // 72 dots per inch: it only matters when it is printed
  oNotes.word('8BIM').short(0x03ed).short(0).long(16).long(72 << 16).short(1).short(1).long(72 << 16).short(1).short(1)
  if (aProfile) oNotes.word('8BIM').short(0x040f).short(0).long(aProfile.length).add(aProfile).even(2)
  oHead.long(oNotes.size).add(oNotes)

  const oRecords = new Writer().short(-aLayers.length)
  for (const oLayer of aLayers) oRecords.add(recordOf(oLayer))
  const aData = aLayers.flatMap(({ planes: [oRed, oGreen, oBlue, oMuch], mask: oMask }) => [oMuch, oRed, oGreen, oBlue, ...(oMask ? [oMask.plane] : [])])
  const iData = aData.reduce((iSum, { size: iSize }) => iSum + iSize, 0)
  const iSpare = (oRecords.size + iData) % 2
  const iLayers = oRecords.size + iData + iSpare
  const aParts: BlobPart[] = [oHead.bytes, new Writer().long(iLayers + 8).long(iLayers).bytes, oRecords.bytes, ...aData.map(({ blob: oBlob }) => oBlob), new Uint8Array(iSpare), new Writer().long(0).bytes]

  // And the whole page, seen as one
  const aCounts: BlobPart[] = []
  const aRows: BlobPart[] = []
  const { data: aPixels } = oPen.getImageData(0, 0, w, h)
  const aPlane = new Uint8Array(w * h)
  for (let iWhich = 0; iWhich < 4; iWhich++) {
    for (let i = 0, j = iWhich; i < aPlane.length; i++, j += 4) aPlane[i] = aPixels[j]
    const { counts: aOwn, rows: aOwnRows } = packPlane(aPlane, w, h)
    aCounts.push(aOwn)
    aRows.push(new Blob([aOwnRows]))
    await breathe()
  }
  return new Blob([...aParts, new Uint8Array([0, 1]), ...aCounts, ...aRows], { type: 'image/vnd.adobe.photoshop' })
}
