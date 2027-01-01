/* A line that says what has just happened, and goes away by itself. */
import { reactive } from 'vue'

export const notice = reactive({ text: '', bad: false })
let iTimer = 0
export function say(sText: string, bBad = false): void {
  clearTimeout(iTimer)
  Object.assign(notice, { text: sText, bad: bBad })
  iTimer = window.setTimeout(() => (notice.text = ''), bBad ? 6000 : 1600)
}
export const sayError = (oError: unknown): void => say(oError instanceof Error ? oError.message : String(oError), true)
