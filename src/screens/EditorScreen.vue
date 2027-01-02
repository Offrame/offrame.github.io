<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, markRaw, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import AdjustPanel from '../editor/AdjustPanel.vue'
import CuePanel from '../editor/CuePanel.vue'
import CropPanel from '../editor/CropPanel.vue'
import CropStage from '../editor/CropStage.vue'
import CurveBox from '../editor/CurveBox.vue'
import CutPanel from '../editor/CutPanel.vue'
import CutStage from '../editor/CutStage.vue'
import DrawPanel from '../editor/DrawPanel.vue'
import CollagePanel from '../editor/CollagePanel.vue'
import { canMove, setDeck, setDesk, toolsOf, type ToolId } from '../editor/desk'
import ErasePanel from '../editor/ErasePanel.vue'
import ExportSheet from '../editor/ExportSheet.vue'
import FilmBar from '../editor/FilmBar.vue'
import FilmPanel from '../editor/FilmPanel.vue'
import { addOver, endFollow, followIt } from '../editor/filming'
import FollowPanel from '../editor/FollowPanel.vue'
import FollowStage from '../editor/FollowStage.vue'
import FilterPanel from '../editor/FilterPanel.vue'
import LayerPanel from '../editor/LayerPanel.vue'
import LayerStack from '../editor/LayerStack.vue'
import MoviePlayer from '../editor/MoviePlayer.vue'
import PagePanel from '../editor/PagePanel.vue'
import Stage from '../editor/Stage.vue'
import StickerPanel from '../editor/StickerPanel.vue'
import TextPanel from '../editor/TextPanel.vue'
import Timeline from '../editor/Timeline.vue'
import TunePanel from '../editor/TunePanel.vue'
import Writer from '../editor/Writer.vue'
import { film as filmTools } from '../film/tools'
import { isPiece, piecesOf, removePiece, slotAt, splitAt } from '../film/strip'
import { isClipFile } from '../project/clips'
import { cropDoc, fitCrop, isSameCrop, startCrop } from '../project/crop'
import { framesIn } from '../movie/pace'
import { Player } from '../movie/player'
import { copyGroup, isOut, isStill, removeGroup, shiftGroup } from '../project/groups'
import { addLayer, aspectOf, changeLayer, copyOf, freeName, isPlaced, isWide, movingIn, newId, photoLayer, placeInside, removeLayer, soundOf, takesLight } from '../project/model'
import { openPhoto, takePhoto } from '../project/photos'
import type { Session } from '../project/session'
import { Cutting } from '../cut/cutting'
import { newSticker } from '../sticker/sticker'
import Icon from '../ui/Icon.vue'
import IconButton from '../ui/IconButton.vue'
import { meanwhile, opening, say, sayError } from '../ui/notice'

const { session: oSession } = defineProps<{ session: Session }>()
const emit = defineEmits<{ leave: [] }>()
const { desk: oDesk, preview: oPreview } = setDesk(oSession)
/** In a film there is something that moves it. */
const bFilm = !!oSession.whole.value.film
const oDeck = bFilm ? new (filmTools().Deck)(oSession, oPreview, sayError) : null
if (oDeck) setDeck(oDeck)

const oStage = useTemplateRef('stage')
const bOriginal = ref(false)
const bExport = ref(false)
const bDropping = ref(false)
// A frame of a video is put right as it comes: for it to be seen as it was, it has to come again
watch(bOriginal, () => void oDeck?.refresh())
// The graphics chip may be taken away while the app is in the background: a new stage asks for it again
const iLife = ref(0)

const aTools = computed(() => toolsOf(oSession.doc.value))
const oTool = computed(() => aTools.value.find(({ id: sId }) => sId === oDesk.tool)!)
function choose(sTool: ToolId): void {
  const bSame = oDesk.open && oDesk.tool === sTool
  // Going to something else says yes to the crop: it can be undone, and losing it could not
  if (oDesk.crop) endCrop(true)
  if (oDesk.cut) void endCut(true)
  if (oDesk.follow) {
    if (oDesk.follow.doing.value) return say('Espera a que termine, o cancélalo')
    endFollow(oDesk)
  }
  // Touching the one that is open closes it, and only the photo is left
  if (bSame) {
    oDesk.open = oDesk.apart = false
    oDesk.gather = null
    return
  }
  const bBack = !oDesk.open && oDesk.tool === sTool && sTool !== 'crop'
  oDesk.open = true
  if (bBack) return
  oDesk.tool = sTool
  oDesk.picking = null
  // Light and filters are for photos: with something else in hand, they go back to the photo that was
  if ((sTool === 'adjust' || sTool === 'filters') && !takesLight(oSession.layer.value)) oSession.selected.value = bFilm ? (slotAt(oSession.whole.value, oSession.time.value)?.piece.id ?? '') : sGround
  oDeck?.stop()
  Object.assign(oDesk.film, { view: '', tune: '' })
  // What is put right is a photo
  if (sTool === 'erase' && oSession.layer.value?.kind !== 'photo') oSession.selected.value = oSession.doc.value.layers.find(({ kind: sKind }) => sKind === 'photo')?.id ?? ''
  oDesk.layerView = 'list'
  oDesk.adjustView = 'dials'
  oDesk.apart = false
  oDesk.gather = null
  if (sTool === 'crop') oDesk.crop = startCrop(oSession.doc.value)
}
/** The last layer in hand that light can be given to. */
let sGround = oSession.doc.value.layers[0]?.id ?? ''
watch(
  oSession.layer,
  (oLayer) => {
    if (oLayer && takesLight(oLayer)) sGround = oLayer.id
    // On a wide screen the list is always there, and choosing a text or a drawing in it is asking for its controls
    else if (oLayer && oDesk.wide && !oDesk.crop) oDesk.tool = oLayer.kind === 'text' ? 'text' : 'draw'
    oDesk.picking = null
    if (!oSession.doc.value.layers.some(({ id: sId }) => sId === sGround)) sGround = oSession.doc.value.layers.find(({ kind: sKind }) => sKind === 'photo')?.id ?? ''
  },
  { immediate: true },
)

/** The keyboard of a phone covers the page instead of making it smaller: what is left is measured, and everything fits in it. */
const oRoom = ref<Record<string, string> | undefined>()
function fitKeyboard(): void {
  const oSeen = visualViewport
  oRoom.value = oSeen && oDesk.writing && !oDesk.wide && innerHeight - oSeen.height > 80 ? { top: `${oSeen.offsetTop}px`, height: `${oSeen.height}px`, bottom: 'auto', paddingBottom: '0' } : undefined
}
watch(() => oDesk.writing, fitKeyboard)

function endCrop(bApply: boolean): void {
  const oDoc = oSession.doc.value
  const oCrop = oDesk.crop && fitCrop(oDoc, oDesk.crop)
  oDesk.crop = null
  // What comes next is looking at how it has turned out
  oDesk.open = false
  if (bApply && oCrop && !isSameCrop(oDoc, oCrop)) oSession.edit(cropDoc(oDoc, oCrop), 'Recortar')
  void nextTick(() => oStage.value?.fit(false))
}
// ---- Videos ------------------------------------------------------------------------------------

const oPlayer = shallowRef<Player | null>(null)
/** It is made at once, in the touch itself: later, the phone would not let it sound. */
function playAll(): void {
  const oDoc = oSession.doc.value
  const oNew = new Player(framesIn(oDoc))
  if (soundOf(oDoc)) oNew.ready()
  oPlayer.value = oNew
}
const bMoves = computed(() => !bFilm && movingIn(oSession.doc.value).some((oLayer) => !isOut(oSession.doc.value, oLayer)) && !oDesk.crop && !oDesk.cut && !oDesk.apart && !oDesk.picking && !bOriginal.value)

// ---- Stickers ----------------------------------------------------------------------------------

/** Cuts from the photo in hand or, if it is given, from another one that is added to the project for it. */
async function startCut(oFile: File | null): Promise<void> {
  try {
    const aLayers = oSession.doc.value.layers
    const oSource = aLayers.find((oLayer) => oLayer.id === sGround && oLayer.kind === 'photo') ?? aLayers.find((oLayer) => oLayer.kind === 'photo')
    let sPicture = oSource?.kind === 'photo' ? oSource.picture : ''
    if (oFile) {
      const oPicture = await meanwhile(opening(), takePhoto(oFile, newId(), oSession.id))
      oPicture.kept.catch(() => say('No se ha podido guardar la foto. ¿Queda sitio en el dispositivo?', true))
      sPicture = oPicture.id
    }
    if (!sPicture) return
    const oBitmap = await openPhoto(sPicture)
    oDesk.cut = markRaw(new Cutting(oBitmap, sPicture, oFile ? undefined : oSource?.id, isWide(oSession.doc.value)))
    oBitmap.close()
  } catch (oError) {
    sayError(oError)
  }
}
async function endCut(bApply: boolean): Promise<void> {
  const oCut = oDesk.cut
  if (!oCut) return
  const oTaken = bApply ? oCut.result() : null
  const fWhole = oCut.photo.width / oCut.photo.height
  const { picture: sPicture, source: sSource } = oCut
  oDesk.cut = null
  oCut.dispose()
  if (!oTaken) return
  try {
    const oBlob = await new Promise<Blob | null>((fnDone) => oTaken.sheet.toBlob(fnDone, 'image/png'))
    if (!oBlob) throw new Error('No hay memoria para guardar el recorte.')
    const oKept = await takePhoto(new File([oBlob], 'recorte.png', { type: 'image/png' }), newId(), oSession.id)
    oKept.kept.catch(() => say('No se ha podido guardar el recorte. ¿Queda sitio en el dispositivo?', true))
    const oDoc = oSession.doc.value
    const oFrom = oDoc.layers.find((oLayer) => oLayer.id === sSource)
    const oOwn = { picture: sPicture, cut: oKept.id, part: oTaken.part, whole: fWhole }
    const oNew = newSticker(freeName(oDoc, 'Sticker'), oOwn, oDesk.dress, oDoc, oFrom?.kind === 'photo' ? oFrom : undefined)
    oSession.edit(addLayer(oDoc, oNew), 'Recortar un sticker')
    oSession.selected.value = oNew.id
    oDesk.tray = [{ ...oOwn, name: oNew.name, thumb: (await oPreview.value?.stickerThumb(oNew)) ?? '' }, ...oDesk.tray]
  } catch (oError) {
    sayError(oError)
  }
}

function openExport(): void {
  oPlayer.value = null
  oDeck?.stop()
  if (oDesk.crop) endCrop(true)
  bExport.value = true
}

const addPhotos = (aFiles: File[]): Promise<void> => oDeck ? addOver(oSession, oDeck, aFiles) : meanwhile(opening(aFiles.length), oSession.during(bringPhotos(aFiles)))
async function bringPhotos(aFiles: File[]): Promise<void> {
  for (const oFile of aFiles) {
    try {
      const oPicture = await takePhoto(oFile, newId(), oSession.id)
      oPicture.kept.catch(() => say('No se ha podido guardar la foto. ¿Queda sitio en el dispositivo?', true))
      const oDoc = oSession.doc.value
      const fRatio = oPicture.note.w / oPicture.note.h
      const oLayer = photoLayer(freeName(oDoc, 'Foto'), oPicture.id, fRatio, placeInside(fRatio, aspectOf(oDoc)))
      oSession.edit(addLayer(oDoc, oLayer), 'Añadir una foto')
      oSession.selected.value = oLayer.id
      if (oDesk.wide) oDesk.open = true
      else if (!oDesk.open || oDesk.tool !== 'layers') choose('layers')
    } catch (oError) {
      sayError(oError)
    }
  }
}
function dropFiles(oEvent: DragEvent): void {
  bDropping.value = false
  const aFiles = [...(oEvent.dataTransfer?.files ?? [])].filter((oFile) => oFile.type.startsWith('image/') || (bFilm && isClipFile(oFile)))
  if (aFiles.length) void addPhotos(aFiles)
}

const undo = (): void => (oDesk.cut ? oDesk.cut.step(-1) : void (oSession.undo() ?? say('No hay nada que deshacer')))
const redo = (): void => (oDesk.cut ? oDesk.cut.step(1) : void (oSession.redo() ?? say('No hay nada que rehacer')))
/** While something is being cut out, the way back is the one of the cut. */
const canUndo = computed(() => (oDesk.cut ? oDesk.cut.canUndo.value && !oDesk.cut.busy.value : oSession.canUndo.value && !oDesk.crop && !oDesk.follow))
const canRedo = computed(() => (oDesk.cut ? oDesk.cut.canRedo.value && !oDesk.cut.busy.value : oSession.canRedo.value && !oDesk.crop && !oDesk.follow))
let bLeaving = false
async function leave(): Promise<void> {
  if (bLeaving) return
  bLeaving = true
  if (oDesk.crop) endCrop(true)
  oDeck?.stop()
  await endCut(true)
  // What was cut out and not put anywhere goes away with the tray
  await oSession.close()
  emit('leave')
}

function key(oEvent: KeyboardEvent): void {
  if ((oEvent.target as HTMLElement).matches('input[type=text], textarea') || bExport.value) return
  const sKey = oEvent.key.toLowerCase()
  const bCommand = oEvent.ctrlKey || oEvent.metaKey
  const oLayer = oSession.layer.value
  const oDoc = oSession.doc.value
  const run = (act: () => void): void => {
    oEvent.preventDefault()
    act()
  }
  if (oDesk.crop) {
    if (sKey === 'enter') run(() => endCrop(true))
    else if (sKey === 'escape') run(() => endCrop(false))
    return
  }
  if (oDeck && !bCommand && !oDesk.cut && !oDesk.follow) {
    const oTarget = oEvent.target as HTMLElement
    if (sKey === ' ' && !oTarget.closest('button, input, label')) return run(() => oDeck.toggle())
    const { value: oWhole } = oSession.whole
    if (sKey === 's' && oLayer) {
      const oHalves = splitAt(oWhole, oLayer.id, oSession.time.value)
      if (oHalves) run(() => (oSession.editWhole(oHalves.doc, 'Separar'), (oSession.selected.value = oHalves.second)))
      return
    }
    if ((sKey === 'delete' || sKey === 'backspace') && isPiece(oLayer) && oDesk.tool === 'film') {
      if (piecesOf(oWhole).length > 1) run(() => (oSession.editWhole(removePiece(oWhole, oLayer.id), 'Eliminar'), oDeck.seek(oSession.time.value)))
      return
    }
  }
  if (oDesk.picking && sKey === 'escape') return run(() => (oDesk.picking = null))
  if (oDesk.cut && (sKey === 'enter' || sKey === 'escape')) return run(() => void endCut(sKey === 'enter'))
  if (bCommand && sKey === 'z') return run(oEvent.shiftKey ? redo : undo)
  if (bCommand && sKey === 'y') return run(redo)
  if (bCommand && sKey === 'e') return run(openExport)
  if (bCommand && sKey === '0') return run(() => oStage.value?.fit())
  if (bCommand && (sKey === '+' || sKey === '=')) return run(() => oStage.value?.zoomIn())
  if (bCommand && sKey === '-') return run(() => oStage.value?.zoomOut())
  if (bCommand && sKey === 'j' && oSession.group.value)
    return run(() => {
      const oCopy = copyGroup(oDoc, oSession.group.value!.id)!
      oSession.edit(oCopy.doc, 'Duplicar el grupo')
      oSession.selected.value = oCopy.group.id
    })
  if (bCommand && sKey === 'j' && oLayer)
    return run(() => {
      const oNew = copyOf(oLayer)
      oSession.edit(addLayer(oDoc, { ...oNew, name: freeName(oDoc, oNew.name) }, oLayer.id), 'Duplicar la capa')
      oSession.selected.value = oNew.id
    })
  if (bCommand) return
  if (sKey === 'c') return run(() => (bOriginal.value = true))
  const aArrows: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }
  const iStep = oEvent.shiftKey ? 20 : 2
  const bFree = !(oEvent.target as HTMLElement).matches('input, [role=tab]')
  const oGroup = oSession.group.value
  if (oGroup && !oGroup.locked && canMove(oDesk)) {
    if (sKey === 'delete' || sKey === 'backspace') {
      const oLeft = removeGroup(oDoc, oGroup.id)
      if (oLeft.layers.length) run(() => (oSession.edit(oLeft, 'Borrar el grupo'), (oSession.selected.value = oLeft.layers.at(-1)!.id)))
    } else if (sKey in aArrows && bFree) run(() => oSession.edit(shiftGroup(oDoc, oGroup.id, { from: { x: 0, y: 0 }, to: { x: (aArrows[sKey][0] * iStep) / oDoc.w, y: (aArrows[sKey][1] * iStep) / oDoc.h }, times: 1, turn: 0 }), 'Mover el grupo', `place ${oGroup.id}`))
    return
  }
  if (!oLayer || isStill(oDoc, oLayer) || !canMove(oDesk, oLayer)) return
  if (sKey === 'enter' && oLayer.kind === 'text' && !(oEvent.target as HTMLElement).matches('button, input')) return run(() => oDesk.write?.())
  if ((sKey === 'delete' || sKey === 'backspace') && oDoc.layers.length > 1) return run(() => oSession.edit(removeLayer(oDoc, oLayer.id), 'Borrar la capa'))
  if (sKey in aArrows && isPlaced(oLayer) && bFree)
    run(() => {
      oSession.edit(changeLayer(oDoc, oLayer.id, { place: { ...oLayer.place, x: oLayer.place.x + (aArrows[sKey][0] * iStep) / oDoc.w, y: oLayer.place.y + (aArrows[sKey][1] * iStep) / oDoc.h } }), 'Mover la capa', `place ${oLayer.id}`)
    })
}
const keyUp = (oEvent: KeyboardEvent): void => {
  if (oEvent.key.toLowerCase() === 'c') bOriginal.value = false
  // What is being written is one thing from beginning to end: undoing it does not go letter by letter
  if (!(oEvent.target as HTMLElement).matches('textarea')) oSession.settle()
}
const hide = (): void => {
  if (document.visibilityState !== 'hidden') return
  oDeck?.stop()
  void oSession.flush()
}
const oWide = matchMedia('(min-width: 1000px)')
const measure = (): void => {
  oDesk.wide = oWide.matches
  if (oDesk.wide && oDesk.tool === 'layers') oDesk.tool = 'adjust'
}
measure()
onMounted(() => {
  oWide.addEventListener('change', measure)
  addEventListener('keydown', key)
  addEventListener('keyup', keyUp)
  document.addEventListener('visibilitychange', hide)
  addEventListener('pagehide', hide)
  visualViewport?.addEventListener('resize', fitKeyboard)
  visualViewport?.addEventListener('scroll', fitKeyboard)
  oSession.snap = () => (oPreview.value && !oPreview.value.loading ? oPreview.value.snap(420).toDataURL('image/jpeg', 0.75) : '')
})
onBeforeUnmount(() => {
  oDeck?.close()
  oDesk.cut?.dispose()
  endFollow(oDesk)
  oSession.snap = null
  oWide.removeEventListener('change', measure)
  removeEventListener('keydown', key)
  removeEventListener('keyup', keyUp)
  document.removeEventListener('visibilitychange', hide)
  removeEventListener('pagehide', hide)
  visualViewport?.removeEventListener('resize', fitKeyboard)
  visualViewport?.removeEventListener('scroll', fitKeyboard)
})
</script>

<template>
  <main class="editor" :class="{ bare: !oDesk.open, writing: oDesk.writing, filming: bFilm }" :style="oRoom" @dragover.prevent="bDropping = true" @dragleave.self="bDropping = false" @drop.prevent="dropFiles">
    <header>
      <IconButton icon="back" label="Guardar y volver al menú" @click="leave" />
      <h1 class="title"><b>{{ oSession.name.value }}</b> {{ oSession.doc.value.w }} × {{ oSession.doc.value.h }}</h1>
      <IconButton icon="undo" label="Deshacer" :disabled="!canUndo" @click="undo" />
      <IconButton icon="redo" label="Rehacer" :disabled="!canRedo" @click="redo" />
      <IconButton icon="compare" label="Mantén pulsado para ver el original" :on="bOriginal" @pointerdown="bOriginal = true" @pointerup="bOriginal = false" @pointerleave="bOriginal = false" @pointercancel="bOriginal = false" @contextmenu.prevent />
      <button type="button" class="export" @click="openExport">Exportar</button>
    </header>

    <p v-if="oSession.state.value === 'failed'" class="unsaved" role="alert">No se ha podido guardar. Puede que no quede sitio ({{ oSession.why.value }}). <button type="button" @click="oSession.save()">Reintentar</button></p>

    <Stage :key="iLife" ref="stage" :original="bOriginal" :running="oDeck?.playing.value" @lost="iLife++" @pointerdown.capture="oDeck?.stop()">
      <CropStage v-if="oDesk.crop && oPreview" />
      <CutStage v-else-if="oDesk.cut" />
      <FollowStage v-else-if="oDesk.follow" />
      <LayerStack v-else-if="oDesk.apart && oPreview" />
      <CurveBox v-else-if="oDesk.open && oDesk.adjustView === 'curve' && (oDesk.tool === 'adjust' || oDesk.wide) && !bOriginal" />
      <button v-if="oDesk.open && oDesk.tool === 'layers' && !oDesk.wide && oSession.doc.value.layers.length > 1 && !bOriginal" type="button" class="pull" :aria-pressed="oDesk.apart" @pointerdown.stop @click.stop="oDesk.apart = !oDesk.apart"><Icon name="apart" :size="19" />Despiece</button>
      <button v-if="bMoves && !oPlayer" type="button" class="pull play" aria-label="Ver el collage en movimiento" @pointerdown.stop @click.stop="playAll"><Icon name="play" :size="20" />Ver</button>
      <MoviePlayer v-if="oPlayer" :player="oPlayer" @close="oPlayer = null" />
      <p v-if="bOriginal" class="flag">Original</p>
      <p v-if="bDropping" class="drop">Suelta aquí para añadirla como capa</p>
    </Stage>

    <Writer />

    <template v-if="oDeck">
      <FilmBar v-show="(!oDesk.writing || oDesk.wide) && !oDesk.follow" />
      <Timeline v-if="oDesk.wide" v-show="!oDesk.follow" class="long" />
      <Timeline v-else-if="(!oDesk.open || oDesk.tool !== 'film') && !oDesk.writing && !oDesk.cut && !oDesk.follow" slim class="slim" />
    </template>

    <div v-show="oDesk.open && (!oDesk.writing || oDesk.wide)" class="panel">
      <CropPanel v-if="oDesk.crop" @done="endCrop" />
      <CutPanel v-else-if="oDesk.cut" @done="endCut" />
      <FollowPanel v-else-if="oDesk.follow" @done="endFollow(oDesk)" @follow="(iSide) => followIt(oSession, oDesk, iSide)" />
      <FilmPanel v-else-if="oDesk.tool === 'film'" @tool="choose" />
      <TunePanel v-else-if="oDesk.tool === 'tunes'" />
      <PagePanel v-else-if="oDesk.tool === 'page'" />
      <CollagePanel v-else-if="oDesk.tool === 'grid'" />
      <FilterPanel v-else-if="oDesk.tool === 'filters'" />
      <CuePanel v-else-if="oDesk.tool === 'text' && oDesk.cues.open && oDeck" />
      <TextPanel v-else-if="oDesk.tool === 'text'" />
      <DrawPanel v-else-if="oDesk.tool === 'draw'" />
      <ErasePanel v-else-if="oDesk.tool === 'erase'" />
      <StickerPanel v-else-if="oDesk.tool === 'stickers'" @cut="startCut" @photos="addPhotos" />
      <AdjustPanel v-else-if="oDesk.tool === 'adjust' || (oDesk.wide && !oTool.later)" />
      <section v-else-if="oTool.later" class="later" :aria-label="oTool.name">
        <h2><Icon name="locked" :size="17" />{{ oTool.name }}</h2>
        <p>{{ oTool.later }}</p>
      </section>
      <LayerPanel v-if="(oDesk.wide || oDesk.tool === 'layers') && !oDesk.crop && !oDesk.cut && !oDesk.follow" @photos="addPhotos" @tool="choose" />
    </div>

    <nav v-show="!oDesk.writing || oDesk.wide" aria-label="Herramientas">
      <button v-for="oOne in aTools.filter(({ id }) => !oDesk.wide || id !== 'layers')" :key="oOne.id" type="button" :class="{ shut: oOne.later }" :aria-label="oOne.later ? `${oOne.name}, todavía no disponible` : oOne.name" :aria-pressed="oDesk.open && oOne.id === oDesk.tool" :aria-expanded="oDesk.open && oOne.id === oDesk.tool" @click="choose(oOne.id)">
        <Icon :name="oOne.icon" :size="23" :weight="oDesk.open && oOne.id === oDesk.tool ? 2.3 : 1.7" />
        <span>{{ oOne.name }}</span>
      </button>
    </nav>
    <ExportSheet v-if="bExport" @close="bExport = false" />
  </main>
</template>

<style scoped>
.editor { position: fixed; inset: 0; display: flex; flex-direction: column; padding: env(safe-area-inset-top) 0 env(safe-area-inset-bottom); background: var(--ground); color: var(--ink); line-height: 1.25; overflow: hidden; }
header { display: flex; align-items: center; gap: 2px; flex: none; height: 52px; padding: 0 12px 0 6px; }
/* On a phone it is only for whoever hears it */
.title { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.export { position: relative; margin-left: auto; height: 40px; padding: 0 18px; border-radius: var(--r-control); background: var(--accent); color: var(--accent-ink); font-size: 0.9375rem; font-weight: 700; }
.export::after { content: ''; position: absolute; inset: -6px 0; }
.unsaved { flex: none; padding: 8px var(--edge); background: #5a1f1b; font-size: var(--t-small); }
.unsaved button { font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.panel { flex: none; min-height: 132px; }
/* With it, every tool is as high as the line of time on its own: what is being seen does not move */
.slim { margin: 6px 0 18px; }
.later { display: flex; flex-direction: column; justify-content: center; gap: 6px; height: 172px; padding: 0 var(--edge); }
.later h2 { display: flex; align-items: center; gap: 8px; font-size: var(--t-body); font-weight: 700; }
.later p { max-width: 46ch; font-size: 0.9375rem; line-height: 1.4; color: var(--ink-soft); }
nav { display: flex; flex: none; padding: 4px 6px 0; border-top: 1px solid var(--line); }
nav button { flex: 1; min-width: 0; height: 58px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; border-radius: var(--r-control); color: #c8c8c8; }
nav span { font-size: 0.75rem; font-stretch: 76%; font-weight: 500; white-space: nowrap; }
nav .shut { color: #8d8d8d; }
nav [aria-pressed='true'] { color: #fff; }
nav [aria-pressed='true'] span { font-weight: 700; }
.pull { position: absolute; z-index: 2; right: 10px; bottom: 10px; display: flex; align-items: center; gap: 7px; height: 44px; padding: 0 14px 0 11px; border-radius: var(--r-control); background: rgb(52 52 52 / 0.92); color: #fff; font-size: 0.9375rem; font-weight: 600; cursor: pointer; }
.play { right: auto; left: 10px; }
.play :deep(svg) { fill: currentColor; }
.pull[aria-pressed='true'] { background: #f2f2f2; color: #1a1a1a; }
.flag { position: absolute; left: 50%; top: 10px; transform: translateX(-50%); padding: 6px 12px; border-radius: var(--r-control); background: rgb(20 20 20 / 0.82); font-size: var(--t-small); font-weight: 600; pointer-events: none; }
.drop { position: absolute; inset: 12px; display: grid; place-items: center; border: 2px dashed var(--accent); background: rgb(30 30 30 / 0.8); font-weight: 650; pointer-events: none; }

/* A phone lying down: what was above and below goes to the sides */
@media (max-width: 999px) and (max-height: 520px) {
  .editor { display: grid; grid-template: 46px auto minmax(0, 1fr) / 70px minmax(0, 1fr) 372px; padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right); }
  .bare { grid-template-columns: 70px minmax(0, 1fr) 0; }
  header { grid-column: 1 / -1; height: 46px; }
  .unsaved { grid-column: 1 / -1; }
  nav { grid-area: 3 / 1; flex-direction: column; padding: 0 2px; border: 0; overflow-y: auto; scrollbar-width: none; }
  nav button { flex: none; height: 54px; }
  .stage { grid-area: 3 / 2; }
  .panel { grid-area: 3 / 3; min-height: 0; overflow-y: auto; }
  /* What moves a film goes under it, and its line of time with the tools */
  .filming { grid-template-rows: 46px auto auto minmax(0, 1fr) auto auto; }
  .filming nav { grid-area: 3 / 1 / -1; }
  .filming .stage { grid-area: 3 / 2 / 5; }
  .filming .bar { grid-area: 5 / 2; }
  .filming .slim { grid-area: 3 / 3; margin: 6px 0 12px; }
  .filming .panel { grid-area: 4 / 3 / -1; }
  .filming.bare .slim { grid-area: 6 / 2; margin: 0 0 8px; }
}
@media (min-width: 1000px) {
  .editor { display: grid; grid-template: auto auto minmax(0, 1fr) / 88px minmax(0, 1fr) 360px; }
  .bare { grid-template-columns: 88px minmax(0, 1fr) 0; }
  header { grid-column: 1 / -1; height: 56px; gap: 4px; padding: 0 16px 0 10px; border-bottom: 1px solid var(--line); }
  .title { position: static; width: auto; height: auto; clip-path: none; margin: 0 auto 0 4px; font-weight: 400; color: var(--ink-soft); font-size: var(--t-small); }
  .title b { margin-right: 8px; color: var(--ink); font-size: var(--t-body); font-weight: 700; }
  .export { margin-left: 12px; }
  .unsaved { grid-column: 1 / -1; }
  nav { grid-area: 3 / 1; flex-direction: column; gap: 2px; padding: 10px 8px; border: 0; border-right: 1px solid var(--line); overflow-y: auto; }
  nav button { flex: none; height: 64px; }
  nav span { font-size: 0.8125rem; font-stretch: 86%; }
  nav [aria-pressed='true'] { background: var(--well); }
  .stage { grid-area: 3 / 2; }
  .panel { grid-area: 3 / 3; display: flex; flex-direction: column; gap: 16px; padding: 8px 20px 20px; border-left: 1px solid var(--line); overflow-y: auto; }
  .panel > * { flex: none; }
  /* The line of time goes under what it is the time of, and is always there */
  .filming { grid-template-rows: auto auto minmax(0, 1fr) auto auto; }
  .filming nav { grid-area: 3 / 1 / -1; }
  .filming .bar { grid-area: 4 / 2; padding: 0 16px 0 10px; border-top: 1px solid var(--line); }
  .filming .long { grid-area: 5 / 2; margin-bottom: 14px; }
  .filming .panel { grid-area: 3 / 3 / -1; }
  .panel > * + * { border-top: 1px solid var(--line); padding-top: 8px; }
  .later { height: auto; min-height: 176px; padding: 0; justify-content: flex-start; padding-top: 12px; }
}
</style>
