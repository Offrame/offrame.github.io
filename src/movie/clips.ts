/* Videos as they are read: what there is in one, its frames at the instants that are asked for, and its sound. */

import { ALL_FORMATS, AudioBufferSink, BlobSource, BufferTarget, Conversion, CustomSource, EncodedPacketSink, Input, Mp4OutputFormat, Output, QUALITY_HIGH, VideoSampleSink, type InputAudioTrack, type VideoSample } from 'mediabunny'
import { WHOLE } from '../engine/recipe'
import { Renderer } from '../engine/renderer'
import { SILENT } from '../engine/tone'

/** A file, or whatever can give any stretch of one. */
export type ClipSource = Blob | { size: number; read: (iStart: number, iEnd: number) => Promise<Uint8Array> }
export interface ClipFacts {
  w: number
  h: number
  seconds: number
  sound: boolean
}
/** From here on, the short side is more than what a cell can show. */
export const LARGE = 1200
const SHORT = 1080

const open = (oFrom: ClipSource): Input => new Input({ formats: ALL_FORMATS, source: oFrom instanceof Blob ? new BlobSource(oFrom) : new CustomSource({ getSize: () => oFrom.size, read: oFrom.read, prefetchProfile: 'fileSystem' }) })
/** Opens it, does something with it and closes it, whatever happens. */
async function withIt<T>(oFrom: ClipSource, work: (oInput: Input) => Promise<T>): Promise<T> {
  const oInput = open(oFrom)
  try {
    return await work(oInput)
  } finally {
    oInput.dispose()
  }
}
async function pictureOf(oInput: Input) {
  const oTrack = await oInput.getPrimaryVideoTrack().catch(() => {
    throw new Error('Este archivo no se puede abrir como vídeo.')
  })
  if (!oTrack) throw new Error('Este archivo no tiene imagen.')
  if (!(await oTrack.canDecode())) throw new Error(`Este navegador no sabe abrir vídeos ${(await oTrack.getCodec()) === 'hevc' ? 'HEVC. Ábrelo en el iPhone o pásalo antes a H.264' : 'de este tipo'}.`)
  return oTrack
}

export const readClip = (oFrom: ClipSource): Promise<ClipFacts> =>
  withIt(oFrom, async (oInput) => {
    const oTrack = await pictureOf(oInput)
    const [iWide, iHigh, fEnd, fStart, oSound] = [await oTrack.getDisplayWidth(), await oTrack.getDisplayHeight(), await oTrack.computeDuration(), await oTrack.getFirstTimestamp(), await oInput.getPrimaryAudioTrack()]
    const fSeconds = fEnd - Math.max(0, fStart)
    if (!(fSeconds > 0)) throw new Error('Este vídeo está vacío.')
    return { w: iWide, h: iHigh, seconds: Number(fSeconds.toFixed(3)), sound: !!oSound }
  })
/** Its first instant, painted in the same way as all the others: when it begins to move, nothing changes. */
export const posterOf = (oFrom: ClipSource): Promise<Blob> =>
  withIt(oFrom, async (oInput) => {
    const oTrack = await pictureOf(oInput)
    const oFrame = await new VideoSampleSink(oTrack).getSample(Math.max(0, await oTrack.getFirstTimestamp()))
    if (!oFrame) throw new Error('No se ha podido ver este vídeo.')
    const [iWide, iHigh] = [await oTrack.getDisplayWidth(), await oTrack.getDisplayHeight()]
    const oCanvas = new OffscreenCanvas(iWide, iHigh)
    const oRenderer = new Renderer(oCanvas)
    const oReel = oRenderer.reel(iWide, iHigh, false)
    try {
      oRenderer.film(oReel, oFrame.toCanvasImageSource() as TexImageSource, oFrame.rotation / 90, oFrame.flip)
      oRenderer.draw([{ texture: oReel.texture, look: { box: WHOLE, opacity: 1, blend: 'normal', tone: SILENT } }])
      return await oCanvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })
    } finally {
      oFrame.close()
      oRenderer.forgetReel(oReel)
      oRenderer.dispose()
    }
  })

const convert = (oFrom: ClipSource, oHow: Pick<Parameters<typeof Conversion.init>[0], 'video' | 'audio'>, onProgress?: (fDone: number) => void): Promise<ArrayBuffer> =>
  withIt(oFrom, async (oInput) => {
    const oTarget = new BufferTarget()
    const oConversion = await Conversion.init({ input: oInput, output: new Output({ format: new Mp4OutputFormat(), target: oTarget }), tags: {}, showWarnings: false, ...oHow })
    if (!oConversion.isValid) throw new Error('Este vídeo no se puede preparar en este navegador.')
    if (onProgress) oConversion.onProgress = onProgress
    await oConversion.execute()
    if (!oTarget.buffer) throw new Error('No se ha podido preparar este vídeo.')
    return oTarget.buffer
  })
/** The same one with the size of a screen. */
export async function shrinkClip(oFrom: ClipSource, onProgress: (fDone: number) => void): Promise<Blob> {
  const { w, h } = await readClip(oFrom)
  const even = (fSide: number): number => Math.round(fSide / 2) * 2
  const fScale = SHORT / Math.min(w, h)
  return new Blob([await convert(oFrom, { video: { width: even(w * fScale), height: even(h * fScale), fit: 'fill', codec: 'avc', quality: QUALITY_HIGH } }, onProgress)], { type: 'video/mp4' })
}
export async function soundFrom(oFrom: ClipSource): Promise<{ blob: Blob; seconds: number }> {
  const fSeconds = await withIt(oFrom, async (oInput) => {
    const oTrack = await oInput.getPrimaryAudioTrack().catch(() => null)
    if (!oTrack) throw new Error('Ese archivo no tiene sonido.')
    return oTrack.computeDuration()
  })
  return { blob: new Blob([await convert(oFrom, { video: { discard: true } })], { type: 'audio/mp4' }), seconds: Number(fSeconds.toFixed(3)) }
}

/** A video that is being seen: it gives its frames, and begins again when it ends. */
export class MovingClip {
  private constructor(private oInput: Input, private oSink: VideoSampleSink, readonly w: number, readonly h: number, private fStart: number, private fSeconds: number) {}
  static async open(oFrom: ClipSource, fSeconds: number): Promise<MovingClip> {
    const oInput = open(oFrom)
    try {
      const oTrack = await pictureOf(oInput)
      return new MovingClip(oInput, new VideoSampleSink(oTrack), await oTrack.getDisplayWidth(), await oTrack.getDisplayHeight(), Math.max(0, await oTrack.getFirstTimestamp()), fSeconds)
    } catch (oError) {
      oInput.dispose()
      throw oError
    }
  }
  /** One for each instant. Whoever gets a frame has to close it. */
  frames(aTimes: Iterable<number>): AsyncGenerator<VideoSample | null, void, unknown> {
    const { fStart, fSeconds } = this
    // The very end has no picture of its own
    const fLast = Math.max(0, fSeconds - 0.02)
    function* own(): Generator<number> {
      for (const fTime of aTimes) yield fStart + Math.min(fLast, fTime % fSeconds)
    }
    return this.oSink.samplesAtTimestamps(own())
  }
  close(): void {
    this.oInput.dispose()
  }
}

/** What is heard, which also begins again. */
export class Track {
  private constructor(private oInput: Input, private oTrack: InputAudioTrack, readonly seconds: number) {}
  static async open(oFrom: ClipSource, fSeconds: number): Promise<Track | null> {
    const oInput = open(oFrom)
    const oTrack = await oInput.getPrimaryAudioTrack().catch(() => null)
    if (oTrack) return new Track(oInput, oTrack, fSeconds)
    oInput.dispose()
    return null
  }
  canPlay = (): Promise<boolean> => this.oTrack.canDecode()
  /** Pieces of sound from an instant of the whole to its end, each with the instant at which it begins. */
  async *play(fFrom: number, fTotal: number): AsyncGenerator<{ buffer: AudioBuffer; at: number }> {
    const oSink = new AudioBufferSink(this.oTrack)
    for (let fBase = Math.floor(fFrom / this.seconds) * this.seconds; fBase < fTotal; fBase += this.seconds)
      for await (const { buffer: oBuffer, timestamp: fAt } of oSink.buffers(Math.max(0, fFrom - fBase), Math.min(this.seconds, fTotal - fBase))) yield { buffer: oBuffer, at: fBase + fAt }
  }
  codec = () => this.oTrack.getCodec()
  config = () => this.oTrack.getDecoderConfig()
  /** As it was recorded, without touching it, for as long as the whole lasts. */
  async *packets(fTotal: number) {
    const oSink = new EncodedPacketSink(this.oTrack)
    let fLast = -1
    for (let fBase = 0; fBase < fTotal; fBase += this.seconds)
      for await (const oPacket of oSink.packets()) {
        if (oPacket.timestamp >= this.seconds) break
        const fAt = fBase + oPacket.timestamp
        if (fAt >= fTotal) return
        // What goes before the beginning only serves to start, and two cannot be at once
        if (oPacket.timestamp < 0 || fAt <= fLast) continue
        fLast = fAt
        yield oPacket.clone({ timestamp: fAt })
      }
  }
  close(): void {
    this.oInput.dispose()
  }
}
