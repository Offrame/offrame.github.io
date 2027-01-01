/* Two touches in a row on the same thing, which is how it goes back to where it was. */

const SOON = 350

/** Says whether this touch is the second one on the same thing. */
export function useTwice(): (sWhat: string, oEvent: Event) => boolean {
  let sLast = ''
  let fLast = 0
  return (sWhat, { timeStamp: fNow }) => {
    const bTwice = sWhat === sLast && fNow - fLast < SOON
    sLast = bTwice ? '' : sWhat
    fLast = fNow
    return bTwice
  }
}
