/* Draws layers with the graphics chip. It keeps no picture of its own: whoever asks owns the textures. */

import { BLENDS, strengthsOf, WHOLE, type Box, type Look } from './recipe'
import { COPY, LAYER, VERTEX } from './shaders'

export type Picture = TexImageSource
interface Sheet {
  texture: WebGLTexture
  frame: WebGLFramebuffer
}
interface Program {
  program: WebGLProgram
  at: (sName: string) => WebGLUniformLocation | null
}

export class Renderer {
  readonly canvas: OffscreenCanvas
  readonly gl: WebGL2RenderingContext
  private oLayer: Program
  private oCopy: Program
  private aSheets: Sheet[] = []

  constructor(iWide = 1, iHigh = 1) {
    this.canvas = new OffscreenCanvas(iWide, iHigh)
    const oGl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, premultipliedAlpha: false, powerPreference: 'high-performance' })
    if (!oGl) throw new Error('Este navegador no deja usar el chip gráfico.')
    this.gl = oGl
    this.oLayer = this.build(LAYER)
    this.oCopy = this.build(COPY)
    oGl.bindBuffer(oGl.ARRAY_BUFFER, oGl.createBuffer())
    oGl.bufferData(oGl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), oGl.STATIC_DRAW)
    oGl.enableVertexAttribArray(0)
    oGl.vertexAttribPointer(0, 2, oGl.FLOAT, false, 0, 0)
    this.resize(iWide, iHigh, true)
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

  /** Piles the layers, from back to front, over a backdrop and leaves the result in the canvas.
      `view` is the piece of the document that the canvas shows. */
  draw(aLayers: { texture: WebGLTexture; look: Look; part?: Box }[], oView: Box = WHOLE, oBackdrop?: Picture): void {
    const oGl = this.gl
    oGl.viewport(0, 0, this.canvas.width, this.canvas.height)
    let [oFrom, oTo] = this.aSheets
    if (oBackdrop) this.upload(oBackdrop, oFrom.texture)
    else {
      oGl.bindFramebuffer(oGl.FRAMEBUFFER, oFrom.frame)
      oGl.clearColor(1, 1, 1, 1)
      oGl.clear(oGl.COLOR_BUFFER_BIT)
    }
    oGl.useProgram(this.oLayer.program)
    const at = this.oLayer.at
    oGl.uniform1i(at('uTurn'), 0)
    oGl.uniform1i(at('uBackdrop'), 0)
    oGl.uniform1i(at('uLayer'), 1)
    oGl.uniform4f(at('uView'), oView.x, oView.y, oView.w, oView.h)
    for (const { texture: oTexture, look: oLook, part: oPart = WHOLE } of aLayers) {
      const oStrength = strengthsOf(oLook.recipe)
      oGl.bindFramebuffer(oGl.FRAMEBUFFER, oTo.frame)
      oGl.activeTexture(oGl.TEXTURE0)
      oGl.bindTexture(oGl.TEXTURE_2D, oFrom.texture)
      oGl.activeTexture(oGl.TEXTURE1)
      oGl.bindTexture(oGl.TEXTURE_2D, oTexture)
      oGl.uniform4f(at('uBox'), oLook.box.x, oLook.box.y, oLook.box.w, oLook.box.h)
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
    oGl.useProgram(this.oCopy.program)
    oGl.uniform1i(this.oCopy.at('uTurn'), 1)
    oGl.uniform1i(this.oCopy.at('uLayer'), 0)
    oGl.activeTexture(oGl.TEXTURE0)
    oGl.bindTexture(oGl.TEXTURE_2D, oFrom.texture)
    oGl.drawArrays(oGl.TRIANGLE_STRIP, 0, 4)
  }

  /** Waits until the chip has really finished: reading a pixel back is the only sure way. */
  settle(): void {
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, new Uint8Array(4))
  }

  dispose(): void {
    this.dropSheets()
    this.gl.deleteProgram(this.oLayer.program)
    this.gl.deleteProgram(this.oCopy.program)
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
    this.canvas.width = this.canvas.height = 1
  }
}
