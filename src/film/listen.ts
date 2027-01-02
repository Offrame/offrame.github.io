/* What is said in a film, from first to last: the sound of its videos goes into the closed room, and words come out. */

import { toLines } from '../ai/hearing'
import type { ModelId } from '../ai/models'
import { Room } from '../ai/room'
import { bring, take } from '../ai/shelf'
import type { Said, Told } from '../box/talk'
import type { Doc } from '../project/model'
import type { Heard } from './cues'
import { MIX_RATE, mixDown } from './mixer'
import { filmSeconds } from './strip'
import { voicesOf } from './voices'

export type Ear = 'hearFast' | 'hearFine'
export const modelsFor = (sEar: Ear, bVoices: boolean): ModelId[] => ['processor', sEar, ...(bVoices ? (['voices'] as const) : [])]
export interface Listened {
  said: Said[]
  told: Told | null
}

/** Three times as many points as Whisper wants. */
const EACH = 3
/** What is too high for it would come back as something that nobody has said: it is taken away before. */
const SIEVE = (() => {
  const REACH = 24
  const aTaps = Array.from({ length: REACH * 2 + 1 }, (_, i) => {
    const x = i - REACH
    const fHigh = 0.94 / EACH
    return (x ? Math.sin(Math.PI * fHigh * x) / (Math.PI * x) : fHigh) * (0.5 + 0.5 * Math.cos((Math.PI * x) / (REACH + 1)))
  })
  const fAll = aTaps.reduce((fSum, fTap) => fSum + fTap, 0)
  return aTaps.map((fTap) => fTap / fAll)
})()
/** One channel, at the speed of Whisper. What has been silenced is not heard either; how loud all of it is does not matter. */
export async function soundFor(oDoc: Doc, oStop: AbortSignal): Promise<Float32Array<ArrayBuffer>> {
  const fSeconds = filmSeconds(oDoc)
  const aVoices = voicesOf({ ...oDoc, film: { ...oDoc.film!, volume: 100, tunes: [] } }).map((oVoice) => ({ ...oVoice, gain: 1, fadeIn: Math.min(oVoice.fadeIn, 0.05), fadeOut: Math.min(oVoice.fadeOut, 0.05) }))
  if (!aVoices.length) throw new Error('Ninguno de estos vídeos tiene sonido.')
  const aOut = new Float32Array(Math.ceil((fSeconds * MIX_RATE) / EACH))
  const iReach = (SIEVE.length - 1) / 2
  let aRest = new Float32Array(iReach)
  let iOut = 0
  for await (const oBuffer of mixDown(aVoices, fSeconds, oStop)) {
    const aOne = new Float32Array(aRest.length + oBuffer.length)
    aOne.set(aRest)
    const [aLeft, aRight] = [oBuffer.getChannelData(0), oBuffer.getChannelData(1)]
    for (let i = 0; i < oBuffer.length; i++) aOne[aRest.length + i] = (aLeft[i] + aRight[i]) / 2
    let iAt = iReach
    for (; iAt + iReach < aOne.length && iOut < aOut.length; iAt += EACH) {
      let fSum = 0
      for (let i = 0; i < SIEVE.length; i++) fSum += aOne[iAt - iReach + i] * SIEVE[i]
      aOut[iOut++] = fSum
    }
    aRest = aOne.slice(iAt - iReach)
  }
  return aOut
}

/** Brings what is missing, listens, writes it down and, if it is asked for, tells the voices apart. */
export async function listen(oDoc: Doc, sEar: Ear, bVoices: boolean, tell: (sWhat: string, fDone?: number) => void, oStop: AbortSignal): Promise<Listened> {
  tell('Descargando', 0)
  await navigator.storage?.persist?.()
  await bring(modelsFor(sEar, bVoices), (fDone) => {
    oStop.throwIfAborted()
    tell('Descargando', fDone)
  })
  tell('Escuchando', 0)
  const aSound = await soundFor(oDoc, oStop)
  const oRoom = await Room.open('processor')
  const leave = (): void => oRoom.close()
  oStop.addEventListener('abort', leave)
  try {
    oStop.throwIfAborted()
    const [encoder] = await take(sEar, 0, 1)
    await oRoom.ask('learnToListen', { encoder }, [encoder.buffer])
    const iWhich = await oRoom.ask('listen', { sound: aSound }, [aSound.buffer], (fDone) => tell('Escuchando', fDone))
    const [decoder, words] = await take(sEar, 1)
    await oRoom.ask('learnToWrite', { decoder, words }, [decoder.buffer, words.buffer])
    tell('Escribiendo', 0)
    const { said: aSaid } = await oRoom.ask('write', { which: iWhich, language: null }, [], (fDone) => tell('Escribiendo', fDone))
    const aWords = aSaid.flatMap(({ words: aOwn }) => aOwn)
    if (!bVoices || !aWords.length) return { said: aSaid, told: null }
    tell('Distinguiendo las voces', 0)
    const [voices] = await take('voices')
    await oRoom.ask('learnToTell', { voices }, [voices.buffer])
    return { said: aSaid, told: await oRoom.ask('tell', { which: iWhich, words: aWords }, [], (fDone) => tell('Distinguiendo las voces', fDone)) }
  } finally {
    oStop.removeEventListener('abort', leave)
    leave()
  }
}
/** What is read, with that many people talking. */
export function heardBy({ said: aSaid, told: oTold }: Listened, iPeople: number): Heard[] {
  const aWho = iPeople > 1 ? oTold?.by[iPeople - 1] : undefined
  let iWord = 0
  const aOwn = aSaid.map((oOne) => ({ ...oOne, words: oOne.words.map((oWord) => ({ ...oWord, who: aWho?.[iWord++] })) }))
  return toLines(aOwn).map(({ from: fFrom, to: fTo, text: sText, who: iWho, words: aWords }) => ({ from: fFrom, to: fTo, text: sText, ...(iWho !== undefined && { who: iWho }), beats: aWords.map(({ from, to }): [number, number] => [from, to]) }))
}
