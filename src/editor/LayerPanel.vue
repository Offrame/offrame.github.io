<script setup lang="ts">
/* The layers, and what can be done with the one in hand. On the phone they go in a row, as everything else does, and the
   photo keeps its room; on a wide screen, in a list. */
import { computed, ref, useTemplateRef, watch } from 'vue'
import type { Blend } from '../engine/recipe'
import { changeGroup, copyGroup, gather, isStill, membersOf, canJoin, removeGroup, replaceLayers, scatter, type Tile } from '../project/groups'
import { mergedName, merge } from '../project/merge'
import { addLayer, adjustLayer, aspectOf, BLEND_LIST, BLEND_TEXT, changeLayer, copyOf, coverWidth, freeName, heightOf, isPlaced, removeLayer, takesLight, type Layer, type Place } from '../project/model'
import { shapeOf } from '../ink/ink'
import Dialog from '../ui/Dialog.vue'
import Icon from '../ui/Icon.vue'
import type { IconName } from '../ui/icons'
import IconButton from '../ui/IconButton.vue'
import Ruler from '../ui/Ruler.vue'
import { meanwhile, say, sayError } from '../ui/notice'
import BrushTools from './BrushTools.vue'
import { useDesk, useSession, type ToolId } from './desk'
import LayerList from './LayerList.vue'
import LayerStrip from './LayerStrip.vue'
import { snapTurn } from './view'
import { PHOTO_TYPES } from '../ui/picking'

const emit = defineEmits<{ photos: [File[]]; tool: [ToolId] }>()
const oSession = useSession()
const oDesk = useDesk()

const doc = computed(() => oSession.doc.value)
const oLayer = computed(() => oSession.layer.value)
const oGroup = computed(() => oSession.group.value)
const oInHand = computed(() => oGroup.value ?? oLayer.value)
const change = (oOne: Layer, oChange: Parameters<typeof changeLayer>[2], sLabel: string, sJoin = ''): void => oSession.edit(changeLayer(doc.value, oOne.id, oChange), sLabel, sJoin && `${sJoin} ${oOne.id}`)
/** What a layer and a group have in common is changed in the same way. */
function changeEither(sId: string, oChange: { hidden?: boolean; locked?: boolean; opacity?: number; name?: string }, sLabel: string, sJoin = ''): void {
  const bGroup = doc.value.groups?.some(({ id: sGroup }) => sGroup === sId)
  oSession.edit(bGroup ? changeGroup(doc.value, sId, oChange) : changeLayer(doc.value, sId, oChange), sLabel, sJoin && `${sJoin} ${sId}`)
}
const LABELS = { hidden: ['Ocultar', 'Mostrar'], locked: ['Bloquear', 'Desbloquear'] } as const
const toggle = (sId: string, sWhat: 'hidden' | 'locked', bWas: boolean): void => changeEither(sId, { [sWhat]: !bWas }, `${LABELS[sWhat][bWas ? 1 : 0]} ${oGroup.value?.id === sId ? 'el grupo' : 'la capa'}`)
const toggleTile = (oTile: Tile, sWhat: 'hidden' | 'locked'): void => toggle(oTile.key, sWhat, oTile.kind === 'layer' ? oTile.layer[sWhat] : oTile.group[sWhat])

// ---- What can be done with what is in hand -----------------------------------------------------

const bAdding = ref(false)
watch([oSession.selected, () => oDesk.gather], () => (bAdding.value = false))
function addAdjust(): void {
  const oNew = adjustLayer(freeName(doc.value, 'Ajuste'))
  oSession.edit(addLayer(doc.value, oNew, oLayer.value?.id), 'Añadir un ajuste')
  oSession.selected.value = oNew.id
  say('Cambia todo lo que tiene debajo. Regúlalo en Ajustar')
}
function copy(): void {
  if (oGroup.value) {
    const oCopy = copyGroup(doc.value, oGroup.value.id)!
    oSession.edit(oCopy.doc, 'Duplicar el grupo')
    oSession.selected.value = oCopy.group.id
  } else if (oLayer.value) {
    const oNew = copyOf(oLayer.value)
    oSession.edit(addLayer(doc.value, { ...oNew, name: freeName(doc.value, oNew.name) }, oLayer.value.id), 'Duplicar la capa')
    oSession.selected.value = oNew.id
  }
}
function remove(): void {
  const oOne = oInHand.value
  if (!oOne) return
  const iWas = oGroup.value ? doc.value.layers.indexOf(membersOf(doc.value, oOne.id)[0]) : doc.value.layers.indexOf(oLayer.value!)
  oSession.edit(oGroup.value ? removeGroup(doc.value, oOne.id) : removeLayer(doc.value, oOne.id), oGroup.value ? 'Borrar el grupo' : 'Borrar la capa')
  oSession.selected.value = doc.value.layers[Math.max(0, iWas - 1)]?.id ?? ''
  say(`${oOne.name}: ${doc.value.groups?.some(({ id: sId }) => sId === oOne.id) ? 'borrado' : 'borrada'}. Se recupera al deshacer`)
}
const canRemove = computed(() => !!oInHand.value && !(oLayer.value ? isStill(doc.value, oLayer.value) : oInHand.value.locked) && (oGroup.value ? membersOf(doc.value, oGroup.value.id).length : 1) < doc.value.layers.length)
const setBlend = (sBlend: Blend): void => oLayer.value && change(oLayer.value, { blend: sBlend }, `Mezcla: ${BLEND_TEXT[sBlend].toLowerCase()}`)

// Its name is written in its place on a wide screen, and apart on the phone
const oList = useTemplateRef('list')
const sNaming = ref('')
const sName = ref('')
function startNaming(): void {
  if (oDesk.wide) return void oList.value?.name(oInHand.value!.id)
  sName.value = oInHand.value!.name
  sNaming.value = oInHand.value!.id
}
function rename(sId: string, sWritten: string): void {
  const sTidy = sWritten.trim().slice(0, 40)
  const sWas = doc.value.groups?.find(({ id: sOwn }) => sOwn === sId)?.name ?? doc.value.layers.find(({ id: sOwn }) => sOwn === sId)?.name
  if (sTidy && sTidy !== sWas) changeEither(sId, { name: sTidy }, 'Cambiar el nombre')
  sNaming.value = ''
}

// ---- Several at once ---------------------------------------------------------------------------

const aGathered = computed(() => doc.value.layers.filter(({ id: sId }) => oDesk.gather?.includes(sId)))
const startGathering = (): void => void (oDesk.gather = oLayer.value && canJoin(oLayer.value) ? [oLayer.value.id] : oGroup.value ? membersOf(doc.value, oGroup.value.id).map(({ id: sId }) => sId) : [])
function groupThem(): void {
  const oNew = gather(doc.value, aGathered.value.map(({ id: sId }) => sId))
  oDesk.gather = null
  oDesk.unfolded = ''
  oSession.edit(oNew.doc, 'Agrupar')
  oSession.selected.value = oNew.group.id
}
function ungroup(): void {
  const sGroup = oGroup.value!.id
  const sTop = membersOf(doc.value, sGroup).at(-1)!.id
  oSession.edit(scatter(doc.value, sGroup), 'Desagrupar')
  oSession.selected.value = sTop
}
const bMerging = ref(false)
async function mergeThem(aIds: string[]): Promise<void> {
  if (bMerging.value) return
  bMerging.value = true
  try {
    const { layer: oNew, kept: oKept } = await meanwhile('Fusionando…', oSession.during(merge(doc.value, aIds, mergedName(doc.value, aIds), oSession.id)))
    oKept.catch(() => say('No se ha podido guardar. ¿Queda sitio en el dispositivo?', true))
    oDesk.gather = null
    // While it was being made, something may have been undone
    if (!aIds.every((sId) => doc.value.layers.some(({ id: sOwn }) => sOwn === sId))) return
    oSession.edit(replaceLayers(doc.value, aIds, oNew), 'Fusionar')
    oSession.selected.value = oNew.id
    say('Ahora son una sola imagen. Se recuperan al deshacer')
  } catch (oError) {
    sayError(oError)
  } finally {
    bMerging.value = false
  }
}
// A layer that is no longer there cannot be chosen
watch(doc, () => {
  if (oDesk.gather) oDesk.gather = oDesk.gather.filter((sId) => doc.value.layers.some(({ id: sOwn }) => sOwn === sId))
})

// ---- Its place ---------------------------------------------------------------------------------

const sSide = ref<'size' | 'turn' | 'leanX' | 'leanY'>('size')
const SIDES = [{ id: 'size', name: 'Tamaño' }, { id: 'turn', name: 'Giro' }, { id: 'leanX', name: 'Inclinar' }, { id: 'leanY', name: 'Ladear' }] as const
const place = computed(() => (isPlaced(oLayer.value) ? oLayer.value.place : null))
const setPlace = (oChange: Partial<Place>, sLabel: string, sJoin = ''): void => {
  if (place.value && oLayer.value) change(oLayer.value, { place: { ...place.value, ...oChange } } as Partial<Layer>, sLabel, sJoin)
}
const degrees = computed(() => Math.round(((place.value?.turn ?? 0) * 180) / Math.PI))
function fill(): void {
  const oOne = oLayer.value
  if (!isPlaced(oOne)) return
  setPlace({ x: 0.5, y: 0.5, turn: 0, w: coverWidth(oOne.ratio, aspectOf(doc.value)) }, 'Llenar el lienzo')
}
function whole(): void {
  const oOne = oLayer.value
  if (!isPlaced(oOne)) return
  setPlace({ x: 0.5, y: 0.5, turn: 0, w: oOne.place.w / Math.max(oOne.place.w, heightOf(oOne, aspectOf(doc.value))) }, 'Encajar en el lienzo')
}

/** What is done to a text has its own place, and so does what hides it. */
function editText(bBehind = false): void {
  oDesk.tool = 'text'
  oDesk.open = true
  if (bBehind) oDesk.textView = 'behind'
}
function editInk(oOne: Layer): void {
  oDesk.tool = 'draw'
  oDesk.open = true
  if (oOne.kind === 'adjust' && oOne.cover) Object.assign(oDesk.ink, { view: 'cover', cover: oOne.cover.kind })
  else oDesk.ink.view = shapeOf(oOne) ? 'shape' : 'brush'
}
/** Each kind of layer is changed where it was made. */
function edit(oOne: Layer): void {
  if (oOne.kind === 'text') editText()
  else if (!takesLight(oOne)) editInk(oOne)
  else Object.assign(oDesk, { tool: oOne.kind === 'sticker' ? 'stickers' : 'adjust', open: true })
}

function pickPhotos(oEvent: Event): void {
  const oInput = oEvent.target as HTMLInputElement
  if (oInput.files?.length) emit('photos', [...oInput.files])
  oInput.value = ''
  bAdding.value = false
}
/** A photo that is in a cell is placed from the tool of the collage. */
function settle(): void {
  const oOne = oLayer.value
  if (oOne?.kind === 'photo' && oOne.cell) Object.assign(oDesk, { tool: 'grid', cell: oOne.cell, open: true })
  else oDesk.layerView = 'place'
}
// A layer that is no longer there, or cannot be placed, does not leave its controls behind
watch([oLayer, () => !!oLayer.value && isStill(doc.value, oLayer.value)], ([, bStill]) => {
  if (!oLayer.value || (oDesk.layerView === 'place' && (!isPlaced(oLayer.value) || bStill))) oDesk.layerView = 'list'
})

interface Act {
  name: string
  icon: IconName
  off?: boolean
  act: () => void
}
const aActs = computed((): Act[] => {
  const oOne = oLayer.value
  const aBoth: Act[] = [{ name: 'Nombre', icon: 'rename', act: startNaming }, { name: 'Duplicar', icon: 'copy', act: copy }, { name: 'Borrar', icon: 'bin', off: !canRemove.value, act: remove }]
  if (oGroup.value) {
    const aIds = membersOf(doc.value, oGroup.value.id).map(({ id: sId }) => sId)
    return [{ name: oDesk.unfolded === oGroup.value.id ? 'Cerrar' : 'Abrir', icon: 'folder', act: () => (oDesk.unfolded = oDesk.unfolded === oGroup.value!.id ? '' : oGroup.value!.id) }, { name: 'Separar', icon: 'split', act: ungroup }, { name: 'Fusionar', icon: 'merge', off: bMerging.value, act: () => void mergeThem(aIds) }, { name: 'Juntar', icon: 'join', act: startGathering }, ...aBoth]
  }
  if (!oOne) return []
  return [
    { name: 'Editar', icon: 'write', act: () => edit(oOne) },
    { name: 'Juntar', icon: 'join', off: doc.value.layers.filter(canJoin).length < 2, act: startGathering },
    { name: 'Mezcla', icon: 'blend', act: () => (oDesk.layerView = 'blend') },
    { name: oOne.kind === 'text' ? 'Detrás' : 'Máscara', icon: 'mask', act: () => (oOne.kind === 'text' ? editText(true) : void (oDesk.layerView = 'mask')) },
    { name: 'Colocar', icon: 'place', off: !isPlaced(oOne) || isStill(doc.value, oOne), act: settle },
    ...aBoth,
  ]
})
</script>

<template>
  <section class="layers" aria-label="Capas">
    <template v-if="oDesk.layerView === 'list' || !oLayer">
      <header v-if="oDesk.wide">
        <h2>Capas</h2>
        <label class="add"><input class="only-read" type="file" :accept="PHOTO_TYPES" multiple @change="pickPhotos" /><Icon name="plus" :size="17" />Foto</label>
        <button type="button" class="add" @click="addAdjust"><Icon name="plus" :size="17" />Ajuste</button>
        <button type="button" class="apart" :aria-pressed="oDesk.apart" @click="oDesk.apart = !oDesk.apart">Despiece</button>
      </header>
      <LayerList v-if="oDesk.wide" ref="list" @name="(oTile, sWritten) => rename(oTile.key, sWritten)" @toggle="toggleTile" />
      <LayerStrip v-else :adding="bAdding" @add="bAdding = !bAdding" />

      <div v-if="oDesk.gather" class="gather">
        <p role="status">{{ aGathered.length ? (aGathered.length === 1 ? '1 elegida' : `${aGathered.length} elegidas`) : 'Toca las que van juntas' }}</p>
        <div>
          <button type="button" class="yes" :disabled="aGathered.length < 2" @click="groupThem"><Icon name="join" :size="19" />Agrupar</button>
          <button type="button" :disabled="aGathered.length < 2 || bMerging" @click="mergeThem(aGathered.map(({ id }) => id))"><Icon name="merge" :size="19" />Fusionar</button>
          <button type="button" @click="oDesk.gather = null">Cancelar</button>
        </div>
      </div>
      <div v-else-if="bAdding" class="acts tall" role="group" aria-label="Añadir una capa">
        <label><input class="only-read" type="file" :accept="PHOTO_TYPES" multiple @change="pickPhotos" /><Icon name="photo" :size="23" /><span>Foto</span></label>
        <button type="button" @click="addAdjust"><Icon name="adjust" :size="23" /><span>Ajuste</span></button>
        <button type="button" @click="emit('tool', 'text')"><Icon name="text" :size="23" /><span>Texto</span></button>
        <button type="button" @click="emit('tool', 'draw')"><Icon name="draw" :size="23" /><span>Dibujo</span></button>
        <button type="button" @click="emit('tool', 'stickers')"><Icon name="sticker" :size="23" /><span>Sticker</span></button>
      </div>
      <template v-else-if="oInHand">
        <div class="line">
          <template v-if="!oDesk.wide">
            <IconButton :icon="oInHand.hidden ? 'eyeOff' : 'eye'" :size="21" :label="`${oInHand.hidden ? 'Mostrar' : 'Ocultar'} ${oInHand.name}`" :class="{ lit: oInHand.hidden }" @click="toggle(oInHand.id, 'hidden', oInHand.hidden)" />
            <IconButton :icon="oInHand.locked ? 'locked' : 'unlocked'" :size="20" :label="`${oInHand.locked ? 'Desbloquear' : 'Bloquear'} ${oInHand.name}`" :class="{ lit: oInHand.locked }" @click="toggle(oInHand.id, 'locked', oInHand.locked)" />
          </template>
          <span>Opacidad</span>
          <Ruler :key="oInHand.id" :label="oGroup ? 'Opacidad del grupo' : 'Opacidad de la capa'" :value="oInHand.opacity" :min="0" :rest="100" unit=" %" @change="changeEither(oInHand.id, { opacity: $event }, 'Opacidad', 'opacity')" @done="oSession.settle()" />
          <b>{{ oInHand.opacity }}</b>
        </div>
        <div class="acts">
          <button v-for="oAct in aActs" :key="oAct.name" type="button" :disabled="oAct.off" @click="oAct.act()"><Icon :name="oAct.icon" :size="21" /><span>{{ oAct.name }}</span></button>
        </div>
      </template>
      <Dialog v-if="sNaming" title="Cambiar el nombre" @close="sNaming = ''">
        <form class="naming" @submit.prevent="rename(sNaming, sName)">
          <input v-model="sName" type="text" maxlength="40" aria-label="Nombre de la capa" @vue:mounted="({ el }: any) => el.select()" />
          <button type="submit" :disabled="!sName.trim()">Guardar</button>
        </form>
      </Dialog>
    </template>

    <template v-else-if="oDesk.layerView === 'blend'">
      <header><h2>Mezcla</h2><span class="whom">{{ oLayer.name }}</span><button type="button" class="done" @click="oDesk.layerView = 'list'">Listo</button></header>
      <div class="strip chips" role="radiogroup" aria-label="Modo de mezcla">
        <button v-for="oOne in BLEND_LIST" :key="oOne.id" type="button" role="radio" :aria-checked="oOne.id === oLayer.blend" @click="setBlend(oOne.id)">{{ oOne.name }}</button>
      </div>
      <div class="line place">
        <span>Opacidad</span>
        <Ruler label="Opacidad de la capa" :value="oLayer.opacity" :min="0" :rest="100" unit=" %" @change="change(oLayer, { opacity: $event }, 'Opacidad', 'opacity')" @done="oSession.settle()" />
        <b>{{ oLayer.opacity }}</b>
      </div>
    </template>

    <template v-else-if="oDesk.layerView === 'place' && place">
      <header><h2>Colocar</h2><span class="whom">{{ oLayer.name }}</span><button type="button" class="done" @click="oDesk.layerView = 'list'">Listo</button></header>
      <div class="strip chips">
        <button v-for="oOne in SIDES" :key="oOne.id" type="button" :aria-pressed="sSide === oOne.id" @click="sSide = oOne.id">{{ oOne.name }}</button>
        <span class="gap" />
        <button type="button" @click="setPlace({ x: 0.5, y: 0.5 }, 'Centrar')">Centrar</button>
        <button type="button" @click="whole">Encajar</button>
        <button type="button" @click="fill">Llenar</button>
        <button type="button" @click="setPlace({ flipX: !place.flipX }, 'Voltear')">Espejo</button>
        <button type="button" @click="setPlace({ flipY: !place.flipY }, 'Voltear')">Boca abajo</button>
      </div>
      <div class="line place">
        <template v-if="sSide === 'size'">
          <Ruler label="Tamaño" :value="Math.round(place.w * 100)" :min="3" :max="300" :rest="100" unit=" %" @change="setPlace({ w: $event / 100 }, 'Cambiar el tamaño', 'size')" @done="oSession.settle()" /><b>{{ Math.round(place.w * 100) }} %</b>
        </template>
        <template v-else-if="sSide !== 'turn'">
          <Ruler :key="sSide" :label="sSide === 'leanX' ? 'Inclinar' : 'Ladear'" :value="Math.round((place[sSide] ?? 0) * 100)" @change="setPlace({ [sSide]: $event / 100 }, 'Inclinar la capa', sSide)" @done="oSession.settle()" /><b>{{ Math.round((place[sSide] ?? 0) * 100) }}</b>
        </template>
        <template v-else>
          <Ruler label="Giro" :value="degrees" :min="-180" :max="180" unit="°" @change="setPlace({ turn: snapTurn(($event * Math.PI) / 180, 0.02) }, 'Girar', 'turn')" @done="oSession.settle()" /><b>{{ degrees }}°</b>
        </template>
      </div>
    </template>

    <template v-else-if="oDesk.layerView === 'mask'">
      <header>
        <h2>Máscara</h2><span class="whom">{{ oLayer.name }}</span>
        <button type="button" class="done" @click="oDesk.layerView = 'list'">Listo</button>
      </header>
      <BrushTools />
    </template>
  </section>
</template>

<style scoped>
.layers { display: flex; flex-direction: column; min-height: 172px; }
header { display: flex; align-items: center; gap: 4px; height: 44px; padding: 0 12px 0 var(--edge); }
h2 { margin-right: auto; font-size: var(--t-body); font-weight: 700; }
header button, .add { display: flex; align-items: center; gap: 4px; height: 44px; padding: 0 8px; font-weight: 600; font-size: 0.9375rem; cursor: pointer; }
.add:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: -3px; }
.apart, .done { color: var(--accent-soft); }
.whom { margin-right: auto; padding-left: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--t-small); color: var(--ink-soft); }
header:has(.whom) h2 { margin: 0; }
.line { display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 var(--edge) 0 8px; }
.line > :deep(.icon) + .icon { margin-left: -8px; }
.line > span { flex: none; color: var(--ink-soft); font-size: 0.9375rem; }
.line > b { flex: none; min-width: 30px; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
.lit { color: var(--accent-soft); }
.place { padding-left: var(--edge); }
/* As in the bar of tools: each thing with its drawing and its name, and all of them in sight */
.acts { display: flex; height: 50px; padding: 0 6px; }
.acts > * { position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; border-radius: var(--r-control); color: #dcdcdc; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.acts > :has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: -3px; }
.acts > :active:not(:disabled) { background: var(--well); }
.acts > :disabled { opacity: 0.35; cursor: default; }
.acts span { font-size: 0.75rem; font-stretch: 78%; font-weight: 500; white-space: nowrap; }
.tall { height: 94px; padding: 0 12px 10px; gap: 8px; align-items: stretch; }
.tall > * { background: var(--well); }
.tall span { font-size: 0.8125rem; font-stretch: 86%; font-weight: 600; }
.gather { display: flex; flex-direction: column; gap: 4px; height: 94px; padding: 6px var(--edge) 0; }
.gather p { font-size: var(--t-small); color: var(--ink-soft); }
.gather div { display: flex; gap: 8px; }
.gather button { flex: 1; display: flex; align-items: center; justify-content: center; gap: 8px; height: 46px; border-radius: var(--r-control); background: var(--well); font-size: 0.9375rem; font-weight: 650; }
.gather .yes { background: #f2f2f2; color: #1a1a1a; }
.gather button:disabled { opacity: 0.4; }
.chips { align-items: center; gap: 6px; height: 50px; padding: 0 12px; }
.chips button { flex: none; height: 40px; padding: 0 12px; border-radius: var(--r-control); background: var(--well); font-size: 0.9375rem; font-weight: 600; }
.chips button:disabled { opacity: 0.35; }
.chips [aria-pressed='true'], .chips [aria-checked='true'] { background: var(--ink); color: #1a1a1a; }
.gap { flex: none; width: 1px; height: 24px; margin: 0 4px; background: #555; }
.naming { display: flex; gap: 8px; margin-top: 4px; }
.naming input { flex: 1; min-width: 0; height: 52px; padding: 0 14px; border: 0; border-radius: var(--r-control); background: #1a1a1a; }
.naming button { padding: 0 20px; border-radius: var(--r-control); background: var(--accent); color: var(--accent-ink); font-weight: 700; }
@media (min-width: 1000px) {
  .layers { min-height: 0; }
  header, .line, .place, .gather { padding-left: 0; padding-right: 0; }
  .acts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; height: auto; padding: 4px 0; }
  .acts > * { height: 56px; }
  .acts > :hover:not(:disabled) { background: var(--well); }
  .chips { flex-wrap: wrap; height: auto; padding: 4px 0; }
}
</style>
