/* Putting a photo right, from the stroke of a finger to the piece that goes on top of it. */

import { clonePatch, fillPatch, type OpenFix, type Pass, type Patch } from '../fill/patch'
import { changeLayer, faceOf, findLayer, isWide, newId, type Fix, type PhotoLayer } from '../project/model'
import { closeFixes, openFixes, openPhoto, takePhoto } from '../project/photos'
import type { Session } from '../project/session'
import { say, sayError } from '../ui/notice'
import type { Desk } from './desk'
import type { Preview } from './preview'

/** Makes a piece on top of a photo that has `aBefore` and leaves it on it. Says which face it has now, or nothing if it is no longer there. */
async function put(oSession: Session, oPreview: Preview | null, oLayer: PhotoLayer, aBefore: Fix[], sLabel: string, make: (oPhoto: ImageBitmap, aFixes: OpenFix[]) => Patch | Promise<Patch>): Promise<string> {
  const oPhoto = await openPhoto(oLayer.picture)
  const aFixes = await openFixes(aBefore)
  try {
    const { sheet: oSheet, box: oBox } = await make(oPhoto, aFixes)
    const oBlob = await oSheet.convertToBlob({ type: 'image/png' })
    const oKept = await takePhoto(new File([oBlob], 'arreglo.png', { type: 'image/png' }), newId(), oSession.id)
    oKept.kept.catch(() => say('No se ha podido guardar el arreglo. ¿Queda sitio en el dispositivo?', true))
    const oNow = findLayer(oSession.doc.value, oLayer.id)
    if (oNow?.kind !== 'photo') return ''
    const aNow = [...aBefore, { picture: oKept.id, box: oBox }]
    const oFixed = { ...oNow, fixes: aNow }
    oSession.edit(changeLayer(oSession.doc.value, oLayer.id, { fixes: aNow }), sLabel)
    await oPreview?.seen(oFixed)
    return faceOf(oFixed)
  } finally {
    oPhoto.close()
    closeFixes(aFixes)
  }
}

/** Takes away what is under the stroke. With another seed, in another way. */
export async function takeAway(oSession: Session, oDesk: Desk, oPreview: Preview | null, oLayer: PhotoLayer, oPass: Pass, iSeed = 1, aBefore = oLayer.fixes ?? []): Promise<void> {
  oDesk.erase.busy = true
  try {
    const sFace = await oSession.during(put(oSession, oPreview, oLayer, aBefore, iSeed === 1 ? 'Borrar de la foto' : 'Probar otro relleno', (oPhoto, aFixes) => fillPatch(oPhoto, aFixes, oPass, iSeed, isWide(oSession.doc.value))))
    oDesk.erase.last = sFace ? { pass: oPass, seed: iSeed, before: aBefore, face: sFace } : null
  } catch (oError) {
    sayError(oError)
  } finally {
    oPreview?.drawLive(null)
    oDesk.erase.busy = false
  }
}
/** Strokes that copy are short and come one after another, so the next one does not wait for the last to be kept. */
let oLastCopy: Promise<void> = Promise.resolve()
let iCopies = 0
export function copyOver(oSession: Session, oDesk: Desk, oPreview: Preview | null, sLayer: string, oPass: Pass, oAway: { x: number; y: number }): Promise<void> {
  iCopies++
  oDesk.erase.busy = true
  oLastCopy = oLastCopy
    .then(async () => {
      const oLayer = findLayer(oSession.doc.value, sLayer)
      if (oLayer?.kind === 'photo') await put(oSession, oPreview, oLayer, oLayer.fixes ?? [], 'Clonar', (oPhoto, aFixes) => clonePatch(oPhoto, aFixes, oPass, oAway, isWide(oSession.doc.value)))
      oDesk.erase.last = null
    })
    .catch(sayError)
    .finally(() => {
      if (--iCopies) return
      oPreview?.drawLive(null)
      oDesk.erase.busy = false
    })
  return oSession.during(oLastCopy)
}
