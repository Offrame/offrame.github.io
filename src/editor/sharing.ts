/* Bringing photos and videos into a collage that is already open. */

import { addPhotos, photoAt, putPhoto, type Ready } from '../collage/collage'
import { MOST_CELLS } from '../collage/grid'
import { bringAll, named } from '../project/bring'
import type { Session } from '../project/session'
import { meanwhile, opening, say, sayError } from '../ui/notice'

const bring = (oSession: Session, aFiles: File[]): Promise<Ready[]> =>
  meanwhile(opening(aFiles.length), bringAll(aFiles, oSession.id)).catch((oError: unknown) => {
    sayError(oError)
    return []
  })
/** The first one goes where it is asked for, and the rest wherever there is room. */
export const fillCell = (oSession: Session, sCell: string, aFiles: File[]): Promise<void> => oSession.during(fillWith(oSession, sCell, aFiles))
async function fillWith(oSession: Session, sCell: string, aFiles: File[]): Promise<void> {
  const [oFirst, ...aRest] = await bring(oSession, aFiles)
  if (!oFirst) return
  const bChange = !!photoAt(oSession.doc.value, sCell)
  const oNew = putPhoto(oSession.doc.value, sCell, oFirst)
  oSession.edit(aRest.length ? addPhotos(oNew, aRest) : oNew, bChange ? 'Cambiar por otra' : `Poner ${named([oFirst])}`)
}
export const addToPage = (oSession: Session, aFiles: File[]): Promise<void> => oSession.during(addMore(oSession, aFiles))
async function addMore(oSession: Session, aFiles: File[]): Promise<void> {
  const { grid: oGrid } = oSession.doc.value
  if (!oGrid) return
  const iRoom = MOST_CELLS - oGrid.cells.filter(({ id: sId }) => photoAt(oSession.doc.value, sId)).length
  if (!iRoom) return say(`Ya están los ${MOST_CELLS} huecos que caben en una página`)
  const aReady = await bring(oSession, aFiles.slice(0, iRoom))
  if (aFiles.length > iRoom) say(`Caben ${MOST_CELLS}: se han añadido ${iRoom}`)
  if (aReady.length) oSession.edit(addPhotos(oSession.doc.value, aReady), `Añadir ${named(aReady)}`)
}
export const filesOf = (oEvent: Event): File[] => {
  const oInput = oEvent.target as HTMLInputElement
  const aFiles = [...(oInput.files ?? [])]
  oInput.value = ''
  return aFiles
}
