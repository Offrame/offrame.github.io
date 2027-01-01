<script setup lang="ts">
/* Each style says its name written in itself, so that there is nothing to imagine. */
import { nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import { forgetStyle, loadStyles, ownStyles } from '../project/own-styles'
import { openFonts } from '../text/fonts'
import { layoutFor, marginOf, paintText } from '../text/paint'
import { STYLES, type TextBody, type TextStyle } from '../text/style'
import Icon from '../ui/Icon.vue'
import { say, sayError } from '../ui/notice'
import { useDesk } from './desk'

const { keeps = false } = defineProps<{ keeps?: boolean }>()
const emit = defineEmits<{ pick: [TextStyle, string]; keep: [] }>()
const oDesk = useDesk()
const aCanvases = useTemplateRef<HTMLCanvasElement[]>('canvases')
const HIGH = 30
const MOST = 112

const mPainted = new Map<string, TextStyle>()
async function paint(): Promise<void> {
  await nextTick()
  for (const oCanvas of aCanvases.value ?? []) {
    const oOne = [...ownStyles.value, ...STYLES].find(({ id: sId }) => sId === oCanvas.dataset.id)
    if (!oOne || mPainted.get(oOne.id) === oOne.style) continue
    mPainted.set(oOne.id, oOne.style)
    const oBody: TextBody = { words: oOne.name, style: { ...oOne.style, bend: 0 }, spans: [] }
    void openFonts(oBody).then(() => {
      const oLayout = layoutFor(oBody)
      const { x, y } = marginOf(oBody, oLayout)
      const fWide = oLayout.wide + x * 2
      const fHigh = oLayout.high + y * 2
      // All of the same height of letter, unless the name is long or what goes around it does not fit
      const fEm = Math.min(HIGH, MOST / Math.max(1, oLayout.wide + Math.min(x, 0.2) * 2), 62 / fHigh)
      const iDots = Math.min(3, devicePixelRatio || 1)
      paintText(oBody, fWide * fEm * iDots, false, undefined, oCanvas)
      oCanvas.style.width = `${fWide * fEm}px`
    })
  }
}
onMounted(() => {
  void loadStyles().catch(sayError)
  void paint()
})
watch(ownStyles, paint)

const sChosen = ref('')
function pick(sId: string, sName: string, oStyle: TextStyle): void {
  sChosen.value = sId
  emit('pick', oStyle, sName)
}
async function forget(): Promise<void> {
  const oOne = ownStyles.value.find(({ id: sId }) => sId === sChosen.value)
  if (!oOne) return
  await forgetStyle(oOne.id).catch(sayError)
  say(`${oOne.name}: borrado. Los textos que lo llevan no cambian`)
}
</script>

<template>
  <div>
    <div class="strip styles" :class="{ many: oDesk.wide }">
      <button v-if="keeps" type="button" class="new" @click="emit('keep')"><Icon name="plus" :size="22" /><span>Guardar</span></button>
      <button v-for="oOne in [...ownStyles, ...STYLES]" :key="oOne.id" type="button" :aria-label="`Estilo ${oOne.name}`" @click="pick(oOne.id, oOne.name, oOne.style)"><canvas ref="canvases" :data-id="oOne.id" width="1" height="1" /></button>
    </div>
    <p v-if="ownStyles.some(({ id }) => id === sChosen)" class="under"><button type="button" @click="forget">Borrar «{{ ownStyles.find(({ id }) => id === sChosen)!.name }}»</button></p>
    <slot v-else />
  </div>
</template>

<style scoped>
.styles { gap: 8px; height: 84px; padding: 6px 14px; }
.styles > button { flex: none; display: grid; place-items: center; min-width: 76px; height: 72px; padding: 0 12px; overflow: hidden; border-radius: var(--r-control); background: #454545; }
.styles > .new { display: flex; flex-direction: column; justify-content: center; gap: 4px; background: #2c2c2c; color: var(--accent-soft); font-size: 0.8125rem; font-weight: 600; }
canvas { display: block; }
.under button { height: 44px; padding: 0 var(--edge); color: var(--accent-soft); font-weight: 600; }
@media (min-width: 1000px) {
  .styles.many { display: grid; grid-template-columns: repeat(2, 1fr); height: auto; max-height: 420px; padding: 8px 0; overflow-y: auto; }
  .under button { padding: 0; }
}
</style>
