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

/** The same ear for all the videos: it is only opened once, as it will be in the editor. */
export async function hearAll(aTalks: Talk[], onHeard: (oHeard: Heard) => void): Promise<void> {
  for (const { id: sEar, name: sName } of EARS) {
    let oRoom: Room | null = null
    let fOpen = 0
    try {
      for (const { file: oFile, where: sWhere } of aTalks) {
        const oDone = await trial(`Whisper ${sName}, ${sWhere}`, async (step) => {
          step('Sacando el sonido del vídeo')
          const { seconds: fSeconds } = await readClip(oFile)
          const fStart = performance.now()
          const aSound = await soundOf(oFile, fSeconds)
          const fSound = performance.now()
          if (!oRoom) {
            step('Abriendo el modelo')
            oRoom = await Room.open('processor')
            const [encoder, decoder, words] = await take(sEar)
            await oRoom.ask('learnToHear', { encoder, decoder, words }, [encoder.buffer, decoder.buffer, words.buffer])
            fOpen = performance.now() - fSound
          }
          step('Escuchando')
          const fHear = performance.now()
          const oHeard = await oRoom.ask('hear', { sound: aSound, language: null }, [aSound.buffer], (fDone) => step('Escuchando', fDone))
          const fSpent = (performance.now() - fHear) / 1000
          return {
            facts: { duraSegundos: round(fSeconds), sacarSonidoSegundos: round((fSound - fStart) / 1000, 2), abrirModeloSegundos: round(fOpen / 1000, 2), escucharSegundos: round(fSpent, 2), porMinutoDeVideo: round((fSpent / fSeconds) * 60), idioma: oHeard.language, frases: oHeard.said.length, palabras: countWords(oHeard.said), vecesQueEscucha: oHeard.tries, atascado: oHeard.stuck },
            said: oHeard.said,
            seconds: fSeconds,
            spent: fSpent,
          }
        })
        if (oDone) onHeard({ trial: oDone.trial, where: sWhere, ear: sName, said: oDone.said, seconds: oDone.seconds, spent: oDone.spent })
      }
    } finally {
      ;(oRoom as Room | null)?.close()
    }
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
