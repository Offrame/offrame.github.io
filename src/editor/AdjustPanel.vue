<script setup lang="ts">
/* Light and colour of the chosen layer. On the phone, a row of round controls with their value inside and one long
   ruler for the one in hand; on a wide screen, all of the group at once. */
import { computed, ref, watch } from 'vue'
import { PLAIN, type Recipe } from '../engine/recipe'
import { copied, copyLight, hasLight, isSameLight, lightFor, loadCopied } from '../project/copied'
import { changeLayer } from '../project/model'
import Icon from '../ui/Icon.vue'
import Ruler from '../ui/Ruler.vue'
import { say, sayError } from '../ui/notice'
import { useTwice } from '../ui/twice'
import ToAll from './ToAll.vue'
import { CONTROLS, FAMILIES, isTouched, LINES, useDesk, usePreview, useSession, type Control } from './desk'

const oSession = useSession()
const oDesk = useDesk()
const oPreview = usePreview()

const oLayer = computed(() => oSession.layer.value)
const oRecipe = computed<Recipe>(() => oLayer.value?.recipe ?? PLAIN)
const oGroup = computed(() => CONTROLS[oDesk.group])
const oControl = computed(() => oGroup.value.controls.find(({ id: sId }) => sId === oDesk.dials[oGroup.value.name]) ?? oGroup.value.controls[0])
/** Whose light it is only matters when there is more than one. In a collage, the cell already has its outline. */
const sWhom = computed(() => (oSession.doc.value.layers.length > 1 && !(oLayer.value?.kind === 'photo' && oLayer.value.cell) ? (oLayer.value?.name ?? '') : ''))

function change(oChange: Partial<Recipe>, sLabel: string, sJoin = ''): void {
  if (oLayer.value) oSession.edit(changeLayer(oSession.doc.value, oLayer.value.id, { recipe: { ...oRecipe.value, ...oChange } }), sLabel, sJoin && `recipe ${oLayer.value.id} ${sJoin}`)
}
function set(oChanged: Control, fValue: number): void {
  // Correcting needs to know what the photo lacks. It is written down, so that it comes out the same when it is exported
  const oScan = oChanged.id === 'fix' && oLayer.value && !oRecipe.value.scan ? { scan: oPreview.value?.scanFor(oLayer.value) } : {}
  change({ [oChanged.id]: fValue, ...oScan }, oChanged.name, oChanged.id)
}
const isTwice = useTwice()
/** One touch takes a control in hand, and two leave it as it was. */
function touch(oTouched: Control, oEvent: Event): void {
  oDesk.dials[oGroup.value.name] = oTouched.id
  if (!isTwice(oTouched.id, oEvent) || !oRecipe.value[oTouched.id]) return
  set(oTouched, 0)
  oSession.settle()
}
const signed = (fValue: number): string => (fValue > 0 ? `+${fValue}` : fValue < 0 ? `−${-fValue}` : '0')
function resetGroup(): void {
  const oBack: Partial<Recipe> = Object.fromEntries(oGroup.value.controls.map(({ id: sId }) => [sId, 0]))
  if (oGroup.value.views) Object.assign(oBack, { bands: undefined, curve: undefined })
  change(oBack, `Restablecer ${oGroup.value.name.toLowerCase()}`)
}
// ---- From one photo to another ------------------------------------------------------------------

void loadCopied().catch(() => {})
const bCopies = computed(() => !!oLayer.value && hasLight(oLayer.value))
const bPastes = computed(() => !!oLayer.value && !!copied.value && !isSameLight(oLayer.value, copied.value))
function copy(): void {
  void copyLight(oLayer.value!).catch(sayError)
  say('Ajustes y filtro copiados. Pégalos en otra foto o en otro proyecto')
}
function paste(): void {
  const oOne = oLayer.value!
  oSession.edit(changeLayer(oSession.doc.value, oOne.id, lightFor(copied.value!, () => oPreview.value?.scanFor(oOne))), 'Pegar los ajustes')
}
const isOn = (sView: 'bands' | 'curve'): boolean => isTouched(oRecipe.value, { name: '', controls: [], views: [{ id: sView, name: '' }] })

// ---- Families of colour ------------------------------------------------------------------------

const iFamily = ref(5)
const iSide = ref(0)
const SIDES = ['Tono', 'Saturación', 'Luz']
const bandOf = (i: number): number => oRecipe.value.bands?.[iFamily.value * 3 + i] ?? 0
function setBand(fValue: number): void {
  const aBands = oRecipe.value.bands ? [...oRecipe.value.bands] : Array<number>(24).fill(0)
  aBands[iFamily.value * 3 + iSide.value] = fValue
  change({ bands: aBands }, `${FAMILIES[iFamily.value].name}: ${SIDES[iSide.value].toLowerCase()}`, `bands ${iFamily.value} ${iSide.value}`)
}
function touchSide(i: number, oEvent: Event): void {
  iSide.value = i
  if (!isTwice(`${iFamily.value} ${i}`, oEvent) || !bandOf(i)) return
  setBand(0)
  oSession.settle()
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
      <div role="tablist" class="groups">
        <button v-for="(oOne, iOne) in CONTROLS" :key="oOne.name" type="button" role="tab" :aria-selected="iOne === oDesk.group" @click="oDesk.group = iOne">
          {{ oOne.name }}<span v-if="isTouched(oRecipe, oOne)" class="dot" role="img" aria-label="con cambios" />
        </button>
      </div>

      <template v-if="oDesk.wide">
        <div class="whose"><p class="whom">{{ sWhom }}</p><ToAll what="recipe" /></div>
        <div v-for="oOne in oGroup.controls" :key="oOne.id" class="line">
          <span>{{ oOne.name }}</span>
          <Ruler :label="oOne.name" :value="oRecipe[oOne.id]" :min="oOne.min" @change="set(oOne, $event)" @done="oSession.settle()" />
          <b>{{ signed(oRecipe[oOne.id]) }}</b>
        </div>
        <div class="plain">
          <button v-for="oOne in oGroup.views" :key="oOne.id" type="button" @click="oDesk.adjustView = oOne.id">{{ oOne.name }}<span v-if="isOn(oOne.id)" class="dot" role="img" aria-label="con cambios" /></button>
          <button v-if="isTouched(oRecipe, oGroup)" type="button" class="back" @click="resetGroup">Restablecer</button>
          <button v-if="bCopies" type="button" @click="copy">Copiar</button>
          <button v-if="bPastes" type="button" @click="paste">Pegar</button>
        </div>
      </template>

      <template v-else>
        <div :key="oGroup.name" class="strip dials">
          <button v-if="bPastes && !bCopies" type="button" class="back" @click="paste"><b><Icon name="paste" :size="21" /></b><span>Pegar</span></button>
          <button v-for="oOne in oGroup.controls" :key="oOne.id" type="button" :aria-pressed="oOne.id === oControl.id" :class="{ set: oRecipe[oOne.id] }" @click="touch(oOne, $event)">
            <b>{{ signed(oRecipe[oOne.id]) }}</b><span>{{ oOne.name }}</span>
          </button>
          <button v-for="oOne in oGroup.views" :key="oOne.id" type="button" :class="{ set: isOn(oOne.id) }" @click="oDesk.adjustView = oOne.id">
            <b><span v-if="oOne.id === 'bands'" class="wheel" /><Icon v-else name="curve" :size="22" /></b><span>{{ oOne.name }}</span>
          </button>
          <button v-if="isTouched(oRecipe, oGroup)" type="button" class="back" @click="resetGroup"><b><Icon name="undo" :size="20" /></b><span>Restablecer</span></button>
          <button v-if="bCopies" type="button" @click="copy"><b><Icon name="copy" :size="20" /></b><span>Copiar</span></button>
          <button v-if="bCopies && bPastes" type="button" @click="paste"><b><Icon name="paste" :size="21" /></b><span>Pegar</span></button>
        </div>
        <div class="long">
          <span v-if="sWhom" class="whom">{{ sWhom }}</span>
          <Ruler :key="oControl.id" :label="oControl.name" :value="oRecipe[oControl.id]" :min="oControl.min" @change="set(oControl, $event)" @done="oSession.settle()" />
          <ToAll what="recipe" />
        </div>
      </template>
    </template>

    <template v-else-if="oDesk.adjustView === 'bands'">
      <header><h2>HSL</h2><button type="button" class="done" @click="oDesk.adjustView = 'dials'">Listo</button></header>
      <div class="families" role="radiogroup" aria-label="Familia de color">
        <button v-for="(oOne, i) in FAMILIES" :key="oOne.name" type="button" role="radio" :aria-checked="i === iFamily" :aria-label="oOne.name" @click="iFamily = i"><span :style="{ background: oOne.colour }" /><i v-if="familyTouched(i)" class="dot" /></button>
      </div>
      <div class="sides">
        <button v-for="(sSide, i) in SIDES" :key="sSide" type="button" :aria-pressed="i === iSide" @click="touchSide(i, $event)">{{ sSide }}<b :class="{ set: bandOf(i) }">{{ signed(bandOf(i)) }}</b></button>
      </div>
      <div class="long"><Ruler :key="`${iFamily} ${iSide}`" :label="`${FAMILIES[iFamily].name}: ${SIDES[iSide]}`" :value="bandOf(iSide)" @change="setBand" @done="oSession.settle()" /></div>
    </template>

    <template v-else>
      <header><h2>Curva</h2><button type="button" class="done" @click="oDesk.adjustView = 'dials'">Listo</button></header>
      <div class="sides">
        <button v-for="oOne in LINES" :key="oOne.id" type="button" :aria-pressed="oOne.id === oDesk.line" :style="{ color: oOne.id === oDesk.line ? oOne.colour : undefined }" @click="oDesk.line = oOne.id">{{ oOne.name }}</button>
      </div>
      <div class="plain">
        <button v-for="oOne in SHAPES" :key="oOne.name" type="button" @click="change({ curve: { ...oRecipe.curve, all: [...oOne.points] } }, `Curva: ${oOne.name.toLowerCase()}`)">{{ oOne.name }}</button>
        <button v-if="isOn('curve')" type="button" class="back" @click="change({ curve: undefined }, 'Restablecer la curva')">Restablecer</button>
      </div>
      <p class="hint">Toca la línea para añadir un punto y arrástralo. Dos toques en un punto lo quitan.</p>
    </template>
  </section>
</template>

<style scoped>
.adjust { display: flex; flex-direction: column; min-height: 172px; }
.groups { display: flex; justify-content: space-between; padding: 0 var(--edge); }
.groups button { display: flex; align-items: center; height: 44px; color: #b0b0b0; font-weight: 500; }
.groups [aria-selected='true'] { color: #fff; font-weight: 700; }
.dot { flex: none; width: 5px; height: 5px; margin: 0 0 8px 3px; border-radius: 50%; background: var(--accent-soft); }

/* One circle for each control: its value is read without touching anything */
.dials { gap: 4px; height: 84px; padding: 4px 14px 0; }
.dials button { flex: none; width: 66px; display: flex; flex-direction: column; align-items: center; gap: 7px; }
.dials b { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; box-shadow: inset 0 0 0 1px #5c5c5c; color: #b0b0b0; font-size: 0.9375rem; font-weight: 650; font-variant-numeric: tabular-nums; }
.dials button > span { width: 100%; overflow: hidden; text-overflow: ellipsis; text-align: center; font-size: 0.8125rem; font-stretch: 86%; color: #c4c4c4; white-space: nowrap; }
.dials .set b { color: var(--accent-soft); }
.dials [aria-pressed='true'] b { box-shadow: inset 0 0 0 2px #fff; }
.dials [aria-pressed='true'] > span { color: #fff; font-weight: 600; }
.dials .back b, .dials .back > span { color: var(--accent-soft); }
.wheel { width: 24px; height: 24px; border-radius: 50%; background: conic-gradient(#f2554e, #ecd046, #5cc35c, #45c6c6, #4b82ee, #9562e8, #e65cb8, #f2554e); }
.whose { display: flex; align-items: center; }
.whom:empty { display: none; }
.whom { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--t-small); color: var(--ink-soft); }
.long { display: flex; align-items: center; gap: 10px; padding: 0 14px; }
.long .whom { flex: none; max-width: 26%; padding-left: 4px; }

.line { display: flex; align-items: center; gap: 12px; height: 44px; }
.line > b { flex: none; width: 42px; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
.line > span { flex: none; width: 92px; }
.plain { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 52px; padding: 4px var(--edge); }
.plain button { display: flex; align-items: center; height: 40px; padding: 0 14px; border-radius: var(--r-control); background: var(--well); font-size: 0.9375rem; font-weight: 600; }
.plain .back { background: none; color: var(--accent-soft); }
header { display: flex; align-items: center; justify-content: space-between; height: 44px; padding: 0 var(--edge); }
h2 { font-size: var(--t-body); font-weight: 700; }
.done { height: 44px; color: var(--accent-soft); font-weight: 600; }
.families { display: flex; justify-content: space-between; padding: 0 12px; }
.families button { position: relative; display: grid; place-items: center; flex: 1; height: 60px; }
.families span { width: 30px; height: 30px; border-radius: 50%; }
.families [aria-checked='true'] span { outline: 2px solid #fff; outline-offset: 3px; }
.families .dot { position: absolute; right: 12%; top: 8px; margin: 0; background: #fff; }
.sides { display: flex; justify-content: space-around; padding: 0 12px; }
.sides button { display: flex; align-items: center; gap: 8px; height: 48px; padding: 0 8px; color: #b0b0b0; font-weight: 500; }
.sides [aria-pressed='true'] { color: #fff; font-weight: 700; }
.sides b { font-weight: 650; font-variant-numeric: tabular-nums; }
.sides .set { color: var(--accent-soft); }
.hint { padding: 4px var(--edge) 0; font-size: var(--t-small); line-height: 1.35; color: var(--ink-soft); }
@media (min-width: 1000px) {
  .adjust { min-height: 0; }
  .groups, .plain, header, .hint, .families, .sides, .long { padding: 0; }
}
</style>
