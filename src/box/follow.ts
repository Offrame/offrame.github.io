/* EdgeTAM, from Meta: it is shown something once, and recognises it in all the frames that come after.

   It looks at the picture in squares of 16 points. What is pointed at is always decided with 64 squares a side, which is
   how it learnt. To follow it, fewer are enough, and with half of them it goes several times as fast. */

import { env, InferenceSession, Tensor } from '#engine'
import { covered, halfTensor, halvesOf, sheets } from './half'
import { fromHalf, toHalf } from './half-numbers'
import type { Bytes, Mask, Picture, Point } from './talk'

const SQUARE = 16
/** The mask has four points for each side of a square. */
const FINER = 4
/** The frames that it keeps in mind besides the first one, and of how many more it remembers a mark. */
const FRAMES = 6
const MARKS = 15
const TOKENS = 512
const WIDTH = 64

type Part = 'places' | 'see' | 'remember' | 'draw' | 'keep'
type Halves = Uint16Array<ArrayBuffer>
interface Seen {
  fine: Tensor
  middle: Tensor
  coarse: Tensor
}
/** Where each square is, written in the way that each part wants it. */
interface Places {
  seen: Tensor
  cos: Tensor
  sin: Tensor
  drawn: Tensor
  kept: Tensor
}
interface Kept {
  memory: Halves
  mark: Halves
}
/** A mask as the model gives it: how sure it is of each point, and not only whether it is part of it. */
interface Drawn {
  sure: Halves
  side: number
  there: boolean
  mark: Halves
}
const one = (fValue: number): Tensor => halfTensor(Uint16Array.of(toHalf(fValue)), [1])
function joined(aPieces: Uint16Array[]): Halves {
  const aOut = new Uint16Array(aPieces.reduce((iSum, aPiece) => iSum + aPiece.length, 0))
  let iAt = 0
  for (const aPiece of aPieces) {
    aOut.set(aPiece, iAt)
    iAt += aPiece.length
  }
  return aOut
}
/** The same mask with fewer points. */
function shrunk({ sure: aSure, side: iFrom }: Drawn, iTo: number): Halves {
  const aOut = new Uint16Array(iTo * iTo)
  const at = (x: number, y: number): number => fromHalf(aSure[Math.min(iFrom - 1, y) * iFrom + Math.min(iFrom - 1, x)])
  for (let y = 0; y < iTo; y++)
    for (let x = 0; x < iTo; x++) {
      const [fX, fY] = [((x + 0.5) * iFrom) / iTo - 0.5, ((y + 0.5) * iFrom) / iTo - 0.5]
      const [iX, iY] = [Math.floor(fX), Math.floor(fY)]
      const [fA, fB] = [fX - iX, fY - iY]
      aOut[y * iTo + x] = toHalf((at(iX, iY) * (1 - fA) + at(iX + 1, iY) * fA) * (1 - fB) + (at(iX, iY + 1) * (1 - fA) + at(iX + 1, iY + 1) * fA) * fB)
    }
  return aOut
}
const shown = ({ sure: aSure, side: iSide, there: bThere }: Drawn): Mask => ({ points: covered(aSure), side: iSide, there: bThere })

export class Eye {
  private oSeen: Seen | null = null
  private oPointed: Drawn | null = null
  private oFirst: Kept | null = null
  private aPast: Kept[] = []
  private mPlaces = new Map<number, Places>()
  /** What each part takes, in milliseconds, in the frames in which it is measured. */
  private mSpent: Partial<Record<Part, number[]>> = {}
  private bMeasure = false
  private constructor(private mParts: Record<Part, InferenceSession>, private bGraphics: boolean) {}
  static async open(mFiles: Record<Part, Bytes>, bGraphics: boolean): Promise<Eye> {
    // What only goes from one part to the next does not leave the graphics chip
    const open = (oFile: Bytes, aStay: string[]): Promise<InferenceSession> =>
      InferenceSession.create(oFile, { executionProviders: [bGraphics ? 'webgpu' : 'wasm'], ...(bGraphics && { preferredOutputLocation: Object.fromEntries(aStay.map((sName) => [sName, 'gpu-buffer' as const])) }) })
    return new Eye(
      {
        places: await open(mFiles.places, ['seen', 'cos', 'sin', 'drawn', 'kept']),
        see: await open(mFiles.see, ['fine', 'middle', 'coarse']),
        remember: await open(mFiles.remember, ['informed']),
        draw: await open(mFiles.draw, []),
        keep: await open(mFiles.keep, []),
      },
      bGraphics,
    )
  }

  /** What is wanted, in the first frame. It can be called again with more points until it is right. */
  async point(oPicture: Picture | null, aPoints: Point[]): Promise<Mask> {
    if (oPicture) await this.look(oPicture)
    const halfOf = (fPlace: number): number => toHalf((fPlace + 0.5 / this.iPoints) * 2 - 1)
    const aPlaces = Uint16Array.from(aPoints.flatMap(({ x, y }) => [halfOf(x), halfOf(y)]))
    const aWanted = Uint16Array.from(aPoints, ({ wanted: bWanted }) => toHalf(bWanted ? 1 : 0))
    this.oPointed = await this.draw(this.oSeen!.coarse, halfTensor(aPlaces, [1, aPoints.length, 2]), halfTensor(aWanted, [1, aPoints.length]), true)
    return shown(this.oPointed)
  }
  /** That same first frame, in the size in which it is going to be followed. */
  async begin(oPicture: Picture): Promise<void> {
    const oPointed = this.oPointed
    if (!oPointed) throw new Error('No se le ha dicho qué seguir')
    await this.look(oPicture)
    const iSide = this.iSquares * FINER
    this.aPast = []
    this.mSpent = {}
    this.oFirst = { memory: await this.keep(iSide === oPointed.side ? oPointed.sure : shrunk(oPointed, iSide), true), mark: oPointed.mark }
  }
  async follow(oPicture: Picture, bMeasure: boolean): Promise<Mask> {
    if (!this.oFirst) throw new Error('No se le ha dicho qué seguir')
    this.bMeasure = bMeasure && this.bGraphics
    await this.look(oPicture)
    const { seen: oPlace, cos: oCos, sin: oSin } = await this.places()
    const aFrames = this.aPast.slice(-FRAMES)
    const aMarks = [this.oFirst, ...this.aPast.slice(-MARKS).reverse()]
    const { informed: oInformed } = await this.run('remember', {
      coarse: this.oSeen!.coarse,
      memories: halfTensor(joined([this.oFirst.memory, ...aFrames.map(({ memory: aMemory }) => aMemory)]), [aFrames.length + 1, TOKENS, WIDTH]),
      // How long ago each one was: the first one is out of time, and the last one is always the closest
      ages: new Tensor('int64', BigInt64Array.from([0, ...aFrames.map((_, i) => FRAMES + 1 - aFrames.length + i)], BigInt), [aFrames.length + 1]),
      pointers: halfTensor(joined(aMarks.map(({ mark: aMark }) => aMark)), [aMarks.length, 256]),
      place: oPlace,
      cos: oCos,
      sin: oSin,
    })
    const oDrawn = await this.draw(oInformed, halfTensor(new Uint16Array(2), [1, 1, 2]), halfTensor(Uint16Array.of(toHalf(-1)), [1, 1]), false)
    oInformed.dispose()
    this.aPast = [...this.aPast.slice(-MARKS), { memory: await this.keep(oDrawn.sure, false), mark: oDrawn.mark }]
    return shown(oDrawn)
  }
  get spent(): Record<string, number> {
    return Object.fromEntries(Object.entries(this.mSpent).map(([sPart, aSpent]) => [sPart, aSpent.sort((a, b) => a - b)[aSpent.length >> 1]]))
  }

  private iPoints = 0
  private get iSquares(): number {
    return this.iPoints / SQUARE
  }
  private async run(sPart: Part, mIn: Record<string, Tensor>): Promise<Record<string, Tensor>> {
    const fStart = performance.now()
    const mOut = (await this.mParts[sPart].run(mIn)) as Record<string, Tensor>
    if (this.bMeasure) {
      // The chip works on its own: to know what one part takes, it has to be waited for
      await ((await (env as unknown as { webgpu: { device: Promise<GPUDevice> } }).webgpu.device).queue.onSubmittedWorkDone())
      ;(this.mSpent[sPart] ??= []).push(performance.now() - fStart)
    }
    return mOut
  }
  private async places(): Promise<Places> {
    const iSide = this.iSquares
    let oPlaces = this.mPlaces.get(iSide)
    if (!oPlaces) {
      oPlaces = (await this.mParts.places.run({ steps: new Tensor('float32', Float32Array.from({ length: iSide }, (_, i) => i), [iSide]), side: new Tensor('float32', [iSide], [1]) })) as unknown as Places
      this.mPlaces.set(iSide, oPlaces)
    }
    return oPlaces
  }
  private async look({ w: iPoints, points: aPoints }: Picture): Promise<void> {
    for (const oTensor of Object.values(this.oSeen ?? {}) as Tensor[]) oTensor.dispose()
    this.iPoints = iPoints
    this.oSeen = (await this.run('see', { picture: halfTensor(sheets(aPoints), [1, 3, iPoints, iPoints]) })) as unknown as Seen
  }
  private async draw(oCoarse: Tensor, oPoints: Tensor, oWanted: Tensor, bFirst: boolean): Promise<Drawn> {
    const { fine: oFine, middle: oMiddle } = this.oSeen!
    const mOut = await this.run('draw', { coarse: oCoarse, middle: oMiddle, fine: oFine, points: oPoints, labels: oWanted, first: one(bFirst ? 1 : 0), place: (await this.places()).drawn })
    return { sure: halvesOf(mOut.mask).slice(), side: this.iSquares * FINER, there: fromHalf(halvesOf(mOut.there)[0]) > 0, mark: halvesOf(mOut.pointer).slice() }
  }
  private async keep(aSure: Halves, bFirst: boolean): Promise<Halves> {
    const iSide = this.iSquares * FINER
    const { memory: oMemory } = await this.run('keep', { coarse: this.oSeen!.coarse, mask: halfTensor(aSure, [1, 1, iSide, iSide]), pointed: one(bFirst ? 1 : 0), place: (await this.places()).kept })
    return halvesOf(oMemory).slice()
  }
}
