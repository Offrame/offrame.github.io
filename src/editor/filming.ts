/* What is done to a film that takes a while: bringing videos and sounds, taking a photo of an instant, or turning a video round. */

import type { Deck } from '../film/deck'
import { isMeasured, mendOf } from '../film/mend'
import { addTune, cutNear, holdAt, insertPieces, isPiece, layOver, piecesOf, slotAt, slotsOf, sourceAt, spanOf, swapPiece, turnAhead, turnBack } from '../film/strip'
import { bringAll, named } from '../project/bring'
import { keepClip, openClip, takeSound } from '../project/clips'
import { changeLayer, findLayer, newId, type PhotoLayer } from '../project/model'
import { takePhoto } from '../project/photos'
import type { Session } from '../project/session'
import { meanwhile, opening, say, sayError, waiting } from '../ui/notice'
import type { Desk } from './desk'

const NO_ROOM = '¿Queda sitio en el dispositivo?'
async function bring(oSession: Session, aFiles: File[]) {
  try {
    return await meanwhile(opening(aFiles.length), bringAll(aFiles, oSession.id, true))
  } catch (oError) {
    sayError(oError)
    return []
  }
}
/** At the cut that is nearest to the line, and the line goes to where they begin. */
export const addPieces = (oSession: Session, oDeck: Deck, aFiles: File[]): Promise<void> => oSession.during((async () => {
  oDeck.stop()
  const aBrought = await bring(oSession, aFiles)
  if (!aBrought.length) return
  const { value: oWhole } = oSession.whole
  const iAt = cutNear(oWhole, oSession.time.value)
  const oNew = insertPieces(oWhole, aBrought, iAt)
  oSession.editWhole(oNew, `Añadir ${named(aBrought)}`)
  const oFirst = slotsOf(oNew)[iAt]
  oDeck.seek(oFirst.from)
  oSession.selected.value = oFirst.piece.id
})())
/** On top of everything, from the line on. */
export const addOver = (oSession: Session, oDeck: Deck, aFiles: File[]): Promise<void> => oSession.during((async () => {
  oDeck.stop()
  for (const oBrought of await bring(oSession, aFiles)) {
    const { doc: oNew, layer: oLayer } = layOver(oSession.whole.value, oBrought, oSession.time.value)
    oSession.editWhole(oNew, `Superponer ${named([oBrought])}`)
    oSession.selected.value = oLayer.id
  }
})())
export const swapFor = (oSession: Session, sId: string, aFiles: File[]): Promise<void> => oSession.during((async () => {
  const [oBrought] = await bring(oSession, aFiles.slice(0, 1))
  if (oBrought && findLayer(oSession.whole.value, sId)) oSession.editWhole(swapPiece(oSession.whole.value, sId, oBrought), 'Cambiar por otro')
})())
export const bringTune = (oSession: Session, oDesk: Desk, oDeck: Deck, oFile: File): Promise<void> => oSession.during((async () => {
  oDeck.stop()
  try {
    const { clip: oClip, kept: oKept } = await meanwhile('Sacando el sonido…', takeSound(oFile, oSession.id))
    oKept.catch(() => say(`No se ha podido guardar el sonido. ${NO_ROOM}`, true))
    const { doc: oNew, tune: sTune } = addTune(oSession.whole.value, oFile.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Sonido', oClip, oSession.time.value)
    oSession.editWhole(oNew, 'Añadir un sonido')
    oDesk.film.tune = sTune
  } catch (oError) {
    sayError(oError)
  }
})())

const MOST_STILL = 4096
/** The instant that is being seen, as a photo of some seconds between the two halves of its video. */
export const holdNow = (oSession: Session, oDeck: Deck): Promise<void> => oSession.during((async () => {
  oDeck.stop()
  const fTime = oSession.time.value
  const oSlot = slotAt(oSession.whole.value, fTime)
  if (!oSlot) return
  const { piece: { id: sId, clip: oClip, take: oTake, picture: sPicture, ratio: fRatio }, from: fFrom } = oSlot
  try {
    let oStill = { picture: sPicture, ratio: fRatio }
    if (oClip) {
      const { pictureAt } = await import('../movie/clips')
      const oBlob = await meanwhile('Capturando el momento…', pictureAt(openClip(oClip), sourceAt(oTake, fTime - fFrom), MOST_STILL, (fStamp) => mendOf(oSlot.piece, fStamp)))
      const oPhoto = await takePhoto(new File([oBlob], 'momento.jpg', { type: 'image/jpeg' }), newId(), oSession.id, false)
      oPhoto.kept.catch(() => say(`No se ha podido guardar la foto. ${NO_ROOM}`, true))
      oStill = { picture: oPhoto.id, ratio: oPhoto.note.w / oPhoto.note.h }
    }
    if (!piecesOf(oSession.whole.value).some((oPiece) => oPiece.id === sId)) return
    const { doc: oNew, still: sStill } = holdAt(oSession.whole.value, sId, fTime, oStill)
    oSession.editWhole(oNew, 'Capturar el momento')
    oDeck.seek(slotsOf(oNew).find(({ piece: oPiece }) => oPiece.id === sStill)!.from)
    oSession.selected.value = sStill
  } catch (oError) {
    sayError(oError)
  }
})())

/** From the end to the beginning, or as it was recorded if it already is. */
export const turnRound = (oSession: Session, oDeck: Deck, sId: string): Promise<void> => oSession.during((async () => {
  oDeck.stop()
  const oLayer = findLayer(oSession.whole.value, sId)
  if (oLayer?.kind !== 'photo' || !oLayer.clip || !oLayer.take) return
  if (oLayer.ahead) return oSession.editWhole(turnAhead(oSession.whole.value, sId), 'Como se grabó')
  const { clip: oClip, take: oTake } = oLayer
  const oWait = waiting()
  // While the screen is off, a phone stops working
  const oAwake = await navigator.wakeLock?.request('screen').catch(() => null)
  try {
    oWait.tell('Preparando el vídeo al revés…')
    const { backwards } = await import('../movie/backwards')
    const oMade = await backwards(openClip(oClip), oTake.from, oTake.to, (fDone) => oWait.tell(`Preparando el vídeo al revés… ${Math.round(fDone * 100)} %`))
    const { clip: oBack, kept: oKept } = await keepClip(oMade, oSession.id)
    oKept.catch(() => say(`No se ha podido guardar el vídeo. ${NO_ROOM}`, true))
    const oNow = findLayer(oSession.whole.value, sId)
    // If it has been cut meanwhile, what has been made is no longer what is asked for
    if (oNow?.kind !== 'photo' || oNow.clip !== oClip || oNow.take?.from !== oTake.from || oNow.take.to !== oTake.to) return say('El vídeo ha cambiado mientras se preparaba. Vuelve a pedirlo')
    oSession.editWhole(turnBack(oSession.whole.value, sId, oBack), 'Invertir')
    if (isPiece(oNow)) oDeck.seek(spanOf(oSession.whole.value, oNow).from)
  } catch (oError) {
    sayError(oError)
  } finally {
    oWait.end()
    void oAwake?.release()
  }
})())

type Filmed = PhotoLayer & { clip: NonNullable<PhotoLayer['clip']>; take: NonNullable<PhotoLayer['take']> }
const filmedIn = (oSession: Session, sId: string): Filmed | undefined => {
  const oLayer = findLayer(oSession.whole.value, sId)
  return oLayer?.kind === 'photo' && oLayer.clip && oLayer.take ? (oLayer as Filmed) : undefined
}
const STRENGTH = 50
/** Takes its trembling away. The first time, how its camera moved has to be found out. */
export const holdSteady = (oSession: Session, oDeck: Deck, sId: string): Promise<boolean> => oSession.during((async () => {
  oDeck.stop()
  const oLayer = filmedIn(oSession, sId)
  if (!oLayer) return false
  const { clip: oClip, take: oTake } = oLayer
  let { shake: oShake } = oLayer
  if (!isMeasured(oTake, oShake)) {
    const oWait = waiting()
    const oAwake = await navigator.wakeLock?.request('screen').catch(() => null)
    try {
      oWait.tell('Mirando cómo se mueve la cámara…')
      const { measure } = await import('../film/measure')
      oShake = await measure(openClip(oClip), oClip.seconds, oTake.from, oTake.to, (fDone) => oWait.tell(`Mirando cómo se mueve la cámara… ${Math.round(fDone * 100)} %`))
    } catch (oError) {
      sayError(oError)
      return false
    } finally {
      oWait.end()
      void oAwake?.release()
    }
  }
  const oNow = filmedIn(oSession, sId)
  if (!oNow || oNow.clip !== oClip) return false
  const { value: oWhole } = oSession.whole
  oSession.editWhole(changeLayer(oWhole, sId, { shake: oShake, take: { ...oNow.take, steady: oNow.take.steady || STRENGTH } }), 'Estabilizar')
  return true
})())
const LIGHT = 65
/** Its light, its colour, what is fine in it and its noise, as much as it needs of each. */
export const makeBetter = (oSession: Session, sId: string): Promise<boolean> => oSession.during((async () => {
  const oLayer = filmedIn(oSession, sId)
  if (!oLayer) return false
  try {
    const { lacksOf } = await import('../film/measure')
    const { scan: aScan, calm: iCalm, sharpen: iSharpen } = await meanwhile('Mirando qué le falta…', lacksOf(openClip(oLayer.clip), oLayer.clip.seconds, oLayer.take))
    const oNow = filmedIn(oSession, sId)
    if (!oNow || oNow.clip !== oLayer.clip) return false
    oSession.editWhole(changeLayer(oSession.whole.value, sId, { recipe: { ...oNow.recipe, fix: LIGHT, scan: aScan, sharpen: Math.max(oNow.recipe.sharpen, iSharpen) }, take: { ...oNow.take, calm: iCalm } }), 'Mejorar')
    return true
  } catch (oError) {
    sayError(oError)
    return false
  }
})())
