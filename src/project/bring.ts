/* The photos and videos of a collage on their way in, one after another: all of them at once would be too much for a phone. */

import type { Ready } from '../collage/collage'
import { say, sayError, waiting } from '../ui/notice'
import { isClipFile, takeClip } from './clips'
import { newId } from './model'
import { takePhoto } from './photos'

/** With `bWhole`, the videos come in with all of their quality. One that cannot be opened does not take the rest away. If none can, it fails. */
export async function bringAll(aFiles: File[], sOwner: string, bWhole = false): Promise<Ready[]> {
  const aReady: Ready[] = []
  const oWait = waiting()
  const iClips = aFiles.filter(isClipFile).length
  let iClip = 0
  let oWhy: unknown
  for (const oFile of aFiles) {
    try {
      const bClip = isClipFile(oFile)
      const sWhich = bClip && ++iClip && iClips > 1 ? ` ${iClip} de ${iClips}` : ''
      const oTaken = bClip ? await takeClip(oFile, sOwner, (fDone) => oWait.tell(`Preparando el vídeo${sWhich}… ${Math.round(fDone * 100)} %`), bWhole) : { picture: await takePhoto(oFile, newId(), sOwner, false) }
      const { id: sPicture, note: { w, h, lively: bLively }, kept: oKept } = oTaken.picture
      const oClip = 'clip' in oTaken ? oTaken.clip : undefined
      const sWhat = oClip ? 'el vídeo' : 'la foto'
      void Promise.all([oKept, 'kept' in oTaken ? oTaken.kept : undefined]).catch(() => say(`No se ha podido guardar ${sWhat}. ¿Queda sitio en el dispositivo?`, true))
      aReady.push({ picture: sPicture, ratio: w / h, lively: bLively, clip: oClip, w, h, ...('kept' in oTaken && { w: oTaken.w, h: oTaken.h, ratio: oTaken.w / oTaken.h }) })
    } catch (oError) {
      oWhy = oError
      if (aFiles.length > 1) sayError(oError)
    }
  }
  oWait.end()
  if (!aReady.length && oWhy) throw oWhy
  return aReady
}
/** What it is, for the way back: «Añadir una foto», «Añadir dos vídeos»… */
export const named = (aReady: Ready[]): string => {
  const iClips = aReady.filter(({ clip: oClip }) => oClip).length
  if (aReady.length === 1) return iClips ? 'un vídeo' : 'una foto'
  return iClips === aReady.length ? 'vídeos' : iClips ? 'fotos y vídeos' : 'fotos'
}
