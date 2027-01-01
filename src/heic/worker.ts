/* Opens the photos of an iPhone where the browser does not know how to. It takes a second or two, so it is done apart. */
import libheif from 'libheif-js/libheif-wasm/libheif.js'

export interface HeicAsk {
  bytes: ArrayBuffer
  engine: ArrayBuffer
}
export interface HeicAnswer {
  w: number
  h: number
  pixels?: ArrayBuffer
  why?: string
}
const answer = (oAnswer: HeicAnswer, aGiven: Transferable[] = []): void => (self as unknown as Worker).postMessage(oAnswer, aGiven)

self.onmessage = ({ data: { bytes: oBytes, engine: oEngine } }: MessageEvent<HeicAsk>) => {
  try {
    const [oImage] = new (libheif({ wasmBinary: oEngine }).HeifDecoder)().decode(oBytes)
    if (!oImage) throw new Error('empty')
    const [w, h] = [oImage.get_width(), oImage.get_height()]
    oImage.display({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }, (oDone) => (oDone ? answer({ w, h, pixels: oDone.data.buffer as ArrayBuffer }, [oDone.data.buffer as ArrayBuffer]) : answer({ w: 0, h: 0, why: 'display' })))
  } catch (oError) {
    answer({ w: 0, h: 0, why: String(oError) })
  }
}
