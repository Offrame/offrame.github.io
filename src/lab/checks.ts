/* The five checks. Each one does what the real app will do, at the size it will do it. */

import { exportPhoto, type SourceLayer } from '../engine/export-photo'
import { BLENDS, PLAIN, WHOLE, type Box } from '../engine/recipe'
import { Renderer, type Look } from '../engine/renderer'
import { mix, toneOf } from '../engine/tone'
import type { Result } from './journal'
import { collageVerdict, layersVerdict, photoVerdict, videoVerdict, worst, type Facts, type Verdict } from './verdict'

/** The video part weighs far more than the rest: it is only loaded when it is needed. */
const videoPart = () => import('../engine/video')

export type Progress = (fDone: number, sWhat: string) => void
export interface Outcome extends Result {
  /** What came out, to look at it. It is not kept anywhere. */
  output?: Blob
}
const now = (): number => performance.now()
const round = (fValue: number, iPlaces = 1): number => Number(fValue.toFixed(iPlaces))
const megas = (oBlob: Blob): number => round(oBlob.size / 1e6)
const say = (fValue: number): string => String(fValue).replace('.', ',')

/** The size of the photo on the screen of the editor, in real pixels. */
const screenSize = (iWide: number, iHigh: number): { w: number; h: number } => {
  const fScale = Math.min((Math.min(innerWidth, 430) * devicePixelRatio) / iWide, (573 * devicePixelRatio) / iHigh, 1)
  return { w: Math.round(iWide * fScale), h: Math.round(iHigh * fScale) }
}
const small = async (oPicture: ImageBitmap, oSize: { w: number; h: number }): Promise<ImageBitmap> => createImageBitmap(oPicture, { resizeWidth: oSize.w, resizeHeight: oSize.h, resizeQuality: 'high' })

/** Moves a control up and down and times what each step takes to be really drawn. */
function dragControl(oRenderer: Renderer, aLayers: { texture: WebGLTexture; look: Look }[], iSteps = 60): number {
  const aSpent: number[] = []
  for (let iStep = 0; iStep < iSteps; iStep++) {
    const fStart = now()
    const iAmount = Math.round(Math.sin(iStep / 6) * 80)
    oRenderer.draw(aLayers.map((oLayer) => ({ ...oLayer, look: { ...oLayer.look, tone: mix([oLayer.look.tone, 1], [{ contrast: iAmount / 100, vibrance: 0.2, sharpen: 0.3 }, 1]) } })))
    oRenderer.settle()
    aSpent.push(now() - fStart)
  }
  // The slowest of each twenty is what the hand notices
  return round(aSpent.sort((fOne, fOther) => fOne - fOther)[Math.floor(iSteps * 0.95)])
}

export async function checkPhoto(oFile: Blob, tell: Progress): Promise<Outcome> {
  const oRenderer = new Renderer()
  try {
    tell(0.05, 'Abriendo la foto')
    const fOpen = now()
    const oPicture = await createImageBitmap(oFile)
    const fOpened = round((now() - fOpen) / 1000, 2)
    const oSize = { w: oPicture.width, h: oPicture.height }
    const oScreen = screenSize(oSize.w, oSize.h)
    const oPreview = await small(oPicture, oScreen)
    oPicture.close()
    tell(0.25, 'Moviendo un ajuste')
    oRenderer.resize(oScreen.w, oScreen.h)
    const oTexture = oRenderer.upload(oPreview)
    oPreview.close()
    const oLook: Look = { box: WHOLE, opacity: 1, blend: 'normal', tone: toneOf(PLAIN) }
    const fFrame = dragControl(oRenderer, [{ texture: oTexture, look: oLook }])
    oRenderer.forget(oTexture)
    tell(0.4, 'Exportando a tamaño completo')
    const fExport = now()
    const oOutput = await exportPhoto(oRenderer, [{ open: () => createImageBitmap(oFile), look: { ...oLook, tone: toneOf({ ...PLAIN, contrast: 20, warmth: 15, vignette: 25, clarity: 20 }) } }], { ...oSize, type: 'image/jpeg', quality: 0.92 }, (fDone) => tell(0.4 + fDone * 0.55, 'Exportando a tamaño completo'))
    const fExported = round((now() - fExport) / 1000)
    const iMillions = Math.round((oSize.w * oSize.h) / 1e6)
    return {
      verdict: photoVerdict(fFrame, fExported),
      text: `Foto de ${iMillions} MP: ${say(fFrame)} ms por movimiento y ${say(fExported)} s para exportarla entera.`,
      facts: { tamano: `${oSize.w} × ${oSize.h}`, megapixeles: iMillions, abrirSegundos: fOpened, msPorMovimiento: fFrame, exportarSegundos: fExported, resultadoMB: megas(oOutput), tipo: oFile.type || 'desconocido' },
      output: oOutput,
    }
  } finally {
    oRenderer.dispose()
  }
}

/** Ten layers: the photo and nine smaller ones on top, with every blend mode. */
const tenLooks = (): Look[] =>
  Array.from({ length: 10 }, (_, iLayer) => ({
    box: iLayer ? { x: 0.04 + ((iLayer - 1) % 3) * 0.32, y: 0.04 + Math.floor((iLayer - 1) / 3) * 0.32, w: 0.4, h: 0.4 } : WHOLE,
    opacity: iLayer ? 0.8 : 1,
    blend: iLayer ? BLENDS[iLayer % BLENDS.length] : 'normal',
    tone: toneOf({ ...PLAIN, saturation: iLayer * 8, warmth: iLayer % 2 ? 20 : -20 }),
  }))

export async function checkLayers(oFile: Blob, tell: Progress): Promise<Outcome> {
  const oRenderer = new Renderer()
  try {
    tell(0.05, 'Preparando diez capas')
    const oPicture = await createImageBitmap(oFile)
    const oSize = { w: oPicture.width, h: oPicture.height }
    const oScreen = screenSize(oSize.w, oSize.h)
    const oPreview = await small(oPicture, oScreen)
    oPicture.close()
    oRenderer.resize(oScreen.w, oScreen.h)
    const aLooks = tenLooks()
    // Ten textures of their own, as ten different photos would need
    const aLayers = aLooks.map((oLook) => ({ texture: oRenderer.upload(oPreview), look: oLook }))
    oPreview.close()
    tell(0.2, 'Moviendo un ajuste con diez capas')
    const fFrame = dragControl(oRenderer, aLayers)
    for (const oLayer of aLayers) oRenderer.forget(oLayer.texture)
    tell(0.3, 'Exportando diez capas')
    const fExport = now()
    const aSources: SourceLayer[] = aLooks.map((oLook) => ({ open: () => createImageBitmap(oFile), look: oLook }))
    const oOutput = await exportPhoto(oRenderer, aSources, { ...oSize, type: 'image/jpeg', quality: 0.92 }, (fDone) => tell(0.3 + fDone * 0.65, 'Exportando diez capas'))
    const fExported = round((now() - fExport) / 1000)
    return {
      verdict: layersVerdict(fFrame, fExported),
      text: `Diez capas: ${say(fFrame)} ms por movimiento y ${say(fExported)} s para exportar.`,
      facts: { msPorMovimiento: fFrame, exportarSegundos: fExported, resultadoMB: megas(oOutput) },
      output: oOutput,
    }
  } finally {
    oRenderer.dispose()
  }
}

export async function checkVideo(oFile: Blob, tell: Progress): Promise<Outcome> {
  const { exportClip, fitShort, readClip } = await videoPart()
  const oRenderer = new Renderer()
  try {
    tell(0.02, 'Leyendo el vídeo')
    const oClip = await readClip(oFile)
    const fSeconds = Math.min(10, oClip.seconds)
    const oFacts: Facts = { tamano: `${oClip.w} × ${oClip.h}`, fps: oClip.fps, codec: oClip.codec, hdr: oClip.hdr, sonido: oClip.sound, duraSegundos: round(oClip.seconds), pesaMB: megas(oFile) }
    const oRecipe = { ...PLAIN, contrast: 15, saturation: 15 }
    const run = async (iShort: number, fFrom: number, fShare: number): Promise<{ blob: Blob; factor: number; size: { w: number; h: number } }> => {
      const oSize = fitShort(oClip.w, oClip.h, iShort)
      const sWhat = `Exportando a ${Math.min(oSize.w, oSize.h)}p`
      const fStart = now()
      const oBlob = await exportClip(oFile, oRenderer, oRecipe, oSize, fSeconds, (fDone) => tell(fFrom + fDone * fShare, sWhat))
      return { blob: oBlob, factor: round((now() - fStart) / 1000 / fSeconds, 2), size: oSize }
    }
    const oFull = await run(1080, 0.05, 0.4)
    oFacts.factor1080 = oFull.factor
    let sLarge = ''
    let oVerdict: Verdict = videoVerdict(oFull.factor)
    if (Math.min(oClip.w, oClip.h) > 1080) {
      try {
        const oLarge = await run(2160, 0.45, 0.5)
        oFacts.factorOriginal = oLarge.factor
        sLarge = ` En su tamaño original, ${say(oLarge.factor)} s.`
        // 1080p is what gets shared: the original size may be slower without being a failure
        if (videoVerdict(oLarge.factor) === 'bad') oVerdict = worst(oVerdict, 'tight')
      } catch (oError) {
        oFacts.errorOriginal = String(oError instanceof Error ? oError.message : oError)
        sLarge = ' En su tamaño original no ha podido.'
        oVerdict = worst(oVerdict, 'tight')
      }
    }
    return { verdict: oVerdict, text: `Cada segundo de vídeo tarda ${say(oFull.factor)} s en exportarse a 1080p.${sLarge}`, facts: oFacts, output: oFull.blob }
  } finally {
    oRenderer.dispose()
  }
}

const FOUR: Box[] = [
  { x: 0, y: 0, w: 0.6, h: 0.58 }, { x: 0.6, y: 0, w: 0.4, h: 0.42 },
  { x: 0, y: 0.58, w: 0.6, h: 0.42 }, { x: 0.6, y: 0.42, w: 0.4, h: 0.58 },
]
export async function checkCollage(oFile: Blob, oScreen: HTMLCanvasElement, tell: Progress): Promise<Outcome> {
  const { exportCollage, playCollage } = await videoPart()
  const aFiles = [oFile, oFile, oFile, oFile]
  oScreen.width = 540
  oScreen.height = 674
  const iRate = await playCollage(aFiles, FOUR, oScreen, 5, 30, (fDone) => tell(fDone * 0.4, 'Reproduciendo cuatro vídeos a la vez'))
  const fStart = now()
  const oOutput = await exportCollage(aFiles, FOUR, { w: 1080, h: 1350 }, 6, 30, (fDone) => tell(0.4 + fDone * 0.6, 'Exportando el collage'))
  const fFactor = round((now() - fStart) / 1000 / 6, 2)
  return {
    verdict: collageVerdict(iRate, fFactor),
    text: `Cuatro vídeos a la vez: ${iRate} imágenes por segundo. Exportar tarda ${say(fFactor)} s por cada segundo.`,
    facts: { imagenesPorSegundo: iRate, factorExportar: fFactor, resultadoMB: megas(oOutput) },
    output: oOutput,
  }
}

/** Whether drafts can be kept on the device: writes 32 MB, reads them back and removes them. */
export async function checkStorage(tell: Progress): Promise<Outcome> {
  const NAME = 'offrame-prueba.bin'
  tell(0.1, 'Guardando un borrador de prueba')
  const bKept = (await navigator.storage?.persist?.()) ?? false
  const { quota: iQuota = 0 } = await navigator.storage.estimate()
  const oFolder = await navigator.storage.getDirectory()
  const aBytes = new Uint8Array(32 * 1024 * 1024)
  for (let iByte = 0; iByte < aBytes.length; iByte += 4096) aBytes[iByte] = (iByte / 4096) % 251
  const fStart = now()
  try {
    const oDraft = await oFolder.getFileHandle(NAME, { create: true })
    const oWriter = await oDraft.createWritable()
    await oWriter.write(aBytes)
    await oWriter.close()
    tell(0.6, 'Leyéndolo')
    const aRead = new Uint8Array(await (await oDraft.getFile()).arrayBuffer())
    const bSame = aRead.length === aBytes.length && aRead.every((iValue, iByte) => iValue === aBytes[iByte])
    const fSpent = round((now() - fStart) / 1000, 2)
    const iGigas = Math.round(iQuota / 1e9)
    return {
      verdict: !bSame ? 'bad' : iGigas < 2 ? 'tight' : 'good',
      text: bSame ? `Guarda y lee bien. Hay sitio para unos ${iGigas} GB de borradores.` : 'Lo guardado no coincide con lo leído.',
      facts: { protegido: bKept, espacioGB: iGigas, segundosPara32MB: fSpent },
    }
  } finally {
    await oFolder.removeEntry(NAME).catch(() => {})
  }
}
