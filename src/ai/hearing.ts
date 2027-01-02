/* From a video to what Whisper wants to hear, and from what it says to what is read on the screen. */

import type { Said, Word } from '../box/talk'
import { Track } from '../movie/clips'

const PER_SECOND = 16000

/** All that is heard, in one channel and at the speed of Whisper. */
export async function soundOf(oFile: Blob, fSeconds: number): Promise<Float32Array<ArrayBuffer>> {
  const oTrack = await Track.open(oFile, fSeconds)
  if (!oTrack) throw new Error('Este vídeo no tiene sonido.')
  try {
    let oWhole: AudioBuffer | null = null
    for await (const { buffer: oPiece, at: fAt } of oTrack.play(0, fSeconds)) {
      oWhole ??= new AudioBuffer({ length: Math.ceil(fSeconds * oPiece.sampleRate), numberOfChannels: 1, sampleRate: oPiece.sampleRate })
      const aOut = oWhole.getChannelData(0)
      const iAt = Math.round(fAt * oPiece.sampleRate)
      for (let iChannel = 0; iChannel < oPiece.numberOfChannels; iChannel++) {
        const aIn = oPiece.getChannelData(iChannel)
        for (let i = Math.max(0, -iAt); i < aIn.length && iAt + i < aOut.length; i++) aOut[iAt + i] += aIn[i] / oPiece.numberOfChannels
      }
    }
    if (!oWhole) throw new Error('No se ha podido leer el sonido de este vídeo.')
    const oSlow = new OfflineAudioContext(1, Math.ceil(oWhole.duration * PER_SECOND), PER_SECOND)
    const oSource = oSlow.createBufferSource()
    oSource.buffer = oWhole
    oSource.connect(oSlow.destination)
    oSource.start()
    return (await oSlow.startRendering()).getChannelData(0) as Float32Array<ArrayBuffer>
  } finally {
    oTrack.close()
  }
}

/** What fits in a line that is read at a glance. */
const LINE = 34
/** When nobody talks for this long, what was written goes away. */
const PAUSE = 0.6
export interface Line {
  from: number
  to: number
  text: string
  who?: number
  words: Word[]
}
const lengthOf = (aWords: Word[]): number => aWords.reduce((iSum, { text: sText }) => iSum + sText.length + 1, -1)
/** What is read at once: it changes with a pause, when someone else talks, or when it no longer fits. */
export function toLines(aSaid: Said[]): Line[] {
  const aRuns: Word[][] = []
  for (const { words: aWords } of aSaid)
    for (const [i, oWord] of aWords.entries()) {
      const oLast = aWords[i - 1]
      if (!oLast || oWord.from - oLast.to > PAUSE || oWord.who !== oLast.who) aRuns.push([oWord])
      else aRuns.at(-1)!.push(oWord)
    }
  const aLines = aRuns.flatMap((aRun) => {
    // As even as possible, so that a single word is not left alone in the last one
    const iAll = lengthOf(aRun)
    const iLong = Math.ceil(iAll / Math.ceil(iAll / LINE))
    const aShared: Word[][] = [[]]
    for (const oWord of aRun) {
      const aLast = aShared.at(-1)!
      if (aLast.length && (lengthOf(aLast) >= iLong || lengthOf([...aLast, oWord]) > LINE)) aShared.push([oWord])
      else aLast.push(oWord)
    }
    return aShared
  })
  return aLines.map((aWords, i): Line => {
    const fEnd = aWords.at(-1)!.to
    const fNext = aLines[i + 1]?.[0].from ?? Infinity
    // It stays for a moment, and if the next one comes soon there is no blink between them
    return { from: aWords[0].from, to: fNext - fEnd < PAUSE ? fNext : fEnd + 0.25, text: aWords.map(({ text: sText }) => sText).join(' '), words: aWords, ...(aWords[0].who !== undefined && { who: aWords[0].who }) }
  })
}
export const lineAt = (aLines: Line[], fTime: number): Line | undefined => aLines.find(({ from: fFrom, to: fTo }) => fTime >= fFrom && fTime < fTo)
export const countWords = (aSaid: Said[]): number => aSaid.reduce((iSum, { words: aWords }) => iSum + aWords.length, 0)
