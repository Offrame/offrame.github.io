<script setup lang="ts">
/* Every font with its name written in itself, in two rows that go sideways. */
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import { forgetFont, keepFont } from '../project/own-fonts'
import { familyOf, FONTS, fontsUsed, openFont, ownFonts } from '../text/fonts'
import Icon from '../ui/Icon.vue'
import { say, sayError } from '../ui/notice'
import { useDesk, useSession } from './desk'

const { font } = defineProps<{ font: string }>()
const emit = defineEmits<{ pick: [string, string] }>()
const oSession = useSession()
const oDesk = useDesk()
const OWN = 'own'
const groupOf = (sFont: string): string => (sFont.startsWith(OWN) ? OWN : (FONTS.find(({ fonts: aFonts }) => aFonts.some(({ id: sId }) => sId === sFont))?.id ?? FONTS[0].id))
const sGroup = ref(groupOf(font))
const aFonts = computed(() => (sGroup.value === OWN ? ownFonts.value : FONTS.find(({ id: sId }) => sId === sGroup.value)!.fonts))

const oStrip = useTemplateRef('strip')
const mOpen = ref(new Set<string>())
watch(
  aFonts,
  (aNow) => {
    for (const { id: sId } of aNow) void openFont(sId).catch(() => {}).then(() => (mOpen.value = new Set(mOpen.value).add(sId)))
    oStrip.value?.scrollTo({ left: 0 })
  },
  { immediate: true },
)
onMounted(() => oStrip.value?.querySelector('[aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }))

async function add(oEvent: Event): Promise<void> {
  const oInput = oEvent.target as HTMLInputElement
  const aFiles = [...(oInput.files ?? [])]
  oInput.value = ''
  for (const oFile of aFiles) {
    try {
      const { id: sId, name: sName } = await keepFont(oFile)
      emit('pick', sId, sName)
    } catch (oError) {
      sayError(oError)
    }
  }
}
async function forget(): Promise<void> {
  const sName = ownFonts.value.find(({ id: sId }) => sId === font)?.name
  const bHere = fontsUsed(oSession.doc.value.layers.flatMap((oLayer) => (oLayer.kind === 'text' ? [oLayer.text] : []))).has(font)
  await forgetFont(font, bHere).catch(sayError)
  say(`${sName}: fuera de la lista. Los textos que la usan no cambian`)
}
</script>

<template>
  <div class="fonts">
    <div role="tablist" class="strip groups">
      <button v-for="oOne in [...FONTS, { id: OWN, name: 'Mías' }]" :key="oOne.id" type="button" role="tab" :aria-selected="oOne.id === sGroup" @click="sGroup = oOne.id">{{ oOne.name }}</button>
    </div>
    <div ref="strip" class="strip grid" :class="{ many: oDesk.wide }">
      <label v-if="sGroup === OWN" class="add"><input class="only-read" type="file" multiple accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2" @change="add" /><Icon name="plus" :size="19" />Añadir fuente</label>
      <button v-if="sGroup === OWN && ownFonts.some(({ id }) => id === font)" type="button" class="bin" @click="forget">Borrar la elegida</button>
      <button v-for="oOne in aFonts" :key="oOne.id" type="button" :aria-pressed="oOne.id === font" :style="{ fontFamily: mOpen.has(oOne.id) ? `'${familyOf(oOne.id)}'` : undefined }" @click="emit('pick', oOne.id, oOne.name)">{{ oOne.name }}</button>
    </div>
  </div>
</template>

<style scoped>
.groups { gap: 18px; padding: 0 var(--edge); }
.groups button { flex: none; height: 38px; color: var(--ink-soft); font-size: 0.9375rem; font-weight: 500; }
.groups [aria-selected='true'] { color: #fff; font-weight: 700; }
.grid { display: grid; grid-auto-flow: column; grid-template-rows: repeat(2, 46px); grid-auto-columns: max-content; gap: 6px; padding: 4px 14px; }
.grid > * { min-width: 104px; padding: 0 14px; overflow: hidden; border-radius: var(--r-control); background: #333; font-size: 1.1875rem; line-height: 46px; text-align: center; white-space: nowrap; }
.grid [aria-pressed='true'] { box-shadow: inset 0 0 0 2px #fff; }
.add { display: flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; }
.grid .add, .grid .bin { background: #2c2c2c; color: var(--accent-soft); font-size: 0.9375rem; font-weight: 600; }
.add:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: -3px; }
@media (min-width: 1000px) {
  .groups { flex-wrap: wrap; gap: 0 14px; padding: 0; }
  .groups button { height: 32px; }
  .grid.many { grid-auto-flow: row; grid-template: none / repeat(2, minmax(0, 1fr)); grid-auto-rows: 44px; grid-auto-columns: auto; max-height: 260px; padding: 6px 0; overflow-y: auto; }
  .grid > * { min-width: 0; line-height: 44px; }
}
</style>
