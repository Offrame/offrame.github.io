/* A sound as Whisper wants it: a picture of 80 rows, from the lowest notes to the highest, and 100 columns a second. */

export const PER_SECOND = 16000
const WINDOW = 400
const HOP = 160
const NOTES = 80
export const COLUMNS = 3000

/** Pieces that can no longer be halved are added up one by one: with 400 points, they are of 25. */
export function spectrum(aReal: Float64Array): { re: Float64Array; im: Float64Array } {
  const n = aReal.length
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  if (n % 2) {
    for (let k = 0; k < n; k++)
      for (let t = 0; t < n; t++) {
        const fAngle = (-2 * Math.PI * ((k * t) % n)) / n
        re[k] += aReal[t] * Math.cos(fAngle)
        im[k] += aReal[t] * Math.sin(fAngle)
      }
    return { re, im }
  }
  const iHalf = n / 2
  const aEven = new Float64Array(iHalf)
  const aOdd = new Float64Array(iHalf)
  for (let i = 0; i < iHalf; i++) {
    aEven[i] = aReal[2 * i]
    aOdd[i] = aReal[2 * i + 1]
  }
  const oEven = spectrum(aEven)
  const oOdd = spectrum(aOdd)
  for (let k = 0; k < iHalf; k++) {
    const [fCos, fSin] = [Math.cos((2 * Math.PI * k) / n), -Math.sin((2 * Math.PI * k) / n)]
    const fRe = oOdd.re[k] * fCos - oOdd.im[k] * fSin
    const fIm = oOdd.re[k] * fSin + oOdd.im[k] * fCos
    re[k] = oEven.re[k] + fRe
    im[k] = oEven.im[k] + fIm
    re[k + iHalf] = oEven.re[k] - fRe
    im[k + iHalf] = oEven.im[k] - fIm
  }
  return { re, im }
}

/** The ear hears the difference between two low notes better than between two high ones. */
const toNote = (fHertz: number): number => (fHertz < 1000 ? (fHertz * 3) / 200 : 15 + (Math.log(fHertz / 1000) * 27) / Math.log(6.4))
const toHertz = (fNote: number): number => (fNote < 15 ? (fNote * 200) / 3 : 1000 * Math.exp(((fNote - 15) * Math.log(6.4)) / 27))
function makeEar(): { from: number; weights: Float64Array }[] {
  const BINS = WINDOW / 2 + 1
  const fTop = toNote(PER_SECOND / 2)
  const aEdges = Array.from({ length: NOTES + 2 }, (_, i) => toHertz((fTop * i) / (NOTES + 1)))
  return Array.from({ length: NOTES }, (_, i) => {
    const [fLow, fMiddle, fHigh] = aEdges.slice(i, i + 3)
    const aAll = Array.from({ length: BINS }, (_, iBin) => {
      const fHertz = (iBin * PER_SECOND) / WINDOW
      return (Math.max(0, Math.min((fHertz - fLow) / (fMiddle - fLow), (fHigh - fHertz) / (fHigh - fMiddle))) * 2) / (fHigh - fLow)
    })
    const iFrom = aAll.findIndex((fWeight) => fWeight > 0)
    return { from: iFrom, weights: Float64Array.from(aAll.slice(iFrom, aAll.findLastIndex((fWeight) => fWeight > 0) + 1)) }
  })
}
const EAR = makeEar()
const FADE = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW))

const LONGEST = PER_SECOND * 30
/** Whisper listens to thirty seconds at a time. A longer sound is cut at the quietest moment that there is near the
    end of each piece, so that no word is left in two halves. */
export function piecesOf(aSound: Float32Array): { from: number; to: number }[] {
  const aOut: { from: number; to: number }[] = []
  const STEP = PER_SECOND / 10
  let iFrom = 0
  while (aSound.length - iFrom > LONGEST) {
    let iBest = iFrom + LONGEST
    let fQuietest = Infinity
    for (let iAt = iFrom + PER_SECOND * 20; iAt + 2 * STEP <= iFrom + LONGEST; iAt += STEP) {
      let fLoud = 0
      for (let i = iAt; i < iAt + 2 * STEP; i++) fLoud += aSound[i] ** 2
      // With the same silence, the later the better
      if (fLoud <= fQuietest) {
        fQuietest = fLoud
        iBest = iAt + STEP
      }
    }
    aOut.push({ from: iFrom, to: iBest })
    iFrom = iBest
  }
  if (aSound.length > iFrom) aOut.push({ from: iFrom, to: aSound.length })
  return aOut
}

/** Thirty seconds, from an instant to another. What is missing until then is silence. */
export function picture(aSound: Float32Array, iStart: number, iEnd = iStart + LONGEST): Float32Array<ArrayBuffer> {
  const aPiece = new Float32Array(LONGEST)
  aPiece.set(aSound.subarray(iStart, Math.min(iEnd, iStart + LONGEST)))
  const aOut = new Float32Array(NOTES * COLUMNS).fill(-10)
  const iHeard = Math.min(COLUMNS, Math.ceil((Math.min(aSound.length, iEnd) - iStart + WINDOW) / HOP))
  const aFrame = new Float64Array(WINDOW)
  const aPower = new Float64Array(WINDOW / 2 + 1)
  let fLoudest = -10
  for (let x = 0; x < iHeard; x++) {
    for (let i = 0; i < WINDOW; i++) {
      // Before the beginning and after the end it is as in a mirror
      let iAt = Math.abs(x * HOP - WINDOW / 2 + i)
      if (iAt >= aPiece.length) iAt = 2 * (aPiece.length - 1) - iAt
      aFrame[i] = aPiece[iAt] * FADE[i]
    }
    const { re, im } = spectrum(aFrame)
    for (let i = 0; i < aPower.length; i++) aPower[i] = re[i] * re[i] + im[i] * im[i]
    for (let y = 0; y < NOTES; y++) {
      const { from: iFrom, weights: aWeights } = EAR[y]
      let fSum = 0
      for (let i = 0; i < aWeights.length; i++) fSum += aWeights[i] * aPower[iFrom + i]
      const fLoud = Math.log10(Math.max(1e-10, fSum))
      aOut[y * COLUMNS + x] = fLoud
      fLoudest = Math.max(fLoudest, fLoud)
    }
  }
  for (let i = 0; i < aOut.length; i++) aOut[i] = (Math.max(aOut[i], fLoudest - 8) + 4) / 4
  return aOut
}
