/* The fonts that the person brings. They are kept sealed like everything else, and nobody is asked for them. */

import { bringFont, openFont, ownFonts, takeFontAway, fontsUsed, type OwnFont } from '../text/fonts'
import type { PackedHistory } from './history'
import { newId } from './model'
import { allOwn, bytesOf, dropOwn, eachProject, putOwn } from './vault'

interface KeptFont extends OwnFont {
  /** No longer in the list, but there are texts that are written with it. */
  gone?: boolean
}
const MOST_BYTES = 12e6

const bringKept = (oFont: KeptFont): void =>
  bringFont(oFont, async () => {
    const oBytes = await bytesOf('fonts', oFont.id)
    if (!oBytes) throw new Error('Falta una fuente.')
    return oBytes
  })
let oLoading: Promise<void> | undefined
/** Before any text is painted: one that is written with them has to find them. */
export const loadFonts = (): Promise<void> =>
  (oLoading ??= (async () => {
    const aKept = await allOwn<KeptFont>('fonts')
    aKept.forEach(bringKept)
    ownFonts.value = aKept.filter(({ gone: bGone }) => !bGone).sort((oOne, oOther) => oOther.made - oOne.made)
    if (aKept.some(({ gone: bGone }) => bGone)) void sweepFonts().catch(() => {})
  })().catch((oError) => {
    oLoading = undefined
    throw oError
  }))

/** Fonts that have come inside a project: they are looked for again. */
export async function bringFonts(): Promise<void> {
  oLoading = undefined
  await loadFonts()
}
/** Everything has been deleted, and the fonts with it. */
export function dropFonts(): void {
  ownFonts.value.forEach(({ id: sId }) => takeFontAway(sId))
  ownFonts.value = []
  oLoading = undefined
}

export async function keepFont(oFile: File): Promise<OwnFont> {
  if (oFile.size > MOST_BYTES) throw new Error('Este archivo es demasiado grande para ser una fuente.')
  const oBytes = await oFile.arrayBuffer()
  // It is tried before it is kept: many files are called fonts and are not
  await new FontFace('offrame-trial', oBytes.slice(0)).load().catch(() => {
    throw new Error(`${oFile.name}: no se puede abrir como fuente. Sirven TTF, OTF, WOFF y WOFF2.`)
  })
  const oFont: KeptFont = { id: `own-${newId()}`, name: nameIn(new DataView(oBytes)) ?? (oFile.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 30) || 'Mi fuente'), made: Date.now() }
  await putOwn('fonts', oFont.id, oFont, oBytes)
  bringKept(oFont)
  await openFont(oFont.id)
  ownFonts.value = [oFont, ...ownFonts.value]
  return oFont
}

/** Takes it out of the list. The texts that are written with it do not change: for as long as there is one, it stays. */
export async function forgetFont(sId: string, isOnScreen: boolean): Promise<void> {
  const oFont = ownFonts.value.find(({ id }) => id === sId)
  if (!oFont) return
  ownFonts.value = ownFonts.value.filter(({ id }) => id !== sId)
  if (isOnScreen || (await usedAnywhere()).has(sId)) {
    const oBytes = await bytesOf('fonts', sId)
    if (oBytes) await putOwn('fonts', sId, { ...oFont, gone: true } satisfies KeptFont, oBytes)
    return
  }
  await dropOwn('fonts', sId)
  takeFontAway(sId)
}
async function usedAnywhere(): Promise<Set<string>> {
  const aUsed = new Set<string>()
  for await (const { history: oHistory } of eachProject<{ history: PackedHistory }>())
    for (const sFont of fontsUsed(oHistory.pool.flatMap((oLayer) => (oLayer.kind === 'text' ? [oLayer.text] : [])))) aUsed.add(sFont)
  return aUsed
}
/** Those that were only waiting for the last text that used them. */
async function sweepFonts(): Promise<void> {
  const aGone = (await allOwn<KeptFont>('fonts')).filter(({ gone: bGone }) => bGone)
  if (!aGone.length) return
  const aUsed = await usedAnywhere()
  for (const { id: sId } of aGone) if (!aUsed.has(sId)) await dropOwn('fonts', sId)
}

/** What a font says it is called. Those that come squeezed do not say it in the open. */
function nameIn(oView: DataView): string | null {
  try {
    const iTables = oView.getUint16(4)
    if (![0x00010000, 0x4f54544f, 0x74727565].includes(oView.getUint32(0))) return null
    for (let i = 0; i < iTables; i++) {
      const iAt = 12 + i * 16
      if (oView.getUint32(iAt) !== 0x6e616d65) continue
      const iTable = oView.getUint32(iAt + 8)
      const iWords = iTable + oView.getUint16(iTable + 4)
      const mNames = new Map<number, string>()
      for (let iName = 0; iName < oView.getUint16(iTable + 2); iName++) {
        const iRow = iTable + 6 + iName * 12
        const iKind = oView.getUint16(iRow + 6)
        // 3 is how Windows writes them, which all of them have; 1 is the family and 4 the whole name
        if (oView.getUint16(iRow) !== 3 || (iKind !== 1 && iKind !== 4)) continue
        const iFrom = iWords + oView.getUint16(iRow + 10)
        mNames.set(iKind, Array.from({ length: oView.getUint16(iRow + 8) / 2 }, (_, iLetter) => String.fromCharCode(oView.getUint16(iFrom + iLetter * 2))).join(''))
      }
      return (mNames.get(4)?.replace(/ Regular$/, '') ?? mNames.get(1))?.slice(0, 30) || null
    }
  } catch {
    // A file that is not in order has no name, which is not a reason not to use it
  }
  return null
}
