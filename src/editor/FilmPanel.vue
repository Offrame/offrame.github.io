<script setup lang="ts">
/* What can be done to what is under the line: to one of the videos, to something on top of them or to a sound. */
import { computed, ref, watch } from 'vue'
import { actsOf, JOINS } from '../film/joins'
import { copyPiece, fittingOf, isOver, isPiece, joinAll, lengthOf, piecesOf, removePiece, removeTune, seenAlways, setJoin, setTake, setTune, slotsOf, spanOf, splitAt, splitTune, tuneLength, widthFor, type Piece } from '../film/strip'
import { cuesIn, spread } from '../film/cues'
import { GESTURES, LOOPS, USUAL } from '../film/gestures'
import { lostIn } from '../film/mend'
import { aspectOf, changeLayer, findLayer, newId, type Gesture, type GestureId, type Join, type JoinId, type LoopId } from '../project/model'
import Icon from '../ui/Icon.vue'
import type { IconName } from '../ui/icons'
import { once, say } from '../ui/notice'
import { MEDIA_TYPES } from '../ui/picking'
import Ruler from '../ui/Ruler.vue'
import { useDeck, useDesk, useSession, type ToolId } from './desk'
import { addOver, addPieces, holdNow, holdSteady, makeBetter, startFollow, swapFor, turnRound } from './filming'
import { filesOf } from './sharing'
import Timeline from './Timeline.vue'

const emit = defineEmits<{ tool: [ToolId] }>()
const oSession = useSession()
const oDesk = useDesk()
const oDeck = useDeck()
const whole = oSession.whole
const oTune = computed(() => whole.value.film?.tunes.find(({ id: sId }) => sId === oDesk.film.tune))
const oLayer = computed(() => (oTune.value ? undefined : findLayer(whole.value, oSession.selected.value)))
/** What has a video or a photo with its own time. */
const oTaken = computed(() => (oLayer.value?.kind === 'photo' && oLayer.value.take ? (oLayer.value as Piece) : undefined))
const bSounds = computed(() => !!oTune.value || !!oTaken.value?.clip?.sound)

// ---- Actions -----------------------------------------------------------------------------------

function split(): void {
  oDeck.stop()
  const fTime = oSession.time.value
  const oHalves = oTune.value ? splitTune(whole.value, oTune.value.id, fTime) : oLayer.value && splitAt(whole.value, oLayer.value.id, fTime)
  if (!oHalves) return say('Lleva la línea a donde quieras cortar')
  oSession.editWhole(oHalves.doc, 'Separar')
  if (oTune.value) oDesk.film.tune = oHalves.second
  else oSession.selected.value = oHalves.second
}
function copy(): void {
  oDeck.stop()
  if (oTune.value) {
    const oCopy = { ...oTune.value, id: newId(), at: oTune.value.at + tuneLength(oTune.value) }
    oSession.editWhole({ ...whole.value, film: { ...whole.value.film!, tunes: [...whole.value.film!.tunes, oCopy] } }, 'Duplicar el sonido')
    oDesk.film.tune = oCopy.id
    return
  }
  if (!oLayer.value) return
  const { doc: oNew, copy: sCopy } = copyPiece(whole.value, oLayer.value.id)
  oSession.editWhole(oNew, 'Duplicar')
  const oCopy = findLayer(oNew, sCopy)!
  oDeck.seek(isPiece(oCopy) ? slotsOf(oNew).find(({ piece: oPiece }) => oPiece.id === sCopy)!.from : (oCopy.span?.from ?? 0))
  oSession.selected.value = sCopy
}
function drop(): void {
  oDeck.stop()
  if (oTune.value) {
    oSession.editWhole(removeTune(whole.value, oTune.value.id), 'Quitar el sonido')
    oDesk.film.tune = ''
    return
  }
  if (!oLayer.value) return
  if (isPiece(oLayer.value) && piecesOf(whole.value).length < 2) return say('Es lo único que queda en el vídeo')
  const sName = oLayer.value.name
  oSession.editWhole(removePiece(whole.value, oLayer.value.id), 'Eliminar')
  oDeck.seek(oSession.time.value)
  say(`${sName}: eliminado. Se recupera al deshacer`)
}
const always = (): void => oLayer.value && oSession.editWhole(seenAlways(whole.value, oLayer.value.id), 'Durante todo el vídeo')

interface Act {
  name: string
  icon: IconName
  act?: () => void
  /** Files are chosen for it. */
  files?: (aFiles: File[]) => void
  many?: boolean
  off?: boolean
}
const open = (sView: typeof oDesk.film.view) => (): void => void (oDesk.film.view = sView)
/** What has to be found out the first time it is asked for. */
async function steady(sId: string): Promise<void> {
  if ((await holdSteady(oSession, oDeck, sId)) && oTaken.value?.id === sId) oDesk.film.view = 'steady'
}
async function better(sId: string): Promise<void> {
  if (((isBetter.value && oTaken.value?.recipe.scan) || (await makeBetter(oSession, sId))) && oTaken.value?.id === sId) oDesk.film.view = 'better'
}
const aActs = computed<Act[]>(() => {
  const oOne = oLayer.value
  const aNew: Act[] = [{ name: 'Añadir', icon: 'plus', many: true, files: (aFiles) => void addPieces(oSession, oDeck, aFiles) }, { name: 'Superponer', icon: 'over', many: true, files: (aFiles) => void addOver(oSession, oDeck, aFiles) }]
  const aEnd: Act[] = [{ name: 'Duplicar', icon: 'copy', act: copy }, { name: 'Eliminar', icon: 'bin', act: drop }]
  const oSplit: Act = { name: 'Separar', icon: 'cut', act: split }
  const oMoves: Act = { name: 'Animar', icon: 'gesture', act: open('gesture') }
  const oVolume: Act = { name: 'Volumen', icon: 'sound', act: open('volume') }
  if (oTune.value) return [oSplit, oVolume, ...aEnd, ...aNew]
  if (!oOne) return aNew
  if (!oTaken.value) return [oSplit, ...(['text', 'draw', 'sticker'].includes(oOne.kind) ? [{ name: 'Editar', icon: 'write' as IconName, act: () => emit('tool', oOne.kind === 'text' ? 'text' : oOne.kind === 'draw' ? 'draw' : 'stickers') }] : []), ...(oOne.kind === 'adjust' ? [] : [oMoves]), { name: 'Todo el vídeo', icon: 'always', act: always, off: !oOne.span }, ...aEnd, ...aNew]
  const { clip: oClip, ahead: oAhead } = oTaken.value
  return [
    ...(isOver(oOne) ? [] : aNew), oSplit, ...(bSounds.value ? [oVolume] : []), ...(oClip ? [{ name: 'Velocidad', icon: 'speed' as IconName, act: open('speed') }] : []),
    ...(isOver(oOne) ? [oMoves] : []), ...(isPiece(oOne) ? [{ name: 'Capturar', icon: 'camera' as IconName, act: () => void holdNow(oSession, oDeck) }] : []), { name: 'Encuadre', icon: 'frame', act: open('frame') },
    ...(oClip ? [{ name: 'Seguir', icon: 'follow' as IconName, act: () => void startFollow(oSession, oDesk, oDeck, oOne.id, 'near') }, { name: 'Quitar fondo', icon: 'figure' as IconName, act: () => void startFollow(oSession, oDesk, oDeck, oOne.id, 'alone') }, { name: 'Mejorar', icon: 'better' as IconName, act: () => void better(oOne.id) }, { name: 'Estabilizar', icon: 'shake' as IconName, act: () => void steady(oOne.id) }] : []),
    ...(oClip ? [{ name: oAhead ? 'Del derecho' : 'Al revés', icon: 'rewind' as IconName, act: () => void turnRound(oSession, oDeck, oOne.id) }] : []),
    { name: 'Cambiar', icon: 'swap', files: (aFiles) => void swapFor(oSession, oOne.id, aFiles) }, ...aEnd, ...(isOver(oOne) ? aNew : []),
  ]
})
function close(): void {
  oDesk.film.view = ''
  oSession.settle()
}
// What is open is of what was in hand: with something else, it may make no sense
watch([oLayer, oTune], ([oNow, oSound], [oWas, oHad]) => {
  const { view: sView } = oDesk.film
  if (sView === 'join' || (oNow?.id === oWas?.id && oSound?.id === oHad?.id)) return
  if ((sView === 'volume' && !bSounds.value) || (['speed', 'steady', 'better', 'figure'].includes(sView) && (!oTaken.value?.clip || sView !== 'speed')) || (sView === 'frame' && !oTaken.value) || (sView === 'gesture' && !oMover.value)) close()
})

// ---- How fast ----------------------------------------------------------------------------------

const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4]
const fSpeed = computed(() => oTaken.value?.take.speed ?? 1)
const plainNumber = (fValue: number): string => String(Number(fValue.toFixed(2))).replace('.', ',')
function setSpeed(fValue: number, bDone = false): void {
  if (!oTaken.value) return
  const fNew = Number(Math.max(0.1, Math.min(10, fValue)).toFixed(2))
  oSession.editWhole(setTake(whole.value, oTaken.value.id, { speed: fNew }), 'Velocidad', bDone ? '' : `speed ${oTaken.value.id}`)
}
/** With fewer than these a second, what moves goes in jumps. */
const sJumps = computed(() => {
  const iRate = oTaken.value?.clip?.rate
  return iRate && iRate * fSpeed.value < 20 ? `Se grabó a ${iRate} imágenes por segundo: así de despacio irá a saltos` : ''
})

// ---- How loud ----------------------------------------------------------------------------------

const oLoud = computed(() => (oTune.value ? { volume: oTune.value.volume, fadeIn: oTune.value.fadeIn, fadeOut: oTune.value.fadeOut, long: tuneLength(oTune.value) } : oTaken.value ? { volume: oTaken.value.take.volume, fadeIn: oTaken.value.take.fadeIn ?? 0, fadeOut: oTaken.value.take.fadeOut ?? 0, long: lengthOf(oTaken.value.take) } : null))
function setLoud(oChange: { volume?: number; fadeIn?: number; fadeOut?: number }, sJoin: string): void {
  const sWhat = 'volume' in oChange ? 'Volumen' : 'fadeIn' in oChange ? 'Que entre poco a poco' : 'Que se vaya poco a poco'
  if (oTune.value) oSession.editWhole(setTune(whole.value, oTune.value.id, oChange), sWhat, `loud ${oTune.value.id} ${sJoin}`)
  else if (oTaken.value) oSession.editWhole(setTake(whole.value, oTaken.value.id, oChange), sWhat, `loud ${oTaken.value.id} ${sJoin}`)
}
const FADE_MOST = computed(() => Math.round(Math.min(5, (oLoud.value?.long ?? 5) / 2) * 10))

// ---- How it was recorded -----------------------------------------------------------------------

const fLost = computed(() => (oTaken.value ? Math.round(lostIn(oTaken.value) * 100) : 0))
const setSteady = (fValue: number): void => oTaken.value && oSession.editWhole(setTake(whole.value, oTaken.value.id, { steady: fValue }), 'Estabilizar', `steady ${oTaken.value.id}`)
function unsteady(): void {
  if (oTaken.value) oSession.editWhole(setTake(whole.value, oTaken.value.id, { steady: undefined }), 'Sin estabilizar')
  close()
}
const isBetter = computed(() => !!oTaken.value && !!(oTaken.value.recipe.fix || oTaken.value.recipe.sharpen || oTaken.value.take.calm))
function setBetter(oChange: { fix?: number; sharpen?: number; calm?: number }): void {
  const oOne = oTaken.value
  if (!oOne) return
  const { calm: fCalm, ...oLight } = oChange
  const [sWhat] = Object.keys(oChange)
  oSession.editWhole(changeLayer(whole.value, oOne.id, fCalm === undefined ? { recipe: { ...oOne.recipe, ...oLight } } : { take: { ...oOne.take, calm: fCalm } }), { fix: 'Luz y color', sharpen: 'Nitidez', calm: 'Quitar ruido' }[sWhat]!, `better ${sWhat} ${oOne.id}`)
}
function worsen(): void {
  const oOne = oTaken.value
  if (oOne) oSession.editWhole(changeLayer(whole.value, oOne.id, { recipe: { ...oOne.recipe, fix: 0, sharpen: 0 }, take: { ...oOne.take, calm: undefined } }), 'Sin mejorar')
  close()
}

// ---- Coming in and going away ------------------------------------------------------------------

type When = 'enter' | 'leave' | 'loop'
const WHENS: { id: When; name: string }[] = [{ id: 'enter', name: 'Entrada' }, { id: 'leave', name: 'Salida' }, { id: 'loop', name: 'Siempre' }]
const sWhen = ref<When>('enter')
/** What is on top of the film. Its pieces have changes from one to the next. */
const oMover = computed(() => (oLayer.value && !isPiece(oLayer.value) && oLayer.value.kind !== 'adjust' ? oLayer.value : undefined))
const oGesture = computed(() => (sWhen.value === 'loop' ? undefined : oMover.value?.[sWhen.value]))
const aKinds = computed<{ id: GestureId | LoopId; name: string }[]>(() => (sWhen.value === 'loop' ? LOOPS : GESTURES))
const sKind = computed(() => (sWhen.value === 'loop' ? oMover.value?.loop : oGesture.value?.kind))
function setGesture(oChange: { enter?: Gesture; leave?: Gesture; loop?: LoopId }, sLabel: string, sJoin = ''): void {
  const { value: oOne } = oMover
  if (!oOne) return
  const oNew = changeLayer(whole.value, oOne.id, oChange)
  // All the subtitles move in the same way
  oSession.editWhole(cuesIn(oNew).some(({ id: sId }) => sId === oOne.id) ? spread(oNew, oOne.id) : oNew, sLabel, sJoin && `${sJoin} ${oOne.id}`)
}
function gesture(sNew?: GestureId | LoopId): void {
  const sName = WHENS.find(({ id: sId }) => sId === sWhen.value)!.name
  setGesture(sWhen.value === 'loop' ? { loop: sNew as LoopId | undefined } : { [sWhen.value]: sNew && { kind: sNew, seconds: oGesture.value?.seconds ?? USUAL } }, sNew ? `Animar: ${sName.toLowerCase()}` : `Sin animar: ${sName.toLowerCase()}`)
  if (sNew) tryGesture()
}
/** It is seen from a little before it until a little after. */
function tryGesture(): void {
  if (!oMover.value) return
  const { from: fFrom, to: fTo } = spanOf(whole.value, oMover.value)
  const fTakes = oGesture.value?.seconds ?? 2
  const sWas = oMover.value.id
  oDeck.seek(Math.max(fFrom, sWhen.value === 'leave' ? fTo - fTakes - 0.5 : fFrom))
  oSession.selected.value = sWas
  void oDeck.play(sWhen.value === 'leave' ? fTo : Math.min(fTo, fFrom + fTakes + 0.5))
}

// ---- What has been followed in it --------------------------------------------------------------

const oFigure = computed(() => oTaken.value?.figure)
function setFigure(oChange: { alone?: boolean; near?: number }, sLabel: string, sJoin = ''): void {
  if (oTaken.value && oFigure.value) oSession.editWhole(changeLayer(whole.value, oTaken.value.id, { figure: { ...oFigure.value, ...oChange } }), sLabel, sJoin && `${sJoin} ${oTaken.value.id}`)
}
const pointAgain = (): void => oTaken.value && void startFollow(oSession, oDesk, oDeck, oTaken.value.id, oFigure.value?.alone ? 'alone' : 'near', true)

// ---- From one to the next ----------------------------------------------------------------------

const oJoined = computed(() => slotsOf(whole.value).find(({ piece: oPiece }) => oPiece.id === oDesk.film.join))
const oJoin = computed(() => oJoined.value?.piece.take.join)
watch(oJoined, (oSlot) => !oSlot && oDesk.film.view === 'join' && close())
/** It is chosen by seeing it. */
function rehearse(): void {
  const { value: oSlot } = oJoined
  if (!oSlot) return
  oDeck.seek(Math.max(0, oSlot.from - 0.7))
  void oDeck.play(oSlot.from + oSlot.shared + 0.7)
}
function join(sKind?: JoinId): void {
  if (!oJoined.value) return
  oSession.editWhole(setJoin(whole.value, oDesk.film.join, sKind && { kind: sKind, seconds: oJoin.value?.seconds ?? 0.6 }), sKind ? 'Cambio entre piezas' : 'Quitar el cambio')
  if (sKind) rehearse()
}
const setJoinLong = (fSeconds: number): void => oJoin.value && oSession.editWhole(setJoin(whole.value, oDesk.film.join, { ...oJoin.value, seconds: fSeconds }), 'Duración del cambio', `join ${oDesk.film.join}`)
function joinEvery(): void {
  const oNow: Join | undefined = oJoin.value
  oSession.editWhole(joinAll(whole.value, oNow), oNow ? 'El mismo cambio en todas' : 'Quitar todos los cambios')
  say(oNow ? 'Puesto entre todas las piezas' : 'Quitado de todas las piezas')
}
/** A page of each colour, half way through the change. */
const pictureOf = (sKind: JoinId) => {
  const { was: oWas, is: oIs, paper: sPaper } = actsOf(sKind, sKind === 'black' || sKind === 'white' ? 0.42 : 0.5, 1)
  const draw = (oAct: typeof oWas, sFill: string, sInk: string) => ({ fill: sFill, ink: sInk, opacity: oAct.share, transform: `translate(${(0.5 + oAct.x) * 30} ${(0.5 + oAct.y) * 30}) rotate(${(oAct.turn * 180) / Math.PI}) scale(${oAct.size})` })
  const { clip: oClip } = oIs
  return { paper: sPaper ?? '#1e1e1e', pages: [draw(oWas, '#9a9a9a', '#6b6b6b'), draw(oIs, '#ff4fa8', '#a8266a')], clip: oClip && { x: oClip.points[0] * 30, y: oClip.points[1] * 30, w: (oClip.points[2] - oClip.points[0]) * 30, h: (oClip.points[5] - oClip.points[1]) * 30, r: oClip.round * 30 } }
}
const aJoins = JOINS.map((oOne) => ({ ...oOne, picture: pictureOf(oOne.id) }))

// ---- On the page -------------------------------------------------------------------------------

const sFitting = computed(() => (oTaken.value ? fittingOf(oTaken.value, aspectOf(whole.value)) : 'free'))
function place(sWhat: 'whole' | 'cover' | 'turn' | 'mirror'): void {
  const oOne = oSession.layer.value
  if (oOne?.kind !== 'photo') return
  const fAspect = aspectOf(whole.value)
  const { place: oPlace } = oOne
  const sNow = fittingOf(oOne as Piece, fAspect)
  const oTurned = { ...oOne, place: { ...oPlace, turn: Math.atan2(Math.sin(oPlace.turn + Math.PI / 2), Math.cos(oPlace.turn + Math.PI / 2)) } }
  const oNew = sWhat === 'mirror' ? { ...oPlace, flipX: !oPlace.flipX } : sWhat === 'turn' ? { ...oTurned.place, ...(isPiece(oOne) && sNow !== 'free' && { w: widthFor(oTurned, fAspect, sNow === 'cover') }) } : { ...oPlace, x: 0.5, y: 0.5, w: widthFor(oOne, fAspect, sWhat === 'cover') }
  oSession.edit(changeLayer(oSession.doc.value, oOne.id, { place: oNew }), { whole: 'Ver entero', cover: 'Llenar la página', turn: 'Girar', mirror: 'Voltear' }[sWhat])
}
watch(() => oDesk.film.view, (sView) => sView === 'frame' && once('frame', 'Mueve el vídeo con un dedo, y agrándalo o gíralo con dos'))
</script>

<template>
  <section class="film" aria-label="Montaje">
    <template v-if="!oDesk.film.view">
      <Timeline v-if="!oDesk.wide" />
      <div class="strip acts">
        <template v-for="oAct in aActs" :key="oAct.name">
          <label v-if="oAct.files"><input class="only-read" type="file" :accept="MEDIA_TYPES" :multiple="oAct.many" @change="oAct.files(filesOf($event))" /><Icon :name="oAct.icon" :size="22" /><span>{{ oAct.name }}</span></label>
          <button v-else type="button" :disabled="oAct.off" @click="oAct.act?.()"><Icon :name="oAct.icon" :size="22" /><span>{{ oAct.name }}</span></button>
        </template>
      </div>
    </template>

    <template v-else>
      <Timeline v-if="!oDesk.wide" slim />
      <div class="head"><h2>{{ { speed: 'Velocidad', volume: 'Volumen', join: 'Cambio entre piezas', frame: 'Encuadre', steady: 'Estabilizar', better: 'Mejorar', figure: 'Lo que se sigue', gesture: 'Animar' }[oDesk.film.view] }}</h2><button v-if="oDesk.film.view === 'figure'" type="button" @click="pointAgain">Elegir otra cosa</button><button v-if="oDesk.film.view === 'steady'" type="button" @click="unsteady">Quitar</button><button v-if="oDesk.film.view === 'better'" type="button" @click="worsen">Quitar</button><button v-if="oDesk.film.view === 'join' && piecesOf(whole).length > 2" type="button" @click="joinEvery">{{ oJoin ? 'En todas' : 'Quitar todos' }}</button><button type="button" class="done" @click="close">Listo</button></div>

      <template v-if="oDesk.film.view === 'speed' && oTaken">
        <div class="line"><Ruler label="Velocidad" :value="Math.round(Math.log10(fSpeed) * 100)" @change="setSpeed(10 ** ($event / 100))" @done="oSession.settle()" /><b class="wide">{{ plainNumber(fSpeed) }}×</b></div>
        <div class="strip chips" role="radiogroup" aria-label="Velocidades habituales"><button v-for="fOne in SPEEDS" :key="fOne" type="button" role="radio" class="chip" :aria-checked="fOne === fSpeed" @click="setSpeed(fOne, true)">{{ plainNumber(fOne) }}×</button></div>
        <p class="hint">{{ sJumps || `Dura ${plainNumber(lengthOf(oTaken.take))} segundos` }}</p>
      </template>

      <template v-else-if="oDesk.film.view === 'steady' && oTaken">
        <div class="line"><span>Fuerza</span><Ruler label="Fuerza" :value="oTaken.take.steady ?? 0" :min="0" :max="100" :rest="50" @change="setSteady" @done="oSession.settle()" /><b>{{ oTaken.take.steady ?? 0 }}</b></div>
        <p class="hint">{{ fLost ? `Se recorta un ${fLost} % por los lados` : 'No hace falta recortar' }}</p>
      </template>

      <template v-else-if="oDesk.film.view === 'better' && oTaken">
        <div class="line"><span>Luz y color</span><Ruler label="Luz y color" :value="oTaken.recipe.fix" :min="0" :max="100" @change="setBetter({ fix: $event })" @done="oSession.settle()" /><b>{{ oTaken.recipe.fix }}</b></div>
        <div class="line"><span>Nitidez</span><Ruler label="Nitidez" :value="oTaken.recipe.sharpen" :min="0" :max="100" @change="setBetter({ sharpen: $event })" @done="oSession.settle()" /><b>{{ oTaken.recipe.sharpen }}</b></div>
        <div class="line"><span>Quitar ruido</span><Ruler label="Quitar ruido" :value="oTaken.take.calm ?? 0" :min="0" :max="100" @change="setBetter({ calm: $event })" @done="oSession.settle()" /><b>{{ oTaken.take.calm ?? 0 }}</b></div>
      </template>

      <template v-else-if="oDesk.film.view === 'gesture' && oMover">
        <div class="strip tabs" role="tablist"><button v-for="oOne in WHENS" :key="oOne.id" type="button" role="tab" :aria-selected="sWhen === oOne.id" @click="sWhen = oOne.id">{{ oOne.name }}</button></div>
        <div class="strip chips" role="radiogroup" :aria-label="WHENS.find(({ id }) => id === sWhen)!.name">
          <button type="button" role="radio" class="chip" :aria-checked="!sKind" @click="gesture()">Ninguna</button>
          <button v-for="oOne in aKinds" :key="oOne.id" type="button" role="radio" class="chip" :aria-checked="sKind === oOne.id" @click="gesture(oOne.id)">{{ oOne.name }}</button>
        </div>
        <div v-if="oGesture" class="line"><span>Dura</span><Ruler label="Décimas de segundo que dura" :value="Math.round(oGesture.seconds * 10)" :min="1" :max="20" :rest="4" @change="setGesture({ [sWhen]: { ...oGesture, seconds: $event / 10 } }, 'Duración', `gesture ${sWhen}`)" @done="oSession.settle(); tryGesture()" /><b>{{ plainNumber(oGesture.seconds) }} s</b></div>
      </template>

      <template v-else-if="oDesk.film.view === 'figure' && oFigure">
        <div class="strip chips">
          <button type="button" class="chip" :aria-pressed="oFigure.near !== undefined" @click="setFigure({ near: oFigure.near === undefined ? 60 : undefined }, oFigure.near === undefined ? 'Seguir' : 'Sin seguir')">Seguirlo</button>
          <button type="button" class="chip" :aria-pressed="!!oFigure.alone" @click="setFigure({ alone: !oFigure.alone }, oFigure.alone ? 'Con su fondo' : 'Quitar el fondo')">Quitar el fondo</button>
        </div>
        <div v-if="oFigure.near !== undefined" class="line"><span>Acercar</span><Ruler label="Acercar" :value="oFigure.near" :min="0" :max="100" @change="setFigure({ near: $event }, 'Acercar', 'near')" @done="oSession.settle()" /><b>{{ oFigure.near }}</b></div>
        <p v-if="oFigure.alone && !oTaken?.span" class="hint">Detrás se ve el fondo que elijas en Formato.</p>
      </template>

      <template v-else-if="oDesk.film.view === 'volume' && oLoud">
        <div class="line"><span>Volumen</span><Ruler label="Volumen" :value="oLoud.volume" :min="0" :max="200" :rest="100" @change="setLoud({ volume: $event }, 'volume')" @done="oSession.settle()" /><b>{{ oLoud.volume }}</b></div>
        <div class="line"><span>Entra en</span><Ruler label="Décimas de segundo que tarda en entrar" :value="Math.round(oLoud.fadeIn * 10)" :min="0" :max="FADE_MOST" @change="setLoud({ fadeIn: $event / 10 }, 'in')" @done="oSession.settle()" /><b>{{ plainNumber(oLoud.fadeIn) }} s</b></div>
        <div class="line"><span>Se va en</span><Ruler label="Décimas de segundo que tarda en irse" :value="Math.round(oLoud.fadeOut * 10)" :min="0" :max="FADE_MOST" @change="setLoud({ fadeOut: $event / 10 }, 'out')" @done="oSession.settle()" /><b>{{ plainNumber(oLoud.fadeOut) }} s</b></div>
      </template>

      <template v-else-if="oDesk.film.view === 'join' && oJoined">
        <div class="strip joins" role="radiogroup" aria-label="Cambio">
          <button type="button" role="radio" :aria-checked="!oJoin" @click="join()"><span class="cut" />Corte</button>
          <button v-for="oOne in aJoins" :key="oOne.id" type="button" role="radio" :aria-checked="oJoin?.kind === oOne.id" @click="join(oOne.id)">
            <svg viewBox="0 0 30 30" width="44" height="44" aria-hidden="true"><rect width="30" height="30" :fill="oOne.picture.paper" /><clipPath :id="`join-${oOne.id}`"><rect v-if="oOne.picture.clip" :x="oOne.picture.clip.x" :y="oOne.picture.clip.y" :width="oOne.picture.clip.w" :height="oOne.picture.clip.h" :rx="oOne.picture.clip.r" /><rect v-else width="30" height="30" /></clipPath><filter id="join-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.9" /></filter><g :filter="oOne.id === 'blur' ? 'url(#join-soft)' : undefined"><g v-for="(oPage, i) in oOne.picture.pages" :key="i" :clip-path="i ? `url(#join-${oOne.id})` : undefined"><g :opacity="oPage.opacity" :transform="oPage.transform"><rect x="-15" y="-15" width="30.5" height="30.5" :fill="oPage.fill" /><path :d="i ? 'M-9 9L0 -8L9 9z' : 'M-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0z'" :fill="oPage.ink" /></g></g></g><path v-if="oOne.id === 'mosaic'" d="M0 0h10v10H0zM20 0h10v10H20zM10 10h10v10H10zM0 20h10v10H0zM20 20h10v10H20z" fill="#9a9a9a" /></svg>{{ oOne.name }}
          </button>
        </div>
        <div v-if="oJoin" class="line"><span>Dura</span><Ruler label="Décimas de segundo del cambio" :value="Math.round(oJoin.seconds * 10)" :min="1" :max="30" :rest="6" @change="setJoinLong($event / 10)" @done="oSession.settle(); rehearse()" /><b>{{ plainNumber(oJoin.seconds) }} s</b></div>
      </template>

      <div v-else-if="oDesk.film.view === 'frame' && oTaken" class="chips places">
        <button type="button" class="chip" :aria-pressed="sFitting === 'whole'" @click="place('whole')"><Icon name="shrink" :size="18" />Entero</button>
        <button type="button" class="chip" :aria-pressed="sFitting === 'cover'" @click="place('cover')"><Icon name="grow" :size="18" />Llenar</button>
        <button type="button" class="chip icon" aria-label="Girar" @click="place('turn')"><Icon name="turn" :size="19" /></button>
        <button type="button" class="chip icon" aria-label="Voltear" @click="place('mirror')"><Icon name="mirror" :size="19" /></button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.film { display: flex; flex-direction: column; height: 240px; }
.acts { flex: none; align-items: center; height: 60px; padding: 0 6px; }
.acts > * { flex: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-width: 68px; height: 56px; padding: 0 6px; border-radius: var(--r-control); font-size: 0.75rem; font-stretch: 84%; font-weight: 500; white-space: nowrap; color: #e2e2e2; cursor: pointer; }
.acts button:disabled { opacity: 0.38; }
.acts label:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: -3px; }
.head { display: flex; flex: none; align-items: center; gap: 8px; height: 44px; padding: 0 8px 0 var(--edge); }
.head h2 { flex: 1; font-size: 0.9375rem; font-weight: 700; }
.head button { height: 44px; padding: 0 12px; font-size: 0.9375rem; font-weight: 600; color: var(--ink-soft); }
.head .done { color: var(--accent-soft); font-weight: 700; }
.line .wide { min-width: 48px; }
.line b { min-width: 42px; white-space: nowrap; }
.line > span { min-width: 58px; }
.joins { flex: none; gap: 2px; height: 84px; padding: 4px 10px 0; }
.joins button { flex: none; display: flex; flex-direction: column; align-items: center; gap: 7px; width: 68px; font-size: 0.75rem; color: #c4c4c4; white-space: nowrap; }
.joins svg, .cut { width: 44px; height: 44px; border-radius: var(--r-control); overflow: hidden; }
.cut { background: linear-gradient(90deg, #9a9a9a 50%, var(--accent) 50%); }
.joins [aria-checked='true'] { color: #fff; font-weight: 700; }
.joins [aria-checked='true'] > :first-child { outline: 2.5px solid #fff; outline-offset: 2px; }
.places { margin-top: 12px; }
@media (min-width: 1000px) {
  .film { height: auto; }
  .acts { flex-wrap: wrap; height: auto; padding: 4px 0; }
  .head { padding: 0; }
  .joins { flex-wrap: wrap; height: auto; gap: 10px 2px; padding: 6px 0; }
}
</style>
