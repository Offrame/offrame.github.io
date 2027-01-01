<script setup lang="ts">
/* A row of round controls with their value inside and, under it, what the one in hand is moved with: a ruler or the
   colours. Some are only on or off. On a wide screen each has its own line. */
import { computed } from 'vue'
import Icon from '../ui/Icon.vue'
import type { IconName } from '../ui/icons'
import Ruler from '../ui/Ruler.vue'
import { useTwice } from '../ui/twice'
import Colours from './Colours.vue'
import { useDesk } from './desk'

export interface RoundDial {
  id: string
  name: string
  value?: number
  min?: number
  max?: number
  rest?: number
  unit?: string
  /** It is a colour what is chosen. */
  colour?: string
  /** It is on or off, or it does something at once. */
  icon?: IconName
  on?: boolean
}
const { dials, shelf } = defineProps<{ dials: RoundDial[]; shelf: string }>()
const emit = defineEmits<{ change: [string, number]; colour: [string, string]; act: [string]; done: [] }>()
const oDesk = useDesk()

const isHeld = (oDial: RoundDial): boolean => !oDial.icon
const oHeld = computed(() => dials.find((oDial) => oDial.id === oDesk.dials[shelf] && isHeld(oDial)) ?? dials.find(isHeld))
const shown = ({ value: fValue = 0, min: fMin = -100 }: RoundDial): string => (fValue < 0 ? `−${-fValue}` : fValue > 0 && fMin < 0 ? `+${fValue}` : String(fValue))
const isTwice = useTwice()
/** One touch takes a control in hand, and two leave it as it was. */
function touch(oDial: RoundDial, oEvent: Event): void {
  if (!isHeld(oDial)) return emit('act', oDial.id)
  oDesk.dials[shelf] = oDial.id
  const { rest: fRest = 0 } = oDial
  if (!isTwice(oDial.id, oEvent) || oDial.colour || oDial.value === fRest) return
  emit('change', oDial.id, fRest)
  emit('done')
}
</script>

<template>
  <div v-if="!oDesk.wide" class="dials">
    <div class="strip">
      <button v-for="oDial in dials" :key="oDial.id" type="button" :class="{ held: oDial.id === oHeld?.id, set: !oDial.icon && !oDial.colour && oDial.value !== (oDial.rest ?? 0) }" :aria-pressed="oDial.icon ? oDial.on : oDial.id === oHeld?.id" @click="touch(oDial, $event)">
        <b v-if="oDial.colour" class="colour" :style="{ background: oDial.colour }" />
        <b v-else-if="oDial.icon" :class="{ on: oDial.on }"><Icon :name="oDial.icon" :size="21" /></b>
        <b v-else>{{ shown(oDial) }}</b>
        <span>{{ oDial.name }}</span>
      </button>
    </div>
    <Colours v-if="oHeld?.colour" :label="oHeld.name" :value="oHeld.colour" @pick="emit('colour', oHeld.id, $event)" @done="emit('done')" />
    <div v-else-if="oHeld" class="long"><Ruler :key="oHeld.id" :label="oHeld.name" :value="oHeld.value ?? 0" :min="oHeld.min" :max="oHeld.max" :rest="oHeld.rest" :unit="oHeld.unit" @change="emit('change', oHeld.id, $event)" @done="emit('done')" /></div>
  </div>

  <div v-else class="lines">
    <div v-if="dials.some((oDial) => oDial.icon)" class="acts">
      <button v-for="oDial in dials.filter((oOne) => oOne.icon)" :key="oDial.id" type="button" :aria-label="oDial.name" :title="oDial.name" :aria-pressed="oDial.on" @click="emit('act', oDial.id)"><Icon :name="oDial.icon!" :size="20" /></button>
    </div>
    <template v-for="oDial in dials.filter((oOne) => !oOne.icon)" :key="oDial.id">
      <p v-if="oDial.colour" class="line"><span>{{ oDial.name }}</span></p>
      <Colours v-if="oDial.colour" :label="oDial.name" :value="oDial.colour" @pick="emit('colour', oDial.id, $event)" @done="emit('done')" />
      <div v-else class="line">
        <span>{{ oDial.name }}</span>
        <Ruler :label="oDial.name" :value="oDial.value ?? 0" :min="oDial.min" :max="oDial.max" :rest="oDial.rest" :unit="oDial.unit" @change="emit('change', oDial.id, $event)" @done="emit('done')" />
        <b>{{ shown(oDial) }}</b>
      </div>
    </template>
  </div>
</template>

<style scoped>
.dials { display: flex; flex-direction: column; gap: 4px; }
.dials .strip { gap: 4px; height: 84px; padding: 4px 14px 0; }
.dials button { flex: none; width: 66px; display: flex; flex-direction: column; align-items: center; gap: 7px; }
.dials .strip b { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; box-shadow: inset 0 0 0 1px #5c5c5c; color: #b0b0b0; font-size: 0.9375rem; font-weight: 650; font-variant-numeric: tabular-nums; }
.dials button > span { width: 100%; overflow: hidden; text-overflow: ellipsis; text-align: center; font-size: 0.8125rem; font-stretch: 86%; color: #c4c4c4; white-space: nowrap; }
.dials .set b { color: var(--accent-soft); }
.dials .held b { box-shadow: inset 0 0 0 2px #fff; }
.dials .held > span { color: #fff; font-weight: 600; }
.dials .colour { box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.3) !important; }
.dials .held .colour { outline: 2px solid #fff; outline-offset: -5px; box-shadow: inset 0 0 0 5px #1e1e1e !important; }
.dials .on { background: #f2f2f2; box-shadow: none !important; color: #1a1a1a !important; }
.long { display: flex; height: 48px; align-items: center; padding: 0 14px; }
.lines { display: grid; }
.line { display: flex; align-items: center; gap: 12px; height: 42px; }
.line > span { flex: none; width: 92px; }
.line > b { flex: none; width: 42px; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
.acts { display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 0; }
.acts button { display: grid; place-items: center; width: 42px; height: 40px; border-radius: var(--r-control); background: var(--well); }
.acts [aria-pressed='true'] { background: var(--ink); color: #1a1a1a; }
</style>
