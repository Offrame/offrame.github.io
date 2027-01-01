<script setup lang="ts">
/* How the page of a collage is shared out, what there is between its photos and what is behind them. */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { celled, pageSize, PAGES, photoAt, regrid, removeCell, shuffle, wearTemplate } from '../collage/collage'
import { isLike, pathOf, shapesOf, splitCell, templatesFor, type Grid, type Template } from '../collage/grid'
import { aspectOf, newId, type Back, type Doc } from '../project/model'
import { forgetLayout, keepLayout, loadLayouts, ownLayouts } from '../project/own-layouts'
import { colourOf } from '../text/style'
import Icon from '../ui/Icon.vue'
import Ruler from '../ui/Ruler.vue'
import { say, sayError } from '../ui/notice'
import Colours from './Colours.vue'
import { gridViewsOf, useDesk, usePreview, useSession } from './desk'
import Dials from './Dials.vue'
import FadePicker from './FadePicker.vue'
import { FADES } from './fades'
import { addToPage, filesOf } from './sharing'
import { MEDIA_TYPES } from '../ui/picking'
import SoundPick from './SoundPick.vue'

const oSession = useSession()
const oDesk = useDesk()
const oPreview = usePreview()
const doc = oSession.doc
const oGrid = computed(() => doc.value.grid!)
const fAspect = computed(() => aspectOf(doc.value))
const edit = (oDoc: Doc, sLabel: string, sJoin = ''): void => oSession.edit(oDoc, sLabel, sJoin)
const oStrip = useTemplateRef('strip')
onMounted(() => {
  void loadLayouts().catch(sayError)
  oStrip.value?.querySelector('[aria-checked=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
})

// ---- Templates ---------------------------------------------------------------------------------

const aOwn = computed(() => ownLayouts.value.filter(({ cells: aCells }) => aCells.length === oGrid.value.cells.length))
const aTemplates = computed<Template[]>(() => [...aOwn.value, ...templatesFor(oGrid.value.cells.length)])
const HIGH = 62
/** What a template looks like on this page, with something between the cells so that they can be told apart. */
const drawn = (oOne: Template): string[] => [...shapesOf({ cells: oOne.cells.map((aPoints, i) => ({ id: String(i), points: aPoints })), gap: 38, edge: 0, round: 0 }, fAspect.value).values()].map((oShape) => pathOf(oShape, 100))
const sWorn = computed(() => aTemplates.value.find((oOne) => isLike(oGrid.value.cells, oOne))?.id)
function wear(oOne: Template): void {
  edit(wearTemplate(doc.value, oOne), 'Cambiar la plantilla')
}
// With another number of cells there are other templates, and the one that is on may be far along
watch([() => oGrid.value.cells.length, () => oDesk.gridView], async () => {
  await nextTick()
  oStrip.value?.querySelector('[aria-checked=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
})
async function keep(): Promise<void> {
  if (aTemplates.value.some((oOne) => isLike(oGrid.value.cells, oOne))) return say('Esta plantilla ya está en la lista')
  await keepLayout(oGrid.value.cells.map(({ points: aPoints }) => aPoints)).then(() => say('Guardada. Sale la primera en Plantillas'), sayError)
}
const oOwnWorn = computed(() => aOwn.value.find(({ id: sId }) => sId === sWorn.value))
async function forget(): Promise<void> {
  if (oOwnWorn.value) await forgetLayout(oOwnWorn.value.id).then(() => say('Borrada de la lista. Este collage no cambia'), sayError)
}

// ---- Cells -------------------------------------------------------------------------------------

const oCell = computed(() => oGrid.value.cells.find(({ id: sId }) => sId === oDesk.cell))
function split(bAcross: boolean): void {
  const aCells = splitCell(oGrid.value.cells, oDesk.cell, bAcross, newId())
  if (aCells.length === oGrid.value.cells.length) return say('Ese hueco ya es muy estrecho para dividirlo')
  edit(regrid(doc.value, { ...oGrid.value, cells: aCells }), 'Dividir el hueco')
}
function dropCell(): void {
  edit(removeCell(doc.value, oDesk.cell), 'Quitar el hueco')
  oDesk.cell = ''
}

// ---- Borders -----------------------------------------------------------------------------------

const aBorders = computed(() => [
  { id: 'gap', name: 'Entre fotos', value: oGrid.value.gap, min: 0, rest: 18 },
  { id: 'edge', name: 'Alrededor', value: oGrid.value.edge, min: 0, rest: 18 },
  { id: 'round', name: 'Esquinas', value: oGrid.value.round, min: 0, rest: 0 },
])
const setBorder = (sId: string, fValue: number): void => edit(regrid(doc.value, { ...oGrid.value, [sId as keyof Grid]: fValue }), aBorders.value.find((oOne) => oOne.id === sId)!.name, `grid ${sId}`)

// ---- Background --------------------------------------------------------------------------------

const KINDS = [{ id: 'colour', name: 'Color' }, { id: 'blend', name: 'Degradado' }, { id: 'soft', name: 'Foto desenfocada' }, { id: 'none', name: 'Sin fondo' }] as const
const sKind = computed(() => doc.value.back?.kind ?? 'none')
const setBack = (oBack: Back | undefined, sJoin = ''): void => edit({ ...doc.value, back: oBack }, 'Fondo', sJoin && `back ${sJoin}`)
function setKind(sTo: (typeof KINDS)[number]['id']): void {
  const { back: oBack } = doc.value
  if (sTo === sKind.value) return
  if (sTo === 'none') return setBack(undefined)
  if (sTo === 'blend') return setBack({ kind: 'blend', colours: FADES[1], angle: 90 })
  if (sTo === 'colour') return setBack({ kind: 'colour', colour: oBack && oBack.kind !== 'soft' ? colourOf(oBack) : '#ffffff' })
  const sPicture = (photoAt(doc.value, oDesk.cell) ?? celled(doc.value)[0])?.picture
  if (sPicture) setBack({ kind: 'soft', picture: sPicture, blur: 55 })
}
/** The photos that the background can be made from. */
const mThumbs = ref<Record<string, string>>({})
watch([() => sKind.value === 'soft' && celled(doc.value).map(({ picture }) => picture).join(), oPreview], async () => {
  if (sKind.value !== 'soft') return
  for (const oLayer of celled(doc.value)) if (!mThumbs.value[oLayer.picture]) mThumbs.value[oLayer.picture] = (await oPreview.value?.thumbOf({ ...oLayer, fixes: undefined })) ?? ''
}, { immediate: true })

// ---- Shape of the page -------------------------------------------------------------------------

const bFree = ref(!PAGES.some(({ ratio: fRatio }) => Math.abs(fRatio - aspectOf(doc.value)) < 0.004))
const setPage = (fRatio: number, sJoin = ''): void => edit(regrid(doc.value, oGrid.value, pageSize(fRatio)), 'Formato', sJoin)
const isPage = (fRatio: number): boolean => !bFree.value && Math.abs(fRatio - fAspect.value) < 0.004

// Without videos there is nothing to hear
watch(() => gridViewsOf(doc.value).some(({ id: sId }) => sId === oDesk.gridView), (bThere) => !bThere && (oDesk.gridView = 'layout'))
onBeforeUnmount(() => (oDesk.joining = false))
</script>

<template>
  <section class="collage" aria-label="Collage">
    <div class="strip views" role="tablist">
      <button v-for="oOne in gridViewsOf(doc)" :key="oOne.id" type="button" role="tab" :aria-selected="oOne.id === oDesk.gridView" @click="oDesk.gridView = oOne.id">{{ oOne.name }}</button>
    </div>

    <template v-if="oDesk.gridView === 'layout'">
      <div ref="strip" class="strip templates" role="radiogroup" aria-label="Plantilla">
        <button v-for="(oOne, i) in aTemplates" :key="oOne.id" type="button" role="radio" :aria-checked="oOne.id === sWorn" :aria-label="oOne.id.startsWith('own') ? `Plantilla tuya ${i + 1}` : `Plantilla ${i + 1 - aOwn.length} de ${oGrid.cells.length}`" @click="wear(oOne)">
          <svg :viewBox="`0 0 ${100 * fAspect} 100`" :height="fAspect > 1.25 ? (HIGH * 1.25) / fAspect : HIGH" :width="fAspect > 1.25 ? HIGH * 1.25 : HIGH * fAspect" aria-hidden="true"><path v-for="(sPath, iPath) in drawn(oOne)" :key="iPath" :d="sPath" /></svg>
          <i v-if="oOne.id.startsWith('own')" />
        </button>
      </div>
      <div class="strip chips">
        <label class="chip"><input class="only-read" type="file" :accept="MEDIA_TYPES" multiple aria-label="Añadir fotos o vídeos al collage" @change="addToPage(oSession, filesOf($event))" /><Icon name="plus" :size="17" />Añadir</label>
        <button type="button" class="chip" :disabled="oGrid.cells.length < 2" @click="edit(shuffle(doc), 'Mezclar las fotos')">Mezclar</button>
        <button v-if="oOwnWorn" type="button" class="chip quiet" @click="forget">Borrar esta plantilla</button>
      </div>
      <p class="hint">Arrastra un borde para dar más espacio a una foto. Mantén pulsada una foto para cambiarla de sitio.</p>
    </template>

    <SoundPick v-else-if="oDesk.gridView === 'sound'" />

    <Dials v-else-if="oDesk.gridView === 'borders'" shelf="grid" :dials="aBorders" @change="setBorder" @done="oSession.settle()" />

    <template v-else-if="oDesk.gridView === 'back'">
      <div class="strip chips" role="radiogroup" aria-label="Fondo"><button v-for="oOne in KINDS" :key="oOne.id" type="button" role="radio" class="chip" :aria-checked="sKind === oOne.id" @click="setKind(oOne.id)">{{ oOne.name }}</button></div>
      <Colours v-if="doc.back?.kind === 'colour'" label="Color del fondo" :value="doc.back.colour" @pick="setBack({ kind: 'colour', colour: $event }, 'colour')" @done="oSession.settle()" />
      <FadePicker v-else-if="doc.back?.kind === 'blend'" :colours="doc.back.colours" :angle="doc.back.angle" @change="(oChange, sJoin) => doc.back?.kind === 'blend' && setBack({ ...doc.back, ...oChange }, sJoin)" @done="oSession.settle()" />
      <template v-else-if="doc.back?.kind === 'soft'">
        <div class="strip thumbs" role="radiogroup" aria-label="De qué foto sale"><button v-for="(oLayer, i) in celled(doc)" :key="oLayer.id" type="button" role="radio" :aria-checked="doc.back.picture === oLayer.picture" :aria-label="`Foto ${i + 1}`" :style="{ backgroundImage: `url(${mThumbs[oLayer.picture] ?? ''})` }" @click="doc.back?.kind === 'soft' && setBack({ ...doc.back, picture: oLayer.picture })" /></div>
        <div class="line"><span>Desenfoque</span><Ruler label="Desenfoque del fondo" :value="doc.back.blur" :min="0" :rest="55" @change="doc.back?.kind === 'soft' && setBack({ ...doc.back, blur: $event }, 'blur')" @done="oSession.settle()" /></div>
      </template>
      <p v-else class="hint">Lo que hay entre las fotos queda transparente. En JPG sale blanco: para conservarlo, exporta en PNG o WebP.</p>
    </template>

    <template v-else-if="oDesk.gridView === 'page'">
      <div class="strip pages" role="radiogroup" aria-label="Formato de la página">
        <button v-for="oOne in PAGES" :key="oOne.id" type="button" role="radio" :aria-checked="isPage(oOne.ratio)" :aria-label="oOne.name.replace(':', ' por ')" @click="bFree = false; setPage(oOne.ratio)"><span><i :style="{ width: `${34 * Math.min(1, oOne.ratio)}px`, height: `${34 * Math.min(1, 1 / oOne.ratio)}px` }" /></span>{{ oOne.name }}</button>
        <button type="button" role="radio" :aria-checked="bFree" @click="bFree = true"><span><i class="free" /></span>Libre</button>
      </div>
      <div v-if="bFree" class="line"><span>Ancho por alto</span><Ruler label="Ancho de la página por cada 100 de alto" :value="Math.round(fAspect * 100)" :min="40" :max="250" :rest="100" @change="setPage($event / 100, 'page')" @done="oSession.settle()" /></div>
      <p v-else class="hint">Cada foto conserva su encuadre. 4:5 y 9:16 son los de una publicación y una historia.</p>
    </template>

    <template v-else>
      <template v-if="oCell">
        <div class="chips wraps">
          <button type="button" class="chip" @click="split(true)"><Icon name="columns" :size="18" />Dividir a lo ancho</button>
          <button type="button" class="chip" @click="split(false)"><Icon name="rows" :size="18" />Dividir a lo alto</button>
          <button type="button" class="chip" :aria-pressed="oDesk.joining" :disabled="oGrid.cells.length < 2" @click="oDesk.joining = !oDesk.joining">Unir con otro</button>
          <button type="button" class="chip" :disabled="oGrid.cells.length < 2" @click="dropCell">Quitar</button>
          <button type="button" class="chip" @click="keep">Guardar plantilla</button>
        </div>
        <p class="hint">{{ oDesk.joining ? 'Toca el hueco que quieres unir. Tienen que compartir un lado entero.' : 'Los huecos de al lado crecen cuando quitas uno.' }}</p>
      </template>
      <template v-else>
        <p class="hint first">Toca un hueco de la página para dividirlo, unirlo con otro o quitarlo. Así haces tu propia plantilla.</p>
        <div class="chips"><button type="button" class="chip" @click="keep">Guardar plantilla</button></div>
      </template>
    </template>
  </section>
</template>

<style scoped>
.collage { display: flex; flex-direction: column; min-height: 228px; }
.views { flex: none; gap: 22px; padding: 0 var(--edge); }
.views button { flex: none; height: 44px; color: #b0b0b0; font-weight: 500; }
.views [aria-selected='true'] { color: #fff; font-weight: 700; }
.templates { flex: none; align-items: center; gap: 2px; height: 82px; padding: 0 10px; }
.templates button { position: relative; flex: none; display: grid; place-items: center; min-width: 52px; height: 78px; padding: 0 6px; }
.templates path { fill: #8a8a8a; }
.templates [aria-checked='true'] path { fill: var(--accent); }
.templates i { position: absolute; left: 50%; bottom: 0; width: 5px; height: 5px; margin-left: -2.5px; border-radius: 50%; background: #fff; }
.chips { flex: none; display: flex; align-items: center; gap: 6px; min-height: 46px; padding: 0 14px; }
.wraps { flex-wrap: wrap; padding-top: 4px; }
.chip { flex: none; display: flex; align-items: center; gap: 7px; height: 38px; padding: 0 14px; border-radius: var(--r-control); background: var(--well); font-size: 0.9375rem; font-weight: 600; cursor: pointer; }
.chip[aria-checked='true'], .chip[aria-pressed='true'] { background: var(--ink); color: #1a1a1a; }
.chip:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: -3px; }
.chip:disabled { opacity: 0.4; }
.quiet { background: none; padding: 0 8px; color: var(--accent-soft); }
.hint { max-width: 56ch; padding: 6px var(--edge); font-size: var(--t-small); line-height: 1.35; color: var(--ink-soft); }
.first { padding-top: 12px; }
.pages { flex: none; gap: 2px; height: 84px; padding: 4px 10px 0; }
.pages button { flex: none; width: 58px; display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 0.8125rem; color: #c4c4c4; font-variant-numeric: tabular-nums; }
.pages span { display: grid; place-items: center; width: 46px; height: 46px; }
.pages i { border: 2px solid #8a8a8a; border-radius: 2px; }
.pages .free { width: 30px; height: 30px; border-style: dashed; }
.pages [aria-checked='true'] { color: #fff; font-weight: 700; }
.pages [aria-checked='true'] i { border-color: var(--accent); }
.thumbs { flex: none; align-items: center; gap: 8px; height: 62px; padding: 0 14px; }
.thumbs button { flex: none; width: 50px; height: 50px; border-radius: var(--r-control); background: #4a4a4a center / cover; }
.thumbs [aria-checked='true'] { outline: 2.5px solid var(--accent); outline-offset: 2px; }
.line { display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 var(--edge); }
.line > span { flex: none; color: var(--ink-soft); font-size: 0.9375rem; }
@media (min-width: 1000px) {
  .collage { min-height: 0; }
  .views, .hint, .line { padding-left: 0; padding-right: 0; }
  .views { flex-wrap: wrap; gap: 0 16px; }
  .views button { height: 36px; }
  .templates, .pages, .thumbs { flex-wrap: wrap; height: auto; max-height: 330px; padding: 6px 0; overflow-y: auto; }
  .chips { flex-wrap: wrap; padding: 4px 0; }
}
</style>
