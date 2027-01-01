<script setup lang="ts">
/* Light and colour of the chosen layer. On the phone one control at a time, so that the photo keeps the screen;
   on a wide screen all of the group at once. */
import { computed, ref } from 'vue'
import { PLAIN, type Recipe } from '../engine/recipe'
import { changeLayer } from '../project/model'
import Ruler from '../ui/Ruler.vue'
import { CONTROLS, isTouched, useDesk, useSession, type Control } from './desk'

const oSession = useSession()
const oDesk = useDesk()
const iGroup = ref(0)
const mChosen = ref<Record<string, string>>({})

const oLayer = computed(() => oSession.layer.value)
const oRecipe = computed<Recipe>(() => oLayer.value?.recipe ?? PLAIN)
const oGroup = computed(() => CONTROLS[iGroup.value])
const oControl = computed(() => oGroup.value.controls.find(({ id: sId }) => sId === mChosen.value[oGroup.value.name]) ?? oGroup.value.controls[0])

function set(oChanged: Control, fValue: number): void {
  if (oLayer.value) oSession.edit(changeLayer(oSession.doc.value, oLayer.value.id, { recipe: { ...oRecipe.value, [oChanged.id]: fValue } }), oChanged.name, `recipe ${oLayer.value.id} ${oChanged.id}`)
}
const signed = (fValue: number): string => (fValue > 0 ? `+${fValue}` : fValue < 0 ? `−${-fValue}` : '0')
</script>

<template>
  <section class="adjust" aria-label="Ajustar">
    <div role="tablist" class="groups">
      <button v-for="(oOne, iOne) in CONTROLS" :key="oOne.name" type="button" role="tab" :aria-selected="iOne === iGroup" @click="iGroup = iOne">
        {{ oOne.name }}<span v-if="isTouched(oRecipe, oOne.controls)" class="dot" aria-label="con cambios" />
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
    <template v-else>
      <div class="strip controls">
        <button v-for="oOne in oGroup.controls" :key="oOne.id" type="button" :aria-pressed="oOne.id === oControl.id" @click="mChosen[oGroup.name] = oOne.id">
          <span>{{ oOne.name }}<b v-if="oRecipe[oOne.id]">{{ signed(oRecipe[oOne.id]) }}</b></span>
        </button>
      </div>
      <div class="line">
        <b>{{ signed(oRecipe[oControl.id]) }}</b>
        <Ruler :label="oControl.name" :value="oRecipe[oControl.id]" :min="oControl.min" @change="set(oControl, $event)" @done="oSession.settle()" />
      </div>
    </template>
  </section>
</template>

<style scoped>
.adjust { display: flex; flex-direction: column; }
.groups { display: flex; gap: 24px; padding: 0 var(--edge); }
.groups button { display: flex; align-items: center; height: 44px; color: var(--ink-soft); font-weight: 500; }
.groups button[aria-selected='true'] { color: #fff; font-weight: 700; }
.dot { width: 5px; height: 5px; margin: 0 0 8px 3px; border-radius: 50%; background: var(--accent-soft); }
.whom { margin-left: auto; align-self: center; max-width: 34%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--t-small); color: var(--ink-soft); }
.controls { padding: 0 10px; }
.controls button { flex: none; height: 44px; display: flex; align-items: center; }
.controls span { display: flex; align-items: center; gap: 6px; height: 34px; padding: 0 10px; border-radius: var(--r-control); color: #d6d6d6; }
.controls [aria-pressed='true'] span { background: var(--well); color: #fff; }
b { font-weight: 700; font-variant-numeric: tabular-nums; }
.controls b { color: var(--accent-soft); }
.line { display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 var(--edge); }
.line > b { flex: none; width: 42px; }
.line > span { flex: none; width: 92px; }
.line > b:last-child { text-align: right; }
@media (min-width: 1000px) { .groups { padding: 0; } .line { padding: 0; } }
</style>
