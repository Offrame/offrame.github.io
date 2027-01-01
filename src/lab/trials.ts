/* The notebook of the tests of artificial intelligence. It is meant to be pasted in a chat, so it takes figures and
   nothing else: never what is said in a video, its picture or the name of its file. */

import { reactive, ref } from 'vue'
import { APP_NAME } from '../config'
import { CHANGES } from '../changes'
import type { Facts } from './verdict'

export const MARKS = ['bien', 'regular', 'mal'] as const
export type Mark = (typeof MARKS)[number]
export interface Trial {
  name: string
  facts: Facts
  /** What the person thinks of it: how good it is cannot be measured. */
  marks?: Record<string, Mark>
}
export interface Book {
  trials: Trial[]
  /** What was being done: iOS closes a page that uses too much memory without a word. */
  running?: { name: string; step: string; facts?: Facts }
}
const KEY = 'offrame.lab.ai'
type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function readBook(oShelf: Shelf): Book {
  let oBook: Book
  try {
    oBook = (JSON.parse(oShelf.getItem(KEY) ?? 'null') as Book | null) ?? { trials: [] }
  } catch {
    oBook = { trials: [] }
  }
  if (oBook.running) {
    oBook.trials.push({ name: oBook.running.name, facts: { cierre: true, en: oBook.running.step, ...oBook.running.facts } })
    delete oBook.running
    keepBook(oShelf, oBook)
  }
  return oBook
}
function keepBook(oShelf: Shelf, oBook: Book): void {
  try {
    oShelf.setItem(KEY, JSON.stringify(oBook))
  } catch {
    // Private browsing: the tests still work, only a fall would go unnoticed
  }
}

export const book = reactive<Book>(typeof localStorage === 'undefined' ? { trials: [] } : readBook(localStorage))
const keep = (): void => keepBook(localStorage, book)
/** What is being done now, and how much of it. */
export const now = ref<{ name: string; doing: string; done: number } | null>(null)
/** What it says is being done. What has already been measured is kept too, in case the page does not live to tell it. */
export type Step = (sDoing: string, fDone?: number, oFacts?: Facts) => void

/** Does something and writes down how it went, whatever happens. Null if it could not. */
export async function trial<T extends object>(sName: string, work: (step: Step) => Promise<{ facts: Facts } & T>): Promise<({ trial: Trial } & T) | null> {
  const oAwake = await navigator.wakeLock?.request('screen').catch(() => null)
  const step: Step = (sDoing, fDone = 0, oFacts) => {
    if (book.running?.step !== sDoing || oFacts) {
      book.running = { name: sName, step: sDoing, facts: { ...book.running?.facts, ...oFacts } }
      keep()
    }
    now.value = { name: sName, doing: sDoing, done: fDone }
  }
  const write = (oFacts: Facts): Trial => {
    delete book.running
    book.trials.push({ name: sName, facts: { ...oFacts, sinConexion: !navigator.onLine } })
    keep()
    return book.trials.at(-1)!
  }
  try {
    step('Empezando')
    // Let the screen say what is about to happen before the hard work begins
    await new Promise((fnResolve) => setTimeout(fnResolve, 120))
    const { facts: oFacts, ...oRest } = await work(step)
    return { trial: write(oFacts), ...(oRest as unknown as T) }
  } catch (oError) {
    write({ error: oError instanceof Error ? oError.message : String(oError), en: book.running?.step ?? '', ...book.running?.facts })
    return null
  } finally {
    now.value = null
    await oAwake?.release()
  }
}
export function judge(oTrial: Trial, sWhat: string, sMark: Mark): void {
  oTrial.marks = { ...oTrial.marks, [sWhat]: sMark }
  keep()
}
/** Something that is known later, such as what the person puts right. */
export function note(oTrial: Trial, oFacts: Facts): void {
  Object.assign(oTrial.facts, oFacts)
  keep()
}
export function wipeBook(): void {
  book.trials = []
  keep()
}

const figure = (oValue: Facts[string]): string => (oValue === true ? 'sí' : oValue === false ? 'no' : typeof oValue === 'number' ? String(oValue).replace('.', ',') : oValue)
const line = (oFacts: Facts): string => Object.entries(oFacts).map(([sName, oValue]) => `${sName}: ${figure(oValue)}`).join('; ')
export const writeBook = ({ trials: aTrials }: Book, oDevice: Facts, iOutside: number, iBlocked: number): string =>
  [
    `Pruebas de IA de ${APP_NAME} ${CHANGES[0].name}`,
    `Dispositivo: ${line(oDevice)}`,
    `Conexiones a otros sitios: ${iOutside}. Intentos frenados: ${iBlocked}`,
    ...aTrials.map(({ name: sName, facts: oFacts, marks: mMarks }, i) => `${i + 1}. ${sName} → ${[...Object.entries(mMarks ?? {}).map(([sWhat, sMark]) => `${sWhat}: ${sMark.toUpperCase()}`), line(oFacts)].join('; ')}`),
  ].join('\n')

export const round = (fValue: number, iPlaces = 1): number => Number(fValue.toFixed(iPlaces))
export const say = (fValue: number): string => String(fValue).replace('.', ',')
/** How long something takes, in the words that one would use. */
export function sayTime(fSeconds: number): string {
  if (fSeconds < 10) return `${say(round(fSeconds))} s`
  if (fSeconds < 90) return `${Math.round(fSeconds)} s`
  const iMinutes = Math.round(fSeconds / 60)
  return iMinutes < 60 ? `${iMinutes} min` : `${say(round(fSeconds / 3600))} h`
}
