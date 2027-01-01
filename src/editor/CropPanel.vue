<script setup lang="ts">
import { computed, ref } from 'vue'
import { fitCrop, isSameCrop, shapeCrop, startCrop, type Crop } from '../project/crop'
import Icon from '../ui/Icon.vue'
import Ruler from '../ui/Ruler.vue'
import { useDesk, useSession } from './desk'

const emit = defineEmits<{ done: [boolean] }>()
const oSession = useSession()
const oDesk = useDesk()
const sSide = ref<'ratio' | 'straight' | 'leanX' | 'leanY'>('ratio')
const SIDES = [{ id: 'ratio', name: 'Proporción' }, { id: 'straight', name: 'Enderezar' }, { id: 'leanX', name: 'Vertical' }, { id: 'leanY', name: 'Horizontal' }] as const

const oCrop = computed(() => oDesk.crop!)
const oShown = computed(() => fitCrop(oSession.doc.value, oCrop.value))
const bPhoto = computed(() => oCrop.value.within === 'photo')
const fOwn = computed(() => oSession.doc.value.w / oSession.doc.value.h)
const RATIOS = computed(() => [
  { name: 'Libre', ratio: null }, { name: 'Original', ratio: oCrop.value.quarters % 2 ? 1 / fOwn.value : fOwn.value }, { name: '1:1', ratio: 1 }, { name: '4:5', ratio: 4 / 5 }, { name: '9:16', ratio: 9 / 16 }, { name: '3:4', ratio: 3 / 4 }, { name: '2:3', ratio: 2 / 3 },
  { name: '5:4', ratio: 5 / 4 }, { name: '4:3', ratio: 4 / 3 }, { name: '3:2', ratio: 3 / 2 }, { name: '16:9', ratio: 16 / 9 }, { name: '21:9', ratio: 21 / 9 },
])
const isRatio = (fRatio: number | null): boolean => (fRatio === null ? oCrop.value.ratio === null : oCrop.value.ratio !== null && Math.abs(oCrop.value.ratio - fRatio) < 0.002)
const change = (oChange: Partial<Crop>): void => void (oDesk.crop = { ...oCrop.value, ...oChange })
function turn(): void {
  const oNow = oShown.value
  change({ quarters: (oCrop.value.quarters + 1) % 4, at: oNow.at, w: oNow.h, h: oNow.w, ratio: oNow.ratio && 1 / oNow.ratio })
}
const fValue = computed(() => (sSide.value === 'straight' ? oCrop.value.straight * 10 : sSide.value === 'ratio' ? 0 : Math.round(oCrop.value[sSide.value] * 100)))
function set(fNew: number): void {
  if (sSide.value === 'straight') change({ straight: fNew / 10 })
  else if (sSide.value !== 'ratio') change({ [sSide.value]: fNew / 100 })
}
const sValue = computed(() => (sSide.value === 'straight' ? `${oCrop.value.straight.toFixed(1).replace('.', ',')}°` : String(fValue.value)))
const bChanged = computed(() => !isSameCrop(oSession.doc.value, oShown.value))
</script>

<template>
  <section class="crop" aria-label="Recortar">
    <header>
      <button type="button" @click="emit('done', false)">Cancelar</button>
      <button type="button" class="act" aria-label="Voltear como en un espejo" @click="change({ flip: !oCrop.flip })"><Icon name="mirror" :size="21" /></button>
      <p aria-live="polite">{{ Math.floor(oShown.w) }} × {{ Math.floor(oShown.h) }}</p>
      <button type="button" class="act" aria-label="Girar un cuarto de vuelta" @click="turn"><Icon name="turn" :size="21" /></button>
      <button type="button" class="yes" @click="emit('done', true)">Aplicar</button>
    </header>
    <div class="strip tabs">
      <div role="tablist"><button v-for="oOne in bPhoto ? SIDES : SIDES.slice(0, 2)" :key="oOne.id" type="button" role="tab" :aria-selected="oOne.id === sSide" @click="sSide = oOne.id">{{ oOne.name }}</button></div>
      <button v-if="bChanged" type="button" class="lead reset" @click="oDesk.crop = startCrop(oSession.doc.value)">Restablecer</button>
    </div>
    <div v-if="sSide === 'ratio'" class="strip chips" role="radiogroup" aria-label="Proporción">
      <button v-for="oOne in RATIOS" :key="oOne.name" type="button" role="radio" class="chip" :aria-checked="isRatio(oOne.ratio)" @click="oDesk.crop = shapeCrop(oSession.doc.value, oShown, oOne.ratio)">{{ oOne.name }}</button>
    </div>
    <div v-else class="line">
      <b>{{ sValue }}</b>
      <Ruler :key="sSide" :label="SIDES.find(({ id }) => id === sSide)!.name" :value="fValue" :min="sSide === 'straight' ? -450 : -100" :max="sSide === 'straight' ? 450 : 100" @change="set" />
    </div>
  </section>
</template>

<style scoped>
.crop { display: flex; flex-direction: column; }
header { display: flex; align-items: center; justify-content: space-between; height: 44px; padding: 0 var(--edge); }
header button { min-width: 76px; height: 44px; text-align: left; font-weight: 600; color: var(--ink-soft); }
header p { min-width: 92px; font-size: var(--t-small); text-align: center; font-variant-numeric: tabular-nums; color: var(--ink-soft); }
header .act { display: grid; place-items: center; min-width: 44px; color: #fff; }
header .yes { text-align: right; color: var(--accent-soft); font-weight: 700; }
.reset { margin-left: auto; }
.chips { gap: 2px; }
.chip { min-width: 46px; padding: 0 12px; font-weight: 500; font-variant-numeric: tabular-nums; }
.chip:not([aria-checked='true']) { background: none; color: #e2e2e2; }
.line b { width: 52px; text-align: left; }
@media (min-width: 1000px) { header { padding: 0; } header button { min-width: 64px; } header .act { min-width: 40px; } }
</style>
