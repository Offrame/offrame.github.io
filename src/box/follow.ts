/* EdgeTAM, from Meta: it is shown something once, and recognises it in all the frames that come after. */

import { InferenceSession, Tensor } from '#engine'
import { covered, halfTensor, halvesOf, sheets } from './half'
import { fromHalf, toHalf } from './half-numbers'
import type { Bytes, Mask, Picture, Point } from './talk'

export const SEEN = 1024
export const DRAWN = 256
/** The frames that it keeps in mind besides the first one, and of how many more it remembers a mark. */
const FRAMES = 6
const MARKS = 15
const TOKENS = 512
const WIDTH = 64

interface Seen {
  fine: Tensor
  middle: Tensor
  coarse: Tensor
}
interface Kept {
  memory: Uint16Array<ArrayBuffer>
  mark: Uint16Array<ArrayBuffer>
}
const one = (fValue: number): Tensor => halfTensor(Uint16Array.of(toHalf(fValue)), [1])
function joined(aPieces: Uint16Array[]): Uint16Array<ArrayBuffer> {
  const aOut = new Uint16Array(aPieces.reduce((iSum, aPiece) => iSum + aPiece.length, 0))
  let iAt = 0
  for (const aPiece of aPieces) {
    aOut.set(aPiece, iAt)
    iAt += aPiece.length
  }
  return aOut
}

export class Eye {
  private oSeen: Seen | null = null
  private oFirst: Kept | null = null
  private aPast: Kept[] = []
  private constructor(private mParts: Record<'see' | 'remember' | 'draw' | 'keep', InferenceSession>) {}
  static async open(mFiles: Record<'see' | 'remember' | 'draw' | 'keep', Bytes>, bGraphics: boolean): Promise<Eye> {
    // What only goes from one part to the next does not leave the graphics chip
    const open = (oFile: Bytes, oStay: Record<string, 'gpu-buffer' | 'cpu'>): Promise<InferenceSession> => InferenceSession.create(oFile, { executionProviders: [bGraphics ? 'webgpu' : 'wasm'], ...(bGraphics && { preferredOutputLocation: oStay }) })
    return new Eye({
      see: await open(mFiles.see, { fine: 'gpu-buffer', middle: 'gpu-buffer', coarse: 'gpu-buffer' }),
      remember: await open(mFiles.remember, { informed: 'gpu-buffer' }),
      draw: await open(mFiles.draw, { mask: 'cpu', pointer: 'cpu', there: 'cpu', quality: 'cpu' }),
      keep: await open(mFiles.keep, { memory: 'cpu' }),
    })
  }

  /** What is wanted, in the first frame. It can be called again with more points until it is right. */
  async point(oPicture: Picture | null, aPoints: Point[]): Promise<Mask> {
    if (oPicture) await this.look(oPicture)
    this.aPast = []
    const aPlaces = Uint16Array.from(aPoints.flatMap(({ x, y }) => [toHalf(x * SEEN), toHalf(y * SEEN)]))
    const aWanted = Uint16Array.from(aPoints, ({ wanted: bWanted }) => toHalf(bWanted ? 1 : 0))
    const { mask: oMask, kept: oKept } = await this.draw(this.oSeen!.coarse, halfTensor(aPlaces, [1, aPoints.length, 2]), halfTensor(aWanted, [1, aPoints.length]), true)
    this.oFirst = oKept
    return oMask
  }
  async follow(oPicture: Picture): Promise<Mask> {
    if (!this.oFirst) throw new Error('No se le ha dicho qué seguir')
    await this.look(oPicture)
    const aFrames = this.aPast.slice(-FRAMES)
    const aMarks = [this.oFirst, ...this.aPast.slice(-MARKS).reverse()]
    const { informed: oInformed } = await this.mParts.remember.run({
      coarse: this.oSeen!.coarse,
      memories: halfTensor(joined([this.oFirst.memory, ...aFrames.map(({ memory: aMemory }) => aMemory)]), [aFrames.length + 1, TOKENS, WIDTH]),
      // How long ago each one was: the first one is out of time, and the last one is always the closest
      ages: new Tensor('int64', BigInt64Array.from([0, ...aFrames.map((_, i) => FRAMES + 1 - aFrames.length + i)], BigInt), [aFrames.length + 1]),
      pointers: halfTensor(joined(aMarks.map(({ mark: aMark }) => aMark)), [aMarks.length, 256]),
    })
    const { mask: oMask, kept: oKept } = await this.draw(oInformed, halfTensor(new Uint16Array(2), [1, 1, 2]), halfTensor(Uint16Array.of(toHalf(-1)), [1, 1]), false)
    oInformed.dispose()
    this.aPast = [...this.aPast.slice(-MARKS), oKept]
    return oMask
  }

  private async look(oPicture: Picture): Promise<void> {
    for (const oTensor of Object.values(this.oSeen ?? {}) as Tensor[]) oTensor.dispose()
    this.oSeen = (await this.mParts.see.run({ picture: halfTensor(sheets(oPicture.points), [1, 3, SEEN, SEEN]) })) as unknown as Seen
  }
  private async draw(oCoarse: Tensor, oPoints: Tensor, oWanted: Tensor, bFirst: boolean): Promise<{ mask: Mask; kept: Kept }> {
    const { fine: oFine, middle: oMiddle, coarse: oOwn } = this.oSeen!
    const mOut = await this.mParts.draw.run({ coarse: oCoarse, middle: oMiddle, fine: oFine, points: oPoints, labels: oWanted, first: one(bFirst ? 1 : 0) })
    const aMask = halvesOf(mOut.mask).slice()
    const { memory: oMemory } = await this.mParts.keep.run({ coarse: oOwn, mask: halfTensor(aMask, [1, 1, DRAWN, DRAWN]), pointed: one(bFirst ? 1 : 0) })
    return { mask: { points: covered(aMask), there: fromHalf(halvesOf(mOut.there)[0]) > 0 }, kept: { memory: halvesOf(oMemory).slice(), mark: halvesOf(mOut.pointer).slice() } }
  }
}
