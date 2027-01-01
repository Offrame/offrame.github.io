/* A whole project in one sealed file: its history, its photos and the fonts that the person brought for its texts. */

import { readParcel, writeParcel, type Thing } from '../lib/parcel'
import { fontsUsed } from '../text/fonts'
import { History } from './history'
import { newId, renamePictures, type Layer } from './model'
import { bringFonts } from './own-fonts'
import type { Card, SavedProject } from './session'
import { allCards, bytesOf, dropPictures, getPicture, getProject, pictureIds, putOwn, putPicture, putProject } from './vault'

interface First {
  kind: 'offrame'
  version: 1
  body: SavedProject
  card: Card
}
interface PictureThing {
  kind: 'picture'
  id: string
  note: unknown
}
interface FontThing {
  kind: 'font'
  id: string
  note: object
}
const ownFontsIn = (aPool: Layer[]): string[] => [...fontsUsed(aPool.flatMap((oLayer) => (oLayer.kind === 'text' ? [oLayer.text] : [])))].filter((sFont) => sFont.startsWith('own-'))

export async function packProject(oCard: Card, sPassword: string, onProgress: (fDone: number) => void = () => {}): Promise<File> {
  const oBody = await getProject<SavedProject>(oCard.id)
  if (!oBody) throw new Error('Este proyecto ya no está en el dispositivo.')
  const aPictures = await pictureIds(oCard.id)
  async function* things(): AsyncGenerator<Thing> {
    yield { note: { kind: 'offrame', version: 1, body: oBody!, card: oCard } satisfies First }
    for (const [i, sId] of aPictures.entries()) {
      const oKept = await getPicture(sId)
      if (oKept) yield { note: { kind: 'picture', id: sId, note: oKept.note } satisfies PictureThing, bytes: oKept.bytes }
      onProgress((i + 1) / (aPictures.length + 1))
    }
    for (const sId of ownFontsIn(oBody!.history.pool)) {
      const oBytes = await bytesOf('fonts', sId)
      if (oBytes) yield { note: { kind: 'font', id: sId, note: { id: sId, name: 'Fuente', made: Date.now() } } satisfies FontThing, bytes: new Uint8Array(oBytes) }
    }
  }
  const oBlob = await writeParcel(things(), sPassword)
  return new File([oBlob], `${oCard.name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 80) || 'Proyecto'}.offrame`, { type: 'application/octet-stream' })
}

/** It comes in as a new project, with names of its own: bringing it twice gives two. */
export async function unpackProject(oFile: File, sPassword: string): Promise<string> {
  const sId = newId()
  const mNames = new Map<string, string>()
  let oFirst: First | undefined
  try {
    for await (const { note: oNote, bytes: aBytes } of readParcel(oFile, sPassword)) {
      const oThing = oNote as First | PictureThing | FontThing | null
      if (oThing?.kind === 'offrame') {
        if (oThing.version !== 1) throw new Error('Este proyecto es de una versión más nueva de Offrame. Actualiza la app y prueba otra vez.')
        // Before anything is kept, that it can be read
        void History.unpack(oThing.body.history).now
        oFirst = oThing
      } else if (oThing?.kind === 'picture') {
        mNames.set(oThing.id, newId())
        await putPicture(mNames.get(oThing.id)!, sId, oThing.note, aBytes.slice().buffer)
      } else if (oThing?.kind === 'font' && oThing.id.startsWith('own-') && !(await bytesOf('fonts', oThing.id))) await putOwn('fonts', oThing.id, { ...oThing.note, gone: true }, aBytes.slice().buffer)
    }
    if (!oFirst) throw new Error('Este archivo no es un proyecto de Offrame.')
  } catch (oError) {
    // What had already come in goes out again
    await dropPictures(await pictureIds(sId)).catch(() => {})
    throw oError
  }
  const renamed = (sPicture: string): string => mNames.get(sPicture) ?? sPicture
  const { body: oBody, card: oCard } = oFirst
  const aTaken = new Set((await allCards<Card>()).map(({ name: sName }) => sName))
  const sName = aTaken.has(oBody.name) ? `${oBody.name} (traído)`.slice(0, 60) : oBody.name
  const oHistory = { ...oBody.history, pool: oBody.history.pool.map((oLayer) => renamePictures(oLayer, renamed)), steps: oBody.history.steps.map((oStep) => (oStep.back?.kind === 'soft' ? { ...oStep, back: { ...oStep.back, picture: renamed(oStep.back.picture) } } : oStep)) }
  await putProject(sId, { ...oBody, name: sName, history: oHistory }, { ...oCard, id: sId, name: sName, changed: Date.now(), slots: undefined })
  await bringFonts()
  return sName
}
