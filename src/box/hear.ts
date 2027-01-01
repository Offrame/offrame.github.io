/* Whisper, from OpenAI: what is said in a sound, and when. */

import { InferenceSession, Tensor } from '#engine'
import { COLUMNS, PER_SECOND, picture } from './sound'
import type { Bytes, Heard, Said } from './talk'
import { choose, END, FIRST_LANGUAGE, isStuck, languageOf, LAST_LANGUAGE, NOTHING_SAID, sayLanguage, START, Words, WRITE_DOWN, ZERO } from './words'

/** More than this is not said in thirty seconds. */
const MOST = 220
/** When it is not sure of what it says, or gets stuck, it listens again giving itself more freedom, as the original does. */
const TRIES = [0, 0.3, 0.6]
const SURE = -1
/** From here on, nobody is talking. */
const QUIET = 0.6

interface Written {
  words: number[]
  stuck: boolean
  /** How sure it is of each word, on average. From 0, which is completely, down. */
  sure: number
  /** How likely it is that nobody says anything. */
  quiet: number
}

export class Ear {
  private constructor(private oEncoder: InferenceSession, private oDecoder: InferenceSession, private oWords: Words) {}
  static async open(oEncoder: Bytes, oDecoder: Bytes, oWords: Bytes): Promise<Ear> {
    const open = (oFile: Bytes): Promise<InferenceSession> => InferenceSession.create(oFile, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
    return new Ear(await open(oEncoder), await open(oDecoder), new Words(oWords))
  }

  async hear(aSound: Float32Array, sLanguage: string | null, onProgress: (fDone: number) => void): Promise<Heard> {
    const aSaid: Said[] = []
    let bStuck = false
    let iFrom = 0
    this.iTries = 0
    let sSpoken = sLanguage
    while (iFrom < aSound.length - PER_SECOND / 10) {
      onProgress(iFrom / aSound.length)
      const oSeen = (await this.oEncoder.run({ input_features: new Tensor('float32', picture(aSound, iFrom), [1, 80, COLUMNS]) }, ['last_hidden_state'])).last_hidden_state
      sSpoken ??= await this.guess(oSeen)
      const fBase = iFrom / PER_SECOND
      const fLong = Math.min(30, aSound.length / PER_SECOND - fBase)
      const oPiece = await this.write(oSeen, sSpoken, (fPart) => onProgress(Math.min(1, (iFrom + fPart * fLong * PER_SECOND) / aSound.length)))
      oSeen.dispose()
      bStuck ||= oPiece.stuck
      for (const oSaid of oPiece.said) aSaid.push({ from: fBase + Math.min(oSaid.from, fLong), to: fBase + Math.min(oSaid.to, fLong), text: oSaid.text })
      // A sentence that was cut by the end is heard again, whole, in the next piece
      iFrom += Math.round((oPiece.heard > 1 && fLong === 30 ? oPiece.heard : 30) * PER_SECOND)
    }
    onProgress(1)
    return { language: sSpoken ?? 'es', said: aSaid, stuck: bStuck, tries: this.iTries }
  }

  private nothing(): Record<string, Tensor> {
    const mPast: Record<string, Tensor> = {}
    for (const sName of this.oDecoder.inputNames) if (sName.startsWith('past')) mPast[sName] = new Tensor('float32', new Float32Array(0), [1, this.heads, 0, 64])
    return mPast
  }
  private iTries = 0
  /** Each head looks at 64 numbers, whatever the size of the model. */
  private heads = 8
  private async step(aSaid: number[], oSeen: Tensor, mPast: Record<string, Tensor>, bFirst: boolean): Promise<{ odds: Float32Array; quiet: number; past: Record<string, Tensor> }> {
    const mOut = await this.oDecoder.run({
      input_ids: new Tensor('int64', BigInt64Array.from(aSaid, BigInt), [1, aSaid.length]),
      encoder_hidden_states: oSeen,
      use_cache_branch: new Tensor('bool', [!bFirst], [1]),
      ...mPast,
    })
    const mNext: Record<string, Tensor> = {}
    for (const sName of Object.keys(mPast)) {
      const oNew = mOut[sName.replace('past_key_values', 'present')]
      // What it takes from the sound is worked out only once
      const bKeep = !bFirst && sName.includes('.encoder.')
      mNext[sName] = bKeep ? mPast[sName] : oNew
      ;(bKeep ? oNew : mPast[sName]).dispose()
    }
    const aAll = mOut.logits.data as Float32Array
    const iWords = aAll.length / aSaid.length
    const aOdds = aAll.slice(aAll.length - iWords)
    // Whether there is nobody talking is said as an answer to the very first order
    const fQuiet = bFirst ? share(aAll.subarray(0, iWords), NOTHING_SAID) : 0
    mOut.logits.dispose()
    return { odds: aOdds, quiet: fQuiet, past: mNext }
  }
  private async guess(oSeen: Tensor): Promise<string> {
    this.heads = (oSeen.dims[2] ?? 512) / 64
    const { odds: aOdds, past: mPast } = await this.step([START], oSeen, this.nothing(), true)
    for (const oTensor of Object.values(mPast)) oTensor.dispose()
    let iBest = FIRST_LANGUAGE
    for (let i = FIRST_LANGUAGE; i <= LAST_LANGUAGE; i++) if (aOdds[i] > aOdds[iBest]) iBest = i
    return languageOf(iBest)
  }
  private async write(oSeen: Tensor, sLanguage: string, onProgress: (fDone: number) => void): Promise<{ said: Said[]; heard: number; stuck: boolean }> {
    let oBest: Written | null = null
    for (const fFreedom of TRIES) {
      this.iTries++
      const oTry = await this.attempt(oSeen, sLanguage, fFreedom, onProgress)
      if (!oBest || (oBest.stuck && !oTry.stuck) || (oBest.stuck === oTry.stuck && oTry.sure > oBest.sure)) oBest = oTry
      if (oBest.quiet > QUIET || (!oBest.stuck && oBest.sure > SURE)) break
    }
    const { words: aSaid, stuck: bStuck, sure: fSure, quiet: fQuiet } = oBest!
    // In silence it tends to make up a goodbye
    if (fQuiet > QUIET && (bStuck || fSure < SURE || aSaid.length < 12)) return { said: [], heard: 0, stuck: false }
    return { ...this.cut(aSaid), stuck: bStuck }
  }
  private async attempt(oSeen: Tensor, sLanguage: string, fFreedom: number, onProgress: (fDone: number) => void): Promise<Written> {
    this.heads = (oSeen.dims[2] ?? 512) / 64
    const aSaid: number[] = []
    let mPast = this.nothing()
    let aNext = [START, sayLanguage(sLanguage), WRITE_DOWN]
    let bStuck = false
    let fQuiet = 0
    let fSum = 0
    while (aSaid.length < MOST) {
      const oStep = await this.step(aNext, oSeen, mPast, !aSaid.length)
      mPast = oStep.past
      fQuiet ||= oStep.quiet
      const iSaid = choose(oStep.odds, aSaid, fFreedom)
      fSum += Math.log(Math.max(1e-9, share(oStep.odds, iSaid)))
      if (iSaid === END) break
      aSaid.push(iSaid)
      aNext = [iSaid]
      if (iSaid >= ZERO) onProgress((iSaid - ZERO) / 1500)
      if ((bStuck = isStuck(aSaid))) break
    }
    for (const oTensor of Object.values(mPast)) oTensor.dispose()
    return { words: aSaid, stuck: bStuck, sure: fSum / (aSaid.length + 1), quiet: fQuiet }
  }
  /** Each sentence goes between two instants. */
  private cut(aAll: number[]): { said: Said[]; heard: number } {
    const aSaid: Said[] = []
    let fFrom = 0
    let fEnd = 0
    let aOpen: number[] = []
    for (const iSaid of aAll) {
      if (iSaid < ZERO) {
        aOpen.push(iSaid)
        continue
      }
      const fAt = (iSaid - ZERO) * 0.02
      if (aOpen.length) {
        aSaid.push({ from: fFrom, to: fAt, text: this.oWords.write(aOpen).trim() })
        aOpen = []
        fEnd = fAt
      }
      fFrom = fAt
    }
    if (aOpen.length) aSaid.push({ from: fFrom, to: 30, text: this.oWords.write(aOpen).trim() })
    return { said: aSaid.filter(({ text: sText }) => sText), heard: aOpen.length ? 0 : fEnd }
  }
}

function share(aOdds: Float32Array, iWhich: number): number {
  let fMost = -Infinity
  for (const fOdd of aOdds) if (fOdd > fMost) fMost = fOdd
  let fSum = 0
  for (const fOdd of aOdds) fSum += Math.exp(fOdd - fMost)
  return Math.exp(aOdds[iWhich] - fMost) / fSum
}
