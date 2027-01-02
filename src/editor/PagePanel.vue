<script setup lang="ts">
/* The shape of a film and what is seen where its pieces do not reach. */
import { computed, ref } from 'vue'
import { PAGES } from '../collage/collage'
import { piecesOf, reshape } from '../film/strip'
import { aspectOf, type Back } from '../project/model'
import { colourOf } from '../text/style'
import Ruler from '../ui/Ruler.vue'
import Colours from './Colours.vue'
import { useSession } from './desk'
import FadePicker from './FadePicker.vue'
import { FADES } from './fades'

const oSession = useSession()
const whole = oSession.whole
const sView = ref<'shape' | 'back'>('shape')
const fAspect = computed(() => aspectOf(whole.value))
/** The one of the first video comes first. */
const aPages = computed(() => {
  const oFirst = piecesOf(whole.value)[0]
  return [{ id: 'own', name: 'Original', ratio: oFirst?.ratio ?? 1 }, ...['9:16', '16:9', '1:1', '4:5', '3:4', '4:3'].map((sId) => PAGES.find((oPage) => oPage.id === sId)!)]
})
const sPage = computed(() => aPages.value.find(({ ratio: fRatio }) => Math.abs(fRatio - fAspect.value) < 0.006)?.id)

const KINDS = [{ id: 'colour', name: 'Color' }, { id: 'self', name: 'Desenfocado' }, { id: 'blend', name: 'Degradado' }] as const
const oBack = computed<Back>(() => whole.value.back ?? { kind: 'colour', colour: '#000000' })
const setBack = (oNew: Back, sJoin = ''): void => oSession.editWhole({ ...whole.value, back: oNew }, 'Fondo', sJoin && `back ${sJoin}`)
function setKind(sTo: (typeof KINDS)[number]['id']): void {
  const { value: oNow } = oBack
  if (sTo === oNow.kind) return
  if (sTo === 'self') setBack({ kind: 'self', blur: 55 })
  else if (sTo === 'blend') setBack({ kind: 'blend', colours: FADES[1], angle: 90 })
  else setBack({ kind: 'colour', colour: oNow.kind === 'blend' ? colourOf(oNow) : '#000000' })
}
</script>

<template>
  <section class="page" aria-label="Formato">
    <div class="strip tabs" role="tablist"><button type="button" role="tab" :aria-selected="sView === 'shape'" @click="sView = 'shape'">Formato</button><button type="button" role="tab" :aria-selected="sView === 'back'" @click="sView = 'back'">Fondo</button></div>
    <div v-if="sView === 'shape'" class="strip pages" role="radiogroup" aria-label="Formato del vídeo">
      <button v-for="oOne in aPages" :key="oOne.id" type="button" role="radio" :aria-checked="sPage === oOne.id" :aria-label="oOne.name.replace(':', ' por ')" @click="oSession.editWhole(reshape(whole, oOne.ratio), 'Formato')"><span><i :style="{ width: `${34 * Math.min(1, oOne.ratio)}px`, height: `${34 * Math.min(1, 1 / oOne.ratio)}px` }" /></span>{{ oOne.name }}</button>
    </div>
    <template v-else>
      <div class="strip chips" role="radiogroup" aria-label="Fondo"><button v-for="oOne in KINDS" :key="oOne.id" type="button" role="radio" class="chip" :aria-checked="oBack.kind === oOne.id" @click="setKind(oOne.id)">{{ oOne.name }}</button></div>
      <Colours v-if="oBack.kind === 'colour'" label="Color del fondo" :value="oBack.colour" @pick="setBack({ kind: 'colour', colour: $event }, 'colour')" @done="oSession.settle()" />
      <FadePicker v-else-if="oBack.kind === 'blend'" :colours="oBack.colours" :angle="oBack.angle" @change="(oChange, sJoin) => oBack.kind === 'blend' && setBack({ ...oBack, ...oChange }, sJoin)" @done="oSession.settle()" />
      <div v-else-if="oBack.kind === 'self'" class="line"><span>Desenfoque</span><Ruler label="Desenfoque del fondo" :value="oBack.blur" :min="0" :rest="55" @change="setBack({ kind: 'self', blur: $event }, 'blur')" @done="oSession.settle()" /></div>
    </template>
  </section>
</template>

<style scoped>
.page { display: flex; flex-direction: column; min-height: 172px; }
.pages { flex: none; gap: 2px; height: 90px; padding: 8px 10px 0; }
.pages button { flex: none; width: 58px; display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 0.8125rem; color: #c4c4c4; font-variant-numeric: tabular-nums; }
.pages span { display: grid; place-items: center; width: 46px; height: 46px; }
.pages i { border: 2px solid #8a8a8a; border-radius: 2px; }
.pages [aria-checked='true'] { color: #fff; font-weight: 700; }
.pages [aria-checked='true'] i { border-color: var(--accent); }
@media (min-width: 1000px) {
  .page { min-height: 0; }
  .pages { flex-wrap: wrap; height: auto; padding: 6px 0; }
}
</style>
