/* One or several videos, one after another, with something painted over them. It measures how long it takes to put them together. */

import { BufferTarget, CanvasSource, EncodedAudioPacketSource, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, QUALITY_HIGH, type VideoSample } from 'mediabunny'
import { MovingClip, readClip, Track } from '../movie/clips'
import { RATE, type Size } from '../movie/pace'

export type Pen = OffscreenCanvasRenderingContext2D
export interface Shot {
  file: Blob
  seconds: number
  paint: (oPen: Pen, oFrame: VideoSample, fTime: number, iFrame: number) => void | Promise<void>
}
export const fit = (w: number, h: number, iShort: number): Size => {
  const fScale = Math.min(1, iShort / Math.min(w, h))
  const even = (fSide: number): number => Math.round((fSide * fScale) / 2) * 2
  return { w: even(w), h: even(h) }
}
const sameSound = (oOne: AudioDecoderConfig | null, oOther: AudioDecoderConfig | null): boolean => !!oOne && !!oOther && oOne.codec === oOther.codec && oOne.sampleRate === oOther.sampleRate && oOne.numberOfChannels === oOther.numberOfChannels

export async function film(aShots: Shot[], oSize: Size, onProgress: (fDone: number) => void): Promise<{ blob: Blob; sound: boolean }> {
  const sCodec = await getFirstEncodableVideoCodec(['avc', 'hevc'], { width: oSize.w, height: oSize.h })
  if (!sCodec) throw new Error(`Este navegador no sabe crear vídeos de ${oSize.w} × ${oSize.h}.`)
  const oCanvas = new OffscreenCanvas(oSize.w, oSize.h)
  const oPen = oCanvas.getContext('2d')!
  const oOutput = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: new BufferTarget() })
  const oPicture = new CanvasSource(oCanvas, { codec: sCodec, quality: QUALITY_HIGH, keyFrameInterval: 2 })
  oOutput.addVideoTrack(oPicture, { frameRate: RATE })
  const aTracks = await Promise.all(aShots.map(({ file: oFile, seconds: fSeconds }) => Track.open(oFile, fSeconds)))
  try {
    const aConfigs = await Promise.all(aTracks.map((oTrack) => oTrack?.config() ?? null))
    // What is recorded with the same phone goes in as it is, without losing anything
    const sSound = aTracks[0] && (await aTracks[0].codec())
    const oVoice = sSound === 'aac' && aConfigs.every((oConfig) => sameSound(oConfig, aConfigs[0])) ? new EncodedAudioPacketSource(sSound) : null
    if (oVoice) oOutput.addAudioTrack(oVoice)
    await oOutput.start()
    const fAll = aShots.reduce((fSum, { seconds: fSeconds }) => fSum + fSeconds, 0)
    const paint = async (): Promise<void> => {
      let iDone = 0
      for (const { file: oFile, seconds: fSeconds, paint: put } of aShots) {
        const oClip = await MovingClip.open(oFile, (await readClip(oFile)).seconds)
        const iFrames = Math.round(fSeconds * RATE)
        try {
          let iFrame = 0
          for await (const oFrame of oClip.frames(Array.from({ length: iFrames }, (_, i) => i / RATE))) {
            if (oFrame) {
              await put(oPen, oFrame, iFrame / RATE, iFrame)
              oFrame.close()
            }
            await oPicture.add(iDone / RATE, 1 / RATE)
            iFrame++
            onProgress(Math.min(1, ++iDone / RATE / fAll))
          }
        } finally {
          oClip.close()
        }
      }
      oPicture.close()
    }
    const sing = async (): Promise<void> => {
      let fBase = 0
      for (const [i, oTrack] of aTracks.entries()) {
        for await (const oPacket of oTrack!.packets(aShots[i].seconds)) await oVoice!.add(oPacket.clone({ timestamp: oPacket.timestamp + fBase }), { decoderConfig: aConfigs[0]! })
        fBase += Math.round(aShots[i].seconds * RATE) / RATE
      }
      oVoice!.close()
    }
    await Promise.all([paint(), oVoice && sing()])
    await oOutput.finalize()
    if (!oOutput.target.buffer) throw new Error('El vídeo ha salido vacío.')
    return { blob: new Blob([oOutput.target.buffer], { type: 'video/mp4' }), sound: !!oVoice }
  } catch (oError) {
    if (oOutput.state !== 'finalized') await oOutput.cancel().catch(() => {})
    throw oError
  } finally {
    for (const oTrack of aTracks) oTrack?.close()
  }
}
