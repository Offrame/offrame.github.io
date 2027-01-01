/* More resolution for a video. The network is the small one of WebSR, which learnt from Real-ESRGAN to do almost the
   same with some twelve times less work. It draws edges well, but it also darkens the shadows a little: that is put
   right at the end, by giving each place the light that it had. */

import Library from '@websr/websr'
import type { Bytes, Picture } from './talk'

type Maker = typeof Library
/** The package says what it brings in one way or another, depending on who puts it together. */
const WebSR = ((Library as unknown as { default?: Maker }).default ?? Library) as Maker
const TIMES = 2
/* What a texture and a buffer are going to be used for, as WebGPU numbers it. */
const [TAKE, FILL, READ, DRAW] = [0x01, 0x02, 0x04, 0x10]
const [MAP_READ, COPY_DST] = [0x01, 0x08]

const FINISH = /* wgsl */ `
@group(0) @binding(0) var made: texture_2d<f32>;
@group(0) @binding(1) var was: texture_2d<f32>;
@group(0) @binding(2) var smooth_: sampler;
@vertex fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn finish(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let here = at.xy / vec2f(textureDimensions(made));
  let one = 1.0 / vec2f(textureDimensions(was));
  var lost = vec3f(0.0);
  for (var y = -3; y <= 3; y++) {
    for (var x = -3; x <= 3; x++) {
      let near = here + vec2f(f32(x), f32(y)) * one;
      lost += textureSampleLevel(was, smooth_, near, 0.0).rgb - textureSampleLevel(made, smooth_, near, 0.0).rgb;
    }
  }
  return vec4f(textureSampleLevel(made, smooth_, here, 0.0).rgb + lost / 49.0, 1.0);
}`

/** What is needed for pictures of one size. It is made only once. */
interface Bench {
  w: number
  h: number
  was: GPUTexture
  made: GPUTexture
  done: GPUTexture
  out: GPUBuffer
  row: number
  group: GPUBindGroup
}

export class Lens {
  private oBench: Bench | null = null
  private oMaker: InstanceType<Maker> | null = null
  private oFinish: GPURenderPipeline
  private constructor(private oChip: GPUDevice, private mNumbers: ReturnType<Maker['parseBinaryWeights']>) {
    const oCode = oChip.createShaderModule({ code: FINISH })
    this.oFinish = oChip.createRenderPipeline({ layout: 'auto', vertex: { module: oCode, entryPoint: 'corner' }, fragment: { module: oCode, entryPoint: 'finish', targets: [{ format: 'rgba8unorm' }] } })
  }
  static async open(oFile: Bytes): Promise<Lens> {
    const oChip = 'gpu' in navigator && (await WebSR.initWebGPU())
    if (!oChip) throw new Error('No se ha podido usar el chip gráfico.')
    return new Lens(oChip, WebSR.parseBinaryWeights(oFile.buffer))
  }

  private bench(w: number, h: number): Bench {
    if (this.oBench?.w === w && this.oBench.h === h) return this.oBench
    const { oChip } = this
    const old = this.oBench
    for (const oTexture of [old?.was, old?.made, old?.done, old?.out]) oTexture?.destroy()
    const [W, H] = [w * TIMES, h * TIMES]
    const texture = (iWide: number, iHigh: number, iUse: number): GPUTexture => oChip.createTexture({ size: [iWide, iHigh], format: 'rgba8unorm', usage: iUse })
    const oWas = texture(w, h, READ | FILL)
    const oMade = texture(W, H, READ | FILL | DRAW)
    const oDone = texture(W, H, DRAW | TAKE)
    // The chip hands over rows of a multiple of 256 bytes
    const iRow = Math.ceil((W * 4) / 256) * 256
    this.oMaker?.context?.cleanup()
    // It splits the picture into pieces so as not to take up more memory than this. With half numbers, a whole one is some 150 MB
    const oRoomy = { tier: oChip.features.has('shader-f16') ? 3 : 2, isMobile: false }
    // It always wants a canvas, even to fill a texture. This one only hands over that same texture: a real one that is never
    // seen takes up memory, and some browsers lose the chip with it
    const oScreen = Object.assign(Object.create(GPUCanvasContext.prototype) as GPUCanvasContext, { configure: () => {}, getCurrentTexture: () => oMade })
    const oCanvas = { width: W, height: H, getContext: () => oScreen } as unknown as OffscreenCanvas
    this.oMaker = new WebSR({ canvas: oCanvas, tier: oRoomy as never, network_name: 'websr/gan-s', weights: this.mNumbers, gpu: oChip, outputFormat: 'rgba8unorm', outputResolution: { width: W, height: H } })
    return (this.oBench = {
      w,
      h,
      was: oWas,
      made: oMade,
      done: oDone,
      out: oChip.createBuffer({ size: iRow * H, usage: COPY_DST | MAP_READ }),
      row: iRow,
      group: oChip.createBindGroup({
        layout: this.oFinish.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: oMade.createView() },
          { binding: 1, resource: oWas.createView() },
          { binding: 2, resource: oChip.createSampler({ magFilter: 'linear', minFilter: 'linear' }) },
        ],
      }),
    })
  }
  /** It gets used to how a video is, with a few frames of it. All of them are of the size in which it will be given. */
  async getUsedTo(aPictures: Picture[]): Promise<void> {
    this.bench(aPictures[0].w, aPictures[0].h)
    const aFrames = await Promise.all(aPictures.map(({ w, h, points: aPoints }) => createImageBitmap(new ImageData(aPoints, w, h))))
    await this.oMaker!.calibrate(aFrames)
    for (const oFrame of aFrames) oFrame.close()
  }
  /** Twice as wide and as high. */
  async sharpen({ w, h, points: aPoints }: Picture): Promise<Picture> {
    const oBench = this.bench(w, h)
    const { oChip } = this
    oChip.queue.writeTexture({ texture: oBench.was }, aPoints, { bytesPerRow: w * 4 }, [w, h])
    const oPicture = await createImageBitmap(new ImageData(aPoints, w, h))
    await this.oMaker!.render(oPicture, { output: oBench.made })
    oPicture.close()
    const oOrders = oChip.createCommandEncoder()
    const oPass = oOrders.beginRenderPass({ colorAttachments: [{ view: oBench.done.createView(), loadOp: 'clear', storeOp: 'store' }] })
    oPass.setPipeline(this.oFinish)
    oPass.setBindGroup(0, oBench.group)
    oPass.draw(3)
    oPass.end()
    const [W, H] = [w * TIMES, h * TIMES]
    oOrders.copyTextureToBuffer({ texture: oBench.done }, { buffer: oBench.out, bytesPerRow: oBench.row }, [W, H])
    oChip.queue.submit([oOrders.finish()])
    await oBench.out.mapAsync(MAP_READ)
    const aRows = new Uint8Array(oBench.out.getMappedRange())
    const aOut = new Uint8ClampedArray(W * H * 4)
    for (let y = 0; y < H; y++) aOut.set(aRows.subarray(y * oBench.row, y * oBench.row + W * 4), y * W * 4)
    oBench.out.unmap()
    return { w: W, h: H, points: aOut }
  }
}
