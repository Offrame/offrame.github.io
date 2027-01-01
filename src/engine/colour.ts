/* The photos of a phone have livelier colours than the ones of the web of always. They are only kept if the whole way
   lets them through, and that is tried once, because a browser that did it halfway would change them. */

export type Space = 'srgb' | 'display-p3'
export const spaceOf = (bWide: boolean): Space => (bWide ? 'display-p3' : 'srgb')
export function penOf(oCanvas: OffscreenCanvas | HTMLCanvasElement, bWide: boolean): OffscreenCanvasRenderingContext2D {
  const oPen = oCanvas.getContext('2d', { colorSpace: spaceOf(bWide) }) as OffscreenCanvasRenderingContext2D | null
  if (!oPen) throw new Error('No hay memoria para una foto de este tamaño.')
  oPen.imageSmoothingQuality = 'high'
  return oPen
}
interface Spaced {
  drawingBufferColorSpace: string
  unpackColorSpace: string
}
export function widen(oGl: WebGL2RenderingContext, bWide: boolean): void {
  if (!bWide || !('unpackColorSpace' in oGl) || !('drawingBufferColorSpace' in oGl)) return
  const oSpaced = oGl as unknown as Spaced
  oSpaced.drawingBufferColorSpace = oSpaced.unpackColorSpace = 'display-p3'
}

/** Red, green and blue that the web of always cannot say. */
const LIVELY = [[255, 0, 0], [0, 255, 0], [30, 160, 190]]
const isSame = (aPixel: Uint8ClampedArray, aWanted: number[]): boolean => aWanted.every((iValue, i) => Math.abs(aPixel[i] - iValue) <= 6)

let oAnswer: Promise<boolean> | undefined
let bKnown = false
/** Whether the colours come out of the whole journey as they went in. `turn` is what the engine does with a picture. */
export const canBeWide = (): boolean => bKnown
export function tryWide(turn: (oPicture: OffscreenCanvas) => OffscreenCanvas): Promise<boolean> {
  return (oAnswer ??= (async () => {
    try {
      const oFrom = new OffscreenCanvas(3, 1)
      const oPen = penOf(oFrom, true)
      LIVELY.forEach(([r, g, b], i) => {
        oPen.fillStyle = `color(display-p3 ${r / 255} ${g / 255} ${b / 255})`
        oPen.fillRect(i, 0, 1, 1)
      })
      const oEnd = penOf(new OffscreenCanvas(3, 1), true)
      const right = (): boolean => LIVELY.every((aWanted, i) => isSame(oEnd.getImageData(i, 0, 1, 1, { colorSpace: 'display-p3' }).data, aWanted))
      oEnd.drawImage(turn(oFrom), 0, 0)
      if (!right()) return false
      // And through a file, which is how it leaves
      const oBlob = await oFrom.convertToBlob({ type: 'image/png' })
      oEnd.clearRect(0, 0, 3, 1)
      oEnd.drawImage(await createImageBitmap(oBlob), 0, 0)
      return (bKnown = right())
    } catch {
      return false
    }
  })())
}

/** Whether a photo says that its colours are the lively ones. Phones write it as a name or as a number. */
export function isLively(aBytes: Uint8Array): boolean {
  const sStart = new TextDecoder('latin1').decode(aBytes.subarray(0, 400_000))
  return sStart.includes('D\0i\0s\0p\0l\0a\0y\0 \0P\x003') || sStart.includes('Display P3') || sStart.includes('colrnclx\0\x0c')
}
