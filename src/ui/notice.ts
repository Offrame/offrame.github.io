/* A line that says what has just happened, and goes away by itself. */
import { computed, reactive, shallowReactive } from 'vue'

export const notice = reactive({ text: '', bad: false })
let iTimer = 0
export function say(sText: string, bBad = false): void {
  clearTimeout(iTimer)
  Object.assign(notice, { text: sText, bad: bBad })
  iTimer = window.setTimeout(() => (notice.text = ''), bBad ? 6000 : 1600)
}
export const sayError = (oError: unknown): void => say(oError instanceof Error ? oError.message : String(oError), true)

/** What is being waited for. It is there for as long as it takes, unless there is something to say. */
const mWaits = shallowReactive(new Map<number, string>())
export const waited = computed(() => [...mWaits.values()].at(-1) ?? '')
let iWait = 0
export const opening = (iPhotos = 1): string => (iPhotos > 1 ? 'Abriendo las fotos…' : 'Abriendo la foto…')
/** Something long that says how it is going. */
export function waiting(): { tell: (sText: string) => void; end: () => void } {
  const iOwn = ++iWait
  return { tell: (sText) => mWaits.set(iOwn, sText), end: () => mWaits.delete(iOwn) }
}
/** Something that is over at once is not worth a word. */
const WORTH = 180
export async function meanwhile<T>(sText: string, oWork: Promise<T>): Promise<T> {
  const iOwn = ++iWait
  const iSoon = window.setTimeout(() => mWaits.set(iOwn, sText), WORTH)
  try {
    return await oWork
  } finally {
    clearTimeout(iSoon)
    mWaits.delete(iOwn)
  }
}
