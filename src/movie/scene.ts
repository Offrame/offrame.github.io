/* A project in movement. What is still goes once to the graphics chip, at the size of the result; of each video, every
   instant takes the place of the one before. */

import { drawFixed } from '../fill/patch'
import { aroundOf, release, type Whole } from '../engine/export-photo'
import { penOf } from '../engine/colour'
import { WHOLE } from '../engine/recipe'
import { reachAround, Renderer, type Drawn, type Reel } from '../engine/renderer'
import { SILENT } from '../engine/tone'
import { openClip } from '../project/clips'
import { aspectOf, isMoving, type Doc } from '../project/model'
import { sourcesOf, type DocSource } from '../project/sources'
import { MovingClip } from './clips'
import type { Size } from './pace'

const MOST_SIDE = 4096

/** What is going to be painted of a layer, with its mask if it has one. */
export function maskedIn(oRenderer: Renderer, { look: oLook, mask: oMask, faded: oFaded }: DocSource, oSize: Size): Drawn {
  const oDrawn: Drawn = { look: oLook, faded: oFaded }
  if (!oMask) return oDrawn
  const oSheet = oMask.paint(Math.min(MOST_SIDE, Math.ceil(oMask.page ? Math.max(oSize.w, oSize.h) : Math.max(oLook.box.w * oSize.w, oLook.box.h * oSize.h))))
  oDrawn.mask = { texture: oRenderer.upload(oSheet), inverse: oMask.inverse, page: oMask.page }
  release(oSheet)
  return oDrawn
}
/** The place for the frames of a video that is going to be seen that wide, which is never more than what it has. */
export function reelFor(oRenderer: Renderer, oClip: Size, iWide: number, bAround: boolean, oRaw?: WebGLTexture): Reel {
  const fScale = Math.min(1, iWide / oClip.w, MOST_SIDE / Math.max(oClip.w, oClip.h))
  return oRenderer.reel(Math.max(2, Math.round(oClip.w * fScale)), Math.max(2, Math.round(oClip.h * fScale)), bAround, oRaw)
}
/** What is still, at the size at which it is going to be seen. Something that grows is painted as large as it gets to be. */
export async function pictureIn(oRenderer: Renderer, oDrawn: Drawn, oSource: DocSource, oSize: Size, fGrows = 1): Promise<void> {
  if (!oSource.open) return
  const { look: oLook } = oSource
  const iWide = Math.ceil(oLook.box.w * oSize.w * fGrows)
  const fReach = reachAround(oLook)
  const oPicture = await oSource.open(Math.min(MOST_SIDE, iWide))
  const aFixes = (await oSource.fixes?.()) ?? []
  if (fReach) oDrawn.around = aroundOf(oRenderer, oPicture, fReach, aFixes)
  const fScale = Math.min(1, iWide / oPicture.width, MOST_SIDE / Math.max(oPicture.width, oPicture.height))
  const oSheet = new OffscreenCanvas(Math.max(1, Math.round(oPicture.width * fScale)), Math.max(1, Math.round(oPicture.height * fScale)))
  drawFixed(penOf(oSheet, false), oPicture, aFixes, { x: 0, y: 0, w: oPicture.width, h: oPicture.height }, oSheet.width, oSheet.height)
  oDrawn.texture = oRenderer.upload(oSheet, undefined, true)
  release(oSheet)
  aFixes.forEach(({ image: oImage }) => oImage.close())
  shut(oPicture)
}

export class Scene {
  private aDrawn: Drawn[] = []
  private aMoving: { clip: MovingClip; reel: Reel; drawn: Drawn; reach: number }[] = []
  private constructor(private oRenderer: Renderer, private fAspect: number) {}

  static async open(oDoc: Doc, oSize: Size, oCanvas?: HTMLCanvasElement | OffscreenCanvas, oStop?: AbortSignal): Promise<Scene> {
    const oScene = new Scene(new Renderer(oCanvas), aspectOf(oDoc))
    try {
      oScene.paper()
      for (const oSource of sourcesOf(oDoc)) {
        oStop?.throwIfAborted()
        await oScene.add(oSource, oSize)
      }
      oScene.oRenderer.resize(oSize.w, oSize.h, true)
      return oScene
    } catch (oError) {
      oScene.close()
      throw oError
    }
  }
  get canvas(): HTMLCanvasElement | OffscreenCanvas {
    return this.oRenderer.canvas
  }
  /** A video has nothing see-through: behind everything it is white, as in a JPG. */
  private paper(): void {
    const oSheet = new OffscreenCanvas(1, 1)
    const oPen = oSheet.getContext('2d')!
    oPen.fillStyle = '#fff'
    oPen.fillRect(0, 0, 1, 1)
    this.aDrawn.push({ texture: this.oRenderer.upload(oSheet), look: { box: WHOLE, opacity: 1, blend: 'normal', tone: SILENT } })
  }
  private async add(oSource: DocSource, oSize: Size): Promise<void> {
    const { layer: oLayer, look: oLook } = oSource
    const oRenderer = this.oRenderer
    const oDrawn = maskedIn(oRenderer, oSource, oSize)
    if (oLayer && isMoving(oLayer)) {
      const oClip = await MovingClip.open(openClip(oLayer.clip), oLayer.clip.seconds)
      const fReach = reachAround(oLook)
      const oReel = reelFor(oRenderer, oClip, Math.ceil(oLook.box.w * oSize.w), fReach > 0)
      oDrawn.texture = oReel.texture
      this.aMoving.push({ clip: oClip, reel: oReel, drawn: oDrawn, reach: fReach })
    } else await pictureIn(oRenderer, oDrawn, oSource, oSize)
    this.aDrawn.push(oDrawn)
  }

  /** Goes through those instants. Each one is ready to be painted, and is painted only if it is asked for. */
  async *run(times: () => Iterable<number>): AsyncGenerator<() => void, void, unknown> {
    const aStreams = this.aMoving.map(({ clip: oClip }) => oClip.frames(times()))
    try {
      for (;;) {
        // If one of them fails, the frames of the others have to be given back all the same
        const aSteps = await Promise.allSettled(aStreams.map((oStream) => oStream.next()))
        const aFrames = aSteps.map((oStep) => (oStep.status === 'fulfilled' && oStep.value.value) || null)
        try {
          for (const oStep of aSteps) if (oStep.status === 'rejected') throw oStep.reason
          if (!aSteps.length || aSteps.some((oStep) => oStep.status === 'fulfilled' && oStep.value.done)) return
          yield () => {
            aFrames.forEach((oFrame, i) => {
              const { reel: oReel, drawn: oDrawn, reach: fReach } = this.aMoving[i]
              if (!oFrame) return
              this.oRenderer.film(oReel, oFrame.toCanvasImageSource() as TexImageSource, oFrame.rotation / 90, oFrame.flip, fReach)
              oDrawn.around = oReel.around
            })
            this.oRenderer.draw(this.aDrawn, { aspect: this.fAspect })
          }
        } finally {
          aFrames.forEach((oFrame) => oFrame?.close())
        }
      }
    } finally {
      await Promise.allSettled(aStreams.map((oStream) => oStream.return()))
    }
  }
  /** Paints the beginning. */
  async first(): Promise<void> {
    for await (const show of this.run(() => [0])) show()
  }
  close(): void {
    for (const { clip: oClip, reel: oReel } of this.aMoving) {
      oClip.close()
      this.oRenderer.forgetReel(oReel)
    }
    this.oRenderer.dispose()
  }
}
const shut = (oPicture: Whole): void => ('close' in oPicture ? oPicture.close() : release(oPicture))
