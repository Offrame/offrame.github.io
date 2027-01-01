<script setup lang="ts">
/* Taking things away from a photo, or copying one part of it onto another. */
import { computed, onBeforeUnmount, toRaw, watch } from 'vue'
import { changeLayer, movingIn, faceOf } from '../project/model'
import Ruler from '../ui/Ruler.vue'
import { sayError } from '../ui/notice'
import { photoIn, useDesk, usePreview, useSession } from './desk'
import { takeAway } from './fixer'

const oSession = useSession()
const oDesk = useDesk()
const oPreview = usePreview()
const oErase = oDesk.erase
const WAYS = [{ id: 'fill', name: 'Borrar' }, { id: 'clone', name: 'Clonar' }] as const

const oPhoto = computed(() => photoIn(oSession.doc.value, oSession.layer.value))
/** What was last taken away can be tried again for as long as nothing else has been done to the photo. */
const bAgain = computed(() => !!oErase.last && !!oPhoto.value && faceOf(oPhoto.value) === oErase.last.face)
function again(): void {
  const oLast = toRaw(oErase.last)
  if (!oLast || !oPhoto.value || oErase.busy) return
  void takeAway(oSession, oDesk, oPreview.value, oPhoto.value, oLast.pass, oLast.seed + 1, oLast.before)
}
function restore(): void {
  if (oPhoto.value) oSession.edit(changeLayer(oSession.doc.value, oPhoto.value.id, { fixes: undefined }), 'Quitar todos los arreglos')
}
function forgetOrigin(): void {
  oErase.origin = oErase.away = null
}
// To copy while the finger goes by, the photo has to be at hand
watch([() => oErase.way, () => oPhoto.value && faceOf(oPhoto.value), oPreview], () => {
  if (oErase.way === 'clone' && oPhoto.value) void oPreview.value?.layBench(oPhoto.value).catch(sayError)
}, { immediate: true })
watch(() => oPhoto.value?.id, forgetOrigin)
onBeforeUnmount(() => {
  forgetOrigin()
  oPreview.value?.clearBench()
})
</script>

<template>
  <section class="erase" aria-label="Borrador">
    <div class="ways" role="tablist">
      <button v-for="oOne in WAYS" :key="oOne.id" type="button" role="tab" :aria-selected="oOne.id === oErase.way" @click="oErase.way = oOne.id">{{ oOne.name }}</button>
    </div>
    <div class="line"><span>Tamaño</span><Ruler label="Tamaño del pincel" :value="oErase.size" :min="6" :max="160" :rest="40" @change="oErase.size = $event" /></div>
    <div v-if="oErase.way === 'clone'" class="line"><span>Suavidad</span><Ruler label="Suavidad del borde" :value="oErase.soft" :min="0" :rest="50" unit=" %" @change="oErase.soft = $event" /></div>
    <p class="hint">
      <template v-if="!oPhoto && movingIn(oSession.doc.value).length">El borrador es para fotos. Toca una para arreglarla.</template>
      <template v-else-if="!oPhoto">La foto está oculta. Enséñala en Capas para poder arreglarla.</template>
      <template v-else-if="oErase.way === 'fill'">Pinta encima de lo que sobra, o rodéalo. Se rellena copiando lo que hay alrededor, sin IA: en cielo, pared, suelo o agua queda mejor que entre cosas muy distintas.</template>
      <template v-else-if="!oErase.origin">Toca en la foto el sitio del que quieres copiar.</template>
      <template v-else>Pinta donde quieras ponerlo. La cruz marca de dónde sale.</template>
    </p>
    <div class="strip acts">
      <button v-if="oErase.way === 'fill' && bAgain" type="button" class="main" :disabled="oErase.busy" @click="again">Probar otro relleno</button>
      <button v-if="oErase.way === 'clone' && oErase.origin" type="button" @click="forgetOrigin">Copiar de otro sitio</button>
      <button v-if="oPhoto?.fixes?.length" type="button" :disabled="oErase.busy" @click="restore">Quitar todos los arreglos</button>
    </div>
  </section>
</template>

<style scoped>
.erase { display: flex; flex-direction: column; min-height: 228px; }
.ways { display: flex; gap: 26px; padding: 0 var(--edge); }
.ways button { height: 44px; color: #b0b0b0; font-weight: 500; }
.ways [aria-selected='true'] { color: #fff; font-weight: 700; }
.line { display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 var(--edge); }
.line span { flex: none; width: 70px; color: var(--ink-soft); font-size: 0.9375rem; }
.hint { max-width: 56ch; padding: 6px var(--edge); font-size: var(--t-small); line-height: 1.35; color: var(--ink-soft); }
.acts { flex: none; align-items: center; gap: 8px; height: 50px; margin-top: auto; padding: 0 14px 6px; }
.acts button { flex: none; height: 40px; padding: 0 14px; border-radius: var(--r-control); background: var(--well); font-size: 0.9375rem; font-weight: 600; }
.acts .main { background: var(--ink); color: #1a1a1a; }
.acts button:disabled { opacity: 0.4; }
@media (min-width: 1000px) { .erase { min-height: 0; } .ways, .line, .hint, .acts { padding-left: 0; padding-right: 0; } .acts { height: auto; flex-wrap: wrap; } }
</style>
