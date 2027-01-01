<script setup lang="ts">
/* Where a text is written, right above the keyboard, while the photo shows how it is turning out. It is always there,
   out of sight, because phones only open the keyboard for something that can already be written in. */
import { computed, nextTick, onBeforeUnmount, onMounted, useTemplateRef } from 'vue'
import { changeLayer, removeLayer, type TextLayer } from '../project/model'
import { remake } from '../text/layer'
import { reword } from '../text/spans'
import { useDesk, useSession } from './desk'

const oSession = useSession()
const oDesk = useDesk()
const oField = useTemplateRef('field')
const oText = computed<TextLayer | null>(() => (oSession.layer.value?.kind === 'text' ? oSession.layer.value : null))
/** The one that was being written, even if another is chosen before it ends. */
let sWriting = ''

function fit(): void {
  const oOne = oField.value
  if (!oOne) return
  oOne.style.height = 'auto'
  oOne.style.height = `${Math.min(oOne.scrollHeight, 132)}px`
}
function write(bAll = false): void {
  const oOne = oField.value
  if (!oOne || !oText.value) return
  oOne.value = oText.value.text.words
  sWriting = oText.value.id
  oOne.focus({ preventScroll: true })
  if (bAll) oOne.select()
  else oOne.setSelectionRange(oOne.value.length, oOne.value.length)
  oDesk.writing = true
  void nextTick(fit)
}
const find = (): TextLayer | undefined => oSession.doc.value.layers.find((oLayer): oLayer is TextLayer => oLayer.id === sWriting && oLayer.kind === 'text')
function type(): void {
  const oLayer = find()
  if (oLayer && oField.value) oSession.edit(changeLayer(oSession.doc.value, oLayer.id, remake(oLayer, reword(oLayer.text, oField.value.value), oSession.doc.value)), 'Escribir', `words ${oLayer.id}`)
  fit()
}
function end(): void {
  if (!oDesk.writing) return
  oDesk.writing = false
  const oLayer = find()
  // A text with no words cannot be seen nor touched: it is taken away, and undoing it brings back the words too
  if (oLayer && !oLayer.text.words.trim()) {
    oSession.edit(removeLayer(oSession.doc.value, oLayer.id), 'Borrar el texto', `words ${oLayer.id}`)
    oSession.selected.value = oSession.doc.value.layers.find(({ kind: sKind }) => sKind === 'photo')?.id ?? ''
  }
  oSession.settle()
  sWriting = ''
}
onMounted(() => (oDesk.write = write))
onBeforeUnmount(() => {
  end()
  oDesk.write = null
})
</script>

<template>
  <div class="writer" :class="{ away: !oDesk.writing }" :aria-hidden="!oDesk.writing">
    <textarea ref="field" rows="1" aria-label="Palabras del texto" autocapitalize="sentences" enterkeyhint="enter" maxlength="2000" :tabindex="oDesk.writing ? 0 : -1" @input="type" @blur="end" @keydown.esc.stop.prevent="oField?.blur()" />
    <button type="button" :tabindex="oDesk.writing ? 0 : -1" @pointerdown.prevent @click="oField?.blur()">Listo</button>
  </div>
</template>

<style scoped>
.writer { flex: none; display: flex; align-items: flex-end; gap: 8px; padding: 8px 12px; border-top: 1px solid var(--line); background: var(--ground); }
.away { position: absolute; left: 0; bottom: 0; width: 100%; height: 1px; padding: 0; overflow: hidden; opacity: 0; pointer-events: none; }
textarea { flex: 1; min-width: 0; min-height: 44px; max-height: 132px; padding: 10px 14px; border: 0; border-radius: var(--r-control); background: #111; color: #fff; font: inherit; font-size: 1.0625rem; line-height: 1.4; resize: none; }
textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
button { flex: none; height: 44px; padding: 0 14px; color: var(--accent-soft); font-weight: 700; }
@media (min-width: 1000px) {
  .writer:not(.away) { position: absolute; z-index: 2; left: 50%; bottom: 20px; width: min(560px, 60%); transform: translateX(-50%); border: 1px solid var(--line); border-radius: var(--r-panel); box-shadow: 0 12px 40px rgb(0 0 0 / 0.5); }
}
</style>
