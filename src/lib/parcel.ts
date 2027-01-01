/* A sealed file that can be taken to another device. What opens it is a password that only the person knows: it is not
   written anywhere, not in the file either. Each thing in it is sealed apart, so that a project with many large photos
   does not have to be in memory all at once. */

const MARK = new TextEncoder().encode('OFFRAME1')
/** What it costs to try a password: nothing for whoever knows it, and very much for whoever tries millions. */
const ROUNDS = 600_000
const HEAD = MARK.length + 16 + 4

export interface Thing {
  note: unknown
  bytes?: Uint8Array<ArrayBuffer>
}
async function keyFrom(sPassword: string, aSalt: Uint8Array<ArrayBuffer>, iRounds: number): Promise<CryptoKey> {
  const oRaw = await crypto.subtle.importKey('raw', new TextEncoder().encode(sPassword.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: aSalt, iterations: iRounds }, oRaw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
/** Each thing is tied to its place and to whether it is the last one: none can be moved, and the end cannot be cut off. */
const placeOf = (iAt: number, bLast: boolean): Uint8Array<ArrayBuffer> => new Uint8Array([iAt >> 24, iAt >> 16, iAt >> 8, iAt, bLast ? 1 : 0])

export async function writeParcel(aThings: AsyncIterable<Thing> | Iterable<Thing>, sPassword: string, iRounds = ROUNDS): Promise<Blob> {
  const aSalt = crypto.getRandomValues(new Uint8Array(16))
  const oKey = await keyFrom(sPassword, aSalt, iRounds)
  const aHead = new Uint8Array(HEAD)
  aHead.set(MARK)
  aHead.set(aSalt, MARK.length)
  new DataView(aHead.buffer).setUint32(MARK.length + 16, iRounds)
  const aParts: BlobPart[] = [aHead]
  let iAt = 0
  const put = async ({ note: oNote, bytes: aBytes }: Thing, bLast: boolean): Promise<void> => {
    const aNote = new TextEncoder().encode(JSON.stringify(oNote ?? null))
    const aAll = new Uint8Array(4 + aNote.length + (aBytes?.length ?? 0))
    new DataView(aAll.buffer).setUint32(0, aNote.length)
    aAll.set(aNote, 4)
    if (aBytes) aAll.set(aBytes, 4 + aNote.length)
    const aIv = crypto.getRandomValues(new Uint8Array(12))
    const oSealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: aIv, additionalData: placeOf(iAt++, bLast) }, oKey, aAll)
    const aSize = new Uint8Array(5)
    new DataView(aSize.buffer).setUint32(0, oSealed.byteLength)
    aSize[4] = bLast ? 1 : 0
    // Put away at once: the browser may keep it out of the memory
    aParts.push(new Blob([aSize, aIv, oSealed]))
  }
  // One is held back until it is known whether there is another after it
  let oHeld: Thing | undefined
  for await (const oThing of aThings) {
    if (oHeld) await put(oHeld, false)
    oHeld = oThing
  }
  await put(oHeld ?? { note: null }, true)
  return new Blob(aParts, { type: 'application/octet-stream' })
}

export class WrongPassword extends Error {}
export async function* readParcel(oFile: Blob, sPassword: string): AsyncGenerator<{ note: unknown; bytes: Uint8Array<ArrayBuffer> }> {
  const read = async (iFrom: number, iLong: number): Promise<Uint8Array<ArrayBuffer>> => {
    const aBytes = new Uint8Array(await oFile.slice(iFrom, iFrom + iLong).arrayBuffer())
    if (aBytes.length !== iLong) throw new Error('El archivo está incompleto.')
    return aBytes
  }
  if (oFile.size < HEAD) throw new Error('Este archivo no es un proyecto de Offrame.')
  const aHead = await read(0, HEAD)
  if (!MARK.every((iByte, i) => aHead[i] === iByte)) throw new Error('Este archivo no es un proyecto de Offrame.')
  const iRounds = new DataView(aHead.buffer).getUint32(MARK.length + 16)
  if (iRounds < 1 || iRounds > 5_000_000) throw new Error('El archivo está dañado.')
  const oKey = await keyFrom(sPassword, aHead.slice(MARK.length, MARK.length + 16), iRounds)
  let iAt = 0
  let iFrom = HEAD
  for (;;) {
    const aSize = await read(iFrom, 5)
    const iLong = new DataView(aSize.buffer).getUint32(0)
    const bLast = aSize[4] === 1
    const aIv = await read(iFrom + 5, 12)
    const aSealed = await read(iFrom + 17, iLong)
    const oOpen = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: aIv, additionalData: placeOf(iAt, bLast) }, oKey, aSealed).catch(() => {
      // The first one does not open with the wrong password. If it did, and another does not, it is the file
      throw iAt ? new Error('El archivo está dañado.') : new WrongPassword('La contraseña no es esa.')
    })
    const iNote = new DataView(oOpen).getUint32(0)
    yield { note: JSON.parse(new TextDecoder().decode(new Uint8Array(oOpen, 4, iNote))), bytes: new Uint8Array(oOpen, 4 + iNote) }
    if (bLast) return
    iFrom += 17 + iLong
    iAt++
  }
}
