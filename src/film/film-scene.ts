/* A film as it is going to come out. What is still goes to the graphics chip when its turn comes and leaves it when it ends,
   so that a long one takes no more memory than a short one. */

import type { VideoSample } from 'mediabunny'
import { reachAround, Renderer, type Drawn, type Reel } from '../engine/renderer'
import { maskedIn, pictureIn, reelFor } from '../movie/scene'
import type { Size } from '../movie/pace'
import { aspectOf, isMoving, type Doc, type Layer } from '../project/model'
import { sourcesOf, type DocSource } from '../project/sources'
import type { TextBody } from '../text/style'
import { framesOf } from './feed'
import { SHAPE } from './shape'
import { pileUp, type PageOf } from './joins'
import { mendOf } from './mend'
import { isPiece, seenAt, spanOf } from './strip'

interface Held {
  drawn: Drawn
  reel?: Reel
  /** What a text says and how, which in a subtitle changes with each word. */
  text?: TextBody
  /** When it is no longer needed. */
  until: number
}
/** How many times as large as now it gets to be: now it may be coming in, and very small. */
const growthOf = (oLayer: Layer, oOwn?: Layer): number =>
  oLayer.kind === 'adjust' ? 1 : Math.max(1, (oOwn && 'place' in oOwn ? oOwn.place.w * (oOwn.loop ? 1.1 : oOwn.enter?.kind === 'pop' ? 1.08 : 1) : 0) / oLayer.place.w, ...(oLayer.poses ?? []).map(({ place: oPlace }) => (oPlace?.w ?? 0) / oLayer.place.w))

export class FilmScene {
  private mHeld = new Map<string, Held>()
  private oRaw: WebGLTexture
  private oBack?: WebGLTexture
  private constructor(private oRenderer: Renderer, private oDoc: Doc, private oSize: Size, private oStop?: AbortSignal) {
    this.oRaw = oRenderer.clean(1, 1)
  }
  static async open(oDoc: Doc, oSize: Size, oCanvas?: HTMLCanvasElement | OffscreenCanvas, oStop?: AbortSignal): Promise<FilmScene> {
    const oScene = new FilmScene(new Renderer(oCanvas), oDoc, oSize, oStop)
    try {
      oScene.oRenderer.resize(oSize.w, oSize.h, true)
      const oSource = sourcesOf({ ...oDoc, layers: [] })[0]
      if (oSource) {
        const oDrawn: Drawn = { look: oSource.look }
        await pictureIn(oScene.oRenderer, oDrawn, oSource, oSize)
        oScene.oBack = oDrawn.texture
      }
      return oScene
    } catch (oError) {
      oScene.close()
      throw oError
    }
  }
  get canvas(): HTMLCanvasElement | OffscreenCanvas {
    return this.oRenderer.canvas
  }
  /** Gets ready what is seen in that document and is not ready yet, and lets go of what will not be seen again. */
  private async ready(aSources: DocSource[], fTime: number): Promise<void> {
    for (const oSource of aSources) {
      const { layer: oLayer } = oSource
      if (!oLayer) continue
      const oText = oLayer.kind === 'text' ? oLayer.text : undefined
      const oOwn = this.oDoc.layers.find(({ id: sId }) => sId === oLayer.id)!
      const oHeld = this.mHeld.get(oLayer.id)
      if (oHeld) {
        if (oHeld.text === oText) continue
        this.oRenderer.forget(oHeld.drawn.texture)
        oHeld.text = oText
        await pictureIn(this.oRenderer, oHeld.drawn, oSource, this.oSize, growthOf(oLayer, oOwn))
        continue
      }
      this.oStop?.throwIfAborted()
      const oDrawn = maskedIn(this.oRenderer, oSource, this.oSize)
      if (!isMoving(oLayer)) await pictureIn(this.oRenderer, oDrawn, oSource, this.oSize, growthOf(oLayer, oOwn))
      this.mHeld.set(oLayer.id, { drawn: oDrawn, text: oText, until: spanOf(this.oDoc, oOwn).to })
    }
    for (const [sId, oHeld] of this.mHeld)
      if (oHeld.until < fTime - 0.5) {
        this.drop(oHeld)
        this.mHeld.delete(sId)
      }
  }
  private drop({ drawn: { texture: oTexture, mask: oMask, around: oAround }, reel: oReel }: Held): void {
    if (oReel) this.oRenderer.forgetReel(oReel)
    else {
      this.oRenderer.forget(oTexture)
      this.oRenderer.forgetAround(oAround)
    }
    this.oRenderer.forget(oMask?.texture)
  }
  private film(sId: string, oFrame: VideoSample, fReach: number, oShape?: VideoSample): void {
    const oHeld = this.mHeld.get(sId)!
    const oOwn = this.oDoc.layers.find((oLayer) => oLayer.id === sId)!
    if (!oHeld.reel) {
      const fWide = oHeld.drawn.look.box.w * growthOf(oOwn)
      // In a change from one piece to another it is seen larger for a moment, and behind itself it covers the page
      oHeld.reel = reelFor(this.oRenderer, { w: oFrame.displayWidth, h: oFrame.displayHeight }, Math.ceil(Math.max(fWide, 1) * this.oSize.w), fReach > 0, this.oRaw)
      oHeld.drawn.texture = oHeld.reel.texture
    }
    this.oRenderer.film(oHeld.reel, oFrame.toCanvasImageSource() as TexImageSource, oFrame.rotation / 90, oFrame.flip, fReach, { ...mendOf(oOwn, oFrame.timestamp, aspectOf(this.oDoc)), shape: oShape?.toCanvasImageSource() as TexImageSource | undefined })
    oHeld.drawn.around = oHeld.reel.around
  }
  private paint(oSeen: Doc, aSources: DocSource[], mFrames: Map<string, VideoSample>): void {
    const aPages: PageOf[] = []
    const aOver: Drawn[] = []
    for (const { layer: oLayer, look: oLook, faded: oFaded } of aSources) {
      if (!oLayer) continue
      const oHeld = this.mHeld.get(oLayer.id)!
      const oFrame = mFrames.get(oLayer.id)
      if (oFrame) this.film(oLayer.id, oFrame, reachAround(oLook), mFrames.get(oLayer.id + SHAPE))
      if (oLayer.kind !== 'adjust' && !oHeld.drawn.texture) continue
      const oDrawn = { ...oHeld.drawn, look: oLook, faded: oFaded }
      if (isPiece(oLayer)) aPages.push({ drawn: oDrawn, ratio: oLayer.ratio })
      else aOver.push(oDrawn)
    }
    const fAspect = aspectOf(oSeen)
    const { back: oBack, film: oFilm } = oSeen
    this.oRenderer.draw([...pileUp(aPages, { texture: this.oBack, self: oBack?.kind === 'self' ? oBack.blur : undefined }, fAspect, oFilm?.now, (sColour) => this.oRenderer.plain(sColour)), ...aOver], { aspect: fAspect })
  }
  /** Goes through those instants. Each one is ready to be painted, and is painted only if it is asked for. */
  async *run(times: () => Iterable<number>): AsyncGenerator<() => void, void, unknown> {
    const aTimes = [...times()]
    let i = 0
    for await (const mFrames of framesOf(this.oDoc, aTimes)) {
      const fTime = aTimes[i++]
      const oSeen = seenAt(this.oDoc, fTime, true)
      const aSources = sourcesOf(oSeen)
      await this.ready(aSources, fTime)
      yield () => this.paint(oSeen, aSources, mFrames)
    }
  }
  /** Paints the beginning. */
  async first(): Promise<void> {
    for await (const show of this.run(() => [0])) show()
  }
  close(): void {
    for (const oHeld of this.mHeld.values()) this.drop(oHeld)
    this.mHeld.clear()
    this.oRenderer.dispose()
  }
}
