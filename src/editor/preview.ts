/* What is seen while editing. It works with copies of the photos at the size of the screen; when the view is
   enlarged and the hand stops, it brings the piece that is seen from the original, so that it is sharp. */

import { paintBack } from '../collage/back'
import { celled, lookIn, roomOf } from '../collage/collage'
import { penOf } from '../engine/colour'
import { aroundOf } from '../engine/export-photo'
import { maskSheet, paintStroke } from '../engine/mask'
import { intoLayer, overlap, PLAIN, seenThrough, WHOLE, type Box } from '../engine/recipe'
import { reachAround, Renderer, type Around, type Drawn, type Reel } from '../engine/renderer'
import { scanOf, SILENT } from '../engine/tone'
import { SHAPE } from '../film/shape'
import { mendOf } from '../film/mend'
import { aspectOf, faceOf, lookOf, masksPage, picturesIn, sheetRatio, toneOfLayer, type Back, type Doc, type Layer, type Mask, type DrawLayer, type PhotoLayer, type StickerLayer, type Stroke, type TextLayer } from '../project/model'
import { drawFixed, paintPass, type OpenFix, type Pass } from '../fill/patch'
import { asSeen, boxAround, fadedOf } from '../project/groups'
import { closeFixes, fillingFrom, openFixes, openPhoto } from '../project/photos'
import { boundsOf, grownIn, type Ink, type RubInk } from '../ink/ink'
import { sizeFor } from '../engine/sheets'
import { paintMark } from '../ink/paint'
import { paintSticker, type Dress } from '../sticker/sticker'
import { areReady, openFonts } from '../text/fonts'
import { layoutFor, marginOf, paintText } from '../text/paint'
import type { TextBody } from '../text/style'
import { pileUp, type PageOf } from '../film/joins'
import { isPiece } from '../film/strip'
import type { VideoSample } from 'mediabunny'
import { dotsUnder, LiveSheet, Patches, unitsUnder, type Grid } from './live'
import { paletteOf } from './palette'
import { viewOf, type Camera, type Size } from './view'

const COPY_SIDE = 2048
/** In a film, the longest side of each frame, and how many videos and photos that are not seen now are kept in case they are again. */
const FRAME_SIDE = 1920
const MOST_REELS = 5
const MOST_COPIES = 6
/** Side of the picture of a layer in the panel. */
const FACE = 112
export const SQUARE = 156
function squareOf(oFrom: OffscreenCanvas | HTMLCanvasElement, bWide: boolean): HTMLCanvasElement {
  const oSquare = document.createElement('canvas')
  oSquare.width = oSquare.height = SQUARE
  const iSide = Math.min(oFrom.width, oFrom.height)
  penOf(oSquare, bWide).drawImage(oFrom, (oFrom.width - iSide) / 2, (oFrom.height - iSide) / 2, iSide, iSide, 0, 0, SQUARE, SQUARE)
  return oSquare
}
const MASK_SIDE = 1536
const STILL = 260
interface Copy {
  texture: WebGLTexture
  /** What surrounds each of its points, for the controls that look at it. */
  around: Around
  /** What it lacks, for correcting it with one touch. */
  scan: number[]
  /** For the list of layers. */
  thumb: string
  /** A small square of it, for trying filters on. */
  square: HTMLCanvasElement
  w: number
  h: number
  /** Width of the original. */
  full: number
}
interface MaskCopy {
  mask: Mask
  sheet: OffscreenCanvas
  texture: WebGLTexture
}
interface Detail {
  texture: WebGLTexture
  part: Box
  /** What it was made for. Anything else and it no longer fits. */
  key: string
}

/** A text that is already painted, and the size it was painted at. */
interface TextCopy {
  text: TextBody
  texture: WebGLTexture
  wide: number
  filled: boolean
}
/** The same for a drawing, with its sheet at hand so that it can be rubbed out as the finger goes by. */
interface InkCopy {
  /** Those that are painted on it. None at all when what it has is no longer good. */
  marks: Ink[] | null
  sheet: HTMLCanvasElement
  texture: WebGLTexture
  /** Dots that each unit of the drawing takes up, and the piece of it that the sheet holds. */
  scale: number
  region: Box
}
/** A stroke that is still being made. It is painted on the screen, right above the layer it will be part of. */
export interface LiveInk {
  mark: Ink
  /** Above which layer. Without one, above all of them. */
  above?: string
  /** From the units of the drawing to those of the stage. */
  into: Grid
  opacity: number
  blend: Layer['blend']
}
/** A sticker that is already painted, and what is needed to paint it again: the piece of photo that it takes up, and its shape. */
interface StickerCopy {
  cut: string
  dress: Dress
  texture: WebGLTexture
  around: Around
  wide: number
}
interface Piece {
  photo: HTMLCanvasElement
  cut: HTMLCanvasElement
  thumb: string
}
/** From the units of a drawing to the dots of its sheet. */
const gridOn = ({ scale: fScale, region: { x, y } }: InkCopy): Grid => [fScale, 0, 0, fScale, -x * fScale, -y * fScale]
const TEXT_SIDE = 4096
const FILL_SIDE = 1600

export class Preview {
  doc: Doc = { w: 1, h: 1, layers: [] }
  camera: Camera = { x: 0, y: 0, zoom: 1 }
  /** Shows the first photo as it came. */
  original = false
  /** The layer whose mask is being painted, to tint what it hides. */
  veil = ''
  private oStage: Size = { w: 1, h: 1 }
  private fDots = 1
  private oRenderer: Renderer
  private mCopies = new Map<string, Copy>()
  /** The last copy that was seen of each layer. */
  private mFaces = new Map<string, string>()
  private oQueue: Promise<void> = Promise.resolve()
  /** Photos that could not be opened. */
  private oLost = new Set<string>()
  private oBack: { of: Back; aspect: number; texture: WebGLTexture } | null = null
  private mLoading = new Map<string, Promise<void>>()
  private mMasks = new Map<string, MaskCopy>()
  private mDetails = new Map<string, Detail>()
  private mTexts = new Map<string, TextCopy>()
  /** The photos that fill letters, which are painted and not handed to the chip. */
  private mFillings = new Map<string, HTMLCanvasElement | null>()
  private oPainted = document.createElement('canvas')
  /** The last frame of each video of a film. The one that was used last is at the end. */
  private mReels = new Map<string, { reel: Reel; clip: string }>()
  private oRaw: WebGLTexture | null = null
  /** Of the frame that is being seen, for trying filters on it and for putting it right. */
  private oSquares = new WeakMap<Layer, { square: HTMLCanvasElement; frame: number }>()
  private iFilmed = 0
  private mInks = new Map<string, InkCopy>()
  private mStickers = new Map<string, StickerCopy>()
  private mPieces = new Map<string, Promise<Piece> | Piece>()
  private oPatches: Patches
  private oLive: LiveSheet
  /** What is being rubbed out, and how much of it has been done. */
  private oRub: { layer: DrawLayer; mark: RubInk; shown: number } | null = null
  /** The photo in hand as a sheet, for copying parts of it while the finger goes by. */
  private oBench: { face: string; sheet: HTMLCanvasElement } | null = null
  private iFrame = 0
  private iStill = 0
  private iRound = 0
  private bGone = false
  /** While the crop is being decided, what is shown is not the document but a rehearsal of it. */
  rehearsing = false

  /** `oOver` is a clear sheet over the screen, for what is being drawn. */
  constructor(private oCanvas: HTMLCanvasElement, oOver: HTMLCanvasElement, private aStage: [number, number, number], private tell: { missing: (sWhy: string) => void; lost: () => void; ready: () => void }, private bWide = false) {
    this.oRenderer = new Renderer(oCanvas, bWide)
    this.oPatches = new Patches(this.oRenderer, bWide)
    const room = (): { w: number; h: number; dots: number; page: Box } => {
      const { x, y, zoom: fZoom } = this.camera
      const fSize = fZoom * this.fDots
      return { w: oCanvas.width, h: oCanvas.height, dots: this.fDots, page: { x: x * this.fDots, y: y * this.fDots, w: this.doc.w * fSize, h: this.doc.h * fSize } }
    }
    this.oLive = new LiveSheet(oOver, this.oRenderer, this.oPatches, bWide, room, () => this.paint())
    oCanvas.addEventListener('webglcontextlost', (oEvent) => {
      oEvent.preventDefault()
      if (!this.bGone) tell.lost()
    })
  }

  resize(oStage: Size): void {
    this.oStage = oStage
    this.fDots = Math.min(3, devicePixelRatio || 1)
    this.oRenderer.resize(Math.max(1, Math.round(oStage.w * this.fDots)), Math.max(1, Math.round(oStage.h * this.fDots)))
    this.paint()
  }
  show(oWhole: Doc): void {
    if (this.rehearsing) return
    const oDoc = asSeen(oWhole)
    this.doc = oDoc
    this.oRub = null
    for (const oLayer of oDoc.layers) if (oLayer.kind === 'photo' && !this.isFilmed(oLayer)) void this.load(oLayer)
    this.dropFaces()
    if (oDoc.film) this.dropUnseen()
    for (const [sLayer, oText] of this.mTexts) {
      if (oDoc.layers.some(({ id: sId }) => sId === sLayer)) continue
      this.oRenderer.forget(oText.texture)
      this.mTexts.delete(sLayer)
    }
    for (const [sLayer, oInk] of this.mInks) {
      if (oDoc.layers.some(({ id: sId }) => sId === sLayer)) continue
      this.oRenderer.forget(oInk.texture)
      this.mInks.delete(sLayer)
    }
    for (const [sLayer, oSticker] of this.mStickers) {
      if (oDoc.layers.some(({ id: sId }) => sId === sLayer)) continue
      this.oRenderer.forget(oSticker.texture)
      this.oRenderer.forgetAround(oSticker.around)
      this.mStickers.delete(sLayer)
    }
    this.paintSoon()
  }

  // ---- Films -----------------------------------------------------------------------------------

  /** In a film, what a video shows is given to it frame by frame. */
  private isFilmed(oLayer: Layer): oLayer is PhotoLayer & { clip: NonNullable<PhotoLayer['clip']> } {
    return !!this.doc.film && oLayer.kind === 'photo' && !!oLayer.clip
  }
  /** What a video shows from now on. */
  film(oLayer: Layer, oFrame: VideoSample, oShape?: VideoSample): void {
    if (this.bGone || oLayer.kind !== 'photo' || !oLayer.clip) return
    const fReach = reachAround(lookOf(oLayer, aspectOf(this.doc)))
    const [sClip] = oLayer.clip.parts
    let oHeld = this.mReels.get(oLayer.id)
    if (oHeld && oHeld.clip !== sClip) {
      this.oRenderer.forgetReel(oHeld.reel)
      oHeld = undefined
    }
    const bNew = !oHeld
    this.oRaw ??= this.oRenderer.clean(1, 1)
    const fScale = Math.min(1, FRAME_SIDE / Math.max(oFrame.displayWidth, oFrame.displayHeight))
    oHeld ??= { clip: sClip, reel: this.oRenderer.reel(Math.max(2, Math.round(oFrame.displayWidth * fScale)), Math.max(2, Math.round(oFrame.displayHeight * fScale)), fReach > 0, this.oRaw) }
    this.mReels.delete(oLayer.id)
    this.mReels.set(oLayer.id, oHeld)
    this.oRenderer.film(oHeld.reel, oFrame.toCanvasImageSource() as TexImageSource, oFrame.rotation / 90, oFrame.flip, fReach, this.original ? undefined : { ...mendOf(oLayer, oFrame.timestamp, aspectOf(this.doc)), shape: oShape?.toCanvasImageSource() as TexImageSource | undefined })
    this.iFilmed++
    if (bNew) this.tell.ready()
  }
  /** An instant of the film, with the frames of what moves in it. */
  showFrame(oSeen: Doc, mFrames: Map<string, VideoSample>): void {
    if (this.bGone || this.rehearsing) return
    this.doc = asSeen(oSeen)
    for (const oLayer of this.doc.layers) {
      const oFrame = mFrames.get(oLayer.id)
      if (oFrame) this.film(oLayer, oFrame, mFrames.get(oLayer.id + SHAPE))
      else if (oLayer.kind === 'photo' && !this.isFilmed(oLayer)) void this.load(oLayer)
    }
    this.paint()
  }
  /** A photo that is going to be seen soon. */
  warm(oLayer: PhotoLayer): void {
    if (!this.bGone) void this.load(oLayer)
  }
  /** One that is seen and has nothing to show yet: until it does, what there was stays on the screen. */
  private get waiting(): boolean {
    return !!this.doc.film && this.doc.layers.some((oLayer) => !oLayer.hidden && this.isFilmed(oLayer) && !this.mReels.has(oLayer.id))
  }
  private filmed(oLayer: PhotoLayer & { clip: NonNullable<PhotoLayer['clip']> }): Pick<Drawn, 'texture' | 'around'> | null {
    const oReel = this.mReels.get(oLayer.id)?.reel
    if (!oReel) return null
    // It has just been asked for something that looks at what is around each point
    const fReach = reachAround(lookOf(oLayer, aspectOf(this.doc)))
    if (fReach && !oReel.around) this.oRenderer.surround(oReel, fReach)
    return { texture: oReel.texture, around: oReel.around }
  }
  private dropUnseen(): void {
    const aSeen = new Set(this.doc.layers.map(({ id: sId }) => sId))
    for (const [sId, { reel: oReel }] of this.mReels) {
      if (this.mReels.size <= MOST_REELS) break
      if (aSeen.has(sId)) continue
      this.oRenderer.forgetReel(oReel)
      this.mReels.delete(sId)
    }
    const aFaces = new Set(this.doc.layers.flatMap((oLayer) => (oLayer.kind === 'photo' ? [faceOf(oLayer)] : [])))
    for (const [sFace, oCopy] of this.mCopies) {
      if (this.mCopies.size <= MOST_COPIES) break
      if (aFaces.has(sFace)) continue
      this.oRenderer.forget(oCopy.texture)
      this.oRenderer.forgetAround(oCopy.around)
      this.mCopies.delete(sFace)
    }
  }
  private squareOfFrame(oLayer: PhotoLayer): HTMLCanvasElement | undefined {
    if (!this.mReels.has(oLayer.id)) return undefined
    const oKnown = this.oSquares.get(oLayer)
    if (oKnown?.frame === this.iFilmed) return oKnown.square
    const fAspect = aspectOf(this.doc)
    const oBare: PhotoLayer = { ...oLayer, recipe: PLAIN, filter: undefined, mask: undefined, opacity: 100, blend: 'normal', place: { x: 0.5, y: 0.5, w: Math.max(1, oLayer.ratio / fAspect), turn: 0, flipX: oLayer.place.flipX, flipY: oLayer.place.flipY } }
    const oSquare = squareOf(this.snap(SQUARE * 2, [oBare]), this.bWide)
    this.oSquares.set(oLayer, { square: oSquare, frame: this.iFilmed })
    return oSquare
  }

  // ---- Pictures --------------------------------------------------------------------------------

  /** Keeps a copy the size of the screen of a photo that is already open, and closes it. */
  private take(sFace: string, oBitmap: ImageBitmap, aFixes: OpenFix[]): void {
    const fScale = Math.min(1, this.copySide / Math.max(oBitmap.width, oBitmap.height))
    const oSmall = new OffscreenCanvas(Math.max(1, Math.round(oBitmap.width * fScale)), Math.max(1, Math.round(oBitmap.height * fScale)))
    drawFixed(penOf(oSmall, this.bWide), oBitmap, aFixes, { x: 0, y: 0, w: oBitmap.width, h: oBitmap.height }, oSmall.width, oSmall.height)
    const oThumb = document.createElement('canvas')
    const fThumb = 108 / Math.min(oSmall.width, oSmall.height)
    oThumb.width = Math.round(oSmall.width * fThumb)
    oThumb.height = Math.round(oSmall.height * fThumb)
    oThumb.getContext('2d')!.drawImage(oSmall, 0, 0, oThumb.width, oThumb.height)
    const aPixels = oThumb.getContext('2d')!.getImageData(0, 0, oThumb.width, oThumb.height).data
    this.mCopies.set(sFace, { texture: this.oRenderer.upload(oSmall), around: aroundOf(this.oRenderer, oSmall), scan: scanOf(aPixels), square: squareOf(oSmall, this.bWide), thumb: oThumb.toDataURL('image/webp', 0.8), w: oSmall.width, h: oSmall.height, full: oBitmap.width })
    oSmall.width = oSmall.height = 1
    oBitmap.close()
    closeFixes(aFixes)
    this.paintSoon()
    this.tell.ready()
  }
  /** In a collage each photo is seen smaller, and there are many: smaller copies will do. */
  private get copySide(): number {
    const iCells = this.doc.grid?.cells.length ?? 1
    return iCells > 4 ? 1280 : iCells > 1 ? 1600 : COPY_SIDE
  }
  private load(oLayer: PhotoLayer): Promise<void> {
    const sFace = faceOf(oLayer)
    if (this.mCopies.has(sFace) || this.oLost.has(oLayer.picture)) return Promise.resolve()
    let oLoading = this.mLoading.get(sFace)
    if (!oLoading) {
      // One after another: several large photos open at once are more than a phone can take
      oLoading = this.oQueue.then(async () => {
        if (this.bGone) return
        const oBitmap = await openPhoto(oLayer.picture)
        const aFixes = await openFixes(oLayer.fixes)
        if (this.bGone) oBitmap.close()
        else this.take(sFace, oBitmap, aFixes)
      })
        .catch((oError: Error) => {
          // It is not waited for any more: what there is can be seen, and the layer can be taken away
          this.oLost.add(oLayer.picture)
          this.tell.missing(oError.message)
          this.tell.ready()
        })
        .finally(() => this.mLoading.delete(sFace))
      this.mLoading.set(sFace, (this.oQueue = oLoading))
    }
    return oLoading
  }
  /** The copy of a photo or, while the one with what has just been put right in it is being made, the one there was. */
  private copyOf(oLayer: PhotoLayer): Copy | undefined {
    const oCopy = this.mCopies.get(faceOf(oLayer))
    if (oCopy) this.mFaces.set(oLayer.id, faceOf(oLayer))
    return oCopy ?? this.mCopies.get(this.mFaces.get(oLayer.id) ?? '')
  }
  /** Each thing that is put right makes another copy of the photo: only the ones that are seen are kept. */
  private dropFaces(): void {
    const aSeen = new Set(this.doc.layers.flatMap((oLayer) => (oLayer.kind === 'photo' ? [faceOf(oLayer), this.mFaces.get(oLayer.id) ?? ''] : [])))
    for (const [sFace, oCopy] of this.mCopies) {
      if (!sFace.includes('+') || aSeen.has(sFace)) continue
      this.oRenderer.forget(oCopy.texture)
      this.oRenderer.forgetAround(oCopy.around)
      this.mCopies.delete(sFace)
    }
  }
  /** What a layer lacks. For one without a picture, what the picture under it all lacks. */
  scanFor(oLayer: Layer): number[] | undefined {
    const oPicture = oLayer.kind === 'photo' ? oLayer : this.doc.layers.find((oOne) => oOne.kind === 'photo')
    if (oPicture?.kind !== 'photo') return undefined
    if (!this.isFilmed(oPicture)) return this.copyOf(oPicture)?.scan
    const oSquare = this.squareOfFrame(oPicture)
    return oSquare && scanOf(oSquare.getContext('2d')!.getImageData(0, 0, SQUARE, SQUARE).data)
  }
  /** What a filter would be tried on: the photo of the layer or, if it has none, what is under it. */
  squareFor(oLayer: Layer): HTMLCanvasElement | undefined {
    if (oLayer.kind === 'text' || oLayer.kind === 'draw') return undefined
    if (oLayer.kind === 'sticker') {
      const oPiece = this.pieceOf(oLayer)
      return oPiece instanceof Promise ? undefined : squareOf(oPiece.photo, this.bWide)
    }
    if (oLayer.kind === 'photo') return this.isFilmed(oLayer) ? this.squareOfFrame(oLayer) : this.copyOf(oLayer)?.square
    const aUnder = this.doc.layers.slice(0, this.doc.layers.indexOf(oLayer)).filter((oOne) => !oOne.hidden)
    return this.loading ? undefined : squareOf(this.snap(SQUARE * 2, aUnder), this.bWide)
  }
  async thumbOf(oLayer: PhotoLayer): Promise<string | undefined> {
    await this.load(oLayer)
    return this.mCopies.get(faceOf(oLayer))?.thumb
  }
  get loading(): boolean {
    return this.waiting || this.doc.layers.some((oLayer) => oLayer.kind === 'photo' && !this.isFilmed(oLayer) && !oLayer.hidden && !this.oLost.has(oLayer.picture) && !this.copyOf(oLayer))
  }

  /** The colours that there are most of in the photo of the project. */
  palette(): string[] {
    const oFirst = this.doc.layers.find((oLayer) => oLayer.kind === 'photo')
    const oSquare = oFirst && this.squareFor(oFirst)
    return oSquare ? paletteOf(oSquare.getContext('2d')!.getImageData(0, 0, SQUARE, SQUARE).data) : []
  }
  /** What is being seen, as a sheet on which a colour can be read. */
  still(): HTMLCanvasElement {
    const oSheet = document.createElement('canvas')
    oSheet.width = this.oCanvas.width
    oSheet.height = this.oCanvas.height
    this.paint()
    oSheet.getContext('2d', { willReadFrequently: true })!.drawImage(this.oCanvas, 0, 0)
    return oSheet
  }

  // ---- Texts -----------------------------------------------------------------------------------

  /** Dots that the sheet of a text or of a drawing takes up on the screen from side to side. */
  private sheetWide(oLayer: TextLayer | DrawLayer | StickerLayer): number {
    const { box: oBox } = lookOf(oLayer, aspectOf(this.doc))
    return Math.max(8, Math.min(TEXT_SIDE, oBox.w * this.doc.w * this.camera.zoom * this.fDots))
  }
  /** A text is painted again when it changes, and when it is seen at another size. While it grows under the fingers,
      what there is will do. */
  private textOf(oLayer: TextLayer, bExact = false): WebGLTexture | undefined {
    const oKept = this.mTexts.get(oLayer.id)
    const fWide = this.sheetWide(oLayer)
    const fOff = oKept ? fWide / oKept.wide : 0
    const bSame = oKept?.text === oLayer.text && oKept.filled
    if (bSame && (bExact ? Math.abs(fOff - 1) < 0.002 : fOff < 1.6 && fOff > 0.3)) return oKept.texture
    if (!areReady(oLayer.text)) {
      void openFonts(oLayer.text).then(() => this.paintSoon())
      return oKept?.texture
    }
    const [sFilling] = picturesIn(oLayer)
    const oFilling = sFilling ? this.fillingOf(sFilling) : undefined
    paintText(oLayer.text, Math.round(fWide), this.bWide, oFilling ?? undefined, this.oPainted)
    const oTexture = this.oRenderer.upload(this.oPainted, oKept?.texture, true)
    this.mTexts.set(oLayer.id, { text: oLayer.text, texture: oTexture, wide: fWide, filled: !sFilling || oFilling !== undefined })
    return oTexture
  }
  // ---- Stickers --------------------------------------------------------------------------------

  private pieceOf({ picture: sPicture, cut: sCut, part: oPart }: StickerLayer): Promise<Piece> | Piece {
    let oPiece = this.mPieces.get(sCut)
    if (!oPiece) {
      oPiece = (async () => {
        const oBitmap = await openPhoto(sPicture)
        const oPhoto = document.createElement('canvas')
        const fScale = Math.min(1, FILL_SIDE / Math.max(oPart.w * oBitmap.width, oPart.h * oBitmap.height))
        oPhoto.width = Math.max(1, Math.round(oPart.w * oBitmap.width * fScale))
        oPhoto.height = Math.max(1, Math.round(oPart.h * oBitmap.height * fScale))
        penOf(oPhoto, this.bWide).drawImage(oBitmap, oPart.x * oBitmap.width, oPart.y * oBitmap.height, oPart.w * oBitmap.width, oPart.h * oBitmap.height, 0, 0, oPhoto.width, oPhoto.height)
        oBitmap.close()
        const oCut = await fillingFrom(sCut, FILL_SIDE, false)
        const oThumb = paintSticker({ ratio: oPhoto.width / oPhoto.height, dress: {}, margin: { x: 0, y: 0 } }, oPhoto, WHOLE, oCut, 120, false)
        const oMade = { photo: oPhoto, cut: oCut, thumb: oThumb.toDataURL() }
        this.mPieces.set(sCut, oMade)
        return oMade
      })()
      this.mPieces.set(sCut, oPiece)
      oPiece.then(() => this.paintSoon(), (oError: Error) => this.tell.missing(oError.message))
    }
    return oPiece
  }
  private stickerOf(oLayer: StickerLayer, bExact = false): StickerCopy | undefined {
    const oKept = this.mStickers.get(oLayer.id)
    const fWide = this.sheetWide(oLayer)
    const fOff = oKept ? fWide / oKept.wide : 0
    if (oKept?.dress === oLayer.dress && oKept.cut === oLayer.cut && (bExact ? Math.abs(fOff - 1) < 0.002 : fOff < 1.6 && fOff > 0.3)) return oKept
    const oPiece = this.pieceOf(oLayer)
    if (oPiece instanceof Promise) return oKept
    paintSticker(oLayer, oPiece.photo, WHOLE, oPiece.cut, Math.round(fWide), this.bWide, this.oPainted)
    if (oKept) this.oRenderer.forgetAround(oKept.around)
    const oNew = { cut: oLayer.cut, dress: oLayer.dress, texture: this.oRenderer.upload(this.oPainted, oKept?.texture, true), around: aroundOf(this.oRenderer, this.oPainted), wide: fWide }
    this.mStickers.set(oLayer.id, oNew)
    return oNew
  }
  async stickerThumb(oLayer: StickerLayer): Promise<string> {
    return (await this.pieceOf(oLayer)).thumb
  }

  // ---- Small pictures of them -----------------------------------------------------------------

  /** What some layers show together, from front to back, cut close around them. Nothing if there is nothing to see. */
  async faceOfAll(aFront: Layer[]): Promise<string> {
    const aLayers = [...aFront].reverse().filter(({ hidden: bHidden }) => !bHidden || aFront.length === 1)
    for (const oLayer of aLayers) await (oLayer.kind === 'photo' ? !this.isFilmed(oLayer) && this.load(oLayer) : oLayer.kind === 'sticker' ? this.pieceOf(oLayer) : oLayer.kind === 'text' ? openFonts(oLayer.text) : undefined)
    const oAround = boxAround(this.doc, aLayers)
    const oBox = oAround && overlap(oAround, WHOLE)
    if (!oBox || this.bGone || this.rehearsing || this.oLive.busy) return ''
    const fAspect = aspectOf(this.doc)
    const fSide = Math.max(oBox.w * fAspect, oBox.h) * 1.08
    const oView = { x: oBox.x + oBox.w / 2 - fSide / fAspect / 2, y: oBox.y + oBox.h / 2 - fSide / 2, w: fSide / fAspect, h: fSide }
    this.oRenderer.draw(aLayers.flatMap((oLayer) => (oLayer.kind === 'adjust' ? [] : (this.drawn({ ...oLayer, opacity: 100 }, false) ?? []))).map((oDrawn) => ({ ...oDrawn, faded: undefined })), { view: oView, aspect: fAspect })
    const oFace = document.createElement('canvas')
    oFace.width = oFace.height = FACE
    penOf(oFace, this.bWide).drawImage(this.oCanvas, 0, 0, FACE, FACE)
    this.paint()
    return oFace.toDataURL()
  }
  /** The start of a text, so that it can be read in so little room. */
  async faceOfText({ text: { words: sWords, style: oStyle } }: TextLayer): Promise<string> {
    const oBody: TextBody = { words: (sWords.trim().split(/\s+/)[0] || sWords).slice(0, 4), style: { ...oStyle, bend: 0, ...(oStyle.fill.kind === 'picture' && { fill: { kind: 'colour', colour: '#ffffff' } }) }, spans: [] }
    await openFonts(oBody)
    const oLayout = layoutFor(oBody)
    const { x, y } = marginOf(oBody, oLayout)
    const fWide = oLayout.wide + x * 2
    return paintText(oBody, Math.round(Math.min(FACE, (FACE * fWide) / (oLayout.high + y * 2))), false).toDataURL()
  }

  // ---- Drawings --------------------------------------------------------------------------------

  /** A new stroke is painted on top of the ones that there were: a drawing with a hundred takes no longer than one with two. */
  private inkOf(oLayer: DrawLayer, bExact = false): InkCopy {
    const { marks: aMarks, frame: oFrame } = oLayer
    const oKept = this.mInks.get(oLayer.id)
    const fScale = this.sheetWide(oLayer) / oFrame.w
    const fOff = oKept ? fScale / oKept.scale : 0
    const bFits = bExact ? Math.abs(fOff - 1) < 0.002 : fOff < 1.6 && fOff > 0.3
    if (oKept && oKept.marks === aMarks && bFits) return oKept
    const bMore = !!oKept?.marks && bFits && oKept.marks.length < aMarks.length && oKept.marks.every((oMark, i) => oMark === aMarks[i])
    if (oKept?.marks && bFits && oKept.marks.length > aMarks.length && aMarks.every((oMark, i) => oMark === oKept.marks![i])) return this.takeInk(oKept as InkCopy & { marks: Ink[] }, aMarks)
    const oNew = bMore ? this.growInk(oKept as InkCopy & { marks: Ink[] }, aMarks, oFrame) : this.startInk(aMarks, oFrame, fScale, oKept)
    if (bMore && oNew.sheet === oKept!.sheet) {
      // The sheet is the same one: the chip only needs to know what is new on it
      for (const oMark of aMarks.slice(oKept!.marks!.length)) {
        const oDots = this.dotsOf(oMark, oNew)
        if (oDots) this.oPatches.copy(oNew.texture, oNew.sheet, oDots, true)
      }
    } else this.oRenderer.upload(oNew.sheet, oNew.texture, true)
    this.mInks.set(oLayer.id, oNew)
    return oNew
  }
  /** Where a stroke is seen on the sheet, also if what it does is rub out. */
  private dotsOf(oMark: Ink, oCopy: InkCopy): Box | null {
    return dotsUnder(oMark.kind === 'rub' ? grownIn(oMark, 0) : boundsOf([oMark]), gridOn(oCopy), oCopy.sheet.width, oCopy.sheet.height)
  }
  /** Undoing takes the last strokes away: only the places where they were are painted again. */
  private takeInk(oCopy: InkCopy & { marks: Ink[] }, aMarks: Ink[]): InkCopy {
    for (const oGone of oCopy.marks.slice(aMarks.length)) {
      const oDots = this.dotsOf(oGone, oCopy)
      if (oDots) this.paintAgain(oCopy, oDots, aMarks, true)
    }
    oCopy.marks = aMarks
    return oCopy
  }
  /** Paints strokes on a piece of the sheet, and tells the chip. */
  private paintAgain(oCopy: InkCopy, oDots: Box, aMarks: Ink[], bClean: boolean): void {
    const oPen = penOf(oCopy.sheet, this.bWide)
    oPen.save()
    oPen.setTransform(1, 0, 0, 1, 0, 0)
    if (bClean) oPen.clearRect(oDots.x, oDots.y, oDots.w, oDots.h)
    oPen.beginPath()
    oPen.rect(oDots.x, oDots.y, oDots.w, oDots.h)
    oPen.clip()
    const aReach = aMarks.filter((oMark) => {
      const oOwn = this.dotsOf(oMark, oCopy)
      return oOwn && overlap(oOwn, oDots)
    })
    this.paintOn(oCopy, aReach, unitsUnder(oDots, gridOn(oCopy)))
    oPen.restore()
    this.oPatches.copy(oCopy.texture, oCopy.sheet, oDots, true)
  }
  private startInk(aMarks: Ink[], oFrame: Box, fAsked: number, oKept?: InkCopy): InkCopy {
    const { scale: fScale } = sizeFor(fAsked * oFrame.w, oFrame.w, oFrame.h)
    const oSheet = oKept?.sheet ?? document.createElement('canvas')
    oSheet.width = Math.ceil(oFrame.w * fScale)
    oSheet.height = Math.ceil(oFrame.h * fScale)
    const oNew: InkCopy = { marks: aMarks, sheet: oSheet, texture: oKept?.texture ?? this.oRenderer.upload(oSheet), scale: fScale, region: { x: oFrame.x, y: oFrame.y, w: oSheet.width / fScale, h: oSheet.height / fScale } }
    this.paintOn(oNew, aMarks)
    return oNew
  }
  private growInk({ marks: aWas, sheet: oWas, texture: oTexture, scale: fScale, region: oRegion }: InkCopy & { marks: Ink[] }, aMarks: Ink[], oFrame: Box): InkCopy {
    // In whole dots, so that what was painted is not touched, and with room for what comes next: whoever writes by
    // hand goes a little further with every letter
    const spare = (fLacks: number, iSide: number, iMost: number): number => (fLacks <= 0 ? 0 : Math.ceil(fLacks) + Math.max(0, Math.min(Math.round(iSide / 2) + 200, Math.round(iMost * 1.2 - iSide - fLacks))))
    const [iMostWide, iMostHigh] = [this.oCanvas.width, this.oCanvas.height]
    const iLeft = spare((oRegion.x - oFrame.x) * fScale, oWas.width, iMostWide)
    const iTop = spare((oRegion.y - oFrame.y) * fScale, oWas.height, iMostHigh)
    const w = oWas.width + iLeft + spare((oFrame.x + oFrame.w - oRegion.x - oRegion.w) * fScale, oWas.width + iLeft, iMostWide)
    const h = oWas.height + iTop + spare((oFrame.y + oFrame.h - oRegion.y - oRegion.h) * fScale, oWas.height + iTop, iMostHigh)
    let oSheet = oWas
    if (w !== oWas.width || h !== oWas.height) {
      oSheet = document.createElement('canvas')
      oSheet.width = w
      oSheet.height = h
      penOf(oSheet, this.bWide).drawImage(oWas, iLeft, iTop)
      oWas.width = oWas.height = 1
    }
    const oNew: InkCopy = { marks: aMarks, sheet: oSheet, texture: oTexture, scale: fScale, region: { x: oRegion.x - iLeft / fScale, y: oRegion.y - iTop / fScale, w: w / fScale, h: h / fScale } }
    this.paintOn(oNew, aMarks.slice(aWas.length))
    return oNew
  }
  private paintOn(oCopy: InkCopy, aMarks: Ink[], oNear?: Box): void {
    const oPen = penOf(oCopy.sheet, this.bWide)
    for (const oMark of aMarks) paintMark(oPen, oMark, (oOn) => oOn.setTransform(...gridOn(oCopy)), this.bWide, oNear)
  }
  /** Shows a stroke that is being made, or takes it off. */
  drawLive(oLive: LiveInk | null): void {
    if (!oLive) {
      this.oLive.end()
      return this.paintSoon()
    }
    const { mark: oMark, above: sAbove, into: oInto, opacity: fOpacity, blend: sBlend } = oLive
    const oTrace = { above: sAbove, into: oInto, opacity: fOpacity, blend: sBlend, points: () => (oMark.kind === 'shape' ? 0 : oMark.points.length / 2), changed: (iShown: number) => (oMark.kind === 'shape' ? boundsOf([oMark]) : grownIn(oMark, iShown)), paint: (oPen: OffscreenCanvasRenderingContext2D, base: (oOn: OffscreenCanvasRenderingContext2D) => void, oNear: Box) => paintMark(oPen, oMark, base, this.bWide, oNear) }
    this.oLive.show(oTrace, sBlend === 'normal' && !this.original && !this.rehearsing && this.isTop(sAbove))
  }
  /** Whether nothing that is seen is above a layer. */
  private isTop(sLayer?: string): boolean {
    const aSeen = this.doc.layers.filter((oLayer) => !oLayer.hidden)
    const oLast = aSeen.at(-1)
    return !aSeen.some(({ id: sId }) => sId === sLayer) || (oLast?.id === sLayer && !fadedOf(this.doc, oLast))
  }
  /** Nothing is going to be drawn for now. */
  restLive(): void {
    this.oLive.rest()
    this.paintSoon()
  }
  /** When it has what was last put right in it. */
  seen(oLayer: PhotoLayer): Promise<void> {
    return this.load(oLayer)
  }
  async layBench(oLayer: PhotoLayer): Promise<void> {
    const sFace = faceOf(oLayer)
    if (this.oBench?.face === sFace) return
    const oBitmap = await openPhoto(oLayer.picture)
    const aFixes = await openFixes(oLayer.fixes)
    const fScale = Math.min(1, COPY_SIDE / Math.max(oBitmap.width, oBitmap.height))
    const oSheet = this.oBench?.sheet ?? document.createElement('canvas')
    oSheet.width = Math.round(oBitmap.width * fScale)
    oSheet.height = Math.round(oBitmap.height * fScale)
    drawFixed(penOf(oSheet, this.bWide), oBitmap, aFixes, { x: 0, y: 0, w: oBitmap.width, h: oBitmap.height }, oSheet.width, oSheet.height)
    oBitmap.close()
    closeFixes(aFixes)
    this.oBench = { face: sFace, sheet: oSheet }
  }
  clearBench(): void {
    if (this.oBench) this.oBench.sheet.width = this.oBench.sheet.height = 1
    this.oBench = null
  }
  /** The photo, moved, where the finger has been so far. `aInto` takes a point of the photo to the stage, with its width as unit. */
  cloneLive(oLayer: PhotoLayer, oPass: Pass, oAway: { x: number; y: number }, aInto: LiveInk['into']): void {
    const { oBench } = this
    if (!oBench) return
    const { ratio: fRatio } = oLayer
    const aOnPage = (): number[] => oPass.points.map((fValue, i) => (i % 2 ? fValue / fRatio : fValue))
    this.oLive.show({
      above: oLayer.id, into: aInto, opacity: oLayer.opacity / 100, blend: oLayer.blend, tone: toneOfLayer(oLayer),
      points: () => oPass.points.length / 2,
      changed: (iShown) => grownIn({ kind: 'rub', points: aOnPage(), size: oPass.size }, iShown),
      paint: (oPen, base, oNear) => {
        base(oPen)
        paintPass(oPen, oPass, 1, 1 / fRatio, false, 0, oNear)
        oPen.globalCompositeOperation = 'source-in'
        oPen.drawImage(oBench.sheet, oAway.x, oAway.y / fRatio, 1, 1 / fRatio)
      },
    }, false)
  }
  /** Rubs out of a drawing what has just been gone over, without waiting for the end. */
  rubLive(oLayer: DrawLayer, oMark: RubInk): void {
    if (this.oRub?.mark !== oMark) this.oRub = { layer: oLayer, mark: oMark, shown: 0 }
    this.paintSoon()
  }
  private rubNow(): void {
    const { oRub } = this
    if (!oRub || oRub.shown === oRub.mark.points.length / 2) return
    const oCopy = this.inkOf(oRub.layer)
    const { sheet: oSheet } = oCopy
    const oDots = dotsUnder(grownIn(oRub.mark, oRub.shown), gridOn(oCopy), oSheet.width, oSheet.height)
    oRub.shown = oRub.mark.points.length / 2
    if (oDots) this.paintAgain(oCopy, oDots, [oRub.mark], false)
  }
  /** What was being rubbed out is left as it was. */
  spoilInk(sLayer: string): void {
    const oCopy = this.mInks.get(sLayer)
    this.oRub = null
    if (oCopy) oCopy.marks = null
    this.paintSoon()
  }

  private fillingOf(sPicture: string): HTMLCanvasElement | null | undefined {
    if (this.mFillings.has(sPicture)) return this.mFillings.get(sPicture) ?? undefined
    this.mFillings.set(sPicture, null)
    void fillingFrom(sPicture, FILL_SIDE, this.bWide).then(
      (oSheet) => {
        this.mFillings.set(sPicture, oSheet)
        this.paintSoon()
      },
      (oError: Error) => this.tell.missing(oError.message),
    )
    return undefined
  }

  // ---- Masks -----------------------------------------------------------------------------------

  private maskOf(oLayer: Layer): MaskCopy | undefined {
    const oMask = oLayer.mask
    const oKept = this.mMasks.get(oLayer.id)
    if (!oMask) return undefined
    if (oKept?.mask === oMask) return oKept
    // Only the way round changed: the sheet is the same
    if (oKept && oKept.mask.strokes === oMask.strokes && oKept.mask.ramp === oMask.ramp && oKept.mask.from === oMask.from) {
      oKept.mask = oMask
      return oKept
    }
    const oSheet = maskSheet(oMask, sheetRatio(oLayer, this.doc), MASK_SIDE, oKept?.sheet)
    const oNew = { mask: oMask, sheet: oSheet, texture: this.oRenderer.upload(oSheet, oKept?.texture) }
    this.mMasks.set(oLayer.id, oNew)
    return oNew
  }
  /** Paints a stroke that is still being made, from the point `iFrom` on, without waiting for it to end. */
  paintLive(oLayer: Layer, oMask: Mask, oStroke: Stroke, iFrom: number): void {
    const oCopy = this.maskOf({ ...oLayer, mask: oMask })!
    const { sheet: oSheet } = oCopy
    paintStroke(oSheet.getContext('2d', { alpha: false })!, oStroke, iFrom)
    // In widths of the sheet both ways
    const aPoints = oStroke.points.slice(Math.max(0, iFrom - 1) * 2).map((fValue, i) => (i % 2 ? (fValue * oSheet.height) / oSheet.width : fValue))
    const oDots = dotsUnder(grownIn({ kind: 'rub', points: aPoints, size: oStroke.size }, 0), [oSheet.width, 0, 0, oSheet.width, 0, 0], oSheet.width, oSheet.height)
    if (oDots) this.oPatches.copy(oCopy.texture, oSheet, oDots)
    this.paintSoon()
  }
  /** What was painted live is now the mask of the layer: there is no need to paint it again. */
  adopt(sLayer: string, oMask: Mask): void {
    const oCopy = this.mMasks.get(sLayer)
    if (oCopy) oCopy.mask = oMask
  }
  /** What was painted live is thrown away. */
  spoil(sLayer: string): void {
    const oCopy = this.mMasks.get(sLayer)
    if (oCopy) this.oRenderer.forget(oCopy.texture)
    this.mMasks.delete(sLayer)
    this.paintSoon()
  }

  // ---- Drawing ---------------------------------------------------------------------------------

  paintSoon(): void {
    if (!this.iFrame && !this.bGone) this.iFrame = requestAnimationFrame(() => this.paint())
  }
  private drawn(oLayer: Layer, bDetail: boolean): Drawn | null {
    const oLook = lookIn(this.doc, oLayer)
    const oMask = this.maskOf(oLayer)
    const oShared = { look: oLook, faded: fadedOf(this.doc, oLayer), mask: oMask && { texture: oMask.texture, inverse: oMask.mask.inverse, page: masksPage(oLayer) } }
    if (oLayer.kind === 'adjust') return oShared
    if (oLayer.kind === 'text') {
      const oTexture = this.textOf(oLayer)
      return oTexture ? { ...oShared, texture: oTexture } : null
    }
    if (oLayer.kind === 'sticker') {
      const oSticker = this.stickerOf(oLayer)
      return oSticker ? { ...oShared, texture: oSticker.texture, around: oSticker.around } : null
    }
    if (oLayer.kind === 'draw') {
      const { frame: oFrame } = oLayer
      const { texture: oTexture, region: oRegion } = this.inkOf(oLayer)
      return { ...oShared, texture: oTexture, part: { x: (oRegion.x - oFrame.x) / oFrame.w, y: (oRegion.y - oFrame.y) / oFrame.h, w: oRegion.w / oFrame.w, h: oRegion.h / oFrame.h } }
    }
    if (this.isFilmed(oLayer)) {
      const oFrame = this.filmed(oLayer)
      return oFrame && { ...oShared, ...oFrame }
    }
    const oCopy = this.copyOf(oLayer)
    if (!oCopy) return null
    const oDetail = bDetail ? this.mDetails.get(oLayer.id) : undefined
    const oDrawn = { ...oShared, around: oCopy.around }
    return oDetail?.key === this.keyOf(oLayer) ? { ...oDrawn, texture: oDetail.texture, part: oDetail.part } : { ...oDrawn, texture: oCopy.texture }
  }
  /** What is behind everything, if the project has something there. */
  private backDrawn(): Drawn[] {
    const { back: oBack } = this.doc
    const fAspect = aspectOf(this.doc)
    if (!oBack) return []
    if (this.oBack?.of !== oBack || this.oBack.aspect !== fAspect) {
      const oPhoto = oBack.kind === 'soft' ? this.fillingOf(oBack.picture) : undefined
      // While its photo is being opened, the one that there was
      if (oBack.kind !== 'soft' || oPhoto) this.oBack = { of: oBack, aspect: fAspect, texture: this.oRenderer.upload(paintBack(oBack, fAspect, this.bWide, oPhoto ?? undefined), this.oBack?.texture) }
    }
    return this.oBack ? [{ texture: this.oBack.texture, look: { box: WHOLE, opacity: 1, blend: 'normal', tone: SILENT } }] : []
  }
  /** In a film, the pieces that are seen go each one on its own page, with the change from one to the other. */
  private filmPile(bDetail: boolean): Drawn[] {
    const { layers: aLayers, film: oFilm, back: oBack } = this.doc
    const plain = (oLayer: Layer): Layer => (this.original ? ({ ...oLayer, recipe: PLAIN, filter: undefined, mask: undefined, opacity: 100, blend: 'normal' } as Layer) : oLayer)
    const aPages = aLayers.filter(isPiece).flatMap((oPiece): PageOf[] => this.drawnOne(plain(oPiece), bDetail).map((oDrawn) => ({ drawn: oDrawn, ratio: oPiece.ratio })))
    const aPieces = pileUp(aPages, { texture: this.backDrawn()[0]?.texture, self: oBack?.kind === 'self' ? oBack.blur : undefined }, aspectOf(this.doc), oFilm?.now, (sColour) => this.oRenderer.plain(sColour))
    if (this.original) return aPieces
    const oLive = bDetail ? this.liveDrawn() : undefined
    const sAbove = this.oLive.among?.above
    const aOver = aLayers.filter((oLayer) => !isPiece(oLayer) && !oLayer.hidden)
    const bUnder = !!oLive && !!sAbove && aLayers.some((oLayer) => isPiece(oLayer) && oLayer.id === sAbove)
    return [...aPieces, ...(bUnder ? [oLive] : []), ...aOver.flatMap((oLayer) => [...this.drawnOne(oLayer, bDetail), ...(oLive && oLayer.id === sAbove ? [oLive] : [])]), ...(oLive && !bUnder && !aOver.some(({ id: sId }) => sId === sAbove) ? [oLive] : [])]
  }
  private pile(bDetail: boolean): Drawn[] {
    if (this.doc.film) return this.filmPile(bDetail)
    if (this.original) {
      const oFirst = this.doc.layers.find((oLayer) => oLayer.kind === 'photo')
      const aPhotos = this.doc.grid ? celled(this.doc) : oFirst?.kind === 'photo' ? [oFirst] : []
      return [...this.backDrawn(), ...aPhotos.flatMap((oLayer) => this.drawnOne({ ...oLayer, recipe: PLAIN, filter: undefined, mask: undefined, opacity: 100, blend: 'normal' }, bDetail))]
    }
    const aLayers = this.doc.layers.filter((oLayer) => !oLayer.hidden)
    const oLive = bDetail ? this.liveDrawn() : undefined
    const iLive = oLive ? aLayers.findIndex(({ id: sId }) => sId === this.oLive.among?.above) : -1
    return [...this.backDrawn(), ...aLayers.flatMap((oLayer, iLayer) => [...(this.drawnOne(oLayer, bDetail)), ...(oLive && iLayer === iLive ? [oLive] : [])]), ...(oLive && iLive < 0 ? [oLive] : [])]
  }
  private drawnOne(oLayer: Layer, bDetail: boolean): Drawn[] {
    const oDrawn = this.drawn(oLayer, bDetail)
    return oDrawn ? [oDrawn] : []
  }
  private liveDrawn(): Drawn | undefined {
    const { among: oAmong, texture: oTexture } = this.oLive
    if (!oAmong || !oTexture) return undefined
    return { texture: oTexture, faded: fadedOf(this.doc, this.doc.layers.find(({ id: sId }) => sId === oAmong.above)), look: { box: viewOf(this.camera, this.doc, this.oStage), opacity: oAmong.opacity, blend: oAmong.blend, tone: oAmong.tone ?? SILENT } }
  }
  paint(): void {
    cancelAnimationFrame(this.iFrame)
    this.iFrame = 0
    if (this.bGone || this.waiting) return
    this.rubNow()
    const oVeiled = this.doc.layers.find((oLayer) => oLayer.id === this.veil)
    this.oRenderer.draw(this.pile(true), {
      view: viewOf(this.camera, this.doc, this.oStage),
      aspect: aspectOf(this.doc),
      screen: { stage: this.aStage, square: this.rehearsing ? 0 : 8 * this.fDots, veil: oVeiled && this.veiled(oVeiled) },
    })
    this.oLive.settled()
    clearTimeout(this.iStill)
    this.iStill = window.setTimeout(() => void this.sharpen(), STILL)
  }

  /** What tints the part that a mask hides: the layer or, when the mask is of the page, all of it. */
  private veiled(oLayer: Layer): Drawn | undefined {
    const oMask = this.maskOf(oLayer)
    if (!oMask) return undefined
    return { look: masksPage(oLayer) ? { ...lookOf(oLayer, 1), box: WHOLE, turn: 0, leanX: 0, leanY: 0 } : lookIn(this.doc, oLayer), mask: { texture: oMask.texture, inverse: oMask.mask.inverse, page: masksPage(oLayer) } }
  }

  /** The whole document, or some of its layers, in a small picture of its own. */
  snap(iLongest: number, aLayers?: Layer[], oInto?: HTMLCanvasElement): HTMLCanvasElement {
    const { w, h } = this.doc
    const fScale = Math.min(1, iLongest / Math.max(w, h))
    const oSmall = oInto ?? document.createElement('canvas')
    oSmall.width = Math.max(1, Math.round(w * fScale))
    oSmall.height = Math.max(1, Math.round(h * fScale))
    if (this.bGone) return oSmall
    const aDrawn = aLayers ? aLayers.flatMap((oLayer) => this.drawn(oLayer, false) ?? []) : this.pile(false)
    this.oRenderer.draw(aDrawn, { view: WHOLE, aspect: aspectOf(this.doc) })
    penOf(oSmall, this.bWide).drawImage(this.oCanvas, 0, 0, oSmall.width, oSmall.height)
    // The screen is not refreshed until this ends, so nobody sees the change
    this.paint()
    return oSmall
  }

  /** Shows a document that is not the one of the project, from where it is asked. */
  rehearse(oDoc: Doc, oCamera: Camera): void {
    this.rehearsing = true
    this.doc = asSeen(oDoc)
    this.camera = oCamera
    this.paintSoon()
  }

  // ---- Detail ----------------------------------------------------------------------------------

  private keyOf(oLayer: Layer): string {
    return oLayer.kind === 'photo' ? JSON.stringify([faceOf(oLayer), oLayer.place, this.camera, this.oStage]) : ''
  }
  private async sharpen(): Promise<void> {
    const iRound = ++this.iRound
    // With a finger on the glass it can wait: when it is lifted there is another frame, and this comes after it
    if (this.rehearsing || this.oLive.busy) return
    const fAspect = aspectOf(this.doc)
    const oSight = overlap(viewOf(this.camera, this.doc, this.oStage), WHOLE)
    for (const [sLayer, oDetail] of this.mDetails) {
      const oLayer = this.doc.layers.find(({ id: sId }) => sId === sLayer)
      if (oLayer && this.keyOf(oLayer) === oDetail.key) continue
      this.oRenderer.forget(oDetail.texture)
      this.mDetails.delete(sLayer)
    }
    if (!oSight) return
    // Letters and drawings, at the size at which they have stayed
    for (const oLayer of this.doc.layers) {
      if (oLayer.hidden) continue
      if (oLayer.kind === 'text' && areReady(oLayer.text)) {
        const oWas = this.mTexts.get(oLayer.id)
        this.textOf(oLayer, true)
        if (this.mTexts.get(oLayer.id) !== oWas) this.paintSoon()
      } else if (oLayer.kind === 'draw' && !this.oRub) {
        const oWas = this.mInks.get(oLayer.id)
        if (this.inkOf(oLayer, true) !== oWas) this.paintSoon()
      } else if (oLayer.kind === 'sticker') {
        const oWas = this.mStickers.get(oLayer.id)
        if (this.stickerOf(oLayer, true) !== oWas) this.paintSoon()
      }
    }
    for (const oLayer of this.doc.layers) {
      if (oLayer.kind !== 'photo' || oLayer.hidden || this.isFilmed(oLayer) || this.mDetails.has(oLayer.id)) continue
      const oCopy = this.copyOf(oLayer)
      const fNeeded = oLayer.place.w * this.doc.w * this.camera.zoom * this.fDots
      if (!oCopy || oCopy.full <= oCopy.w || fNeeded < oCopy.w * 1.1) continue
      const oLook = lookIn(this.doc, oLayer)
      const oShown = overlap(oSight, roomOf(oLook, fAspect))
      const oPart = oShown && seenThrough(intoLayer(oLook, fAspect), oShown)
      if (!oPart) continue
      const sKey = this.keyOf(oLayer)
      const oBitmap = await openPhoto(oLayer.picture).catch(() => null)
      if (!oBitmap) continue
      const aFixes = await openFixes(oLayer.fixes).catch(() => [])
      if (this.bGone || iRound !== this.iRound) {
        oBitmap.close()
        closeFixes(aFixes)
        return
      }
      // And a little around it, for the controls that look at the neighbours
      const iRim = Math.ceil(Math.max(oBitmap.width, oBitmap.height) * 0.01)
      const iLeft = Math.max(0, Math.floor(oPart.x * oBitmap.width) - iRim)
      const iTop = Math.max(0, Math.floor(oPart.y * oBitmap.height) - iRim)
      const iWide = Math.min(oBitmap.width - iLeft, Math.ceil(oPart.w * oBitmap.width) + iRim * 2)
      const iHigh = Math.min(oBitmap.height - iTop, Math.ceil(oPart.h * oBitmap.height) + iRim * 2)
      const fScale = Math.min(1, fNeeded / oBitmap.width, 4096 / Math.max(iWide, iHigh))
      const oPiece = new OffscreenCanvas(Math.max(1, Math.round(iWide * fScale)), Math.max(1, Math.round(iHigh * fScale)))
      drawFixed(penOf(oPiece, this.bWide), oBitmap, aFixes, { x: iLeft, y: iTop, w: iWide, h: iHigh }, oPiece.width, oPiece.height)
      const oReal = { x: iLeft / oBitmap.width, y: iTop / oBitmap.height, w: iWide / oBitmap.width, h: iHigh / oBitmap.height }
      oBitmap.close()
      closeFixes(aFixes)
      this.mDetails.set(oLayer.id, { texture: this.oRenderer.upload(oPiece), part: oReal, key: sKey })
      oPiece.width = oPiece.height = 1
      this.paintSoon()
    }
  }

  dispose(): void {
    this.bGone = true
    cancelAnimationFrame(this.iFrame)
    clearTimeout(this.iStill)
    this.oRenderer.dispose()
  }
}
