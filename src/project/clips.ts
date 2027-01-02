/* Videos on their way in. A photo is sealed whole; a video may be larger than what a phone can hold at once, so it is
   cut in pieces and each one is sealed on its own. What plays it asks for the pieces that it needs. */

import type { ClipSource } from '../movie/clips'
import { newId, type Clip } from './model'
import { keeping, takePhoto, type FreshPicture } from './photos'
import { getPicture, putPicture } from './vault'

const PIECE = 4 * 1024 * 1024
/** Those that have just come in are read from the file that the phone gave, and not from what is kept. */
const mFresh = new Map<string, Blob>()

export const isClipFile = ({ type: sType, name: sName }: File): boolean => sType.startsWith('video/') || /\.(mov|mp4|m4v|webm|mkv)$/i.test(sName)

function keepPieces(oFile: Blob, sOwner: string): { parts: string[]; kept: Promise<void> } {
  const aParts = Array.from({ length: Math.ceil(oFile.size / PIECE) }, newId)
  const keep = async (): Promise<void> => {
    for (const [i, sPart] of aParts.entries()) await putPicture(sPart, sOwner, { type: 'piece' }, await oFile.slice(i * PIECE, (i + 1) * PIECE).arrayBuffer())
  }
  mFresh.set(aParts[0], oFile)
  return { parts: aParts, kept: keeping(keep()) }
}
export interface FreshClip {
  picture: FreshPicture
  w: number
  h: number
  clip: Clip
  kept: Promise<void>
}
/** A large one takes a while to be got ready, and `onProgress` says how much is done. With `bWhole` it is kept as it is: on its own,
    a phone can take one of 4K. */
export async function takeClip(oFile: File, sOwner: string, onProgress: (fDone: number) => void = () => {}, bWhole = false): Promise<FreshClip> {
  const { pictureAt, readClip, shrinkClip, LARGE, HUGE } = await import('../movie/clips')
  let oOwn: Blob = oFile
  let oFacts = await readClip(oOwn)
  if (Math.min(oFacts.w, oFacts.h) > (bWhole ? HUGE : LARGE)) {
    // Several of these at once are more than a phone can take, and in a cell nobody would see the difference
    oOwn = await shrinkClip(oFile, onProgress)
    oFacts = await readClip(oOwn)
  }
  const oPoster = new File([await pictureAt(oOwn)], 'video.jpg', { type: 'image/jpeg' })
  const oPicture = await takePhoto(oPoster, newId(), sOwner, false)
  const { parts: aParts, kept: oKept } = keepPieces(oOwn, sOwner)
  return { picture: oPicture, w: oFacts.w, h: oFacts.h, clip: { parts: aParts, size: oOwn.size, type: oOwn.type || 'video/mp4', seconds: oFacts.seconds, sound: oFacts.sound, rate: oFacts.rate }, kept: Promise.all([oPicture.kept, oKept]).then(() => {}) }
}
/** A video that the app has made, such as one that goes backwards. */
export async function keepClip(oMade: Blob, sOwner: string): Promise<{ clip: Clip; kept: Promise<void> }> {
  const { readClip } = await import('../movie/clips')
  const { seconds: fSeconds, sound: bSound, rate: iRate } = await readClip(oMade)
  const { parts: aParts, kept: oKept } = keepPieces(oMade, sOwner)
  return { clip: { parts: aParts, size: oMade.size, type: 'video/mp4', seconds: fSeconds, sound: bSound, rate: iRate }, kept: oKept }
}
/** Only what is heard of a video. */
export async function takeSound(oFile: File, sOwner: string): Promise<{ clip: Clip; kept: Promise<void> }> {
  const { soundFrom } = await import('../movie/clips')
  const { blob: oBlob, seconds: fSeconds } = await soundFrom(oFile)
  const { parts: aParts, kept: oKept } = keepPieces(oBlob, sOwner)
  return { clip: { parts: aParts, size: oBlob.size, type: oBlob.type, seconds: fSeconds, sound: true }, kept: oKept }
}

const MOST_OPEN = 3
/** What plays it reads from here any stretch of it. */
export function openClip({ parts: aParts, size: iSize }: Clip): ClipSource {
  const oFresh = mFresh.get(aParts[0])
  if (oFresh) return oFresh
  const mOpen = new Map<number, Promise<Uint8Array>>()
  const piece = (i: number): Promise<Uint8Array> => {
    const oKnown = mOpen.get(i)
    // The ones that were used last are at the end
    mOpen.delete(i)
    const oPiece = oKnown ?? getPicture(aParts[i]).then((oKept) => {
      if (!oKept) throw new Error('Falta uno de los vídeos de este proyecto.')
      return oKept.bytes
    })
    mOpen.set(i, oPiece)
    if (mOpen.size > MOST_OPEN) mOpen.delete(mOpen.keys().next().value!)
    return oPiece
  }
  return {
    size: iSize,
    read: async (iStart, iEnd) => {
      const iFirst = Math.floor(iStart / PIECE)
      const iLast = Math.floor((iEnd - 1) / PIECE)
      if (iFirst === iLast) return (await piece(iFirst)).subarray(iStart - iFirst * PIECE, iEnd - iFirst * PIECE)
      const aAll = new Uint8Array(iEnd - iStart)
      for (let i = iFirst; i <= iLast; i++) {
        const aPiece = await piece(i)
        const iFrom = Math.max(0, iStart - i * PIECE)
        aAll.set(aPiece.subarray(iFrom, Math.min(aPiece.length, iEnd - i * PIECE)), i * PIECE + iFrom - iStart)
      }
      return aAll
    },
  }
}
