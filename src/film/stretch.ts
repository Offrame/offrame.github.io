/* Sound that goes faster or slower without changing its tone. It is cut in short pieces that overlap, and each one is taken from
   where it goes on best from the one before, so that the waves match. It works with what comes little by little. */

export class Stretcher {
  /** Half of each piece, which is how much is got of it. */
  private iHop: number
  private iReach: number
  private aIn: Float32Array[]
  /** What is left of the piece before, already fading out. */
  private aTail: Float32Array[]
  private aRise: Float32Array
  /** The instant of the whole at which what is kept of what came in begins, in samples. */
  private iBase = 0
  private iPiece = 0
  /** Where the last piece would go on. */
  private iNext = 0
  constructor(private fSpeed: number, iRate: number, iChannels: number) {
    this.iHop = Math.round(iRate * 0.022)
    this.iReach = Math.round(iRate * 0.011)
    this.aIn = Array.from({ length: iChannels }, () => new Float32Array(0))
    this.aTail = Array.from({ length: iChannels }, () => new Float32Array(this.iHop))
    this.aRise = Float32Array.from({ length: this.iHop }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / this.iHop))
  }
  /** What comes out of that much more sound. With `bEnd`, also what was waiting for more. */
  push(aMore: Float32Array[], bEnd = false): Float32Array[] {
    const { iHop, iReach } = this
    this.aIn = this.aIn.map((aWas, i) => {
      const aNow = new Float32Array(aWas.length + aMore[i].length + (bEnd ? iHop * 2 + iReach : 0))
      aNow.set(aWas)
      aNow.set(aMore[i], aWas.length)
      return aNow
    })
    const aOut: Float32Array[][] = this.aIn.map(() => [])
    const iAll = this.iBase + this.aIn[0].length
    const iReal = iAll - (bEnd ? iHop * 2 + iReach : 0)
    for (;;) {
      const iWanted = Math.round(this.iPiece * iHop * this.fSpeed)
      if (bEnd ? iWanted >= iReal : iWanted + iReach + iHop * 2 > iAll) break
      const iFrom = this.iPiece ? this.best(iWanted) : iWanted
      this.aIn.forEach((aIn, i) => {
        const aPiece = new Float32Array(iHop)
        const iAt = iFrom - this.iBase
        for (let iSample = 0; iSample < iHop; iSample++) aPiece[iSample] = this.iPiece ? this.aTail[i][iSample] + aIn[iAt + iSample] * this.aRise[iSample] : aIn[iAt + iSample]
        for (let iSample = 0; iSample < iHop; iSample++) this.aTail[i][iSample] = aIn[iAt + iHop + iSample] * (1 - this.aRise[iSample])
        aOut[i].push(aPiece)
      })
      this.iNext = iFrom + iHop
      this.iPiece++
    }
    // What nothing will look at again goes away
    const iGone = Math.max(0, Math.min(Math.round(this.iPiece * iHop * this.fSpeed) - iReach, this.iNext, iAll) - this.iBase)
    this.aIn = this.aIn.map((aIn) => aIn.slice(iGone))
    this.iBase += iGone
    return aOut.map((aPieces) => {
      const aWhole = new Float32Array(aPieces.length * iHop)
      aPieces.forEach((aPiece, i) => aWhole.set(aPiece, i * iHop))
      return aWhole
    })
  }
  /** Near where it should be, the place that looks most like how the last piece went on. */
  private best(iWanted: number): number {
    const { iHop, iReach, iBase } = this
    const [aIn] = this.aIn
    const STRIDE = 4
    const iLike = this.iNext - iBase
    let iBest = iWanted
    let fBest = -Infinity
    const score = (iFrom: number): number => {
      let fSame = 0
      let fSize = 1e-6
      for (let i = 0; i < iHop; i += STRIDE) {
        const fOne = aIn[iFrom + i]
        fSame += fOne * (aIn[iLike + i] ?? 0)
        fSize += fOne * fOne
      }
      return fSame / Math.sqrt(fSize)
    }
    const look = (iFrom: number, iTo: number, iBy: number): void => {
      for (let iOne = iFrom; iOne <= iTo; iOne += iBy) {
        if (iOne < iBase || iOne - iBase + iHop * 2 > aIn.length) continue
        const fScore = score(iOne - iBase)
        if (fScore > fBest) [fBest, iBest] = [fScore, iOne]
      }
    }
    look(iWanted - iReach, iWanted + iReach, 6)
    look(iBest - 5, iBest + 5, 1)
    return Math.max(iBase, iBest)
  }
}
