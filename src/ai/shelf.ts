/* The models come once from the site of the app and stay in the device. Nothing is ever sent: they come in, and that is all. */

import { MODELS, piecesOf, type Model, type ModelFile, type ModelId } from './models'
import type { Bytes } from '../box/talk'
import { MODEL_SHELF } from './shelf-name'

const filesOf = (aIds: ModelId[]): ModelFile[] => [...new Map(aIds.flatMap((sId) => (MODELS[sId] as Model).files).map((oFile) => [oFile.name, oFile])).values()]
const addressOf = (sName: string): string => `${import.meta.env.BASE_URL}ai/${sName}`
/** With its mark in the address: if one day it is another, it is not taken for this one. */
const placeOf = ({ name: sName, mark: sMark }: ModelFile): string => `${addressOf(sName)}?${sMark}`

export const weightOf = (aIds: ModelId[]): number => filesOf(aIds).reduce((iSum, { bytes: iBytes }) => iSum + iBytes, 0)

async function check(oFile: ModelFile, aData: Bytes): Promise<void> {
  const aMark = new Uint8Array(await crypto.subtle.digest('SHA-256', aData))
  if (Array.from(aMark, (iByte) => iByte.toString(16).padStart(2, '0')).join('') !== oFile.mark) throw new Error('Lo que ha llegado no es exactamente lo que esperaba la app, así que no lo ha dejado entrar.')
}
async function missing(aIds: ModelId[]): Promise<ModelFile[]> {
  const oShelf = await caches.open(MODEL_SHELF)
  const aFiles = filesOf(aIds)
  const aKept = await Promise.all(aFiles.map((oFile) => oShelf.match(placeOf(oFile))))
  return aFiles.filter((_, i) => !aKept[i])
}
/** How many bytes there are still to bring. With a new version of the app, only what has changed. */
export const stillToCome = async (aIds: ModelId[]): Promise<number> => (await missing(aIds)).reduce((iSum, { bytes: iBytes }) => iSum + iBytes, 0)
export const isHere = async (aIds: ModelId[]): Promise<boolean> => !(await stillToCome(aIds))

/** Brings what is missing, and keeps it only if it is exactly what is in the list. */
export async function bring(aIds: ModelId[], onProgress: (fDone: number) => void): Promise<void> {
  const oShelf = await caches.open(MODEL_SHELF)
  // The ones of another version are of no use to anyone
  const aCurrent = new Set(filesOf(Object.keys(MODELS) as ModelId[]).map((oFile) => new URL(placeOf(oFile), location.href).href))
  for (const oOld of await oShelf.keys()) if (!aCurrent.has(oOld.url)) await oShelf.delete(oOld)
  const aFiles = await missing(aIds)
  const iAll = aFiles.reduce((iSum, { bytes: iBytes }) => iSum + iBytes, 0)
  let iDone = 0
  for (const oFile of aFiles) {
    const aData = new Uint8Array(oFile.bytes)
    let iAt = 0
    for (const sPiece of piecesOf(oFile)) {
      const oAnswer = await fetch(addressOf(sPiece), { cache: 'no-store' })
      if (!oAnswer.ok || !oAnswer.body) throw new Error('No se ha podido descargar. Inténtalo otra vez.')
      for (const oReader = oAnswer.body.getReader(); ; ) {
        const { done: bDone, value: aSome } = await oReader.read()
        if (bDone) break
        if (iAt + aSome.length > aData.length) throw new Error('Ha llegado más de lo que se esperaba.')
        aData.set(aSome, iAt)
        iAt += aSome.length
        onProgress((iDone + iAt) / iAll)
      }
    }
    await check(oFile, aData)
    try {
      await oShelf.put(placeOf(oFile), new Response(aData, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(aData.length) } }))
    } catch {
      throw new Error('No hay sitio para guardarlo. En una ventana privada, el navegador deja muy poco.')
    }
    iDone += oFile.bytes
  }
}
/** Its files, or some of them, in the order of the list and checked again as they come out. */
export async function take(sId: ModelId, iFrom?: number, iTo?: number): Promise<Bytes[]> {
  const oShelf = await caches.open(MODEL_SHELF)
  const aOut: Bytes[] = []
  for (const oFile of filesOf([sId]).slice(iFrom, iTo)) {
    const oKept = await oShelf.match(placeOf(oFile))
    if (!oKept) throw new Error('Faltan los modelos. Descárgalos antes.')
    const aData = new Uint8Array(await oKept.arrayBuffer())
    await check(oFile, aData)
    aOut.push(aData)
  }
  return aOut
}
export const forgetModels = async (): Promise<void> => void (await caches.delete(MODEL_SHELF))
