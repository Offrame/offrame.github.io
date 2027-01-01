/* Where projects are kept: inside this device and sealed. The key is made here, never leaves, and not
   even this code can read it: the browser only lets it be used. Names, photos and thumbnails are all sealed;
   what can be seen from outside is how many things there are and what they weigh. */

const BASE = 'offrame'
const SHELVES = ['keys', 'cards', 'projects', 'pictures', 'filters', 'styles', 'fonts', 'layouts'] as const
type Shelf = (typeof SHELVES)[number]
export interface Sealed {
  iv: Uint8Array<ArrayBuffer>
  data: ArrayBuffer
}
interface Kept extends Sealed {
  id: string
  /** Which project it belongs to, so that it goes away with it. */
  owner: string
}

const finish = (oDeal: IDBTransaction): Promise<void> =>
  new Promise((fnDone, fnFail) => {
    oDeal.oncomplete = () => fnDone()
    oDeal.onabort = oDeal.onerror = () => fnFail(oDeal.error ?? new Error('No se ha podido guardar.'))
  })

let oOpening: Promise<IDBDatabase> | undefined
function open(): Promise<IDBDatabase> {
  return (oOpening ??= new Promise<IDBDatabase>((fnDone, fnFail) => {
    const oAsk = indexedDB.open(BASE, 4)
    oAsk.onupgradeneeded = () => {
      for (const sShelf of SHELVES) {
        if (oAsk.result.objectStoreNames.contains(sShelf)) continue
        const oShelf = oAsk.result.createObjectStore(sShelf, { keyPath: 'id' })
        if (sShelf === 'pictures') oShelf.createIndex('owner', 'owner')
      }
    }
    oAsk.onsuccess = () => {
      // iOS may close it when the app goes to the background: the next use opens it again
      oAsk.result.onclose = () => (oOpening = undefined)
      oAsk.result.onversionchange = () => {
        oAsk.result.close()
        oOpening = undefined
      }
      fnDone(oAsk.result)
    }
    oAsk.onerror = () => {
      oOpening = undefined
      fnFail(oAsk.error)
    }
  }))
}
async function deal(aShelves: Shelf[], sMode: IDBTransactionMode, work: (shelf: (sName: Shelf) => IDBObjectStore) => void): Promise<void> {
  const run = async (): Promise<void> => {
    const oDeal = (await open()).transaction(aShelves, sMode)
    work((sName) => oDeal.objectStore(sName))
    await finish(oDeal)
  }
  try {
    await run()
  } catch (oError) {
    if (!(oError instanceof DOMException) || oError.name !== 'InvalidStateError') throw oError
    oOpening = undefined
    await run()
  }
}
async function look<T>(sShelf: Shelf, ask: (oShelf: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  let oAsk: IDBRequest<T> | undefined
  await deal([sShelf], 'readonly', (shelf) => (oAsk = ask(shelf(sShelf))))
  return oAsk!.result
}

let oKey: Promise<CryptoKey> | undefined
const keyOf = (): Promise<CryptoKey> =>
  (oKey ??= (async () => {
    const oKept = await look<{ id: string; key: CryptoKey } | undefined>('keys', (oShelf) => oShelf.get('main'))
    if (oKept) return oKept.key
    const oNew = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    await deal(['keys'], 'readwrite', (shelf) => shelf('keys').put({ id: 'main', key: oNew }))
    return oNew
  })().catch((oError) => {
    oKey = undefined
    throw oError
  }))

/** Each thing is tied to its name: one cannot be passed off as another. */
const tie = (sId: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(sId) as Uint8Array<ArrayBuffer>
async function seal(sId: string, oData: BufferSource): Promise<Sealed> {
  const aIv = crypto.getRandomValues(new Uint8Array(12))
  return { iv: aIv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv: aIv, additionalData: tie(sId) }, await keyOf(), oData) }
}
const unseal = async (sId: string, oSealed: Sealed): Promise<ArrayBuffer> => crypto.subtle.decrypt({ name: 'AES-GCM', iv: oSealed.iv, additionalData: tie(sId) }, await keyOf(), oSealed.data)

/** A note and, behind it, the bytes of a file: both under the same seal. */
function bundle(oNote: unknown, oBytes?: ArrayBuffer): Uint8Array<ArrayBuffer> {
  const aNote = new TextEncoder().encode(JSON.stringify(oNote))
  const aAll = new Uint8Array(4 + aNote.length + (oBytes?.byteLength ?? 0))
  new DataView(aAll.buffer).setUint32(0, aNote.length)
  aAll.set(aNote, 4)
  if (oBytes) aAll.set(new Uint8Array(oBytes), 4 + aNote.length)
  return aAll
}
function unbundle<T>(oAll: ArrayBuffer): { note: T; bytes: Uint8Array<ArrayBuffer> } {
  const iLength = new DataView(oAll).getUint32(0)
  return { note: JSON.parse(new TextDecoder().decode(new Uint8Array(oAll, 4, iLength))) as T, bytes: new Uint8Array(oAll, 4 + iLength) }
}

const keep = async (sId: string, sOwner: string, oNote: unknown, oBytes?: ArrayBuffer): Promise<Kept> => ({ id: sId, owner: sOwner, ...(await seal(sId, bundle(oNote, oBytes))) })
const read = async <T>(oKept: Kept): Promise<{ note: T; bytes: Uint8Array<ArrayBuffer> }> => unbundle<T>(await unseal(oKept.id, oKept))

export async function putPicture(sId: string, sOwner: string, oNote: unknown, oBytes: ArrayBuffer): Promise<void> {
  const oKept = await keep(sId, sOwner, oNote, oBytes)
  await deal(['pictures'], 'readwrite', (shelf) => shelf('pictures').put(oKept))
}
export async function getPicture<T>(sId: string): Promise<{ note: T; bytes: Uint8Array<ArrayBuffer> } | null> {
  const oKept = await look<Kept | undefined>('pictures', (oShelf) => oShelf.get(sId))
  return oKept ? read<T>(oKept) : null
}
export const pictureIds = async (sOwner: string): Promise<string[]> => (await look('pictures', (oShelf) => oShelf.index('owner').getAllKeys(sOwner))) as string[]
export const dropPictures = (aIds: string[]): Promise<void> => deal(['pictures'], 'readwrite', (shelf) => aIds.forEach((sId) => shelf('pictures').delete(sId)))

/** The project and its card in the list are written together: one never says something that the other does not. */
export async function putProject(sId: string, oBody: unknown, oCard: unknown): Promise<void> {
  const oProject = await keep(sId, sId, oBody)
  const oKeptCard = await keep(sId, sId, oCard)
  await deal(['projects', 'cards'], 'readwrite', (shelf) => {
    shelf('projects').put(oProject)
    shelf('cards').put(oKeptCard)
  })
}
export async function getProject<T>(sId: string): Promise<T | null> {
  const oKept = await look<Kept | undefined>('projects', (oShelf) => oShelf.get(sId))
  return oKept ? (await read<T>(oKept)).note : null
}
export const allCards = <T>(): Promise<T[]> => allOf<T>('cards')
/** What the person makes or brings to use in any project. */
export type OwnShelf = 'filters' | 'styles' | 'fonts' | 'layouts'
export const allOwn = <T>(sShelf: OwnShelf): Promise<T[]> => allOf<T>(sShelf)
export async function putOwn(sShelf: OwnShelf, sId: string, oNote: unknown, oBytes?: ArrayBuffer): Promise<void> {
  const oKept = await keep(sId, sId, oNote, oBytes)
  await deal([sShelf], 'readwrite', (shelf) => shelf(sShelf).put(oKept))
}
export const dropOwn = (sShelf: OwnShelf, sId: string): Promise<void> => deal([sShelf], 'readwrite', (shelf) => shelf(sShelf).delete(sId))
export async function bytesOf(sShelf: OwnShelf, sId: string): Promise<ArrayBuffer | null> {
  const oKept = await look<Kept | undefined>(sShelf, (oShelf) => oShelf.get(sId))
  return oKept ? (await read(oKept)).bytes.slice().buffer : null
}
/** Every project that is kept, one after another: they do not have to be in memory all at once. */
export async function* eachProject<T>(): AsyncGenerator<T> {
  for (const oId of await look('projects', (oShelf) => oShelf.getAllKeys())) {
    const oProject = await getProject<T>(String(oId)).catch(() => null)
    if (oProject) yield oProject
  }
}
async function allOf<T>(sShelf: Shelf): Promise<T[]> {
  const aKept = (await look(sShelf, (oShelf) => oShelf.getAll())) as Kept[]
  // One that cannot be read does not take the rest away
  const aCards = await Promise.all(aKept.map((oKept) => read<T>(oKept).then(({ note: oNote }) => oNote, () => null)))
  return aCards.filter((oCard) => oCard !== null) as T[]
}
export async function dropProject(sId: string): Promise<void> {
  const aPictures = await pictureIds(sId)
  await deal(['projects', 'cards', 'pictures'], 'readwrite', (shelf) => {
    shelf('projects').delete(sId)
    shelf('cards').delete(sId)
    aPictures.forEach((sPicture) => shelf('pictures').delete(sPicture))
  })
}
/** Everything, the key included: what could be left somewhere can no longer be read. */
export async function dropEverything(): Promise<void> {
  await deal([...SHELVES], 'readwrite', (shelf) => SHELVES.forEach((sShelf) => shelf(sShelf).clear()))
  oKey = undefined
}
export async function spaceUsed(): Promise<number> {
  const { usage: iUsed = 0 } = (await navigator.storage?.estimate?.()) ?? {}
  return iUsed
}
