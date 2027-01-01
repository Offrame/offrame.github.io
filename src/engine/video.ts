/* Video in and out. Each frame goes through the same shader as a photo. */

import { ALL_FORMATS, BlobSource, BufferTarget, CanvasSink, CanvasSource, Conversion, getFirstEncodableVideoCodec, Input, Mp4OutputFormat, Output, QUALITY_HIGH } from 'mediabunny'
import { WHOLE, type Box, type Recipe } from './recipe'
import type { Renderer } from './renderer'
import { toneOf } from './tone'

export interface ClipFacts {
  w: number
  h: number
  seconds: number
  fps: number
  codec: string
  hdr: boolean
  sound: boolean
}
const open = (oFile: Blob): Input => new Input({ source: new BlobSource(oFile), formats: ALL_FORMATS })
const pictureOf = async (oInput: Input) => {
  const oTrack = await oInput.getPrimaryVideoTrack()
  if (!oTrack) throw new Error('Ese archivo no tiene vídeo.')
  if (!(await oTrack.canDecode())) throw new Error(`Este navegador no sabe leer ese vídeo (${await oTrack.getCodecParameterString()}).`)
  return oTrack
}

export async function readClip(oFile: Blob): Promise<ClipFacts> {
  const oInput = open(oFile)
  try {
    const oTrack = await pictureOf(oInput)
    const [iWide, iHigh, fSeconds, oStats, sCodec, bHdr, oSound] = await Promise.all([
      oTrack.getDisplayWidth(), oTrack.getDisplayHeight(), oInput.computeDuration(), oTrack.computePacketStats(120),
      oTrack.getCodecParameterString(), oTrack.hasHighDynamicRange(), oInput.getPrimaryAudioTrack(),
    ])
    return { w: iWide, h: iHigh, seconds: fSeconds, fps: Math.round(oStats.averagePacketRate), codec: sCodec ?? '', hdr: bHdr, sound: !!oSound }
  } finally {
    oInput.dispose()
  }
}

/** The size that fits in `iShort` on its short side, in even numbers: encoders reject odd ones. */
export const fitShort = (iWide: number, iHigh: number, iShort: number): { w: number; h: number } => {
  const fScale = Math.min(1, iShort / Math.min(iWide, iHigh))
  const even = (fSide: number): number => Math.max(2, Math.round((fSide * fScale) / 2) * 2)
  return { w: even(iWide), h: even(iHigh) }
}
const codecFor = async (iWide: number, iHigh: number) => {
  const sCodec = await getFirstEncodableVideoCodec(['avc', 'hevc'], { width: iWide, height: iHigh })
  if (!sCodec) throw new Error(`Este navegador no sabe crear vídeos de ${iWide} × ${iHigh}.`)
  return sCodec
}

export async function exportClip(oFile: Blob, oRenderer: Renderer, oRecipe: Recipe, oSize: { w: number; h: number }, fSeconds: number, onProgress: (fDone: number) => void = () => {}): Promise<Blob> {
  const oInput = open(oFile)
  const oOutput = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  oRenderer.resize(oSize.w, oSize.h)
  const oTone = toneOf(oRecipe)
  let oTexture: WebGLTexture | undefined
  try {
    const sCodec = await codecFor(oSize.w, oSize.h)
    const oConversion = await Conversion.init({
      input: oInput,
      output: oOutput,
      trim: { start: 0, end: fSeconds },
      showWarnings: false,
      // Nothing about where or with what it was recorded goes into the new file
      tags: {},
      video: {
        codec: sCodec,
        quality: QUALITY_HIGH,
        forceTranscode: true,
        allowTransformationMetadata: false,
        processedWidth: oSize.w,
        processedHeight: oSize.h,
        process: (oSample) => {
          oTexture = oRenderer.upload(oSample.toCanvasImageSource(), oTexture)
          oRenderer.draw([{ texture: oTexture, look: { box: WHOLE, opacity: 1, blend: 'normal', tone: oTone } }])
          return oRenderer.canvas
        },
      },
    })
    if (!oConversion.isValid) throw new Error('Este vídeo no se puede convertir en este navegador.')
    oConversion.onProgress = (fDone) => onProgress(fDone)
    await oConversion.execute()
  } finally {
    if (oTexture) oRenderer.forget(oTexture)
    oRenderer.resize(1, 1)
    oInput.dispose()
  }
  if (!oOutput.target.buffer) throw new Error('El vídeo ha salido vacío.')
  return new Blob([oOutput.target.buffer], { type: 'video/mp4' })
}

/** Several clips at once in the cells of a page. Returns one frame of all of them at a time. */
async function* framesOf(aFiles: Blob[], aCells: Box[], oPage: { w: number; h: number }, aTimes: number[]) {
  const aInputs = aFiles.map(open)
  try {
    const aStreams = await Promise.all(aInputs.map(async (oInput, iCell) => {
      const oTrack = await pictureOf(oInput)
      const fLength = await oInput.computeDuration()
      const oSink = new CanvasSink(oTrack, { width: Math.round(aCells[iCell].w * oPage.w), height: Math.round(aCells[iCell].h * oPage.h), fit: 'cover', poolSize: 2 })
      // Short clips start again; the last instant is left out because it may have no picture
      return oSink.canvasesAtTimestamps(aTimes.map((fTime) => fTime % Math.max(0.1, fLength - 0.05)))[Symbol.asyncIterator]()
    }))
    for (let iFrame = 0; iFrame < aTimes.length; iFrame++) yield await Promise.all(aStreams.map(async (oStream) => (await oStream.next()).value ?? null))
  } finally {
    for (const oInput of aInputs) oInput.dispose()
  }
}
const timesFor = (fSeconds: number, iRate: number): number[] => Array.from({ length: Math.round(fSeconds * iRate) }, (_, iFrame) => iFrame / iRate)
const paintPage = (oPen: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, aFrames: ({ canvas: HTMLCanvasElement | OffscreenCanvas } | null)[], aCells: Box[], oPage: { w: number; h: number }): void => {
  aFrames.forEach((oFrame, iCell) => {
    const oCell = aCells[iCell]
    if (oFrame) oPen.drawImage(oFrame.canvas, oCell.x * oPage.w, oCell.y * oPage.h, oCell.w * oPage.w, oCell.h * oPage.h)
  })
}

/** Shows a moving collage as fast as it can and says how many frames a second it reached. */
export async function playCollage(aFiles: Blob[], aCells: Box[], oScreen: HTMLCanvasElement, fSeconds: number, iRate = 30, onProgress: (fDone: number) => void = () => {}): Promise<number> {
  const oPen = oScreen.getContext('2d')
  if (!oPen) throw new Error('No se puede dibujar el collage.')
  const oPage = { w: oScreen.width, h: oScreen.height }
  const aTimes = timesFor(fSeconds, iRate)
  let iShown = 0
  let fStart = 0
  for await (const aFrames of framesOf(aFiles, aCells, oPage, aTimes)) {
    // Opening the clips is not playing them: the clock starts with the first frame
    if (!iShown) fStart = performance.now()
    paintPage(oPen, aFrames, aCells, oPage)
    onProgress(++iShown / aTimes.length)
    if (iShown % 5 === 0) await new Promise(requestAnimationFrame)
  }
  return Math.round(((iShown - 1) * 1000) / Math.max(1, performance.now() - fStart))
}

export async function exportCollage(aFiles: Blob[], aCells: Box[], oPage: { w: number; h: number }, fSeconds: number, iRate = 30, onProgress: (fDone: number) => void = () => {}): Promise<Blob> {
  const oCanvas = new OffscreenCanvas(oPage.w, oPage.h)
  const oPen = oCanvas.getContext('2d', { alpha: false })
  if (!oPen) throw new Error('No se puede dibujar el collage.')
  oPen.fillStyle = '#fff'
  oPen.fillRect(0, 0, oPage.w, oPage.h)
  const oOutput = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  const oSource = new CanvasSource(oCanvas, { codec: await codecFor(oPage.w, oPage.h), quality: QUALITY_HIGH })
  oOutput.addVideoTrack(oSource, { frameRate: iRate })
  await oOutput.start()
  const aTimes = timesFor(fSeconds, iRate)
  let iFrame = 0
  for await (const aFrames of framesOf(aFiles, aCells, oPage, aTimes)) {
    paintPage(oPen, aFrames, aCells, oPage)
    await oSource.add(aTimes[iFrame], 1 / iRate)
    onProgress(++iFrame / aTimes.length)
  }
  await oOutput.finalize()
  if (!oOutput.target.buffer) throw new Error('El vídeo ha salido vacío.')
  return new Blob([oOutput.target.buffer], { type: 'video/mp4' })
}
