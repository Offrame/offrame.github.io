/* Draws layers with the graphics chip. It keeps no picture of its own: whoever asks owns the textures. */

import { inset, spotsOf, type Shape } from '../collage/grid'
import { widen } from './colour'
import { BLENDS, CORNERS, follow, intoLayer, ontoDoc, WHOLE, type Blend, type Box, type Spot, type Stand } from './recipe'
import { BLUR, CALM, COPY, CUT, LAYER, MEASURE, SHOW, SPLIT, STAND, VERTEX } from './shaders'
import { CURVE_STEPS, isSilent, looksAround, SHARP_STEP, type Tone } from './tone'

export type Picture = TexImageSource
/** A way of covering what is under a layer. `size` goes from 0 to 100. */
export interface Cover {
  kind: 'mosaic' | 'blur' | 'solid'
  size: number
  colour: string
}
/** Side of each square of a mosaic, as a fraction of the longest side of the page. */
export const cellOf = ({ size: iSize }: Cover): number => 0.007 + (iSize / 100) * 0.06
/** How much further than usual what surrounds a point has to reach for it to be covered. */
const coverReach = (oCover: Cover): number => (oCover.kind === 'mosaic' ? cellOf(oCover) / 0.055 : 0.25 + (oCover.size / 100) * 2.4)
/** What a layer has to know of what surrounds each point before it is painted: how far it has to look, or nothing. */
export const reachAround = ({ tone: oTone, cover: oCover }: Look): number => (oCover ? (oCover.kind === 'solid' ? 0 : coverReach(oCover)) : looksAround(oTone) ? 1 : 0)
export interface Look extends Stand {
  /** What it is seen through: a shape with straight sides, in heights of the page, whose corners may be round. */
  clip?: Shape
  cover?: Cover
  opacity: number
  blend: Blend
  tone: Tone
  /** Longest side of the layer divided by its width and by its height: what is fine has the same size both ways. */
  span?: [number, number]
}
/** What surrounds each point of a picture, worked out once and used for as long as the picture is the same. */
export interface Around {
  zones: WebGLTexture
  soft: WebGLTexture
}
export interface Drawn {
  /** Without a texture, the layer changes what is under it instead of covering it. */
  texture?: WebGLTexture
  look: Look
  around?: Around
  /** The piece of the layer that the texture holds. */
  part?: Box
  /** One that is of the page stays where it is when the layer moves. */
  mask?: { texture: WebGLTexture; inverse: boolean; page?: boolean }
  /** The group that it is in, when what all of them do together is seen only in part. */
  faded?: Faded
}
/** Those of a group go one after another. */
export interface Faded {
  id: string
  /** From 0 to 1. */
  share: number
}
export interface View {
  /** The piece of the document that the canvas shows. */
  view?: Box
  /** Width of the document divided by its height. */
  aspect?: number
  /** What was already painted. Without it, it starts from nothing. */
  backdrop?: Picture
  /** On the screen of the editor: the stage around, squares behind what is see-through and, if asked, the veil of a mask. */
  screen?: { stage: [number, number, number]; square: number; veil?: Drawn }
}
interface Sheet {
  texture: WebGLTexture
  frame: WebGLFramebuffer
  w: number
  h: number
}
interface Program {
  program: WebGLProgram
  at: (sName: string) => WebGLUniformLocation | null
}
/** Where the frames of a video go one after another, already as they are going to be seen. */
export interface Reel {
  texture: WebGLTexture
  around?: Around
  raw: WebGLTexture
  /** Others use the same one, one after another. */
  lent?: boolean
  sheets: Sheet[]
  /** For taking its noise away: the frame as it came, and how it was the last time, twice. */
  calm?: Sheet[]
  /** For cutting something out of it: its shape, and the frame before it is cut. */
  cut?: { shape: WebGLTexture; whole: Sheet }
}
/** What is done to each frame before anything else. */
export interface Mend {
  /** Where each point comes from: see `Move`. */
  move?: [number, number, number, number]
  /** How much of its noise goes away, from 0 to 1. */
  calm?: number
  /** What is left of it, in shades of grey, as it came with the frame. */
  shape?: Picture
}
const MOST_CORNERS = 8
/** Longest side of the small copy on which the surroundings are worked out. */
export const SMALL = 400

export class Renderer {
  readonly canvas: OffscreenCanvas | HTMLCanvasElement
  readonly gl: WebGL2RenderingContext
  private mPrograms = new Map<string, Program>()
  private oFull: WebGLTexture
  private oCurve: WebGLTexture
  private aCurve: Float32Array | undefined
  private aSheets: Sheet[] = []
  /** The whole document in small, which is what an adjustment layer looks at. */
  private aSmall: Sheet[] = []
  private bFine: boolean
  private mPlain = new Map<string, WebGLTexture>()

  constructor(oCanvas: OffscreenCanvas | HTMLCanvasElement = new OffscreenCanvas(1, 1), readonly wide = false) {
    this.canvas = oCanvas
    const oGl = oCanvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null
    if (!oGl) throw new Error('Este navegador no deja usar el chip gráfico.')
    this.gl = oGl
    widen(oGl, wide)
    // With more than 256 steps, the zones of a sky do not come out in bands
    this.bFine = !!oGl.getExtension('EXT_color_buffer_float') || !!oGl.getExtension('EXT_color_buffer_half_float')
    oGl.bindBuffer(oGl.ARRAY_BUFFER, oGl.createBuffer())
    oGl.bufferData(oGl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), oGl.STATIC_DRAW)
    oGl.enableVertexAttribArray(0)
    oGl.vertexAttribPointer(0, 2, oGl.FLOAT, false, 0, 0)
    oGl.pixelStorei(oGl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    // What a layer without a mask uses: everything is shown
    this.oFull = this.blank(0, 0)
    oGl.texImage2D(oGl.TEXTURE_2D, 0, oGl.RGBA8, 1, 1, 0, oGl.RGBA, oGl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]))
    this.oCurve = this.blank(0, 0)
    oGl.texImage2D(oGl.TEXTURE_2D, 0, oGl.RGBA16F, CURVE_STEPS, 1, 0, oGl.RGBA, oGl.FLOAT, new Float32Array(CURVE_STEPS * 4))
    this.resize(oCanvas.width, oCanvas.height, true)
  }

  private program(sFragment: string): Program {
    const oKept = this.mPrograms.get(sFragment)
    if (oKept) return oKept
    const oGl = this.gl
    const oProgram = oGl.createProgram()
    for (const [iKind, sSource] of [[oGl.VERTEX_SHADER, VERTEX], [oGl.FRAGMENT_SHADER, sFragment]] as const) {
      const oShader = oGl.createShader(iKind)
      if (!oShader) throw new Error('El chip gráfico no responde.')
      oGl.shaderSource(oShader, sSource)
      oGl.compileShader(oShader)
      if (!oGl.getShaderParameter(oShader, oGl.COMPILE_STATUS)) throw new Error(oGl.getShaderInfoLog(oShader) ?? 'El dibujo no compila.')
      oGl.attachShader(oProgram, oShader)
    }
    oGl.bindAttribLocation(oProgram, 0, 'aCorner')
    oGl.linkProgram(oProgram)
    if (!oGl.getProgramParameter(oProgram, oGl.LINK_STATUS)) throw new Error(oGl.getProgramInfoLog(oProgram) ?? 'El dibujo no enlaza.')
    const mPlaces = new Map<string, WebGLUniformLocation | null>()
    const oNew: Program = {
      program: oProgram,
      at: (sName) => {
        if (!mPlaces.has(sName)) mPlaces.set(sName, oGl.getUniformLocation(oProgram, sName))
        return mPlaces.get(sName) ?? null
      },
    }
    this.mPrograms.set(sFragment, oNew)
    return oNew
  }

  private blank(iWide: number, iHigh: number, bFine = false): WebGLTexture {
    const oGl = this.gl
    const oTexture = oGl.createTexture()
    oGl.activeTexture(oGl.TEXTURE0)
    oGl.bindTexture(oGl.TEXTURE_2D, oTexture)
    for (const [iName, iValue] of [[oGl.TEXTURE_MIN_FILTER, oGl.LINEAR], [oGl.TEXTURE_MAG_FILTER, oGl.LINEAR], [oGl.TEXTURE_WRAP_S, oGl.CLAMP_TO_EDGE], [oGl.TEXTURE_WRAP_T, oGl.CLAMP_TO_EDGE]] as const)
      oGl.texParameteri(oGl.TEXTURE_2D, iName, iValue)
    if (iWide) oGl.texImage2D(oGl.TEXTURE_2D, 0, bFine ? oGl.RGBA16F : oGl.RGBA8, iWide, iHigh, 0, oGl.RGBA, bFine ? oGl.HALF_FLOAT : oGl.UNSIGNED_BYTE, null)
    return oTexture
  }
  private sheet(iWide: number, iHigh: number, bFine = false): Sheet {
    const oGl = this.gl
    const oTexture = this.blank(iWide, iHigh, bFine)
    const oFrame = oGl.createFramebuffer()
    oGl.bindFramebuffer(oGl.FRAMEBUFFER, oFrame)
    oGl.framebufferTexture2D(oGl.FRAMEBUFFER, oGl.COLOR_ATTACHMENT0, oGl.TEXTURE_2D, oTexture, 0)
    return { texture: oTexture, frame: oFrame, w: iWide, h: iHigh }
  }
  private drop(aSheets: Sheet[], bKeepTexture = false): void {
    for (const oSheet of aSheets) {
      this.gl.deleteFramebuffer(oSheet.frame)
      if (!bKeepTexture) this.gl.deleteTexture(oSheet.texture)
    }
  }

  /** The two sheets where layers pile up are remade only when the size changes. */
  resize(iWide: number, iHigh: number, bForce = false): void {
    if (!bForce && this.canvas.width === iWide && this.canvas.height === iHigh) return
    this.canvas.width = iWide
    this.canvas.height = iHigh
    this.drop(this.aSheets)
    this.aSheets = [this.sheet(iWide, iHigh), this.sheet(iWide, iHigh)]
  }

  /** Puts a picture in the chip, or changes the one a texture holds. With smaller copies of it, what has fine
      lines, such as letters, stays clean when it is seen small. */
  upload(oPicture: Picture, oTexture: WebGLTexture = this.blank(0, 0), bCopies = false): WebGLTexture {
    const oGl = this.gl
    this.hold(0, oTexture)
    oGl.texImage2D(oGl.TEXTURE_2D, 0, oGl.RGBA8, oGl.RGBA, oGl.UNSIGNED_BYTE, oPicture)
    if (bCopies) {
      oGl.texParameteri(oGl.TEXTURE_2D, oGl.TEXTURE_MIN_FILTER, oGl.LINEAR_MIPMAP_LINEAR)
      oGl.generateMipmap(oGl.TEXTURE_2D)
    }
    return oTexture
  }
  /** A sheet of one colour. */
  plain(sColour: string): WebGLTexture {
    let oTexture = this.mPlain.get(sColour)
    if (!oTexture) {
      const oSheet = new OffscreenCanvas(1, 1)
      const oPen = oSheet.getContext('2d')!
      oPen.fillStyle = sColour
      oPen.fillRect(0, 0, 1, 1)
      this.mPlain.set(sColour, (oTexture = this.upload(oSheet)))
    }
    return oTexture
  }
  /** A clear texture, to be filled in piece by piece. */
  clean(iWide: number, iHigh: number, oTexture: WebGLTexture = this.blank(0, 0)): WebGLTexture {
    const oGl = this.gl
    this.hold(0, oTexture)
    oGl.texImage2D(oGl.TEXTURE_2D, 0, oGl.RGBA8, iWide, iHigh, 0, oGl.RGBA, oGl.UNSIGNED_BYTE, null)
    return oTexture
  }
  /** Changes a piece of what a texture holds for what there is in the corner of a picture. */
  patch(oTexture: WebGLTexture, oPicture: HTMLCanvasElement | OffscreenCanvas, { x, y, w, h }: Box, bCopies = false): void {
    const oGl = this.gl
    this.hold(0, oTexture)
    oGl.texSubImage2D(oGl.TEXTURE_2D, 0, x, y, w, h, oGl.RGBA, oGl.UNSIGNED_BYTE, oPicture)
    if (bCopies) oGl.generateMipmap(oGl.TEXTURE_2D)
  }
  forget(...aTextures: (WebGLTexture | undefined)[]): void {
    for (const oTexture of aTextures) if (oTexture) this.gl.deleteTexture(oTexture)
  }
  forgetAround(oAround?: Around): void {
    if (oAround) this.forget(oAround.zones, oAround.soft)
  }

  // ---- Videos ----------------------------------------------------------------------------------

  /** With `bAround`, what surrounds each point of it is going to be needed. */
  reel(iWide: number, iHigh: number, bAround: boolean, oRaw?: WebGLTexture): Reel {
    const oSheet = this.sheet(iWide, iHigh)
    const { w, h } = smallSize(iWide, iHigh)
    return { texture: oSheet.texture, raw: oRaw ?? this.blank(0, 0), lent: !!oRaw, sheets: bAround ? [oSheet, this.sheet(w, h)] : [oSheet] }
  }
  /** Changes what a reel shows. The picture comes turned some quarters, and maybe as in a mirror. */
  film(oReel: Reel, oPicture: Picture, iQuarters = 0, bFlip = false, fReach = 1, { move: aMove = [1, 0, 0, 0], calm: fCalm = 0, shape: oShape }: Mend = {}): void {
    const oGl = this.gl
    this.upload(oPicture, oReel.raw, true)
    const [oSheet, oSmall] = oReel.sheets
    const { program: oProgram, at } = this.program(STAND)
    oGl.useProgram(oProgram)
    oGl.uniform1i(at('uQuarters'), iQuarters)
    oGl.uniform1i(at('uFlip'), bFlip ? 1 : 0)
    oGl.uniform4f(at('uMove'), ...aMove)
    oGl.uniform1f(at('uRatio'), oSheet.w / oSheet.h)
    if (oShape) oReel.cut ??= { shape: this.blank(0, 0), whole: this.sheet(oSheet.w, oSheet.h) }
    else this.uncut(oReel)
    const oWhole = oReel.cut?.whole ?? oSheet
    if (fCalm) this.calm(oReel, oWhole, fCalm)
    else {
      if (oReel.calm) this.drop(oReel.calm.splice(0))
      oReel.calm = undefined
      this.pass(STAND, oReel.raw, oWhole)
    }
    if (oShape && oReel.cut) {
      this.upload(oShape, oReel.cut.shape)
      const { program: oCutter, at: of } = this.program(CUT)
      oGl.useProgram(oCutter)
      oGl.uniform1i(of('uShape'), 1)
      oGl.uniform4f(of('uMove'), ...aMove)
      oGl.uniform1f(of('uRatio'), oSheet.w / oSheet.h)
      this.hold(1, oReel.cut.shape)
      this.pass(CUT, oWhole.texture, oSheet)
    }
    if (!oSmall) return
    this.pass(STAND, oReel.raw, oSmall)
    this.forgetAround(oReel.around)
    oReel.around = this.around(oSmall.texture, oSmall.w, oSmall.h, fReach)
  }
  private uncut(oReel: Reel): void {
    if (!oReel.cut) return
    this.forget(oReel.cut.shape)
    this.drop([oReel.cut.whole])
    oReel.cut = undefined
  }
  private calm(oReel: Reel, oSheet: Sheet, fCalm: number): void {
    const oGl = this.gl
    const { w, h } = oSheet
    const bFresh = !oReel.calm
    // With more shades than what is seen: with the same ones, a trace of what was there would never go away
    const [oNow, oPast, oNext] = (oReel.calm ??= [this.sheet(w, h), this.sheet(w, h, this.bFine), this.sheet(w, h, this.bFine)])
    this.pass(STAND, oReel.raw, oNow)
    const { program: oProgram, at } = this.program(CALM)
    oGl.useProgram(oProgram)
    oGl.uniform1i(at('uPast'), 1)
    oGl.uniform1f(at('uCalm'), fCalm)
    oGl.uniform1i(at('uFresh'), bFresh ? 1 : 0)
    this.hold(1, oPast.texture)
    this.pass(CALM, oNow.texture, oNext, [1 / w, 1 / h])
    this.pass(COPY, oNext.texture, oSheet)
    oReel.calm = [oNow, oNext, oPast]
  }
  /** Works out what surrounds each point of what a reel is already showing. */
  surround(oReel: Reel, fReach: number): void {
    const [{ w: iWide, h: iHigh }] = oReel.sheets
    const { w, h } = smallSize(iWide, iHigh)
    oReel.sheets[1] ??= this.sheet(w, h)
    this.pass(COPY, oReel.texture, oReel.sheets[1])
    this.forgetAround(oReel.around)
    oReel.around = this.around(oReel.sheets[1].texture, w, h, fReach)
  }
  forgetReel(oReel: Reel): void {
    this.forgetAround(oReel.around)
    if (!oReel.lent) this.forget(oReel.raw)
    this.uncut(oReel)
    this.drop([...oReel.sheets, ...(oReel.calm ?? [])])
  }

  // ---- Surroundings ----------------------------------------------------------------------------

  private pass(sFragment: string, oFrom: WebGLTexture, oTo: Sheet, aStep?: [number, number]): void {
    const oGl = this.gl
    const { program: oProgram, at } = this.program(sFragment)
    oGl.useProgram(oProgram)
    oGl.bindFramebuffer(oGl.FRAMEBUFFER, oTo.frame)
    oGl.viewport(0, 0, oTo.w, oTo.h)
    oGl.uniform1i(at('uTurn'), 0)
    oGl.uniform1i(at('uLayer'), 0)
    if (aStep) oGl.uniform2f(at('uStep'), ...aStep)
    this.hold(0, oFrom)
    oGl.drawArrays(oGl.TRIANGLE_STRIP, 0, 4)
  }
  /** Works out what surrounds each point from a small copy of the whole picture. */
  around(oSmall: WebGLTexture, iWide: number, iHigh: number, fReach = 1): Around {
    const iLong = Math.max(iWide, iHigh)
    // The reach is a part of the picture, not a number of pixels: it is the same at any size
    const aAcross: [number, number] = [iLong / iWide / 130, 0]
    const aDown: [number, number] = [0, iLong / iHigh / 130]
    const [oOne, oOther] = [this.sheet(iWide, iHigh, this.bFine), this.sheet(iWide, iHigh, this.bFine)]
    this.pass(MEASURE, oSmall, oOne)
    this.pass(BLUR, oOne.texture, oOther, aAcross)
    this.pass(BLUR, oOther.texture, oOne, aDown)
    this.pass(SPLIT, oOne.texture, oOther)
    this.pass(BLUR, oOther.texture, oOne, aAcross)
    const oZones = this.sheet(iWide, iHigh, this.bFine)
    this.pass(BLUR, oOne.texture, oZones, aDown)
    const [oSoftOne, oSoft] = [this.sheet(iWide, iHigh), this.sheet(iWide, iHigh)]
    this.pass(BLUR, oSmall, oSoftOne, [aAcross[0] * 0.8 * fReach, 0])
    this.pass(BLUR, oSoftOne.texture, oSoft, [0, aDown[1] * 0.8 * fReach])
    this.drop([oOne, oOther, oSoftOne])
    this.drop([oZones, oSoft], true)
    return { zones: oZones.texture, soft: oSoft.texture }
  }

  // ---- Drawing ---------------------------------------------------------------------------------

  /** Piles the layers, from back to front, and leaves the result in the canvas. */
  draw(aLayers: Drawn[], { view: oView = WHOLE, aspect: fAspect = 1, backdrop: oBackdrop, screen: oScreen }: View = {}): void {
    let [oFrom, oTo] = this.aSheets
    if (oBackdrop) this.upload(oBackdrop, oFrom.texture)
    else this.clear(oFrom)
    // An adjustment that looks around needs to see all that is under it, also what is out of sight
    const iLast = aLayers.findLastIndex((oDrawn) => !oDrawn.texture && !oDrawn.around && reachAround(oDrawn.look) > 0)
    let [oSmallFrom, oSmallTo] = iLast < 0 ? [] : this.smallSheets(fAspect)
    if (oSmallFrom) this.clear(oSmallFrom)
    let oFaded: Faded | undefined
    /** What there was before the group is kept and, when it ends, part of it comes back. */
    const change = (oNext?: Faded): void => {
      for (const [oNow, aPile] of [[oFrom, this.aSheets], [oSmallFrom, this.aSmall]] as [Sheet | undefined, Sheet[]][]) {
        if (!oNow) continue
        if (oFaded) this.bringBack(aPile[2], oNow, 1 - oFaded.share)
        if (oNext) this.keep(oNow, (aPile[2] ??= this.sheet(oNow.w, oNow.h)))
      }
      oFaded = oNext
    }
    aLayers.forEach((oDrawn, iLayer) => {
      if (oDrawn.faded?.id !== oFaded?.id) change(oDrawn.faded)
      let oAround = oDrawn.around
      const bOwn = !oDrawn.texture && !oAround && reachAround(oDrawn.look) > 0
      if (bOwn && oSmallFrom) oAround = this.around(oSmallFrom.texture, oSmallFrom.w, oSmallFrom.h, reachAround(oDrawn.look))
      if (this.lay(oDrawn, oAround, oFrom, oTo, oView, fAspect)) [oFrom, oTo] = [oTo, oFrom]
      if (oSmallFrom && oSmallTo && iLayer < iLast) {
        if (this.lay(oDrawn, oAround, oSmallFrom, oSmallTo, WHOLE, fAspect)) [oSmallFrom, oSmallTo] = [oSmallTo, oSmallFrom]
      }
      if (bOwn) this.forgetAround(oAround)
    })
    if (oFaded) change()
    this.show(oFrom, oView, fAspect, oScreen)
  }
  private keep(oFrom: Sheet, oTo: Sheet): void {
    const oGl = this.gl
    oGl.bindFramebuffer(oGl.READ_FRAMEBUFFER, oFrom.frame)
    oGl.bindFramebuffer(oGl.DRAW_FRAMEBUFFER, oTo.frame)
    oGl.blitFramebuffer(0, 0, oFrom.w, oFrom.h, 0, 0, oTo.w, oTo.h, oGl.COLOR_BUFFER_BIT, oGl.NEAREST)
  }
  /** Mixes what there was with what there is: `fShare` of the first and the rest of the second. */
  private bringBack(oWas: Sheet, oNow: Sheet, fShare: number): void {
    const oGl = this.gl
    oGl.enable(oGl.BLEND)
    oGl.blendColor(0, 0, 0, fShare)
    oGl.blendFunc(oGl.CONSTANT_ALPHA, oGl.ONE_MINUS_CONSTANT_ALPHA)
    this.pass(COPY, oWas.texture, oNow)
    oGl.disable(oGl.BLEND)
  }
  private clear(oSheet: Sheet): void {
    const oGl = this.gl
    oGl.bindFramebuffer(oGl.FRAMEBUFFER, oSheet.frame)
    oGl.viewport(0, 0, oSheet.w, oSheet.h)
    oGl.clearColor(0, 0, 0, 0)
    oGl.clear(oGl.COLOR_BUFFER_BIT)
  }
  private smallSheets(fAspect: number): Sheet[] {
    const iWide = Math.max(1, Math.round(fAspect >= 1 ? SMALL : SMALL * fAspect))
    const iHigh = Math.max(1, Math.round(fAspect >= 1 ? SMALL / fAspect : SMALL))
    if (this.aSmall[0]?.w !== iWide || this.aSmall[0]?.h !== iHigh) {
      this.drop(this.aSmall)
      this.aSmall = [this.sheet(iWide, iHigh), this.sheet(iWide, iHigh)]
    }
    return this.aSmall
  }

  /** Where a layer falls on a sheet, in dots of it, with a little around. Nothing when it falls outside. */
  private reach({ clip: oClip, ...oLook }: Look, oSheet: Sheet, oView: Box, fAspect: number): [number, number, number, number] | null {
    const oPath = ontoDoc(oLook, fAspect)
    const aX = [0, oSheet.w]
    const aY = [0, oSheet.h]
    const hold = (aSpots: Spot[]): void => {
      const aAcross = aSpots.map(({ x }) => ((x - oView.x) / oView.w) * oSheet.w)
      const aDown = aSpots.map(({ y }) => ((y - oView.y) / oView.h) * oSheet.h)
      aX[0] = Math.max(aX[0], Math.floor(Math.min(...aAcross)) - 2)
      aX[1] = Math.min(aX[1], Math.ceil(Math.max(...aAcross)) + 2)
      aY[0] = Math.max(aY[0], Math.floor(Math.min(...aDown)) - 2)
      aY[1] = Math.min(aY[1], Math.ceil(Math.max(...aDown)) + 2)
    }
    // A sheet that leans may go past the horizon, where there are no corners
    if (CORNERS.every(([fX, fY]) => oPath[6] * fX + oPath[7] * fY + oPath[8] > 0.02)) hold(CORNERS.map(([fX, fY]) => follow(oPath, fX, fY)))
    if (oClip) hold(spotsOf(oClip.points).map(({ x, y }) => ({ x: x / fAspect, y })))
    return aX[1] > aX[0] && aY[1] > aY[0] ? [aX[0], aY[0], aX[1] - aX[0], aY[1] - aY[0]] : null
  }
  /** Puts a layer on top of what there is. Says whether the result is in the other sheet. */
  private lay(oDrawn: Drawn, oAround: Around | undefined, oFrom: Sheet, oTo: Sheet, oView: Box, fAspect: number): boolean {
    const oGl = this.gl
    const { texture: oTexture, look: oLook, part: oPart = WHOLE } = oDrawn
    const { tone: oTone } = oLook
    const { program: oProgram, at } = this.program(LAYER)
    oGl.useProgram(oProgram)
    // One that only covers goes straight on top, and only where it is: with many of them it is what makes the difference
    const bDirect = !!oTexture && oLook.blend === 'normal'
    const aReach = bDirect && this.reach(oLook, oFrom, oView, fAspect)
    if (bDirect && !aReach) return false
    oGl.bindFramebuffer(oGl.FRAMEBUFFER, bDirect ? oFrom.frame : oTo.frame)
    oGl.viewport(0, 0, oTo.w, oTo.h)
    const aUnits: [string, WebGLTexture][] = [['uBackdrop', bDirect ? this.oFull : oFrom.texture], ['uLayer', oTexture ?? this.oFull], ['uMask', this.oFull], ['uAround', oAround?.zones ?? this.oFull], ['uSoft', oAround?.soft ?? this.oFull], ['uCurve', this.oCurve]]
    if (oTone.curve && oTone.curve !== this.aCurve) {
      this.hold(5, this.oCurve)
      oGl.texImage2D(oGl.TEXTURE_2D, 0, oGl.RGBA16F, CURVE_STEPS, 1, 0, oGl.RGBA, oGl.FLOAT, oTone.curve)
      this.aCurve = oTone.curve
    }
    aUnits.forEach(([sName, oHeld], iUnit) => {
      oGl.uniform1i(at(sName), iUnit)
      this.hold(iUnit, oHeld)
    })
    oGl.uniform1i(at('uTurn'), 0)
    oGl.uniform4f(at('uView'), oView.x, oView.y, oView.w, oView.h)
    this.place(at, oDrawn, fAspect)
    oGl.uniform1i(at('uAdjusts'), oTexture ? 0 : 1)
    oGl.uniform4f(at('uPart'), oPart.x, oPart.y, oPart.w, oPart.h)
    oGl.uniform1f(at('uOpacity'), oLook.opacity)
    oGl.uniform1i(at('uBlend'), BLENDS.indexOf(oLook.blend))
    oGl.uniform1i(at('uDirect'), bDirect ? 1 : 0)
    const { cover: oCover } = oLook
    oGl.uniform1i(at('uCover'), oCover ? ['mosaic', 'blur', 'solid'].indexOf(oCover.kind) + 1 : 0)
    if (oCover) {
      const fCell = cellOf(oCover) * Math.max(fAspect, 1)
      oGl.uniform2f(at('uCell'), fCell / fAspect, fCell)
      oGl.uniform3f(at('uCoverColour'), ...([1, 3, 5].map((i) => parseInt(oCover.colour.slice(i, i + 2), 16) / 255) as [number, number, number]))
    }
    const bSilent = isSilent(oTone)
    oGl.uniform1i(at('uSilent'), bSilent ? 1 : 0)
    if (!bSilent) this.dial(at, oTone, oLook.span ?? spanOf(oLook.box.w * fAspect, oLook.box.h), !!oAround)
    if (aReach) {
      oGl.enable(oGl.BLEND)
      oGl.blendFunc(oGl.ONE, oGl.ONE_MINUS_SRC_ALPHA)
      oGl.enable(oGl.SCISSOR_TEST)
      oGl.scissor(...aReach)
    }
    oGl.drawArrays(oGl.TRIANGLE_STRIP, 0, 4)
    if (aReach) {
      oGl.disable(oGl.BLEND)
      oGl.disable(oGl.SCISSOR_TEST)
    }
    return !bDirect
  }
  private clip(at: Program['at'], oShape: Shape | undefined, fAspect: number): void {
    // Made smaller first and then round on the outside, it ends up of its size
    const aPoints = oShape && ((oShape.round && inset(oShape.points, () => oShape.round)) || oShape.points)
    this.gl.uniform1i(at('uCorners'), aPoints ? Math.min(MOST_CORNERS, aPoints.length / 2) : 0)
    if (!aPoints) return
    this.gl.uniform2fv(at('uCellAt'), new Float32Array(aPoints.slice(0, MOST_CORNERS * 2)))
    this.gl.uniform1f(at('uRound'), oShape.round)
    this.gl.uniform1f(at('uAspect'), fAspect)
  }
  private dial(at: Program['at'], oTone: Tone, [fAcross, fDown]: [number, number], bAround: boolean): void {
    const oGl = this.gl
    const hold = (fValue: number, fLow: number, fHigh: number): number => Math.max(fLow, Math.min(fHigh, fValue))
    oGl.uniform4f(at('uLight'), 2 ** hold(oTone.gain, -4, 4), 2 ** (-0.8 * hold(oTone.bright, -1.6, 1.6)), hold(oTone.contrast, -1.4, 1.8), hold(oTone.fade, 0, 1.3))
    oGl.uniform4f(at('uLocal'), ...((bAround ? [hold(oTone.shadows, -1.5, 1.7), hold(oTone.highlights, -1.7, 1.5), hold(oTone.detail, -0.95, 2.6), hold(oTone.glow, 0, 1.3)] : [0, 0, 0, 0]) as [number, number, number, number]))
    oGl.uniform4f(at('uChroma'), hold(oTone.saturation, -1, 2), hold(oTone.vibrance, -1, 1.8), hold(oTone.mono, 0, 1), oTone.curve ? 1 : 0)
    // The temperature changes the colour of the light and not how much of it there is
    const fWarm = hold(oTone.warm, -1.6, 1.6)
    const fTint = hold(oTone.tint, -1.6, 1.6)
    const aWhite = [Math.exp(fWarm * 0.34 + fTint * 0.14), Math.exp(fWarm * 0.03 - fTint * 0.2), Math.exp(-fWarm * 0.48 + fTint * 0.16)]
    const fLight = aWhite[0] * 0.2126 + aWhite[1] * 0.7152 + aWhite[2] * 0.0722
    oGl.uniform3f(at('uWhite'), aWhite[0] / fLight, aWhite[1] / fLight, aWhite[2] / fLight)
    const aMix = [0.2126 + oTone.monoRed, 0.7152 + oTone.monoGreen, 0.0722 + oTone.monoBlue]
    oGl.uniform3f(at('uMix'), aMix[0], aMix[1], aMix[2])
    oGl.uniform3f(at('uLow'), oTone.lowRed, oTone.lowGreen, oTone.lowBlue)
    oGl.uniform3f(at('uHigh'), oTone.highRed, oTone.highGreen, oTone.highBlue)
    oGl.uniform4f(at('uFine'), hold(oTone.sharpen, 0, 1.6), hold(oTone.grain, 0, 1.4), hold(oTone.split, -1.5, 1.5), -hold(oTone.vignette, -1.2, 1.1))
    const [fBlack, fWhite, fMiddle, ...aCast] = oTone.scan ?? [0, 1, 1, 1, 1, 1]
    oGl.uniform4f(at('uLevels'), fBlack, fWhite, fMiddle, oTone.scan ? hold(oTone.fix, 0, 1) : 0)
    oGl.uniform3f(at('uCast'), aCast[0], aCast[1], aCast[2])
    oGl.uniform2f(at('uStep'), SHARP_STEP * fAcross, SHARP_STEP * fDown)
    oGl.uniform2f(at('uGrid'), 1500 / fAcross, 1500 / fDown)
    oGl.uniform1i(at('uHasBands'), oTone.bands ? 1 : 0)
    if (oTone.bands) oGl.uniform3fv(at('uBands'), new Float32Array(oTone.bands))
  }

  private show(oFrom: Sheet, oView: Box, fAspect: number, oScreen: View['screen']): void {
    const oGl = this.gl
    const { program: oProgram, at } = this.program(SHOW)
    oGl.bindFramebuffer(oGl.FRAMEBUFFER, null)
    oGl.viewport(0, 0, this.canvas.width, this.canvas.height)
    oGl.useProgram(oProgram)
    oGl.uniform1i(at('uTurn'), 1)
    oGl.uniform1i(at('uLayer'), 0)
    oGl.uniform1i(at('uMask'), 2)
    oGl.uniform1i(at('uScreen'), oScreen ? 1 : 0)
    this.hold(0, oFrom.texture)
    this.hold(2, this.oFull)
    if (oScreen) {
      oGl.uniform4f(at('uView'), oView.x, oView.y, oView.w, oView.h)
      oGl.uniform1f(at('uSquare'), oScreen.square)
      oGl.uniform3f(at('uStage'), ...oScreen.stage)
      oGl.uniform1i(at('uVeil'), oScreen.veil?.mask ? 1 : 0)
      this.place(at, oScreen.veil ?? { look: { box: WHOLE } }, fAspect)
    }
    oGl.drawArrays(oGl.TRIANGLE_STRIP, 0, 4)
  }
  private hold(iUnit: number, oTexture: WebGLTexture): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + iUnit)
    this.gl.bindTexture(this.gl.TEXTURE_2D, oTexture)
  }
  /** Where a layer is and what part of it is hidden. */
  private place(at: Program['at'], { look: oLook, mask: oMask }: { look: Stand & Pick<Look, 'clip'>; mask?: Drawn['mask'] }, fAspect: number): void {
    this.clip(at, oLook.clip, fAspect)
    const [a, b, c, d, e, f, g, h, i] = intoLayer(oLook, fAspect)
    this.gl.uniformMatrix3fv(at('uInto'), false, [a, d, g, b, e, h, c, f, i])
    this.hold(2, oMask?.texture ?? this.oFull)
    this.gl.uniform1i(at('uInverse'), oMask?.inverse ? 1 : 0)
    this.gl.uniform1i(at('uOnPage'), oMask?.page ? 1 : 0)
  }

  /** Waits until the chip has really finished: reading a pixel back is the only sure way. */
  settle(): void {
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, new Uint8Array(4))
  }

  dispose(): void {
    this.drop([...this.aSheets, ...this.aSmall])
    for (const { program: oProgram } of this.mPrograms.values()) this.gl.deleteProgram(oProgram)
    this.forget(this.oFull, this.oCurve, ...this.mPlain.values())
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
    this.canvas.width = this.canvas.height = 1
  }
}
export const spanOf = (fWide: number, fHigh: number): [number, number] => [Math.max(fWide, fHigh) / fWide, Math.max(fWide, fHigh) / fHigh]
/** Size of the small copy of a picture. */
export function smallSize(iWide: number, iHigh: number): { w: number; h: number } {
  const fScale = Math.min(1, SMALL / Math.max(iWide, iHigh))
  return { w: Math.max(1, Math.round(iWide * fScale)), h: Math.max(1, Math.round(iHigh * fScale)) }
}
