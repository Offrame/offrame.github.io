/* Whisper with videos of someone talking, and how long it takes to put them together with their subtitles. */

import { countWords, lineAt, soundOf, toLines } from '../ai/hearing'
import { Room } from '../ai/room'
import { take } from '../ai/shelf'
import type { Said } from '../box/talk'
import { readClip } from '../movie/clips'
import { film, fit, type Shot } from './film'
import { round, trial, type Step, type Trial } from './trials'

export const EARS = [
  { id: 'hearFast', name: 'rápido' },
  { id: 'hearFine', name: 'preciso' },
] as const
export interface Talk {
  file: File
  where: string
}
export interface Heard {
  trial: Trial
  where: string
  ear: string
  said: Said[]
  seconds: number
  spent: number
}

export type EarId = (typeof EARS)[number]['id']
const megas = (iBytes: number): number => Math.round(iBytes / 1e6)

/** First it listens to all the videos, and then it writes them down. */
export async function hearAll(aTalks: Talk[], sEar: EarId, onHeard: (oHeard: Heard) => void): Promise<void> {
  const sName = EARS.find(({ id }) => id === sEar)!.name
  let oRoom: Room | null = null
  try {
    const oListened = await trial(`Whisper ${sName}, escuchar`, async (step) => {
      step('Sacando el sonido del vídeo')
      const aSounds = await Promise.all(aTalks.map(async ({ file: oFile }) => soundOf(oFile, (await readClip(oFile)).seconds)))
      step('Abriendo la primera mitad del modelo')
      const fOpen = performance.now()
      oRoom = await Room.open('processor')
      const [encoder] = await take(sEar, 0, 1)
      await oRoom.ask('learnToListen', { encoder }, [encoder.buffer])
      const fOpened = (performance.now() - fOpen) / 1000
      const aSpent: number[] = []
      const aSeconds = aSounds.map(({ length: iLong }) => iLong / 16000)
      for (const [i, aSound] of aSounds.entries()) {
        const fStart = performance.now()
        step('Escuchando', i / aSounds.length, { abrirModeloSegundos: round(fOpened, 2) })
        await oRoom.ask('listen', { sound: aSound }, [aSound.buffer], (fDone) => step('Escuchando', (i + fDone) / aSounds.length))
        aSpent.push((performance.now() - fStart) / 1000)
      }
      return { facts: { abrirModeloSegundos: round(fOpened, 2), escucharSegundos: round(aSpent.reduce((fSum, fOne) => fSum + fOne, 0), 2), memoriaMB: megas(await oRoom.ask('weigh', null)) }, spent: aSpent, seconds: aSeconds }
    })
    if (!oListened) return
    for (const [i, { where: sWhere }] of aTalks.entries()) {
      const fSeconds = oListened.seconds[i]
      const oDone = await trial(`Whisper ${sName}, ${sWhere}`, async (step) => {
        if (!i) {
          step('Abriendo la segunda mitad del modelo')
          const [decoder, words] = await take(sEar, 1)
          await oRoom!.ask('learnToWrite', { decoder, words }, [decoder.buffer, words.buffer])
        }
        step('Escribiendo')
        const fStart = performance.now()
        const oHeard = await oRoom!.ask('write', { which: i, language: null }, [], (fDone) => step('Escribiendo', fDone))
        const fSpent = oListened.spent[i] + (performance.now() - fStart) / 1000
        return {
          facts: { duraSegundos: round(fSeconds), enTotalSegundos: round(fSpent, 2), porMinutoDeVideo: round((fSpent / fSeconds) * 60), idioma: oHeard.language, frases: oHeard.said.length, palabras: countWords(oHeard.said), vecesQueEscribe: oHeard.tries, atascado: oHeard.stuck, memoriaMB: megas(await oRoom!.ask('weigh', null)) },
          said: oHeard.said,
          spent: fSpent,
        }
      })
      if (oDone) onHeard({ trial: oDone.trial, where: sWhere, ear: sName, said: oDone.said, seconds: fSeconds, spent: oDone.spent })
    }
  } finally {
    ;(oRoom as Room | null)?.close()
  }
}

function write(oPen: OffscreenCanvasRenderingContext2D, sText: string, w: number, h: number): void {
  if (!sText) return
  const fLetter = Math.min(w, h) * 0.058
  oPen.font = `700 ${fLetter}px Archivo, system-ui, sans-serif`
  oPen.textAlign = 'center'
  oPen.textBaseline = 'middle'
  const fWide = Math.min(w * 0.94, oPen.measureText(sText).width + fLetter * 1.1)
  const y = h * 0.84
  oPen.fillStyle = 'rgb(0 0 0 / 0.72)'
  oPen.beginPath()
  oPen.roundRect((w - fWide) / 2, y - fLetter * 0.85, fWide, fLetter * 1.7, fLetter * 0.25)
  oPen.fill()
  oPen.fillStyle = '#fff'
  oPen.fillText(sText, w / 2, y + fLetter * 0.05, w * 0.9)
}
/** The videos one after another, twice, with what is said in each one written on them. */
export const putTogether = (aTalks: Talk[], aHeard: Heard[]) =>
  trial('Montaje con subtítulos', async (step: Step) => {
    step('Montando el vídeo')
    const aClips = await Promise.all(aTalks.map(async (oTalk) => ({ ...oTalk, ...(await readClip(oTalk.file)) })))
    const oSize = fit(aClips[0].w, aClips[0].h, 1080)
    const aOnce = aClips.map(({ file: oFile, where: sWhere, seconds: fSeconds, w, h }): Shot => {
      const aLines = toLines(aHeard.findLast((oHeard) => oHeard.where === sWhere)?.said ?? [])
      const fScale = Math.min(oSize.w / w, oSize.h / h)
      return {
        file: oFile,
        seconds: fSeconds,
        paint: (oPen, oFrame, fTime) => {
          oPen.fillStyle = '#000'
          oPen.fillRect(0, 0, oSize.w, oSize.h)
          oFrame.draw(oPen, (oSize.w - w * fScale) / 2, (oSize.h - h * fScale) / 2, w * fScale, h * fScale)
          write(oPen, lineAt(aLines, fTime), oSize.w, oSize.h)
        },
      }
    })
    const aShots = [...aOnce, ...aOnce]
    const fAll = aShots.reduce((fSum, { seconds: fSeconds }) => fSum + fSeconds, 0)
    const fStart = performance.now()
    const { blob: oMovie, sound: bSound } = await film(aShots, oSize, (fDone) => step('Montando el vídeo', fDone))
    const fSpent = (performance.now() - fStart) / 1000
    return {
      facts: { trozos: aShots.length, original: `${aClips[0].w} × ${aClips[0].h}`, salida: `${oSize.w} × ${oSize.h}`, duraSegundos: round(fAll), montarSegundos: round(fSpent), porMinutoDeVideo: round((fSpent / fAll) * 60), conSonido: bSound, pesaMB: round(oMovie.size / 1e6) },
      movie: oMovie,
      spent: fSpent,
      seconds: fAll,
    }
  })
