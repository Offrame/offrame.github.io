/* Bringing photos into a collage that is already open. */

import { addPhotos, photoAt, putPhoto, type Ready } from '../collage/collage'
import { MOST_CELLS } from '../collage/grid'
import { newId } from '../project/model'
import { takePhoto } from '../project/photos'
import type { Session } from '../project/session'
import { meanwhile, opening, say, sayError } from '../ui/notice'

const bring = (oSession: Session, aFiles: File[]): Promise<Ready[]> => meanwhile(opening(aFiles.length), take(oSession, aFiles))
async function take(oSession: Session, aFiles: File[]): Promise<Ready[]> {
  const aReady: Ready[] = []
  for (const oFile of aFiles) {
    try {
      const oPicture = await takePhoto(oFile, newId(), oSession.id, false)
      oPicture.kept.catch(() => say('No se ha podido guardar la foto. ¿Queda sitio en el dispositivo?', true))
      aReady.push({ picture: oPicture.id, ratio: oPicture.note.w / oPicture.note.h, lively: oPicture.note.lively })
    } catch (oError) {
      sayError(oError)
    }
  }
  return aReady
}
/** The first one goes where it is asked for, and the rest wherever there is room. */
export const fillCell = (oSession: Session, sCell: string, aFiles: File[]): Promise<void> => oSession.during(fillWith(oSession, sCell, aFiles))
async function fillWith(oSession: Session, sCell: string, aFiles: File[]): Promise<void> {
  const [oFirst, ...aRest] = await bring(oSession, aFiles)
  if (!oFirst) return
  const bChange = !!photoAt(oSession.doc.value, sCell)
  const oNew = putPhoto(oSession.doc.value, sCell, oFirst)
  oSession.edit(aRest.length ? addPhotos(oNew, aRest) : oNew, bChange ? 'Cambiar la foto' : 'Poner una foto')
}
export const addToPage = (oSession: Session, aFiles: File[]): Promise<void> => oSession.during(addMore(oSession, aFiles))
async function addMore(oSession: Session, aFiles: File[]): Promise<void> {
  const { grid: oGrid } = oSession.doc.value
  if (!oGrid) return
  const iRoom = MOST_CELLS - oGrid.cells.filter(({ id: sId }) => photoAt(oSession.doc.value, sId)).length
  if (!iRoom) return say(`Ya están los ${MOST_CELLS} huecos que caben en una página`)
  const aReady = await bring(oSession, aFiles.slice(0, iRoom))
  if (aFiles.length > iRoom) say(`Caben ${MOST_CELLS} fotos: se han añadido ${iRoom}`)
  if (aReady.length) oSession.edit(addPhotos(oSession.doc.value, aReady), aReady.length === 1 ? 'Añadir una foto' : 'Añadir fotos')
}
export const filesOf = (oEvent: Event): File[] => {
  const oInput = oEvent.target as HTMLInputElement
  const aFiles = [...(oInput.files ?? [])]
  oInput.value = ''
  return aFiles
}
