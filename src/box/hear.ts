/* Whisper, from OpenAI: what is said in a sound, and when. */

import { InferenceSession, Tensor } from '#engine'
import { COLUMNS, PER_SECOND, picture, piecesOf } from './sound'
import type { Bytes, Heard, Said, Word } from './talk'
import { follow, LOOKS, loudness, tighten, voiceFrom } from './when'
import { choose, END, FIRST_LANGUAGE, languageOf, LAST_LANGUAGE, NOTHING_SAID, repeatsFrom, sayLanguage, START, stuckFrom, Words, WRITE_DOWN, ZERO } from './words'

/** More than this is not said in thirty seconds. */
const MOST = 220
/** When it is not sure of what it says, or gets stuck, it listens again giving itself more freedom, as the original does. */
const TRIES = [0, 0.3, 0.6]
const SURE = -1
/** From here on, nobody is talking. */
const QUIET = 0.6

interface Written {
  words: number[]
  /** What it was looking at when it wrote each one, and when it finished. */
  looks: Float32Array[]
  stuck: boolean
  /** How sure it is of each word, on average. From 0, which is completely, down. */
  sure: number
  /** How likely it is that nobody says anything. */
  quiet: number
}

const open = (oFile: Bytes): Promise<InferenceSession> => InferenceSession.create(oFile, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })

/** The heads that look at the word that is being said, as OpenAI published them: for each layer, which ones. */
const LOOKING: Record<string, [number, number[]][]> = {
  base: [[3, [1]], [4, [2, 3, 7]], [5, [1, 2, 4, 6]]],
  small: [[5, [3, 9]], [8, [0, 4, 7, 8]], [9, [0, 7, 9]], [10, [5]]],
}

/** A piece of sound once it has been listened to, before putting it into words. It takes very little. */
interface Listened {
  data: Float32Array
  size: readonly number[]
  from: number
  long: number
  loud: Float32Array
}
/** A whole sound, and the pieces in which it has been listened to. It is kept to tell the voices apart. */
export interface Recording {
  sound: Float32Array
  pieces: Listened[]
}
/** The first half of the work: it listens. */
export class Ear {
  private constructor(private oModel: InferenceSession) {}
  static open = async (oFile: Bytes): Promise<Ear> => new Ear(await open(oFile))
  async listen(aSound: Float32Array, onProgress: (fDone: number) => void): Promise<Recording> {
    const aOut: Listened[] = []
    for (const { from: iFrom, to: iTo } of piecesOf(aSound)) {
      onProgress(iFrom / aSound.length)
      const { last_hidden_state: oSeen } = await this.oModel.run({ input_features: new Tensor('float32', picture(aSound, iFrom, iTo), [1, 80, COLUMNS]) }, ['last_hidden_state'])
      aOut.push({ data: (oSeen.data as Float32Array).slice(), size: oSeen.dims, from: iFrom / PER_SECOND, long: (iTo - iFrom) / PER_SECOND, loud: loudness(aSound, iFrom, iTo) })
      oSeen.dispose()
    }
    onProgress(1)
    return { sound: aSound, pieces: aOut }
  }
  close = (): Promise<void> => this.oModel.release()
}

/** The second half: it writes down what has been listened to. The two are never in memory at once. */
export class Scribe {
  private constructor(private oDecoder: InferenceSession, private oWords: Words) {}
  static open = async (oFile: Bytes, oWords: Bytes): Promise<Scribe> => new Scribe(await open(oFile), new Words(oWords))

  async writeDown({ pieces: aListened }: Recording, sLanguage: string | null, onProgress: (fDone: number) => void): Promise<Heard> {
    const aSaid: Said[] = []
    let bStuck = false
    this.iTries = 0
    let sSpoken = sLanguage
    for (const [i, { data: aData, size: aSize, from: fBase, long: fLong, loud: aLoud }] of aListened.entries()) {
      this.iFrames = aLoud.length
      const oSeen = new Tensor('float32', aData, aSize)
      sSpoken ??= await this.guess(oSeen)
      const oPiece = await this.write(oSeen, sSpoken, (fPart) => onProgress(Math.min(1, (i + Math.min(1, (fPart * 30) / fLong)) / aListened.length)))
      oSeen.dispose()
      bStuck ||= oPiece.stuck
      const fVoice = voiceFrom(aLoud)
      for (const { text: sText, words: aWords } of oPiece.said) {
        const aTight = aWords.map(({ from: fFrom, to: fTo, text }, i): Word => {
          const [fBegins, fEnds] = tighten(fFrom, Math.min(fTo, fLong), aLoud, fVoice, text.length, !i)
          return { from: fBase + fBegins, to: fBase + fEnds, text }
        })
        aSaid.push({ from: aTight[0].from, to: aTight.at(-1)!.to, text: sText, words: aTight })
      }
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
  private iFrames = 0
  /** In which layers this model says what it looks at, and with which heads. */
  private get looking(): [number, number[]][] {
    return LOOKING[this.oDecoder.outputNames.includes('looked.10') ? 'small' : 'base']
  }
  private get eyes(): number {
    return this.looking.reduce((iSum, [, aHeads]) => iSum + aHeads.length, 0)
  }
  /** Each head looks at 64 numbers, whatever the size of the model. */
  private heads = 8
  private async step(aSaid: number[], oSeen: Tensor, mPast: Record<string, Tensor>, bFirst: boolean): Promise<{ odds: Float32Array; quiet: number; look: Float32Array; past: Record<string, Tensor> }> {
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
    const aLook = new Float32Array(this.eyes * this.iFrames)
    let iEye = 0
    for (const [iLayer, aHeads] of this.looking) {
      const oLooked = mOut[`looked.${iLayer}`]
      const iAll = oLooked.dims[2]
      for (const iHead of aHeads) {
        const iFrom = (iHead * aSaid.length + aSaid.length - 1) * iAll
        aLook.set((oLooked.data as Float32Array).subarray(iFrom, iFrom + Math.min(iAll, this.iFrames)), iEye++ * this.iFrames)
      }
      oLooked.dispose()
    }
    return { odds: aOdds, quiet: fQuiet, look: aLook, past: mNext }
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
    const { words: aSaid, looks: aLooks, stuck: bStuck, sure: fSure, quiet: fQuiet } = oBest!
    // In silence it tends to make up a goodbye
    if (fQuiet > QUIET && (bStuck || fSure < SURE || aSaid.length < 12)) return { said: [], stuck: false }
    return { said: this.cut(aSaid, aLooks), stuck: bStuck }
  }
  private async attempt(oSeen: Tensor, sLanguage: string, fFreedom: number, onProgress: (fDone: number) => void): Promise<Written> {
    this.heads = (oSeen.dims[2] ?? 512) / 64
    const aSaid: number[] = []
    const aLooks: Float32Array[] = []
    let mPast = this.nothing()
    let aNext = [START, sayLanguage(sLanguage), WRITE_DOWN]
    let iTooMuch: number | null = null
    let fQuiet = 0
    let fSum = 0
    while (aSaid.length < MOST) {
      const oStep = await this.step(aNext, oSeen, mPast, !aSaid.length)
      mPast = oStep.past
      fQuiet ||= oStep.quiet
      const iSaid = choose(oStep.odds, aSaid, fFreedom)
      fSum += Math.log(Math.max(1e-9, share(oStep.odds, iSaid)))
      aLooks.push(oStep.look)
      if (iSaid === END) break
      aSaid.push(iSaid)
      aNext = [iSaid]
      if (iSaid >= ZERO) onProgress((iSaid - ZERO) / 1500)
      if ((iTooMuch = stuckFrom(aSaid)) !== null) break
    }
    for (const oTensor of Object.values(mPast)) oTensor.dispose()
    const fSure = fSum / (aSaid.length + 1)
    // What it had already said stays, and what it goes on repeating goes
    iTooMuch ??= repeatsFrom(aSaid)
    if (iTooMuch !== null) {
      aSaid.length = iTooMuch
      aLooks.length = iTooMuch + 1
    }
    return { words: aSaid, looks: aLooks, stuck: iTooMuch !== null, sure: fSure, quiet: fQuiet }
  }
  /** Each sentence goes between two instants, and each word when it was being looked at. */
  private cut(aAll: number[], aLooks: Float32Array[]): Said[] {
    // The instants that it says are not words that are heard. The last look is the one that closes the last word
    const aHeard = aAll.flatMap((iSaid, i) => (iSaid < ZERO ? [i] : []))
    if (!aHeard.length) return []
    const aBegins = follow([...aHeard, Math.min(aLooks.length - 1, aHeard.at(-1)! + 1)].map((i) => aLooks[i]), this.eyes, this.iFrames)
    const aSaid: Said[] = []
    let aWords: { from: number; to: number; parts: number[] }[] = []
    const close = (): void => {
      const aMade = aWords.map(({ from, to, parts: aParts }): Word => ({ from, to, text: this.oWords.write(aParts).trim() })).filter(({ text: sText }) => sText)
      if (aMade.length) aSaid.push({ from: aMade[0].from, to: aMade.at(-1)!.to, text: aMade.map(({ text: sText }) => sText).join(' '), words: aMade })
      aWords = []
    }
    for (const [i, iWhere] of aHeard.entries()) {
      if (i && iWhere > aHeard[i - 1] + 1) close()
      const [fFrom, fTo] = [aBegins[i] / LOOKS, aBegins[i + 1] / LOOKS]
      // A word can be in several parts, and the first one is the only one that has the space
      if (!aWords.length || this.oWords.begins(aAll[iWhere])) aWords.push({ from: fFrom, to: fTo, parts: [aAll[iWhere]] })
      else {
        aWords.at(-1)!.parts.push(aAll[iWhere])
        // A full stop has no sound: what comes after it is silence
        if (!this.oWords.isMute(aAll[iWhere])) aWords.at(-1)!.to = fTo
      }
    }
    close()
    return aSaid
  }
}

function share(aOdds: Float32Array, iWhich: number): number {
  let fMost = -Infinity
  for (const fOdd of aOdds) if (fOdd > fMost) fMost = fOdd
  let fSum = 0
  for (const fOdd of aOdds) fSum += Math.exp(fOdd - fMost)
  return Math.exp(aOdds[iWhich] - fMost) / fSum
}
