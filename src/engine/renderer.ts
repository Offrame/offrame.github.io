/* Draws layers with the graphics chip. It keeps no picture of its own: whoever asks owns the textures. */

import { BLENDS, intoLayer, strengthsOf, WHOLE, type Box, type Look } from './recipe'
import { LAYER, SHOW, VERTEX } from './shaders'

export type Picture = TexImageSource
export interface Drawn {
  /** Without a texture, the layer changes what is under it instead of covering it. */
  texture?: WebGLTexture
  look: Look
  /** The piece of the layer that the texture holds. */
  part?: Box
  mask?: { texture: WebGLTexture; inverse: boolean }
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
}
interface Program {
  program: WebGLProgram
  at: (sName: string) => WebGLUniformLocation | null
}

export class Renderer {
  readonly canvas: OffscreenCanvas | HTMLCanvasElement
  readonly gl: WebGL2RenderingContext
  private oLayer: Program
  private oShow: Program
  private oFull: WebGLTexture
  private aSheets: Sheet[] = []

  constructor(oCanvas: OffscreenCanvas | HTMLCanvasElement = new OffscreenCanvas(1, 1)) {
    this.canvas = oCanvas
    const oGl = oCanvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null
    if (!oGl) throw new Error('Este navegador no deja usar el chip gráfico.')
    this.gl = oGl
    this.oLayer = this.build(LAYER)
    this.oShow = this.build(SHOW)
    oGl.bindBuffer(oGl.ARRAY_BUFFER, oGl.createBuffer())
    oGl.bufferData(oGl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), oGl.STATIC_DRAW)
    oGl.enableVertexAttribArray(0)
    oGl.vertexAttribPointer(0, 2, oGl.FLOAT, false, 0, 0)
    oGl.pixelStorei(oGl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    // What a layer without a mask uses: everything is shown
    this.oFull = this.blank(0, 0)
    oGl.texImage2D(oGl.TEXTURE_2D, 0, oGl.RGBA8, 1, 1, 0, oGl.RGBA, oGl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]))
    this.resize(oCanvas.width, oCanvas.height, true)
  }

  private build(sFragment: string): Program {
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
    return {
      program: oProgram,
      at: (sName) => {
        if (!mPlaces.has(sName)) mPlaces.set(sName, oGl.getUniformLocation(oProgram, sName))
        return mPlaces.get(sName) ?? null
      },
    }
  }

  private blank(iWide: number, iHigh: number): WebGLTexture {
    const oGl = this.gl
    const oTexture = oGl.createTexture()
    oGl.bindTexture(oGl.TEXTURE_2D, oTexture)
    for (const [iName, iValue] of [[oGl.TEXTURE_MIN_FILTER, oGl.LINEAR], [oGl.TEXTURE_MAG_FILTER, oGl.LINEAR], [oGl.TEXTURE_WRAP_S, oGl.CLAMP_TO_EDGE], [oGl.TEXTURE_WRAP_T, oGl.CLAMP_TO_EDGE]] as const)
      oGl.texParameteri(oGl.TEXTURE_2D, iName, iValue)
    if (iWide) oGl.texImage2D(oGl.TEXTURE_2D, 0, oGl.RGBA8, iWide, iHigh, 0, oGl.RGBA, oGl.UNSIGNED_BYTE, null)
    return oTexture
  }

  /** The two sheets where layers pile up are remade only when the size changes. */
  resize(iWide: number, iHigh: number, bForce = false): void {
    if (!bForce && this.canvas.width === iWide && this.canvas.height === iHigh) return
    const oGl = this.gl
    this.canvas.width = iWide
    this.canvas.height = iHigh
    this.dropSheets()
    this.aSheets = [0, 1].map(() => {
      const oTexture = this.blank(iWide, iHigh)
      const oFrame = oGl.createFramebuffer()
      oGl.bindFramebuffer(oGl.FRAMEBUFFER, oFrame)
      oGl.framebufferTexture2D(oGl.FRAMEBUFFER, oGl.COLOR_ATTACHMENT0, oGl.TEXTURE_2D, oTexture, 0)
      return { texture: oTexture, frame: oFrame }
    })
  }
  private dropSheets(): void {
    for (const oSheet of this.aSheets) {
      this.gl.deleteFramebuffer(oSheet.frame)
      this.gl.deleteTexture(oSheet.texture)
    }
    this.aSheets = []
  }

  /** Puts a picture in the chip, or changes the one a texture holds. */
  upload(oPicture: Picture, oTexture: WebGLTexture = this.blank(0, 0)): WebGLTexture {
    const oGl = this.gl
    oGl.bindTexture(oGl.TEXTURE_2D, oTexture)
    oGl.texImage2D(oGl.TEXTURE_2D, 0, oGl.RGBA8, oGl.RGBA, oGl.UNSIGNED_BYTE, oPicture)
    return oTexture
  }
  forget(oTexture: WebGLTexture): void {
    this.gl.deleteTexture(oTexture)
  }

  /** Piles the layers, from back to front, and leaves the result in the canvas. */
  draw(aLayers: Drawn[], { view: oView = WHOLE, aspect: fAspect = 1, backdrop: oBackdrop, screen: oScreen }: View = {}): void {
    const oGl = this.gl
    oGl.viewport(0, 0, this.canvas.width, this.canvas.height)
    let [oFrom, oTo] = this.aSheets
    if (oBackdrop) this.upload(oBackdrop, oFrom.texture)
    else {
      oGl.bindFramebuffer(oGl.FRAMEBUFFER, oFrom.frame)
      oGl.clearColor(0, 0, 0, 0)
      oGl.clear(oGl.COLOR_BUFFER_BIT)
    }
    oGl.useProgram(this.oLayer.program)
    const at = this.oLayer.at
    oGl.uniform1i(at('uTurn'), 0)
    oGl.uniform1i(at('uBackdrop'), 0)
    oGl.uniform1i(at('uLayer'), 1)
    oGl.uniform1i(at('uMask'), 2)
    oGl.uniform4f(at('uView'), oView.x, oView.y, oView.w, oView.h)
    for (const oDrawn of aLayers) {
      const { texture: oTexture, look: oLook, part: oPart = WHOLE } = oDrawn
      const oStrength = strengthsOf(oLook.recipe)
      oGl.bindFramebuffer(oGl.FRAMEBUFFER, oTo.frame)
      this.hold(0, oFrom.texture)
      this.hold(1, oTexture ?? this.oFull)
      this.place(at, oDrawn, fAspect)
      oGl.uniform1i(at('uAdjusts'), oTexture ? 0 : 1)
      oGl.uniform4f(at('uPart'), oPart.x, oPart.y, oPart.w, oPart.h)
      oGl.uniform1f(at('uOpacity'), oLook.opacity)
      oGl.uniform1i(at('uBlend'), BLENDS.indexOf(oLook.blend))
      oGl.uniform1f(at('uGain'), oStrength.gain)
      oGl.uniform1f(at('uContrast'), oStrength.contrast)
      oGl.uniform1f(at('uLift'), oStrength.lift)
      oGl.uniform1f(at('uSaturation'), oStrength.saturation)
      oGl.uniform1f(at('uWarmth'), oStrength.warmth)
      oGl.uniform1f(at('uFade'), oStrength.fade)
      oGl.uniform1f(at('uVignette'), oStrength.vignette)
      oGl.drawArrays(oGl.TRIANGLE_STRIP, 0, 4)
      ;[oFrom, oTo] = [oTo, oFrom]
    }
    oGl.bindFramebuffer(oGl.FRAMEBUFFER, null)
    oGl.useProgram(this.oShow.program)
    const show = this.oShow.at
    oGl.uniform1i(show('uTurn'), 1)
    oGl.uniform1i(show('uLayer'), 0)
    oGl.uniform1i(show('uMask'), 2)
    oGl.uniform1i(show('uScreen'), oScreen ? 1 : 0)
    this.hold(0, oFrom.texture)
    this.hold(2, this.oFull)
    if (oScreen) {
      oGl.uniform4f(show('uView'), oView.x, oView.y, oView.w, oView.h)
      oGl.uniform1f(show('uSquare'), oScreen.square)
      oGl.uniform3f(show('uStage'), ...oScreen.stage)
      oGl.uniform1i(show('uVeil'), oScreen.veil?.mask ? 1 : 0)
      this.place(show, oScreen.veil ?? { look: { box: WHOLE } }, fAspect)
    }
    oGl.drawArrays(oGl.TRIANGLE_STRIP, 0, 4)
  }
  private hold(iUnit: number, oTexture: WebGLTexture): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + iUnit)
    this.gl.bindTexture(this.gl.TEXTURE_2D, oTexture)
  }
  /** Where a layer is and what part of it is hidden. */
  private place(at: Program['at'], { look: oLook, mask: oMask }: { look: Pick<Look, 'box' | 'turn' | 'flipX' | 'flipY'>; mask?: Drawn['mask'] }, fAspect: number): void {
    const [a, b, c, d, e, f] = intoLayer(oLook, fAspect)
    this.gl.uniformMatrix3fv(at('uInto'), false, [a, b, 0, c, d, 0, e, f, 1])
    this.hold(2, oMask?.texture ?? this.oFull)
    this.gl.uniform1i(at('uInverse'), oMask?.inverse ? 1 : 0)
  }

  /** Waits until the chip has really finished: reading a pixel back is the only sure way. */
  settle(): void {
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, new Uint8Array(4))
  }

  dispose(): void {
    this.dropSheets()
    this.gl.deleteProgram(this.oLayer.program)
    this.gl.deleteProgram(this.oShow.program)
    this.gl.deleteTexture(this.oFull)
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
    this.canvas.width = this.canvas.height = 1
  }
}
