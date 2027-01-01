<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { FILTERS } from '../engine/filters'
import { isPlain, PLAIN } from '../engine/recipe'
import { mix, toneOf } from '../engine/tone'
import { changeLayer, isWide, toneOfWorn, type Worn } from '../project/model'
import { forgetFilter, keepFilter, loadFilters, ownFilters, type KeptFilter } from '../project/own-filters'
import Dialog from '../ui/Dialog.vue'
import Icon from '../ui/Icon.vue'
import Ruler from '../ui/Ruler.vue'
import { say, sayError } from '../ui/notice'
import { useDesk, usePreview, useSession } from './desk'
import ToAll from './ToAll.vue'
import { Swatches } from './swatches'

const oSession = useSession()
const oDesk = useDesk()
const oPreview = usePreview()
const OWN = 'own'

const oLayer = computed(() => oSession.layer.value)
const oWorn = computed(() => oLayer.value?.filter)
const groupOf = (sFilter = ''): string => (sFilter.startsWith(OWN) ? OWN : (FILTERS.find((oGroup) => oGroup.filters.some(({ id: sId }) => sId === sFilter))?.id ?? FILTERS[0].id))
const sGroup = ref(groupOf(oWorn.value?.id))

interface Option {
  id: string
  name: string
  /** Without one, the photo as it is. */
  worn?: Worn
}
/** One that corrects has to correct this photo, and not the one it was made with. */
const fitted = (oFilter: KeptFilter): Worn => {
  const oScan = oFilter.recipe.fix && oLayer.value ? { scan: oPreview.value?.scanFor(oLayer.value) } : {}
  return { id: oFilter.id, amount: 100, own: { name: oFilter.name, recipe: { ...oFilter.recipe, ...oScan }, under: oFilter.under } }
}
const aOptions = computed<Option[]>(() => [{ id: '', name: 'Ninguno' }, ...(
  sGroup.value === OWN ? ownFilters.value.map((oFilter) => ({ id: oFilter.id, name: oFilter.name, worn: fitted(oFilter) })) : FILTERS.find(({ id: sId }) => sId === sGroup.value)!.filters.map(({ id: sId, name: sName }) => ({ id: sId, name: sName, worn: { id: sId, amount: 100 } }))
)])
const wear = (oNew: Worn | undefined, sLabel: string, sJoin = ''): void => {
  if (oLayer.value) oSession.edit(changeLayer(oSession.doc.value, oLayer.value.id, { filter: oNew }), sLabel, sJoin)
}
function pick(oOption: Option): void {
  if ((oWorn.value?.id ?? '') !== oOption.id) wear(oOption.worn, oOption.worn ? `Filtro: ${oOption.name}` : 'Quitar el filtro')
}

// ---- What each one would look like -------------------------------------------------------------

const aCanvases = useTemplateRef<HTMLCanvasElement[]>('canvases')
const oStrip = useTemplateRef('strip')
let oSwatches: Swatches | null = null
let iRound = 0
async function paint(bPhoto = false): Promise<void> {
  const iMine = ++iRound
  await nextTick()
  const oSquare = oLayer.value && oPreview.value?.squareFor(oLayer.value)
  if (!oSquare || iMine !== iRound) return
  oSwatches ??= new Swatches(isWide(oSession.doc.value))
  if (bPhoto) oSwatches.take(oSquare)
  const oOver = toneOf(oLayer.value!.recipe)
  for (const oCanvas of aCanvases.value ?? []) {
    const oOption = aOptions.value.find(({ id: sId }) => sId === oCanvas.dataset.id)
    oSwatches.paint(mix([oOption?.worn ? toneOfWorn(oOption.worn) : {}, 1], [oOver, 1]), oCanvas)
  }
}
onMounted(async () => {
  void loadFilters().catch(sayError)
  await paint(true)
  // A photo that is still being opened has nothing to show yet
  for (let i = 0; i < 40 && oLayer.value && !oPreview.value?.squareFor(oLayer.value); i++) await new Promise((fnDone) => setTimeout(fnDone, 100))
  await paint(true)
  oStrip.value?.querySelector('[aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
})
onBeforeUnmount(() => {
  iRound++
  oSwatches?.dispose()
})
watch([sGroup, ownFilters], () => void paint().then(() => oStrip.value?.scrollTo({ left: 0 })))
watch(() => oLayer.value?.recipe, () => void paint())
watch(() => oLayer.value?.id, () => {
  if (oWorn.value) sGroup.value = groupOf(oWorn.value.id)
  void paint(true)
})

// ---- The person's own --------------------------------------------------------------------------

const bNaming = ref(false)
const sName = ref('')
const bSomething = computed(() => !!oLayer.value && (!isPlain(oLayer.value.recipe) || !!oWorn.value))
function startKeeping(): void {
  if (!bSomething.value) return say('Ajusta la foto primero: se guarda lo que le hayas hecho')
  sName.value = `Mi filtro ${ownFilters.value.length + 1}`
  bNaming.value = true
}
async function keep(): Promise<void> {
  const oOne = oLayer.value
  if (!oOne || !sName.value.trim()) return
  try {
    const oKept = await keepFilter({ name: sName.value.trim().slice(0, 24), recipe: oOne.recipe, under: oOne.filter })
    // The photo stays as it was, but now it is the filter that does it
    oSession.edit(changeLayer(oSession.doc.value, oOne.id, { recipe: { ...PLAIN }, filter: fitted(oKept) }), `Guardar el filtro ${oKept.name}`)
    sGroup.value = OWN
    bNaming.value = false
  } catch (oError) {
    sayError(oError)
  }
}
async function forget(): Promise<void> {
  const oOne = ownFilters.value.find(({ id: sId }) => sId === oWorn.value?.id)
  if (!oOne) return
  await forgetFilter(oOne.id).catch(sayError)
  say(`${oOne.name}: borrado. Las fotos que lo llevan no cambian`)
}
</script>

<template>
  <section class="filters" aria-label="Filtros">
    <div role="tablist" class="strip groups">
      <button v-for="oOne in [...FILTERS, { id: OWN, name: 'Míos' }]" :key="oOne.id" type="button" role="tab" :aria-selected="oOne.id === sGroup" @click="sGroup = oOne.id">{{ oOne.name }}</button>
    </div>
    <div ref="strip" class="strip options" :class="{ many: oDesk.wide }">
      <button v-if="sGroup === OWN" type="button" @click="startKeeping"><span class="frame new"><Icon name="plus" :size="24" /></span><span>Guardar</span></button>
      <button v-for="oOne in aOptions" :key="oOne.id" type="button" :aria-pressed="oOne.id === (oWorn?.id ?? '')" @click="pick(oOne)"><span class="frame"><canvas ref="canvases" :data-id="oOne.id" /></span><span>{{ oOne.name }}</span></button>
    </div>
    <div class="line">
      <template v-if="oWorn">
        <span>Intensidad</span>
        <Ruler label="Intensidad del filtro" :value="oWorn.amount" :min="0" :rest="100" unit=" %" @change="wear({ ...oWorn, amount: $event }, 'Intensidad del filtro', `filter ${oLayer?.id}`)" @done="oSession.settle()" />
        <b>{{ oWorn.amount }}</b>
        <button v-if="sGroup === OWN && ownFilters.some(({ id }) => id === oWorn?.id)" type="button" class="forget" @click="forget">Borrar</button>
      </template>
      <p v-else>{{ sGroup === OWN ? 'Guarda lo que le has hecho a esta foto para usarlo en otras.' : 'Elige uno y regula su intensidad.' }}</p>
      <ToAll what="filter" />
    </div>
    <Dialog v-if="bNaming" title="Guardar como filtro" @close="bNaming = false">
      <p class="about">Guarda el filtro y los ajustes de esta capa. Se queda cifrado en este dispositivo.</p>
      <form @submit.prevent="keep">
        <input v-model="sName" type="text" maxlength="24" aria-label="Nombre del filtro" @vue:mounted="({ el }: any) => el.select()" />
        <button type="submit" :disabled="!sName.trim()">Guardar</button>
      </form>
    </Dialog>
  </section>
</template>

<style scoped>
.filters { display: flex; flex-direction: column; }
.groups { gap: 20px; padding: 0 var(--edge); }
.groups button { flex: none; height: 44px; color: var(--ink-soft); font-weight: 500; }
.groups [aria-selected='true'] { color: #fff; font-weight: 700; }
.options { gap: 4px; padding: 4px 14px 0; height: 84px; }
.options button { flex: none; width: 64px; display: flex; flex-direction: column; align-items: center; gap: 6px; }
.options button > span:last-child { width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; font-size: 0.75rem; font-stretch: 84%; color: #c8c8c8; }
.frame { display: grid; place-items: center; width: 54px; height: 54px; margin-top: 2px; background: #333; }
.frame canvas { display: block; width: 100%; height: 100%; }
.new { color: var(--accent-soft); }
[aria-pressed='true'] .frame { outline: 2px solid #fff; outline-offset: 2px; }
.options [aria-pressed='true'] > span:last-child { color: #fff; font-weight: 700; }
.line { display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 var(--edge); }
.line > span { flex: none; color: var(--ink-soft); font-size: 0.9375rem; }
.line b { flex: none; min-width: 32px; text-align: right; font-variant-numeric: tabular-nums; }
.line p { font-size: var(--t-small); color: var(--ink-soft); }
.forget { height: 44px; color: var(--accent-soft); font-weight: 600; }
.about { font-size: var(--t-small); color: #cfcfcf; }
form { display: flex; gap: 8px; margin-top: 4px; }
form input { flex: 1; min-width: 0; height: 52px; padding: 0 14px; border: 0; border-radius: var(--r-control); background: #1a1a1a; }
form button { padding: 0 20px; border-radius: var(--r-control); background: var(--accent); color: var(--accent-ink); font-weight: 700; }
@media (min-width: 1000px) {
  .groups { gap: 12px 16px; flex-wrap: wrap; padding: 0; }
  .groups button { height: 32px; font-size: 0.9375rem; }
  .options.many { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px 4px; height: auto; max-height: 300px; margin-top: 8px; padding: 4px 0; overflow-y: auto; }
  .options.many button { width: auto; }
  .line { padding: 0; }
}
</style>
