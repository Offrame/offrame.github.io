/* From a video to what Whisper wants to hear, and from what it says to what is read on the screen. */

import type { Said } from '../box/talk'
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
/** Long sentences are shared out in lines, each one for as long as its letters take. */
export function toLines(aSaid: Said[]): Said[] {
  return aSaid.flatMap(({ from: fFrom, to: fTo, text: sText }) => {
    const aLines: string[] = []
    // As even as possible, so that a single word is not left alone in the last one
    const iLong = Math.ceil(sText.length / Math.ceil(sText.length / LINE))
    for (const sWord of sText.split(/\s+/)) {
      const sLast = aLines.at(-1)
      if (sLast !== undefined && sLast.length < iLong && sLast.length + sWord.length < LINE) aLines[aLines.length - 1] = `${sLast} ${sWord}`
      else aLines.push(sWord)
    }
    const iAll = aLines.reduce((iSum, sLine) => iSum + sLine.length, 0)
    let iRead = 0
    return aLines.map((sLine) => {
      const fStart = fFrom + ((fTo - fFrom) * iRead) / iAll
      iRead += sLine.length
      return { from: fStart, to: fFrom + ((fTo - fFrom) * iRead) / iAll, text: sLine }
    })
  })
}
export const lineAt = (aLines: Said[], fTime: number): string => aLines.find(({ from: fFrom, to: fTo }) => fTime >= fFrom && fTime < fTo)?.text ?? ''
export const countWords = (aSaid: Said[]): number => aSaid.reduce((iSum, { text: sText }) => iSum + sText.split(/\s+/).filter(Boolean).length, 0)
