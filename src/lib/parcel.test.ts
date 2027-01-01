import { describe, expect, it } from 'vitest'
import { readParcel, writeParcel, WrongPassword } from './parcel'

const THINGS = [{ note: { name: 'Cumbre ñ' } }, { note: { id: 'a' }, bytes: new Uint8Array([1, 2, 3, 250]) }, { note: null, bytes: new Uint8Array(3000).fill(7) }]
const open = async (oFile: Blob, sPassword: string): Promise<{ note: unknown; bytes: number[] }[]> => {
  const aAll = []
  for await (const { note, bytes } of readParcel(oFile, sPassword)) aAll.push({ note, bytes: [...bytes] })
  return aAll
}
describe('a project that is taken to another device', () => {
  it('comes out as it went in, and says nothing to whoever does not know the password', async () => {
    const oFile = await writeParcel(THINGS, 'caballo batería', 1000)
    expect(await open(oFile, 'caballo batería')).toEqual(THINGS.map(({ note, bytes }) => ({ note, bytes: [...(bytes ?? [])] })))
    await expect(open(oFile, 'caballo bateria')).rejects.toBeInstanceOf(WrongPassword)
    const sSeen = new TextDecoder('latin1').decode(await oFile.arrayBuffer())
    expect(sSeen).not.toContain('Cumbre')
    expect(sSeen).not.toContain('caballo')
    // The same letters written in two ways are the same password
    expect((await open(oFile, 'caballo batería'.normalize('NFD'))).length).toBe(3)
  })
  it('notices that something has been touched, moved or cut off', async () => {
    const oFile = await writeParcel(THINGS, 'x', 1000)
    const aBytes = new Uint8Array(await oFile.arrayBuffer())
    const aTouched = aBytes.slice()
    aTouched[aTouched.length - 9] ^= 1
    await expect(open(new Blob([aTouched]), 'x')).rejects.toThrow('dañado')
    await expect(open(new Blob([aBytes.slice(0, -20)]), 'x')).rejects.toThrow('incompleto')
    await expect(open(new Blob([aBytes.slice(0, aBytes.length - 3000 - 4 - 4 - 16 - 17)]), 'x')).rejects.toThrow()
    await expect(open(new Blob(['una foto cualquiera, que es larga']), 'x')).rejects.toThrow('no es un proyecto')
  })
})
