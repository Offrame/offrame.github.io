<script setup lang="ts">
/* The layers, with the one in front at the top, as in any program of this kind. */
import { computed, reactive, ref, watch } from 'vue'
import { filterById } from '../engine/filters'
import { isPlain, type Blend } from '../engine/recipe'
import { addLayer, adjustLayer, aspectOf, BLEND_LIST, BLEND_TEXT, changeLayer, copyOf, coverWidth, EMPTY_MASK, freeName, heightOf, KIND_TEXT, moveLayer, removeLayer, type Layer, type Mask, type Place } from '../project/model'
import Icon from '../ui/Icon.vue'
import IconButton from '../ui/IconButton.vue'
import Ruler from '../ui/Ruler.vue'
import { say } from '../ui/notice'
import { useDesk, usePreview, useSession } from './desk'
import { snapTurn } from './view'

const emit = defineEmits<{ photos: [File[]] }>()
const oSession = useSession()
const oDesk = useDesk()
const oPreview = usePreview()

const doc = computed(() => oSession.doc.value)
const aFront = computed(() => [...doc.value.layers].reverse())
const oLayer = computed(() => oSession.layer.value)
const iPlace = computed(() => doc.value.layers.findIndex(({ id: sId }) => sId === oLayer.value?.id))
const mThumbs = reactive<Record<string, string>>({})
const sNaming = ref('')

/** What is particular about a layer. When there is nothing, what kind it is. */
function detail(oOne: Layer): string {
  const aWords = [oOne.blend !== 'normal' && BLEND_TEXT[oOne.blend], oOne.opacity < 100 && `${oOne.opacity} %`, oOne.filter && (oOne.filter.own?.name ?? filterById(oOne.filter.id)?.name), oOne.mask && 'con máscara', oOne.kind === 'photo' && !isPlain(oOne.recipe) && 'ajustada'].filter(Boolean)
  return aWords.length ? aWords.join(', ') : oOne.name.startsWith(KIND_TEXT[oOne.kind]) ? '' : KIND_TEXT[oOne.kind]
}
const change = (oOne: Layer, oChange: Parameters<typeof changeLayer>[2], sLabel: string, sJoin = ''): void => oSession.edit(changeLayer(doc.value, oOne.id, oChange), sLabel, sJoin && `${sJoin} ${oOne.id}`)

// Small pictures of each photo, made once
watch(
  () => doc.value.layers.map((oOne) => (oOne.kind === 'photo' ? oOne.picture : '')).join(),
  () => {
    for (const oOne of doc.value.layers) if (oOne.kind === 'photo') void picture(oOne.picture)
  },
  { immediate: true },
)
async function picture(sPicture: string): Promise<void> {
  if (mThumbs[sPicture]) return
  const sThumb = await oPreview.value?.thumbOf(sPicture)
  if (sThumb) mThumbs[sPicture] = sThumb
}

// ---- Order -------------------------------------------------------------------------------------

const ROW = 52
let oHeld: { id: string; y: number; at: number } | null = null
const sHeld = ref('')
function grab(oEvent: PointerEvent, oOne: Layer): void {
  ;(oEvent.currentTarget as HTMLElement).setPointerCapture(oEvent.pointerId)
  oHeld = { id: oOne.id, y: oEvent.clientY, at: doc.value.layers.indexOf(oOne) }
  sHeld.value = oOne.id
}
function drag(oEvent: PointerEvent): void {
  if (oHeld) oSession.edit(moveLayer(doc.value, oHeld.id, oHeld.at - Math.round((oEvent.clientY - oHeld.y) / ROW)), 'Cambiar el orden', `order ${oHeld.id}`)
}
function drop(): void {
  oHeld = null
  sHeld.value = ''
  oSession.settle()
}

// ---- What can be done with one -----------------------------------------------------------------

function addAdjust(): void {
  const oNew = adjustLayer(freeName(doc.value, 'Ajuste'))
  oSession.edit(addLayer(doc.value, oNew, oLayer.value?.id), 'Añadir un ajuste')
  oSession.selected.value = oNew.id
  say('Cambia todo lo que tiene debajo. Regúlalo en Ajustar')
}
function copy(oOne: Layer): void {
  const oNew = copyOf(oOne)
  oSession.edit(addLayer(doc.value, { ...oNew, name: freeName(doc.value, oNew.name) }, oOne.id), 'Duplicar la capa')
  oSession.selected.value = oNew.id
}
function remove(oOne: Layer): void {
  const iNext = Math.max(0, iPlace.value - 1)
  oSession.edit(removeLayer(doc.value, oOne.id), 'Borrar la capa')
  oSession.selected.value = doc.value.layers[iNext]?.id ?? ''
  say(`${oOne.name}: borrada. Se recupera al deshacer`)
}
function rename(oOne: Layer, oEvent: Event): void {
  const sName = (oEvent.target as HTMLInputElement).value.trim().slice(0, 40)
  if (sName && sName !== oOne.name) change(oOne, { name: sName }, 'Cambiar el nombre')
  sNaming.value = ''
}
const setBlend = (sBlend: Blend): void => oLayer.value && change(oLayer.value, { blend: sBlend }, `Mezcla: ${BLEND_TEXT[sBlend].toLowerCase()}`)

const sSide = ref<'size' | 'turn' | 'leanX' | 'leanY'>('size')
const SIDES = [{ id: 'size', name: 'Tamaño' }, { id: 'turn', name: 'Giro' }, { id: 'leanX', name: 'Inclinar' }, { id: 'leanY', name: 'Ladear' }] as const
const place = computed(() => (oLayer.value?.kind === 'photo' ? oLayer.value.place : null))
const setPlace = (oChange: Partial<Place>, sLabel: string, sJoin = ''): void => {
  if (place.value && oLayer.value) change(oLayer.value, { place: { ...place.value, ...oChange } } as Partial<Layer>, sLabel, sJoin)
}
const degrees = computed(() => Math.round(((place.value?.turn ?? 0) * 180) / Math.PI))
function fill(): void {
  const oOne = oLayer.value
  if (oOne?.kind !== 'photo') return
  setPlace({ x: 0.5, y: 0.5, turn: 0, w: coverWidth(oOne.ratio, aspectOf(doc.value)) }, 'Llenar el lienzo')
}
function whole(): void {
  const oOne = oLayer.value
  if (oOne?.kind !== 'photo') return
  setPlace({ x: 0.5, y: 0.5, turn: 0, w: oOne.place.w / Math.max(oOne.place.w, heightOf(oOne, aspectOf(doc.value))) }, 'Encajar en el lienzo')
}

const setMask = (oChange: Partial<Mask> | undefined, sLabel: string): void => {
  if (!oLayer.value) return
  change(oLayer.value, { mask: oChange && { ...(oLayer.value.mask ?? EMPTY_MASK), ...oChange } }, sLabel)
}
const sBrush = ref<'size' | 'soft'>('size')
const BRUSHES = [{ id: 'hide', name: 'Ocultar' }, { id: 'show', name: 'Mostrar' }, { id: 'ramp', name: 'Degradado' }] as const

function pickPhotos(oEvent: Event): void {
  const oInput = oEvent.target as HTMLInputElement
  if (oInput.files?.length) emit('photos', [...oInput.files])
  oInput.value = ''
}
// A layer that is no longer there, or cannot be placed, does not leave its controls behind
watch([oLayer, () => oLayer.value?.locked], () => {
  if (!oLayer.value || (oDesk.layerView === 'place' && (oLayer.value.kind !== 'photo' || oLayer.value.locked))) oDesk.layerView = 'list'
})
</script>

<template>
  <section class="layers" aria-label="Capas">
    <template v-if="oDesk.layerView === 'list' || !oLayer">
      <header>
        <h2>Capas</h2>
        <label class="add"><input class="only-read" type="file" accept="image/*" multiple @change="pickPhotos" /><Icon name="plus" :size="17" />Foto</label>
        <button type="button" class="add" @click="addAdjust"><Icon name="plus" :size="17" />Ajuste</button>
        <button type="button" class="apart" :aria-pressed="oDesk.apart" @click="oDesk.apart = !oDesk.apart">{{ oDesk.apart ? 'Juntar' : 'Separar' }}</button>
      </header>
      <ul class="list">
        <li v-for="oOne in aFront" :key="oOne.id" :class="{ on: oOne.id === oLayer?.id, held: oOne.id === sHeld, dim: oOne.hidden }">
          <IconButton :icon="oOne.hidden ? 'eyeOff' : 'eye'" :size="20" :label="`${oOne.hidden ? 'Mostrar' : 'Ocultar'} ${oOne.name}`" @click="change(oOne, { hidden: !oOne.hidden }, oOne.hidden ? 'Mostrar la capa' : 'Ocultar la capa')" />
          <input v-if="sNaming === oOne.id" type="text" class="name" aria-label="Nombre de la capa" maxlength="40" :value="oOne.name" @vue:mounted="({ el }: any) => (el.focus(), el.select())" @keydown.enter="($event.target as HTMLInputElement).blur()" @keydown.esc.stop="sNaming = ''" @blur="rename(oOne, $event)" />
          <button v-else type="button" class="pick" :aria-pressed="oOne.id === oLayer?.id" @click="oSession.selected.value = oOne.id" @dblclick="sNaming = oOne.id">
            <span class="thumb" :style="oOne.kind === 'photo' && mThumbs[oOne.picture] ? { backgroundImage: `url(${mThumbs[oOne.picture]})` } : undefined"><Icon v-if="oOne.kind === 'adjust'" name="adjust" :size="18" /></span>
            <span class="words"><b>{{ oOne.name }}</b><span v-if="detail(oOne)">{{ detail(oOne) }}</span></span>
          </button>
          <IconButton :class="{ shut: oOne.locked }" :icon="oOne.locked ? 'locked' : 'unlocked'" :size="19" :label="`${oOne.locked ? 'Desbloquear' : 'Bloquear'} ${oOne.name}`" @click="change(oOne, { locked: !oOne.locked }, oOne.locked ? 'Desbloquear la capa' : 'Bloquear la capa')" />
          <span class="grip" aria-hidden="true" @pointerdown="grab($event, oOne)" @pointermove="drag" @pointerup="drop" @pointercancel="drop"><Icon name="grip" :size="19" /></span>
        </li>
      </ul>
      <template v-if="oLayer">
        <div class="line">
          <span>Opacidad</span>
          <Ruler label="Opacidad de la capa" :value="oLayer.opacity" :min="0" :rest="100" unit=" %" @change="change(oLayer, { opacity: $event }, 'Opacidad', 'opacity')" @done="oSession.settle()" />
          <b>{{ oLayer.opacity }}</b>
        </div>
        <div class="strip acts">
          <button type="button" @click="oDesk.layerView = 'mask'">Máscara</button>
          <button type="button" @click="oDesk.layerView = 'blend'">Mezcla</button>
          <button type="button" :disabled="oLayer.kind !== 'photo' || oLayer.locked" @click="oDesk.layerView = 'place'">Colocar</button>
          <button type="button" @click="copy(oLayer)">Duplicar</button>
          <button type="button" :disabled="iPlace === doc.layers.length - 1" @click="oSession.edit(moveLayer(doc, oLayer.id, iPlace + 1), 'Subir la capa')">Subir</button>
          <button type="button" :disabled="!iPlace" @click="oSession.edit(moveLayer(doc, oLayer.id, iPlace - 1), 'Bajar la capa')">Bajar</button>
          <button type="button" @click="sNaming = oLayer.id">Nombre</button>
          <button type="button" :disabled="oLayer.locked || doc.layers.length === 1" @click="remove(oLayer)">Borrar</button>
        </div>
      </template>
    </template>

    <template v-else-if="oDesk.layerView === 'blend'">
      <header><h2>Mezcla</h2><span class="whom">{{ oLayer.name }}</span><button type="button" class="done" @click="oDesk.layerView = 'list'">Listo</button></header>
      <div class="strip acts" role="radiogroup" aria-label="Modo de mezcla">
        <button v-for="oOne in BLEND_LIST" :key="oOne.id" type="button" role="radio" :aria-checked="oOne.id === oLayer.blend" @click="setBlend(oOne.id)">{{ oOne.name }}</button>
      </div>
      <div class="line">
        <span>Opacidad</span>
        <Ruler label="Opacidad de la capa" :value="oLayer.opacity" :min="0" :rest="100" unit=" %" @change="change(oLayer, { opacity: $event }, 'Opacidad', 'opacity')" @done="oSession.settle()" />
        <b>{{ oLayer.opacity }}</b>
      </div>
    </template>

    <template v-else-if="oDesk.layerView === 'place' && place">
      <header><h2>Colocar</h2><span class="whom">{{ oLayer.name }}</span><button type="button" class="done" @click="oDesk.layerView = 'list'">Listo</button></header>
      <div class="strip acts">
        <button v-for="oOne in SIDES" :key="oOne.id" type="button" :aria-pressed="sSide === oOne.id" @click="sSide = oOne.id">{{ oOne.name }}</button>
        <span class="gap" />
        <button type="button" @click="setPlace({ x: 0.5, y: 0.5 }, 'Centrar')">Centrar</button>
        <button type="button" @click="whole">Encajar</button>
        <button type="button" @click="fill">Llenar</button>
        <button type="button" @click="setPlace({ flipX: !place.flipX }, 'Voltear')">Espejo</button>
        <button type="button" @click="setPlace({ flipY: !place.flipY }, 'Voltear')">Boca abajo</button>
      </div>
      <div class="line">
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
      <div class="strip acts">
        <button v-for="oOne in BRUSHES" :key="oOne.id" type="button" :aria-pressed="oDesk.brush.kind === oOne.id" @click="oDesk.brush.kind = oOne.id">{{ oOne.name }}</button>
        <span class="gap" />
        <button type="button" :aria-pressed="oDesk.brush.veil" @click="oDesk.brush.veil = !oDesk.brush.veil">Ver lo oculto</button>
        <button type="button" @click="setMask({ inverse: !(oLayer.mask?.inverse ?? false) }, 'Invertir la máscara')">Invertir</button>
        <button type="button" :disabled="!oLayer.mask" @click="setMask(undefined, 'Quitar la máscara')">Quitar</button>
      </div>
      <p v-if="oDesk.brush.kind === 'ramp'" class="hint">Arrastra sobre la foto: se ve donde empiezas y se oculta hacia donde acabas.</p>
      <div v-else class="line brush">
        <button type="button" :aria-pressed="sBrush === 'size'" @click="sBrush = 'size'">Tamaño</button>
        <button type="button" :aria-pressed="sBrush === 'soft'" @click="sBrush = 'soft'">Suavidad</button>
        <Ruler v-if="sBrush === 'size'" label="Tamaño del pincel" :value="oDesk.brush.size" :min="6" :max="200" :rest="48" @change="oDesk.brush.size = $event" />
        <Ruler v-else label="Suavidad del borde" :value="oDesk.brush.soft" :min="0" :rest="50" unit=" %" @change="oDesk.brush.soft = $event" />
      </div>
    </template>
  </section>
</template>

<style scoped>
.layers { display: flex; flex-direction: column; }
header { display: flex; align-items: center; gap: 4px; height: 44px; padding: 0 12px 0 var(--edge); }
h2 { margin-right: auto; font-size: var(--t-body); font-weight: 700; }
header button, .add { display: flex; align-items: center; gap: 4px; height: 44px; padding: 0 8px; font-weight: 600; font-size: 0.9375rem; cursor: pointer; }
.add:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: -3px; }
.apart, .done { color: var(--accent-soft); }
.whom { margin-right: auto; padding-left: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--t-small); color: var(--ink-soft); }
header:has(.whom) h2 { margin: 0; }
.list { max-height: 182px; margin: 0 8px; overflow-y: auto; overscroll-behavior: contain; }
li { display: flex; align-items: center; height: 52px; border-radius: var(--r-control); }
li.on { background: var(--well); }
li.held { outline: 2px solid var(--accent); outline-offset: -2px; }
li.dim .pick { opacity: 0.55; }
.pick { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; height: 100%; text-align: left; }
.thumb { flex: none; display: grid; place-items: center; width: 36px; height: 36px; background: #4a4a4a center / cover; color: #fff; }
.words { min-width: 0; display: grid; line-height: 1.2; }
.words > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.words b { font-weight: 600; }
.words span { font-size: 0.8125rem; color: var(--ink-soft); }
input.name { flex: 1; min-width: 0; height: 40px; padding: 0 10px; border: 0; border-radius: var(--r-control); background: #111; font-size: 1rem; }
.shut { color: var(--accent-soft); }
.grip { display: grid; place-items: center; width: 40px; height: 100%; color: #9a9a9a; cursor: grab; touch-action: none; }
.line { display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 var(--edge); }
.line > span { flex: none; width: 66px; color: var(--ink-soft); font-size: 0.9375rem; }
.line > b { flex: none; min-width: 34px; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
.acts { align-items: center; gap: 6px; height: 50px; padding: 0 12px; }
.acts button { flex: none; height: 40px; padding: 0 12px; border-radius: var(--r-control); background: var(--well); font-size: 0.9375rem; font-weight: 600; }
.acts button:disabled { opacity: 0.35; }
.acts [aria-pressed='true'], .acts [aria-checked='true'] { background: var(--ink); color: #1a1a1a; }
.gap { flex: none; width: 1px; height: 24px; margin: 0 4px; background: #555; }
.brush button { height: 44px; color: var(--ink-soft); font-size: 0.9375rem; font-weight: 500; }
.brush [aria-pressed='true'] { color: #fff; font-weight: 700; }
.hint { display: flex; align-items: center; height: 44px; padding: 0 var(--edge); font-size: var(--t-small); line-height: 1.3; color: var(--ink-soft); }
@media (min-width: 1000px) {
  header, .line, .hint { padding: 0; }
  .list { max-height: none; margin: 0 -8px; }
  .acts { flex-wrap: wrap; height: auto; padding: 4px 0; }
}
</style>
