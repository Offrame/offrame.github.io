<script setup lang="ts">
/* Light and colour of the chosen layer. On the phone one control at a time, so that the photo keeps the screen;
   on a wide screen all of the group at once. */
import { computed, ref, watch } from 'vue'
import { PLAIN, type Recipe } from '../engine/recipe'
import { changeLayer } from '../project/model'
import Ruler from '../ui/Ruler.vue'
import { CONTROLS, FAMILIES, isTouched, LINES, useDesk, usePreview, useSession, type Control } from './desk'

const oSession = useSession()
const oDesk = useDesk()
const oPreview = usePreview()
const iGroup = ref(0)
const mChosen = ref<Record<string, string>>({})

const oLayer = computed(() => oSession.layer.value)
const oRecipe = computed<Recipe>(() => oLayer.value?.recipe ?? PLAIN)
const oGroup = computed(() => CONTROLS[iGroup.value])
const oControl = computed(() => oGroup.value.controls.find(({ id: sId }) => sId === mChosen.value[oGroup.value.name]) ?? oGroup.value.controls[0])

function change(oChange: Partial<Recipe>, sLabel: string, sJoin = ''): void {
  if (oLayer.value) oSession.edit(changeLayer(oSession.doc.value, oLayer.value.id, { recipe: { ...oRecipe.value, ...oChange } }), sLabel, sJoin && `recipe ${oLayer.value.id} ${sJoin}`)
}
function set(oChanged: Control, fValue: number): void {
  // Correcting needs to know what the photo lacks. It is written down, so that it comes out the same when it is exported
  const oScan = oChanged.id === 'fix' && oLayer.value && !oRecipe.value.scan ? { scan: oPreview.value?.scanFor(oLayer.value) } : {}
  change({ [oChanged.id]: fValue, ...oScan }, oChanged.name, oChanged.id)
}
const signed = (fValue: number): string => (fValue > 0 ? `+${fValue}` : fValue < 0 ? `−${-fValue}` : '0')
function resetGroup(): void {
  const oBack: Partial<Recipe> = Object.fromEntries(oGroup.value.controls.map(({ id: sId }) => [sId, 0]))
  if (oGroup.value.views) Object.assign(oBack, { bands: undefined, curve: undefined })
  change(oBack, `Restablecer ${oGroup.value.name.toLowerCase()}`)
}
const isOn = (sView: 'bands' | 'curve'): boolean => isTouched(oRecipe.value, { name: '', controls: [], views: [{ id: sView, name: '' }] })

// ---- Families of colour ------------------------------------------------------------------------

const iFamily = ref(5)
const iSide = ref(0)
const SIDES = ['Tono', 'Saturación', 'Luz']
const fBand = computed(() => oRecipe.value.bands?.[iFamily.value * 3 + iSide.value] ?? 0)
function setBand(fValue: number): void {
  const aBands = oRecipe.value.bands ? [...oRecipe.value.bands] : Array<number>(24).fill(0)
  aBands[iFamily.value * 3 + iSide.value] = fValue
  change({ bands: aBands }, `${FAMILIES[iFamily.value].name}: ${SIDES[iSide.value].toLowerCase()}`, `bands ${iFamily.value} ${iSide.value}`)
}
const familyTouched = (i: number): boolean => !!oRecipe.value.bands?.slice(i * 3, i * 3 + 3).some(Boolean)

const SHAPES = [{ name: 'Suave', points: [0, 0, 0.27, 0.22, 0.73, 0.79, 1, 1] }, { name: 'Fuerte', points: [0, 0, 0.25, 0.14, 0.75, 0.87, 1, 1] }, { name: 'Mate', points: [0, 0.12, 0.25, 0.25, 0.75, 0.78, 1, 0.94] }]
watch(oLayer, (oNow, oWas) => {
  if (oNow?.id !== oWas?.id) oDesk.adjustView = 'dials'
})
</script>

<template>
  <section class="adjust" aria-label="Ajustar">
    <template v-if="oDesk.adjustView === 'dials'">
      <div role="tablist" class="strip groups">
        <button v-for="(oOne, iOne) in CONTROLS" :key="oOne.name" type="button" role="tab" :aria-selected="iOne === iGroup" @click="iGroup = iOne">
          {{ oOne.name }}<span v-if="isTouched(oRecipe, oOne)" class="dot" role="img" aria-label="con cambios" />
        </button>
        <span v-if="oLayer" class="whom">{{ oLayer.name }}</span>
      </div>
      <template v-if="oDesk.wide">
        <div v-for="oOne in oGroup.controls" :key="oOne.id" class="line">
          <span>{{ oOne.name }}</span>
          <Ruler :label="oOne.name" :value="oRecipe[oOne.id]" :min="oOne.min" @change="set(oOne, $event)" @done="oSession.settle()" />
          <b>{{ signed(oRecipe[oOne.id]) }}</b>
        </div>
      </template>
      <div class="strip controls" :class="{ few: oDesk.wide }">
        <template v-if="!oDesk.wide">
          <button v-for="oOne in oGroup.controls" :key="oOne.id" type="button" :aria-pressed="oOne.id === oControl.id" @click="mChosen[oGroup.name] = oOne.id">
            <span>{{ oOne.name }}<b v-if="oRecipe[oOne.id]">{{ signed(oRecipe[oOne.id]) }}</b></span>
          </button>
        </template>
        <button v-for="oOne in oGroup.views" :key="oOne.id" type="button" @click="oDesk.adjustView = oOne.id"><span class="view">{{ oOne.name }}<span v-if="isOn(oOne.id)" class="dot" role="img" aria-label="con cambios" /></span></button>
        <button v-if="isTouched(oRecipe, oGroup)" type="button" class="back" @click="resetGroup"><span>Restablecer</span></button>
      </div>
      <div v-if="!oDesk.wide" class="line">
        <b>{{ signed(oRecipe[oControl.id]) }}</b>
        <Ruler :label="oControl.name" :value="oRecipe[oControl.id]" :min="oControl.min" @change="set(oControl, $event)" @done="oSession.settle()" />
      </div>
    </template>

    <template v-else-if="oDesk.adjustView === 'bands'">
      <header>
        <h2>HSL</h2>
        <button v-for="(sSide, i) in SIDES" :key="sSide" type="button" :aria-pressed="i === iSide" @click="iSide = i">{{ sSide }}</button>
        <button type="button" class="done" @click="oDesk.adjustView = 'dials'">Listo</button>
      </header>
      <div class="families" role="radiogroup" aria-label="Familia de color">
        <button v-for="(oOne, i) in FAMILIES" :key="oOne.name" type="button" role="radio" :aria-checked="i === iFamily" :aria-label="oOne.name" @click="iFamily = i"><span :style="{ background: oOne.colour }" /><i v-if="familyTouched(i)" class="dot" /></button>
      </div>
      <div class="line">
        <b>{{ signed(fBand) }}</b>
        <Ruler :label="`${FAMILIES[iFamily].name}: ${SIDES[iSide]}`" :value="fBand" @change="setBand" @done="oSession.settle()" />
      </div>
    </template>

    <template v-else>
      <header>
        <h2>Curva</h2>
        <button v-for="oOne in LINES" :key="oOne.id" type="button" :aria-pressed="oOne.id === oDesk.line" :style="{ color: oOne.id === oDesk.line ? oOne.colour : undefined }" @click="oDesk.line = oOne.id">{{ oOne.name }}</button>
        <button type="button" class="done" @click="oDesk.adjustView = 'dials'">Listo</button>
      </header>
      <div class="strip controls">
        <button v-for="oOne in SHAPES" :key="oOne.name" type="button" @click="change({ curve: { ...oRecipe.curve, all: [...oOne.points] } }, `Curva: ${oOne.name.toLowerCase()}`)"><span class="view">{{ oOne.name }}</span></button>
        <button v-if="isOn('curve')" type="button" class="back" @click="change({ curve: undefined }, 'Restablecer la curva')"><span>Restablecer</span></button>
      </div>
      <p class="hint">Toca la línea para añadir un punto y arrástralo. Dos toques en un punto lo quitan.</p>
    </template>
  </section>
</template>

<style scoped>
.adjust { display: flex; flex-direction: column; }
.groups { gap: 22px; padding: 0 var(--edge); }
.groups button { display: flex; align-items: center; flex: none; height: 44px; color: var(--ink-soft); font-weight: 500; }
.groups button[aria-selected='true'] { color: #fff; font-weight: 700; }
.dot { flex: none; width: 5px; height: 5px; margin: 0 0 8px 3px; border-radius: 50%; background: var(--accent-soft); }
.whom { margin-left: auto; align-self: center; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--t-small); color: var(--ink-soft); }
.controls { padding: 0 10px; }
.controls button { flex: none; height: 44px; display: flex; align-items: center; }
.controls button > span { display: flex; align-items: center; gap: 6px; height: 34px; padding: 0 10px; border-radius: var(--r-control); color: #d6d6d6; }
.controls [aria-pressed='true'] > span { background: var(--well); color: #fff; }
.controls .view { gap: 0; margin-right: 6px; box-shadow: inset 0 0 0 1px #5c5c5c; }
.controls .back > span { color: var(--accent-soft); }
.few { flex-wrap: wrap; padding: 0; }
.few:empty { display: none; }
b { font-weight: 700; font-variant-numeric: tabular-nums; }
.controls b { color: var(--accent-soft); }
.line { display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 var(--edge); }
.line > b { flex: none; width: 42px; }
.line > span { flex: none; width: 92px; }
.line > b:last-child { text-align: right; }
header { display: flex; align-items: center; gap: 14px; height: 44px; padding: 0 var(--edge); }
h2 { margin-right: auto; font-size: var(--t-body); font-weight: 700; }
header button { height: 44px; color: var(--ink-soft); font-size: 0.9375rem; font-weight: 500; }
header [aria-pressed='true'] { color: #fff; font-weight: 700; }
header .done { color: var(--accent-soft); font-weight: 600; }
.families { display: flex; justify-content: space-between; padding: 0 12px; }
.families button { position: relative; display: grid; place-items: center; flex: 1; height: 44px; }
.families span { width: 24px; height: 24px; border-radius: 50%; }
.families [aria-checked='true'] span { outline: 2px solid #fff; outline-offset: 3px; }
.families .dot { position: absolute; right: 20%; top: 4px; margin: 0; background: #fff; }
.hint { display: flex; align-items: center; height: 44px; padding: 0 var(--edge); font-size: var(--t-small); line-height: 1.3; color: var(--ink-soft); }
@media (min-width: 1000px) { .groups, .line, header, .hint, .families, .controls { padding: 0; } .groups { gap: 18px; } }
</style>
