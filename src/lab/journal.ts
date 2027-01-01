/* iOS closes a page that uses too much memory without a word. Each check writes down that it is
   starting, so when the page opens again it knows where it fell. Only figures are kept, never a picture. */

import type { Facts, Verdict } from './verdict'

export type CheckId = 'storage' | 'photo' | 'layers' | 'video' | 'collage'
export interface Result {
  verdict: Verdict
  text: string
  facts: Facts
}
export interface Journal {
  results: Partial<Record<CheckId, Result>>
  running?: CheckId
  looks?: Partial<Record<'photo' | 'video', boolean>>
}
const KEY = 'offrame.lab'
type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function readJournal(oShelf: Shelf): Journal {
  let oJournal: Journal
  try {
    oJournal = (JSON.parse(oShelf.getItem(KEY) ?? 'null') as Journal | null) ?? { results: {} }
  } catch {
    oJournal = { results: {} }
  }
  if (oJournal.running) {
    oJournal.results[oJournal.running] = { verdict: 'bad', text: 'El navegador cerró la página durante esta prueba.', facts: { cierre: true } }
    delete oJournal.running
    writeJournal(oShelf, oJournal)
  }
  return oJournal
}
export function writeJournal(oShelf: Shelf, oJournal: Journal): void {
  try {
    oShelf.setItem(KEY, JSON.stringify(oJournal))
  } catch {
    // Private browsing: the checks still work, only a fall would go unnoticed
  }
}
export const clearJournal = (oShelf: Shelf): void => oShelf.removeItem(KEY)
