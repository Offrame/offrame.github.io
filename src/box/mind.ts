/* What thinks. Everything that it needs is handed to it: it does not know how to ask for anything, and there is nobody to ask. */

import { env } from '#engine'
import { Eye } from './follow'
import { Ear } from './hear'
import { Lens } from './sharpen'
import type { Answer, Asked, Skill, Skills } from './talk'

let bGraphics = false
let oEar: Ear | null = null
let oEye: Eye | null = null
let oLens: Lens | null = null

type Work = { [S in Skill]: (oHow: Skills[S]['in'], onProgress: (fDone: number) => void) => Promise<Skills[S]['out']> }
const WORK: Work = {
  async start({ engine: oEngine, graphics: bWanted }) {
    env.wasm.numThreads = 1
    env.wasm.proxy = false
    env.wasm.wasmBinary = oEngine
    env.logLevel = 'fatal'
    const oChips = (navigator as { gpu?: GPU }).gpu
    const oChip = bWanted ? await oChips?.requestAdapter().catch(() => null) : null
    bGraphics = !!oChip?.features.has('shader-f16')
    return { graphics: bGraphics, why: !oChips ? 'aquí no hay WebGPU' : !oChip ? 'no deja usar el chip' : 'el chip no trabaja con medios números' }
  },
  async learnToHear({ encoder: oEncoder, decoder: oDecoder, words: oWords }) {
    oEar = await Ear.open(oEncoder, oDecoder, oWords)
  },
  hear: ({ sound: aSound, language: sLanguage }, onProgress) => oEar!.hear(aSound, sLanguage, onProgress),
  async learnToFollow(mFiles) {
    oEye = await Eye.open(mFiles, bGraphics)
  },
  point: ({ picture: oPicture, points: aPoints }) => oEye!.point(oPicture, aPoints),
  follow: ({ picture: oPicture }) => oEye!.follow(oPicture),
  async learnToSharpen({ sharpen: oFile }) {
    oLens = await Lens.open(oFile, bGraphics)
  },
  sharpen: ({ picture: oPicture }) => oLens!.sharpen(oPicture),
}

/** Answers to what comes through that line, and to nothing else. */
export function think(oLine: MessagePort): void {
  const say = (oAnswer: Answer): void => oLine.postMessage(oAnswer)
  oLine.onmessage = async ({ data: { id, what: sWhat, how: oHow } }: MessageEvent<Asked>) => {
    try {
      const oDone = await (WORK[sWhat] as (oHow: unknown, onProgress: (fDone: number) => void) => Promise<Skills[Skill]['out']>)(oHow, (fDone) => say({ id, going: fDone }))
      say({ id, done: oDone })
    } catch (oError) {
      say({ id, failed: oError instanceof Error ? oError.message : String(oError) })
    }
  }
}
