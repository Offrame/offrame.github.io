/* Puts all the sounds of a film together: for hearing them while it is seen and, without hurry, for the file that comes out. */

import { Track } from '../movie/clips'
import { pause, Speaker } from '../movie/speaker'
import { openClip } from '../project/clips'
import { Stretcher } from './stretch'
import { gainAt, type Voice } from './voices'

interface Sound {
  buffer: AudioBuffer
  /** The second of the film at which it begins. */
  at: number
}
/** The sound of one of them from an instant of the film on, already at its speed. */
async function* soundsOf({ clip: oClip, at: fAt, to: fTo, from: fFrom, speed: fSpeed }: Voice, fSince: number): AsyncGenerator<Sound> {
  const oTrack = await Track.open(openClip(oClip), oClip.seconds)
  if (!oTrack) return
  try {
    if (!(await oTrack.canPlay())) return
    const fBegin = Math.max(fAt, fSince)
    const fSource = fFrom + (fBegin - fAt) * fSpeed
    const fEnd = Math.min(oClip.seconds, fFrom + (fTo - fAt) * fSpeed)
    let oStretcher: Stretcher | undefined
    let iMade = 0
    let fOffset = 0
    let oLast: AudioBuffer | undefined
    for await (const { buffer: oBuffer, at: fHere } of oTrack.stretch(fSource, fEnd)) {
      if (fSpeed === 1) {
        yield { buffer: oBuffer, at: fAt + fHere - fFrom }
        continue
      }
      // The first one may begin a little before what was asked for
      if (!oStretcher) fOffset = (fHere - fSource) / fSpeed
      oStretcher ??= new Stretcher(fSpeed, oBuffer.sampleRate, oBuffer.numberOfChannels)
      oLast = oBuffer
      const oSound = madeFrom(oStretcher.push(channelsOf(oBuffer)), oBuffer.sampleRate)
      if (!oSound) continue
      yield { buffer: oSound, at: fBegin + fOffset + iMade / oBuffer.sampleRate }
      iMade += oSound.length
    }
    const oRest = oStretcher && oLast && madeFrom(oStretcher.push(channelsOf(oLast).map(() => new Float32Array(0)), true), oLast.sampleRate)
    if (oRest) yield { buffer: oRest, at: fBegin + fOffset + iMade / oRest.sampleRate }
  } finally {
    oTrack.close()
  }
}
const channelsOf = (oBuffer: AudioBuffer): Float32Array[] => Array.from({ length: oBuffer.numberOfChannels }, (_, i) => oBuffer.getChannelData(i))
function madeFrom(aChannels: Float32Array[], iRate: number): AudioBuffer | null {
  if (!aChannels[0]?.length) return null
  const oBuffer = new AudioBuffer({ length: aChannels[0].length, numberOfChannels: aChannels.length, sampleRate: iRate })
  aChannels.forEach((aOne, i) => oBuffer.copyToChannel(aOne as Float32Array<ArrayBuffer>, i))
  return oBuffer
}

/** How loud it is as time goes by. `fZero` is when the film begins, in the clock of whoever plays it. */
function follow(oParam: AudioParam, oVoice: Voice, fZero: number, fSince: number): void {
  const { at: fAt, to: fTo, fadeIn: fIn, fadeOut: fOut } = oVoice
  const fFirst = Math.max(fAt, fSince)
  oParam.setValueAtTime(gainAt(oVoice, fFirst), Math.max(0, fZero + fFirst))
  for (const fTime of [fAt + fIn, fTo - fOut, fTo]) if (fTime > fFirst) oParam.linearRampToValueAtTime(gainAt(oVoice, fTime), fZero + fTime)
}
/** Two at full volume go over the top, and what goes over is heard as a crack. */
function tamed(oContext: BaseAudioContext): AudioNode {
  const oTamer = new DynamicsCompressorNode(oContext, { threshold: -2, knee: 0, ratio: 20, attack: 0.002, release: 0.12 })
  oTamer.connect(oContext.destination)
  return oTamer
}
const needsTaming = (aVoices: Voice[]): boolean => aVoices.some(({ gain: fGain }) => fGain > 1) || aVoices.some((oOne, i) => aVoices.some((oOther, iOther) => iOther > i && oOther.at < oOne.to - oOne.fadeOut && oOne.at < oOther.to - oOther.fadeOut))

/** How much of it is got ready, in seconds, and how long before its turn a sound is opened. */
const AHEAD = 1.5
const EARLY = 2.5

export class Mixer extends Speaker {
  private aSources = new Set<AudioBufferSourceNode>()
  private aOuts: AudioNode[] = []
  private iRun = 0
  /** From the second `fSince` of the film, which is heard when the clock says `fStart`. */
  play(aVoices: Voice[], fSince: number, fStart: number, failed: (oError: unknown) => void): void {
    const iRun = ++this.iRun
    const fZero = fStart - fSince
    const oOut = needsTaming(aVoices) ? tamed(this.oContext) : this.oContext.destination
    if (oOut !== this.oContext.destination) this.aOuts.push(oOut)
    for (const oVoice of aVoices) if (oVoice.to > fSince) void this.feed(iRun, oVoice, fSince, fZero, oOut).catch((oError) => iRun === this.iRun && failed(oError))
  }
  private async feed(iRun: number, oVoice: Voice, fSince: number, fZero: number, oOut: AudioNode): Promise<void> {
    const { oContext } = this
    const isOn = (): boolean => iRun === this.iRun
    while (isOn() && fZero + oVoice.at - oContext.currentTime > EARLY) await pause(0.3)
    if (!isOn()) return
    const oGain = new GainNode(oContext, { gain: 0 })
    oGain.connect(oOut)
    this.aOuts.push(oGain)
    follow(oGain.gain, oVoice, fZero, fSince)
    for await (const { buffer: oBuffer, at: fAt } of soundsOf(oVoice, fSince)) {
      if (!isOn()) return
      const fBegin = Math.max(fAt, fSince, oVoice.at)
      const fWhen = fZero + fBegin
      const fLate = Math.max(0, oContext.currentTime - fWhen)
      const fSkip = fBegin - fAt + fLate
      const fLong = Math.min(oBuffer.duration, oVoice.to - fAt) - fSkip
      if (fLong > 0) {
        const oSource = new AudioBufferSourceNode(oContext, { buffer: oBuffer })
        oSource.connect(oGain)
        oSource.onended = () => this.aSources.delete(oSource)
        oSource.start(Math.max(0, fWhen + fLate), fSkip, fLong)
        this.aSources.add(oSource)
      }
      while (isOn() && fWhen - oContext.currentTime > AHEAD) await pause(0.2)
      if (!isOn()) return
    }
  }
  hush(): void {
    this.iRun++
    for (const oSource of this.aSources) oSource.stop()
    this.aSources.clear()
    for (const oOut of this.aOuts) oOut.disconnect()
    this.aOuts = []
  }
  override close(): void {
    this.hush()
    super.close()
  }
}

export const MIX_RATE = 48000
/** Seconds that are mixed at once. */
const STRETCH = 4
/** All of it, one stretch after another, as it has to be in the file. */
export async function* mixDown(aVoices: Voice[], fTotal: number, oStop?: AbortSignal): AsyncGenerator<AudioBuffer> {
  const bTame = needsTaming(aVoices)
  const aOpen = new Map<Voice, { stream: AsyncGenerator<Sound>; waiting: Sound[]; done: boolean }>()
  try {
    for (let fFrom = 0; fFrom < fTotal - 1e-6; fFrom += STRETCH) {
      oStop?.throwIfAborted()
      const fTo = Math.min(fTotal, fFrom + STRETCH)
      const oContext = new OfflineAudioContext(2, Math.max(1, Math.round((fTo - fFrom) * MIX_RATE)), MIX_RATE)
      const oOut = bTame ? tamed(oContext) : oContext.destination
      for (const oVoice of aVoices) {
        if (oVoice.at >= fTo || oVoice.to <= fFrom) continue
        const oOwn = aOpen.get(oVoice) ?? { stream: soundsOf(oVoice, 0), waiting: [], done: false }
        aOpen.set(oVoice, oOwn)
        while (!oOwn.done && (oOwn.waiting.at(-1) ? oOwn.waiting.at(-1)!.at + oOwn.waiting.at(-1)!.buffer.duration : -1) < fTo) {
          const oNext = await oOwn.stream.next()
          if (oNext.done) oOwn.done = true
          else oOwn.waiting.push(oNext.value)
        }
        const oGain = new GainNode(oContext, { gain: 0 })
        oGain.connect(oOut)
        follow(oGain.gain, oVoice, -fFrom, fFrom)
        for (const { buffer: oBuffer, at: fAt } of oOwn.waiting) {
          const fBegin = Math.max(fAt, fFrom, oVoice.at)
          const fLong = Math.min(fAt + oBuffer.duration, oVoice.to, fTo) - fBegin
          if (fLong <= 0) continue
          const oSource = new AudioBufferSourceNode(oContext, { buffer: oBuffer })
          oSource.connect(oGain)
          oSource.start(fBegin - fFrom, fBegin - fAt, fLong)
        }
        oOwn.waiting = oOwn.waiting.filter(({ buffer: oBuffer, at: fAt }) => fAt + oBuffer.duration > fTo)
      }
      yield await oContext.startRendering()
    }
  } finally {
    for (const { stream: oStream } of aOpen.values()) await oStream.return(undefined).catch(() => {})
  }
}
