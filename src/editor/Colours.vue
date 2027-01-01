<script setup lang="ts">
/* A row of colours: taking one from the photo, choosing any, the ones that the project already has, the ones of the
   photo and some that are always there. */
import { computed, ref, watch } from 'vue'
import Icon from '../ui/Icon.vue'
import { colourOf } from '../text/style'
import { useDesk, usePreview, useSession } from './desk'

const { value, label = 'Color' } = defineProps<{ value?: string; label?: string }>()
const emit = defineEmits<{ pick: [string]; done: [] }>()
const oSession = useSession()
const oDesk = useDesk()
const oPreview = usePreview()

const ALWAYS = ['#ffffff', '#000000', '#1a1a1a', '#6b6b6b', '#cfcfcf', '#f3e9d2', '#ff4fa8', '#e6394a', '#ff7a3d', '#ffc42e', '#ffe14d', '#7ed957', '#1f9d6b', '#3cc8c8', '#3d8bff', '#2742a8', '#8a55e6', '#7a3b1e']
const aPhoto = ref<string[]>([])
watch(oPreview, () => (aPhoto.value = oPreview.value?.palette() ?? []), { immediate: true })
/** What the texts of the project are already painted with: two that go together are usually alike. */
const aUsed = computed(() => [...new Set(oSession.doc.value.layers.flatMap((oLayer) => (oLayer.kind === 'text' ? [colourOf(oLayer.text.style.fill), ...oLayer.text.spans.flatMap(({ own: oOwn }) => (oOwn.fill ? [colourOf(oOwn.fill)] : [])), ...oLayer.text.style.outlines.map((oOne) => oOne.colour)] : [])))])
const aAll = computed(() => [...new Set([...aUsed.value, ...aPhoto.value, ...ALWAYS])])

const same = (sColour: string): boolean => sColour.toLowerCase() === value?.toLowerCase()
function take(): void {
  oDesk.picking = oDesk.picking
    ? null
    : (sColour) => {
        emit('pick', sColour)
        emit('done')
      }
}
function choose(sColour: string): void {
  emit('pick', sColour)
  emit('done')
}
</script>

<template>
  <div class="strip colours" role="group" :aria-label="label">
    <button type="button" class="tool" aria-label="Coger un color de la foto" :aria-pressed="!!oDesk.picking" @click="take"><Icon name="dropper" :size="21" /></button>
    <label class="tool any"><input type="color" aria-label="Elegir cualquier color" :value="value ?? '#ffffff'" @input="emit('pick', ($event.target as HTMLInputElement).value)" @change="emit('done')" /></label>
    <button v-for="sColour in aAll" :key="sColour" type="button" :aria-label="`Color ${sColour}`" :aria-pressed="same(sColour)" @click="choose(sColour)"><span :style="{ background: sColour }" /></button>
  </div>
</template>

<style scoped>
.colours { flex: 1; min-width: 0; align-items: center; gap: 2px; height: 44px; padding: 0 14px; }
.colours > * { position: relative; flex: none; display: grid; place-items: center; width: 42px; height: 44px; }
span { width: 30px; height: 30px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.28); }
[aria-pressed='true'] span { outline: 2px solid #fff; outline-offset: 3px; }
.tool { color: #e4e4e4; }
.tool[aria-pressed='true'] { color: var(--accent-soft); }
.any::before { content: ''; width: 30px; height: 30px; border-radius: 50%; background: conic-gradient(#f2554e, #ecd046, #5cc35c, #45c6c6, #4b82ee, #9562e8, #e65cb8, #f2554e); }
.any:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: -3px; }
.any input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
@media (min-width: 1000px) { .colours { flex-wrap: wrap; height: auto; padding: 0; } }
</style>
