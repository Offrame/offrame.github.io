/* Designs that the person keeps to use again. Each one is a project that is not in the list of projects: it has its own
   copies of the photos, so that deleting the project that it came from does not touch it. */

import { reuse, slotsOf } from '../collage/reuse'
import type { Ready } from '../collage/collage'
import { scanOf } from '../engine/tone'
import { History } from './history'
import { isMoving, newId, picturesOf, renamePictures, renameShared, type Doc, type Layer } from './model'
import { openPhoto } from './photos'
import { Session, type Card, type SavedProject } from './session'
import { allCards, getPicture, getProject, putPicture, putProject } from './vault'

export const listTemplates = async (): Promise<Card[]> => (await allCards<Card>()).filter(({ slots: iSlots }) => iSlots !== undefined).sort((oOne, oOther) => oOther.changed - oOne.changed)

/** The same document with copies of its pictures that belong to another project. */
async function withOwnPictures(oDoc: Doc, sOwner: string, aKeep: Set<string> = new Set()): Promise<Doc> {
  const mNames = new Map<string, string>()
  for (const sPicture of picturesOf([oDoc])) {
    const oKept = aKeep.has(sPicture) ? null : await getPicture(sPicture)
    if (!oKept) continue
    mNames.set(sPicture, newId())
    await putPicture(mNames.get(sPicture)!, sOwner, oKept.note, oKept.bytes.slice().buffer)
  }
  const renamed = (sPicture: string): string => mNames.get(sPicture) ?? sPicture
  return { ...renameShared(oDoc, renamed), layers: oDoc.layers.map((oLayer) => renamePictures(oLayer, renamed)) }
}
/** A design is kept to be used with other photos and videos: of the videos that it has, their first instant is enough. */
const stilled = ({ sound: _sound, ...oDoc }: Doc): Doc => ({ ...oDoc, layers: oDoc.layers.map((oLayer) => (isMoving(oLayer) ? { ...oLayer, clip: undefined } : oLayer)) })
const open = async (sId: string): Promise<{ doc: Doc; selected?: string }> => {
  const oSaved = await getProject<SavedProject>(sId)
  if (!oSaved) throw new Error('Este diseño ya no está en el dispositivo.')
  return { doc: History.unpack(oSaved.history).now, selected: oSaved.selected }
}
export async function keepAsTemplate(oCard: Card): Promise<void> {
  const sId = newId()
  const { doc: oDoc } = await open(oCard.id)
  const oOwn = await withOwnPictures(stilled(oDoc), sId)
  const iNow = Date.now()
  const oBody: SavedProject = { version: 1, name: oCard.name, created: iNow, history: new History([{ doc: oOwn, label: 'Plantilla' }]).pack() }
  await putProject(sId, oBody, { ...oCard, id: sId, created: iNow, changed: iNow, slots: slotsOf(oOwn).length } satisfies Card)
}
/** A new project with that design and those photos, which are already kept with its name. */
export async function useTemplate(oCard: Card, sId: string, sName: string, aPhotos: Ready[]): Promise<Session> {
  const { doc: oDoc } = await open(oCard.id)
  const oMade = await corrected(reuse(oDoc, aPhotos))
  const oOwn = await withOwnPictures(oMade, sId, new Set(aPhotos.map(({ picture: sPicture }) => sPicture)))
  return Session.startWith(sId, sName, oOwn, `Usar la plantilla ${oCard.name}`)
}
/** Correcting looks at what a photo lacks, and a new photo lacks other things. */
async function corrected(oDoc: Doc): Promise<Doc> {
  const aLayers: Layer[] = []
  for (const oLayer of oDoc.layers) {
    const { recipe: oRecipe, filter: oFilter } = oLayer
    if (oLayer.kind !== 'photo' || !(oRecipe.fix || oFilter?.own?.recipe.fix) || oRecipe.scan) {
      aLayers.push(oLayer)
      continue
    }
    const oBitmap = await openPhoto(oLayer.picture)
    const fScale = 108 / Math.min(oBitmap.width, oBitmap.height)
    const oSmall = new OffscreenCanvas(Math.round(oBitmap.width * fScale), Math.round(oBitmap.height * fScale))
    const oPen = oSmall.getContext('2d')!
    oPen.drawImage(oBitmap, 0, 0, oSmall.width, oSmall.height)
    oBitmap.close()
    const aScan = scanOf(oPen.getImageData(0, 0, oSmall.width, oSmall.height).data)
    aLayers.push({ ...oLayer, recipe: { ...oRecipe, ...(oRecipe.fix && { scan: aScan }) }, ...(oFilter?.own?.recipe.fix && { filter: { ...oFilter, own: { ...oFilter.own, recipe: { ...oFilter.own.recipe, scan: aScan } } } }) })
  }
  return { ...oDoc, layers: aLayers }
}
