/* A stretch of a video from its end to its beginning. A video can only be read forwards: it is read in short stretches, from the
   last to the first, and each one is turned round. */

import { AudioBufferSource, CanvasSource, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, QUALITY_HIGH, QUALITY_VERY_HIGH } from 'mediabunny'
import { MOST_BACK } from '../film/strip'
import { Bundle } from './bundle'
import { MovingClip, readClip, Track, type ClipSource } from './clips'

/** What the pictures that are waiting for their turn can take up, in bytes. */
const ROOM = 190e6
/** Of the sound, in seconds. */
const BREATH = 2

export async function backwards(oFrom: ClipSource, fFrom: number, fTo: number, onProgress: (fDone: number) => void): Promise<Blob> {
  const { w: iWide, h: iHigh, rate: iReal, seconds: fSeconds, sound: bSound } = await readClip(oFrom)
  const [w, h] = [Math.round(iWide / 2) * 2, Math.round(iHigh / 2) * 2]
  const iRate = Math.max(1, Math.min(MOST_BACK, iReal || 30))
  const iFrames = Math.max(1, Math.round((fTo - fFrom) * iRate))
  const iEach = Math.max(4, Math.floor(ROOM / (w * h * 4)))
  const sCodec = await getFirstEncodableVideoCodec(['avc', 'hevc'], { width: w, height: h })
  if (!sCodec) throw new Error('Este navegador no puede preparar este vídeo al revés.')
  const oBundle = new Bundle()
  const oOutput = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: oBundle.target })
  const oSheet = new OffscreenCanvas(w, h)
  const oPen = oSheet.getContext('2d', { alpha: false })!
  const oPicture = new CanvasSource(oSheet, { codec: sCodec, quality: QUALITY_VERY_HIGH, keyFrameInterval: 1 })
  oOutput.addVideoTrack(oPicture, { frameRate: iRate })
  const sSound = bSound ? await getFirstEncodableAudioCodec(['aac', 'opus']) : null
  const oSound = sSound ? new AudioBufferSource({ codec: sSound, quality: QUALITY_HIGH }) : null
  if (oSound) oOutput.addAudioTrack(oSound)
  await oOutput.start()
  const aSheets = Array.from({ length: Math.min(iEach, iFrames) }, () => new OffscreenCanvas(w, h))
  const oClip = await MovingClip.open(oFrom, fSeconds)
  try {
    let iDone = 0
    for (let iEnd = iFrames; iEnd > 0; iEnd -= iEach) {
      const iStart = Math.max(0, iEnd - iEach)
      let iSheet = 0
      for await (const oFrame of oClip.frames(Array.from({ length: iEnd - iStart }, (_, i) => Math.min(fSeconds - 0.001, fFrom + (iStart + i + 0.5) / iRate)))) {
        oFrame?.draw(aSheets[iSheet].getContext('2d', { alpha: false })!, 0, 0, w, h)
        oFrame?.close()
        iSheet++
      }
      while (iSheet--) {
        oPen.drawImage(aSheets[iSheet], 0, 0)
        await oPicture.add(iDone / iRate, 1 / iRate)
        onProgress((++iDone / iFrames) * 0.95)
      }
    }
    oPicture.close()
    if (oSound) await turnSound(oFrom, fSeconds, fFrom, fTo, oSound)
    await oOutput.finalize()
  } catch (oError) {
    if (oOutput.state !== 'finalized') await oOutput.cancel().catch(() => {})
    throw oError
  } finally {
    oClip.close()
    for (const oOne of [...aSheets, oSheet]) oOne.width = oOne.height = 1
  }
  return oBundle.file('video/mp4')
}
async function turnSound(oFrom: ClipSource, fSeconds: number, fFrom: number, fTo: number, oSound: AudioBufferSource): Promise<void> {
  const oTrack = await Track.open(oFrom, fSeconds)
  try {
    if (oTrack && (await oTrack.canPlay()))
      for (let fEnd = fTo; fEnd > fFrom + 1e-4; fEnd -= BREATH) {
        const fStart = Math.max(fFrom, fEnd - BREATH)
        let oWhole: AudioBuffer | undefined
        for await (const { buffer: oBuffer, at: fAt } of oTrack.stretch(fStart, fEnd)) {
          oWhole ??= new AudioBuffer({ length: Math.max(1, Math.round((fEnd - fStart) * oBuffer.sampleRate)), numberOfChannels: oBuffer.numberOfChannels, sampleRate: oBuffer.sampleRate })
          const iAt = Math.round((fAt - fStart) * oBuffer.sampleRate)
          for (let i = 0; i < oWhole.numberOfChannels; i++) {
            const aOwn = oBuffer.getChannelData(i).subarray(Math.max(0, -iAt))
            oWhole.copyToChannel(aOwn.subarray(0, Math.max(0, oWhole.length - Math.max(0, iAt))) as Float32Array<ArrayBuffer>, i, Math.max(0, iAt))
          }
        }
        if (!oWhole) continue
        for (let i = 0; i < oWhole.numberOfChannels; i++) oWhole.getChannelData(i).reverse()
        await oSound.add(oWhole)
      }
  } finally {
    oTrack?.close()
    oSound.close()
  }
}
