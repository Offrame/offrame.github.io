/* A photo on its way in: it is opened to know its size, and kept sealed exactly as it came. */

import type { PhotoOutput } from '../engine/export-photo'
import { isLively, penOf } from '../engine/colour'
import type { OpenFix } from '../fill/patch'
import { fromHeic, isHeic } from '../heic/heic'
import { readFacts, type Facts } from './facts'
import type { Fix } from './model'
import { getPicture, putPicture } from './vault'

export interface PictureNote {
  type: string
  w: number
  h: number
  facts: Facts
  /** Whether it has the livelier colours of a phone. */
  lively?: boolean
}
export interface FreshPicture {
  id: string
  note: PictureNote
  /** Resolves when it is safely kept. */
  kept: Promise<void>
}
/** What has been added but is not written yet, so that it can already be used. */
const mOnTheWay = new Map<string, Blob>()
const oKeeping = new Set<Promise<void>>()
/** Counts something else that is being written among them. */
export function keeping(oKept: Promise<void>): Promise<void> {
  const oOwn = oKept.finally(() => oKeeping.delete(oOwn))
  oKeeping.add(oOwn)
  return oOwn
}
/** Resolves when everything that was being written is written, or could not be. */
export const allKept = (): Promise<unknown> => Promise.allSettled(oKeeping)
/** And what is already open: the first to ask for it takes it, so that no photo is opened twice. */
const mOpen = new Map<string, ImageBitmap>()

/** `bOpen` keeps it open for whoever is going to use it at once. With several, that would be too much for a phone. */
export async function takePhoto(oFile: File, sId: string, sOwner: string, bOpen = true): Promise<FreshPicture> {
  let oBytes = await oFile.arrayBuffer()
  const aBytes = new Uint8Array(oBytes)
  // What the photo says of itself is read from it as it came
  const oFacts = readFacts(aBytes)
  const bLively = isLively(aBytes)
  let oOpened = oFile
  const oBitmap = await createImageBitmap(oFile).catch(async () => {
    if (!isHeic(aBytes)) throw new Error('Este archivo no se puede abrir como foto.')
    oOpened = await fromHeic(oBytes, oFile.name, bLively)
    oBytes = await oOpened.arrayBuffer()
    return createImageBitmap(oOpened)
  })
  const oNote: PictureNote = { type: oOpened.type || 'image/jpeg', w: oBitmap.width, h: oBitmap.height, facts: oFacts, lively: bLively }
  mOnTheWay.set(sId, oOpened)
  if (bOpen) mOpen.set(sId, oBitmap)
  else oBitmap.close()
  const oKept = putPicture(sId, sOwner, oNote, oBytes).finally(() => {
    mOnTheWay.delete(sId)
    oKeeping.delete(oKept)
  })
  oKeeping.add(oKept)
  return { id: sId, note: oNote, kept: oKept }
}

export async function openPhoto(sId: string): Promise<ImageBitmap> {
  const oOpen = mOpen.get(sId)
  if (oOpen) {
    mOpen.delete(sId)
    return oOpen
  }
  const oFresh = mOnTheWay.get(sId)
  if (oFresh) return createImageBitmap(oFresh)
  const oKept = await getPicture<PictureNote>(sId)
  if (!oKept) throw new Error('Falta una de las fotos de este proyecto.')
  return createImageBitmap(new Blob([oKept.bytes], { type: oKept.note.type }))
}
/** A photo that fills the letters of a text, no larger than needed. */
export async function fillingFrom(sPicture: string, iLongest: number, bWide: boolean): Promise<HTMLCanvasElement> {
  const oBitmap = await openPhoto(sPicture)
  const fScale = Math.min(1, iLongest / Math.max(oBitmap.width, oBitmap.height))
  const oSheet = document.createElement('canvas')
  oSheet.width = Math.max(1, Math.round(oBitmap.width * fScale))
  oSheet.height = Math.max(1, Math.round(oBitmap.height * fScale))
  penOf(oSheet, bWide).drawImage(oBitmap, 0, 0, oSheet.width, oSheet.height)
  oBitmap.close()
  return oSheet
}
/** Everything that was put right in a photo, ready to be painted on it. */
export const openFixes = async (aFixes: Fix[] = []): Promise<OpenFix[]> => {
  // If one is missing, the photo is seen without it: that is better than not seeing the photo
  const aOpen = await Promise.all(aFixes.map(({ picture: sPicture, box: oBox }) => openPhoto(sPicture).then((oImage) => ({ image: oImage, box: oBox }), () => null)))
  return aOpen.filter((oFix) => oFix !== null)
}
export const closeFixes = (aFixes: OpenFix[]): void => aFixes.forEach(({ image: oImage }) => oImage.close())
export const notesOf = async (sId: string): Promise<PictureNote | null> => (await getPicture<PictureNote>(sId))?.note ?? null

export type FileType = PhotoOutput['type'] | 'psd' | 'video/mp4'
const ENDINGS: Record<FileType, string> = { psd: 'psd', 'video/mp4': 'mp4', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
/** A name that every system accepts. */
export const fileName = (sName: string, sType: FileType): string => `${sName.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 80) || 'Foto'}.${ENDINGS[sType]}`
/** What iOS calls every photo says nothing: the day does. */
export const collageName = (oNow = new Date()): string => `Collage del ${oNow.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`
export const filmName = (oNow = new Date()): string => `Vídeo del ${oNow.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`
export function projectName(sFile: string, oNow = new Date()): string {
  const sBare = sFile.replace(/\.[^.]+$/, '').trim()
  if (sBare && !/^(image|foto|photo|img)?[\s_-]*$/i.test(sBare)) return sBare.slice(0, 60)
  return `Foto del ${oNow.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`
}
