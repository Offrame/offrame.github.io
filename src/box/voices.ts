/* WeSpeaker: it turns each piece of voice into a list of numbers that is alike when the person is the same one. */

import { InferenceSession, Tensor } from '#engine'
import { group, turnsOf, whole, type Voice } from './people'
import { PER_SECOND, spectrum } from './sound'
import type { Bytes, Told, Word } from './talk'

/* The sound as the model learnt to see it, which is not the same way as Whisper: 80 notes, a hundred times a second. */
const WINDOW = 400
const HOP = 160
const POINTS = 512
const NOTES = 80
const toNote = (fHertz: number): number => 1127 * Math.log(1 + fHertz / 700)
const EAR = ((): Float64Array[] => {
  const [fLow, fHigh] = [toNote(20), toNote(PER_SECOND / 2)]
  const fStep = (fHigh - fLow) / (NOTES + 1)
  return Array.from({ length: NOTES }, (_, i) =>
    Float64Array.from({ length: POINTS / 2 }, (_, iBin) => {
      const fNote = toNote((iBin * PER_SECOND) / POINTS)
      return Math.max(0, Math.min(fNote - (fLow + i * fStep), fLow + (i + 2) * fStep - fNote) / fStep)
    }),
  )
})()
const FADE = Float64Array.from({ length: WINDOW }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (WINDOW - 1)))
export function voicePicture(aSound: Float32Array): { data: Float32Array<ArrayBuffer>; long: number } {
  const iLong = 1 + Math.floor((aSound.length - WINDOW) / HOP)
  const aOut = new Float32Array(iLong * NOTES)
  const aMean = new Float64Array(NOTES)
  const aFrame = new Float64Array(POINTS)
  for (let y = 0; y < iLong; y++) {
    let fMean = 0
    for (let i = 0; i < WINDOW; i++) fMean += aSound[y * HOP + i] / WINDOW
    for (let i = WINDOW - 1; i >= 0; i--) {
      const fHere = aSound[y * HOP + i] - fMean
      const fBefore = aSound[y * HOP + Math.max(0, i - 1)] - fMean
      aFrame[i] = (fHere - 0.97 * fBefore) * 32768 * FADE[i]
    }
    const { re, im } = spectrum(aFrame)
    for (let n = 0; n < NOTES; n++) {
      let fSum = 0
      for (let i = 0; i < POINTS / 2; i++) if (EAR[n][i]) fSum += EAR[n][i] * (re[i] ** 2 + im[i] ** 2)
      const fLoud = Math.log(Math.max(1.19e-7, fSum))
      aOut[y * NOTES + n] = fLoud
      aMean[n] += fLoud / iLong
    }
  }
  for (let i = 0; i < aOut.length; i++) aOut[i] -= aMean[i % NOTES]
  return { data: aOut, long: iLong }
}

/** The shortest sound in which a voice can be known, in seconds. */
const SHORTEST = 1.2

export class Teller {
  private constructor(private oModel: InferenceSession) {}
  static open = async (oFile: Bytes): Promise<Teller> => new Teller(await InferenceSession.create(oFile, { executionProviders: ['wasm'] }))

  async tell(aSound: Float32Array, aWords: Word[], onProgress: (fDone: number) => void): Promise<Told> {
    if (!aWords.length) return { found: 0, by: [] }
    const aPieces = turnsOf(aWords)
    const aVoices: Voice[] = []
    const fAll = aSound.length / PER_SECOND
    for (const [i, { from: fFrom, to: fTo }] of aPieces.entries()) {
      const fMore = Math.max(0, SHORTEST - (fTo - fFrom)) / 2
      const fBegins = Math.max(0, Math.min(fAll - SHORTEST, fFrom - fMore))
      const { data: aData, long: iLong } = voicePicture(aSound.subarray(Math.round(fBegins * PER_SECOND), Math.round(Math.max(fBegins + SHORTEST, fTo + fMore) * PER_SECOND)))
      const mOut = await this.oModel.run({ fbank_features: new Tensor('float32', aData, [1, iLong, NOTES]) })
      const oVoice = Object.values(mOut)[0]
      aVoices.push(whole([(oVoice.data as Float32Array).slice()], [1]))
      oVoice.dispose()
      onProgress((i + 1) / aPieces.length)
    }
    const { found: iFound, by: aBy } = group(aVoices, aPieces.map(({ from: fFrom, to: fTo }) => fTo - fFrom))
    // What goes for a piece goes for all of its words
    return { found: iFound, by: aBy.map((aWho) => aPieces.flatMap(({ first: iFirst, last: iLast }, i) => new Array<number>(iLast - iFirst + 1).fill(aWho[i]))) }
  }
}
