/* The same scene, one instant after another and without hurry, into an MP4 file. */

import { AudioBufferSource, CanvasSource, EncodedAudioPacketSource, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, QUALITY_HIGH, QUALITY_LOW, QUALITY_MEDIUM, QUALITY_VERY_HIGH } from 'mediabunny'
import { openClip } from '../project/clips'
import { soundOf, type Doc } from '../project/model'
import { Bundle } from './bundle'
import { Track } from './clips'
import { FilmScene } from '../film/film-scene'
import { MIX_RATE, mixDown } from '../film/mixer'
import { voicesOf } from '../film/voices'
import { framesIn, RATE, type Size } from './pace'
import { Scene } from './scene'

/** From the best to the lightest, as with photos. */
const QUALITIES = [QUALITY_VERY_HIGH, QUALITY_HIGH, QUALITY_MEDIUM, QUALITY_LOW]
export interface Movie {
  blob: Blob
  /** Why it has no sound when it should. */
  mute?: string
}

/** Some browsers take what the graphics chip has painted upside down when they make a frame of it. */
function isTurned(oCanvas: HTMLCanvasElement | OffscreenCanvas): boolean {
  const SIDE = 24
  const look = (oPicture: CanvasImageSource): Uint8ClampedArray => {
    const oPen = new OffscreenCanvas(SIDE, SIDE).getContext('2d')!
    oPen.drawImage(oPicture, 0, 0, SIDE, SIDE)
    return oPen.getImageData(0, 0, SIDE, SIDE).data
  }
  const oFrame = new VideoFrame(oCanvas, { timestamp: 0 })
  const [aReal, aFramed] = [look(oCanvas), look(oFrame)]
  oFrame.close()
  let iSame = 0
  let iOther = 0
  for (let y = 0; y < SIDE; y++)
    for (let i = 0; i < SIDE * 4; i++) {
      iSame += Math.abs(aReal[y * SIDE * 4 + i] - aFramed[y * SIDE * 4 + i])
      iOther += Math.abs(aReal[y * SIDE * 4 + i] - aFramed[(SIDE - 1 - y) * SIDE * 4 + i])
    }
  return iOther < iSame
}
/** Puts the sound in. What an iPhone records goes in as it is, without losing anything. */
async function soundFor(oOutput: Output, oTrack: Track, fTotal: number): Promise<(() => Promise<void>) | null> {
  const sCodec = await oTrack.codec()
  if (sCodec === 'aac' || sCodec === 'mp3') {
    const oSource = new EncodedAudioPacketSource(sCodec)
    oOutput.addAudioTrack(oSource)
    return async () => {
      const decoderConfig = (await oTrack.config()) ?? undefined
      for await (const oPacket of oTrack.packets(fTotal)) await oSource.add(oPacket, { decoderConfig })
      oSource.close()
    }
  }
  const sNew = (await oTrack.canPlay()) ? await getFirstEncodableAudioCodec(['aac', 'opus']) : null
  if (!sNew) return null
  const oSource = new AudioBufferSource({ codec: sNew, quality: QUALITY_HIGH })
  oOutput.addAudioTrack(oSource)
  return async () => {
    for await (const { buffer: oBuffer } of oTrack.play(0, fTotal)) await oSource.add(oBuffer)
    oSource.close()
  }
}

/** All the sounds of a film, mixed. */
async function mixFor(oOutput: Output, oDoc: Doc, fTotal: number, oStop: AbortSignal): Promise<(() => Promise<void>) | null> {
  const sCodec = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: MIX_RATE })
  if (!sCodec) return null
  const oSource = new AudioBufferSource({ codec: sCodec, quality: QUALITY_HIGH })
  oOutput.addAudioTrack(oSource)
  return async () => {
    for await (const oBuffer of mixDown(voicesOf(oDoc), fTotal, oStop)) await oSource.add(oBuffer)
    oSource.close()
  }
}

export async function makeMovie(oDoc: Doc, oSize: Size, iQuality: number, onProgress: (fDone: number) => void, oStop: AbortSignal, iRate = RATE): Promise<Movie> {
  const sCodec = await getFirstEncodableVideoCodec(['avc', 'hevc'], { width: oSize.w, height: oSize.h })
  if (!sCodec) throw new Error(`este navegador no sabe crear vídeos de ${oSize.w} × ${oSize.h}`)
  const iFrames = framesIn(oDoc, iRate)
  const oClip = oDoc.film ? undefined : soundOf(oDoc)
  const bHeard = oDoc.film ? voicesOf(oDoc).length > 0 : !!oClip
  const oScene = await (oDoc.film ? FilmScene : Scene).open(oDoc, oSize, undefined, oStop)
  const oBundle = new Bundle()
  const oOutput = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: oBundle.target })
  let oTrack: Track | null = null
  // While the screen is off, or the app is out of sight, a phone stops working
  const oAwake = await navigator.wakeLock?.request('screen').catch(() => null)
  try {
    await oScene.first()
    const oCopy = isTurned(oScene.canvas) ? new OffscreenCanvas(oSize.w, oSize.h) : null
    const oPen = oCopy?.getContext('2d')
    const oPicture = new CanvasSource(oCopy ?? oScene.canvas, { codec: sCodec, quality: QUALITIES[iQuality], keyFrameInterval: 2 })
    oOutput.addVideoTrack(oPicture, { frameRate: iRate })
    oTrack = oClip ? await Track.open(openClip(oClip), oClip.seconds) : null
    const sing = oDoc.film ? bHeard && (await mixFor(oOutput, oDoc, iFrames / iRate, oStop)) : oTrack && (await soundFor(oOutput, oTrack, iFrames / iRate))
    await oOutput.start()
    const paint = async (): Promise<void> => {
      let iFrame = 0
      const times = (): number[] => Array.from({ length: iFrames }, (_, i) => i / iRate)
      for await (const show of oScene.run(times)) {
        oStop.throwIfAborted()
        show()
        oPen?.drawImage(oScene.canvas, 0, 0)
        await oPicture.add(iFrame / iRate, 1 / iRate)
        onProgress((++iFrame / iFrames) * 0.98)
      }
      oPicture.close()
    }
    await Promise.all([paint(), sing && sing()])
    await oOutput.finalize()
    return { blob: oBundle.file('video/mp4'), ...(bHeard && !sing && { mute: 'Este navegador no puede guardar ese sonido: el vídeo sale mudo.' }) }
  } catch (oError) {
    if (oOutput.state !== 'finalized') await oOutput.cancel().catch(() => {})
    throw oError
  } finally {
    oTrack?.close()
    oScene.close()
    void oAwake?.release()
  }
}
