/* What thinks. Everything that it needs is handed to it: it does not know how to ask for anything, and there is nobody to ask. */

import { env } from '#engine'
import { Eye } from './follow'
import { Ear, Scribe, type Recording } from './hear'
import { Lens } from './sharpen'
import { Teller } from './voices'
import type { Answer, Asked, Skill, Skills } from './talk'

/** The memory of the engine only grows: how large it is in the end is the most that it has needed. */
const aMemories: WebAssembly.Memory[] = []
const Memory = WebAssembly.Memory
WebAssembly.Memory = new Proxy(Memory, {
  construct: (oMake, aHow: [WebAssembly.MemoryDescriptor]) => {
    const oMemory = new oMake(...aHow)
    aMemories.push(oMemory)
    return oMemory
  },
})

let bGraphics = false
let oEar: Ear | null = null
let oScribe: Scribe | null = null
let oTeller: Teller | null = null
const aListened: Recording[] = []
let oEye: Eye | null = null
let oLens: Lens | null = null

type Work = { [S in Skill]: (oHow: Skills[S]['in'], onProgress: (fDone: number) => void) => Promise<Skills[S]['out']> }
const WORK: Work = {
  async start({ engine: oEngine, graphics: bWanted }) {
    env.wasm.numThreads = 1
    env.wasm.proxy = false
    if (oEngine) env.wasm.wasmBinary = oEngine
    env.logLevel = 'fatal'
    const oChips = (navigator as { gpu?: GPU }).gpu
    const oChip = bWanted ? await oChips?.requestAdapter().catch(() => null) : null
    const bHalves = !!oChip?.features.has('shader-f16')
    bGraphics = bHalves
    return { graphics: !!oChip, halves: bHalves, why: !oChips ? 'aquí no hay WebGPU' : !oChip ? 'no deja usar el chip' : 'el chip no trabaja con medios números' }
  },
  weigh: async () => aMemories.reduce((iSum, { buffer: oBuffer }) => iSum + oBuffer.byteLength, 0),
  async learnToListen({ encoder: oEncoder }) {
    oEar = await Ear.open(oEncoder)
  },
  listen: async ({ sound: aSound }, onProgress) => aListened.push(await oEar!.listen(aSound, onProgress)) - 1,
  async learnToWrite({ decoder: oDecoder, words: oWords }) {
    await oEar?.close()
    oEar = null
    oScribe = await Scribe.open(oDecoder, oWords)
  },
  write: ({ which: iWhich, language: sLanguage }, onProgress) => oScribe!.writeDown(aListened[iWhich], sLanguage, onProgress),
  async learnToTell({ voices: oVoices }) {
    await oScribe?.close()
    oScribe = null
    oTeller = await Teller.open(oVoices)
  },
  tell: ({ which: iWhich, words: aWords }, onProgress) => oTeller!.tell(aListened[iWhich].sound, aWords, onProgress),
  async learnToFollow(mFiles) {
    oEye = await Eye.open(mFiles, bGraphics)
  },
  point: ({ picture: oPicture, points: aPoints }) => oEye!.point(oPicture, aPoints),
  begin: ({ picture: oPicture }) => oEye!.begin(oPicture),
  follow: ({ picture: oPicture, measure: bMeasure }) => oEye!.follow(oPicture, bMeasure),
  followSpent: async () => oEye!.spent,
  async learnToSharpen({ sharpen: oFile }) {
    oLens = await Lens.open(oFile)
  },
  getUsedTo: ({ pictures: aPictures }) => oLens!.getUsedTo(aPictures),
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
