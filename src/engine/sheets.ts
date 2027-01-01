/* Sheets to work on for a moment. They are kept to be used again, because making one is what takes longest, and the
   large ones are let go of at once: phones have very little memory for them. */

export type Sheet = HTMLCanvasElement
const mIdle = { plain: [] as Sheet[], lively: [] as Sheet[] }
const mLively = new WeakSet<Sheet>()
const LARGE = 4e6
const MOST_IDLE = 6

/** An empty one. The kind of colour it is for cannot be changed later, so there are two piles. */
export function borrow(iWide: number, iHigh: number, bLively: boolean): Sheet {
  const oSheet = mIdle[bLively ? 'lively' : 'plain'].pop() ?? document.createElement('canvas')
  if (bLively) mLively.add(oSheet)
  oSheet.width = iWide
  oSheet.height = iHigh
  return oSheet
}
export function giveBack(...aSheets: Sheet[]): void {
  for (const oSheet of aSheets) {
    if (oSheet.width * oSheet.height > LARGE) oSheet.width = oSheet.height = 1
    const aIdle = mIdle[mLively.has(oSheet) ? 'lively' : 'plain']
    if (aIdle.length < MOST_IDLE) aIdle.push(oSheet)
  }
}

const MOST_SIDE = 8192
const MOST_PIXELS = 12e6
/** The size of a sheet that is asked for this wide, within what a phone can take. */
export function sizeFor(iWide: number, fAcross: number, fDown: number): { scale: number; w: number; h: number } {
  const fScale = Math.min(iWide / fAcross, MOST_SIDE / Math.max(fAcross, fDown), Math.sqrt(MOST_PIXELS / (fAcross * fDown)))
  return { scale: fScale, w: Math.max(1, Math.round(fAcross * fScale)), h: Math.max(1, Math.round(fDown * fScale)) }
}
