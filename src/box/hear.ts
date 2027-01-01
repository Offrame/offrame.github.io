/* Whisper, from OpenAI: what is said in a sound, and when. */

import { InferenceSession, Tensor } from '#engine'
import { COLUMNS, PER_SECOND, picture, piecesOf } from './sound'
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

const open = (oFile: Bytes): Promise<InferenceSession> => InferenceSession.create(oFile, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })

/** A piece of sound once it has been listened to, before putting it into words. It takes very little. */
interface Listened {
  data: Float32Array
  size: readonly number[]
  from: number
  long: number
}
/** The first half of the work: it listens. */
export class Ear {
  private constructor(private oModel: InferenceSession) {}
  static open = async (oFile: Bytes): Promise<Ear> => new Ear(await open(oFile))
  async listen(aSound: Float32Array, onProgress: (fDone: number) => void): Promise<Listened[]> {
    const aOut: Listened[] = []
    for (const { from: iFrom, to: iTo } of piecesOf(aSound)) {
      onProgress(iFrom / aSound.length)
      const { last_hidden_state: oSeen } = await this.oModel.run({ input_features: new Tensor('float32', picture(aSound, iFrom, iTo), [1, 80, COLUMNS]) }, ['last_hidden_state'])
      aOut.push({ data: (oSeen.data as Float32Array).slice(), size: oSeen.dims, from: iFrom / PER_SECOND, long: (iTo - iFrom) / PER_SECOND })
      oSeen.dispose()
    }
    onProgress(1)
    return aOut
  }
  close = (): Promise<void> => this.oModel.release()
}

/** The second half: it writes down what has been listened to. The two are never in memory at once. */
export class Scribe {
  private constructor(private oDecoder: InferenceSession, private oWords: Words) {}
  static open = async (oFile: Bytes, oWords: Bytes): Promise<Scribe> => new Scribe(await open(oFile), new Words(oWords))

  async writeDown(aListened: Listened[], sLanguage: string | null, onProgress: (fDone: number) => void): Promise<Heard> {
    const aSaid: Said[] = []
    let bStuck = false
    this.iTries = 0
    let sSpoken = sLanguage
    for (const [i, { data: aData, size: aSize, from: fBase, long: fLong }] of aListened.entries()) {
      const oSeen = new Tensor('float32', aData, aSize)
      sSpoken ??= await this.guess(oSeen)
      const oPiece = await this.write(oSeen, sSpoken, (fPart) => onProgress(Math.min(1, (i + Math.min(1, (fPart * 30) / fLong)) / aListened.length)))
      oSeen.dispose()
      bStuck ||= oPiece.stuck
      for (const oSaid of oPiece.said) aSaid.push({ from: fBase + Math.min(oSaid.from, fLong), to: fBase + Math.min(oSaid.to, fLong), text: oSaid.text })
    }
    onProgress(1)
    return { language: sSpoken ?? 'es', said: aSaid, stuck: bStuck, tries: this.iTries }
  }
  close = (): Promise<void> => this.oDecoder.release()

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
  private async write(oSeen: Tensor, sLanguage: string, onProgress: (fDone: number) => void): Promise<{ said: Said[]; stuck: boolean }> {
    let oBest: Written | null = null
    for (const fFreedom of TRIES) {
      this.iTries++
      const oTry = await this.attempt(oSeen, sLanguage, fFreedom, onProgress)
      if (!oBest || (oBest.stuck && !oTry.stuck) || (oBest.stuck === oTry.stuck && oTry.sure > oBest.sure)) oBest = oTry
      if (oBest.quiet > QUIET || (!oBest.stuck && oBest.sure > SURE)) break
    }
    const { words: aSaid, stuck: bStuck, sure: fSure, quiet: fQuiet } = oBest!
    // In silence it tends to make up a goodbye
    if (fQuiet > QUIET && (bStuck || fSure < SURE || aSaid.length < 12)) return { said: [], stuck: false }
    return { said: this.cut(aSaid), stuck: bStuck }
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
  private cut(aAll: number[]): Said[] {
    const aSaid: Said[] = []
    let fFrom = 0
    let aOpen: number[] = []
    for (const iSaid of aAll) {
      if (iSaid < ZERO) {
        aOpen.push(iSaid)
        continue
      }
      const fAt = (iSaid - ZERO) * 0.02
      if (aOpen.length) aSaid.push({ from: fFrom, to: fAt, text: this.oWords.write(aOpen).trim() })
      aOpen = []
      fFrom = fAt
    }
    if (aOpen.length) aSaid.push({ from: fFrom, to: 30, text: this.oWords.write(aOpen).trim() })
    return aSaid.filter(({ text: sText }) => sText)
  }
}

function share(aOdds: Float32Array, iWhich: number): number {
  let fMost = -Infinity
  for (const fOdd of aOdds) if (fOdd > fMost) fMost = fOdd
  let fSum = 0
  for (const fOdd of aOdds) fSum += Math.exp(fOdd - fMost)
  return Math.exp(aOdds[iWhich] - fMost) / fSum
}
