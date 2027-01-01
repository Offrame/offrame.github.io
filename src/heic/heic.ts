/* The photos of an iPhone on a computer. Most browsers there do not open them, so the app brings its own way of doing it,
   which is only fetched from its own site the first time that it is needed, and is kept from then on. */

import { penOf } from '../engine/colour'
import type { HeicAnswer, HeicAsk } from './worker'

const BRANDS = ['heic', 'heix', 'hevc', 'heim', 'heis', 'mif1', 'msf1']
/** By what is written at the beginning, whatever the name says. */
export function isHeic(aBytes: Uint8Array): boolean {
  const sHead = String.fromCharCode(...aBytes.subarray(4, 32))
  return sHead.startsWith('ftyp') && BRANDS.some((sBrand) => sHead.includes(sBrand))
}
const engine = async (): Promise<ArrayBuffer> => {
  const { default: sUrl } = await import('libheif-js/libheif-wasm/libheif.wasm?url')
  const oAnswer = await fetch(sUrl)
  if (!oAnswer.ok) throw new Error(String(oAnswer.status))
  return oAnswer.arrayBuffer()
}
/** So that it is there when there is no connection. Where the browser can do it alone, it is not needed. */
export async function bringHeic(): Promise<void> {
  if (!navigator.serviceWorker?.controller || /^((?!chrom|android).)*safari/i.test(navigator.userAgent)) return
  await engine().catch(() => {})
}

/** The same photo in a way that any browser opens, without losing anything that can be seen. */
export async function fromHeic(oBytes: ArrayBuffer, sName: string, bLively: boolean): Promise<File> {
  const oEngine = await engine().catch(() => {
    throw new Error('Para abrir la primera foto HEIC hace falta conexión. Después ya no.')
  })
  const { default: HeicWorker } = await import('./worker?worker&inline')
  const oWorker = new HeicWorker()
  const { w, h, pixels: oPixels } = await new Promise<HeicAnswer>((fnDone, fnFail) => {
    oWorker.onmessage = ({ data: oAnswer }: MessageEvent<HeicAnswer>) => fnDone(oAnswer)
    oWorker.onerror = () => fnFail(new Error('No se ha podido abrir esta foto HEIC.'))
    const oCopy = oBytes.slice()
    oWorker.postMessage({ bytes: oCopy, engine: oEngine } satisfies HeicAsk, [oCopy, oEngine])
  }).finally(() => oWorker.terminate())
  if (!oPixels) throw new Error('No se ha podido abrir esta foto HEIC.')
  const oSheet = new OffscreenCanvas(w, h)
  penOf(oSheet, bLively).putImageData(new ImageData(new Uint8ClampedArray(oPixels), w, h, { colorSpace: bLively ? 'display-p3' : 'srgb' }), 0, 0)
  const oBlob = await oSheet.convertToBlob({ type: 'image/jpeg', quality: 1 })
  oSheet.width = oSheet.height = 1
  return new File([oBlob], sName.replace(/\.hei[cf]$/i, '.jpg'), { type: 'image/jpeg' })
}
