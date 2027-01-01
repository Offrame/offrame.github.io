/* What the browser says it can do, for the report. Nothing that identifies the person. */

import type { Facts } from './verdict'

const canEncode = async (sCodec: string, iWide: number, iHigh: number): Promise<boolean> => {
  try {
    return !!(await VideoEncoder.isConfigSupported({ codec: sCodec, width: iWide, height: iHigh, bitrate: 20_000_000, framerate: 30 })).supported
  } catch {
    return false
  }
}
export async function readDevice(): Promise<Facts> {
  const sAgent = navigator.userAgent
  const oFacts: Facts = {
    navegador: /Version\/([\d.]+).*Safari/.exec(sAgent)?.[0].replace(/ Mobile.*/, '') ?? /Chrome\/[\d]+/.exec(sAgent)?.[0] ?? 'otro',
    pantalla: `${screen.width} × ${screen.height} @${devicePixelRatio}`,
    instalada: matchMedia('(display-mode: standalone)').matches,
    procesadores: navigator.hardwareConcurrency ?? 0,
    webgpu: 'gpu' in navigator,
    sinConexion: !navigator.onLine,
  }
  const oGl = new OffscreenCanvas(1, 1).getContext('webgl2')
  oFacts.texturaMaxima = oGl ? (oGl.getParameter(oGl.MAX_TEXTURE_SIZE) as number) : 0
  oGl?.getExtension('WEBGL_lose_context')?.loseContext()
  if ('VideoEncoder' in window) {
    oFacts.creaH264en4K = await canEncode('avc1.640033', 3840, 2160)
    oFacts.creaHEVCen4K = await canEncode('hvc1.1.6.L153.B0', 3840, 2160)
  } else oFacts.creaVideo = false
  oFacts.creaAudio = 'AudioEncoder' in window
  return oFacts
}
