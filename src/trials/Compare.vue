<script setup lang="ts">
/* A picture as it was and as it is now, one over the other. */
import { onMounted, ref, useTemplateRef } from 'vue'

const { before, after } = defineProps<{ before: ImageBitmap; after: ImageBitmap }>()
const iShare = ref(50)
const aViews = [useTemplateRef('before'), useTemplateRef('after')]
onMounted(() => {
  for (const [i, oPicture] of [before, after].entries()) {
    const oView = aViews[i].value!
    Object.assign(oView, { width: oPicture.width, height: oPicture.height })
    oView.getContext('2d')!.drawImage(oPicture, 0, 0)
    oPicture.close()
  }
})
</script>

<template>
  <div class="both" :style="{ '--share': `${iShare}%` }">
    <canvas ref="before" role="img" aria-label="El fotograma como estaba" />
    <canvas ref="after" role="img" aria-label="El fotograma mejorado" />
    <b>Antes</b><b>Después</b>
    <input v-model.number="iShare" type="range" min="0" max="100" aria-label="Comparar antes y después" />
  </div>
</template>

<style scoped>
.both { position: relative; display: grid; overflow: hidden; border-radius: var(--r-control); background: var(--stage); }
.both > canvas { grid-area: 1 / 1; width: 100%; }
.both > canvas + canvas { clip-path: inset(0 0 0 var(--share)); }
.both::after { content: ''; position: absolute; top: 0; bottom: 0; left: var(--share); width: 2px; margin-left: -1px; background: #fff; pointer-events: none; }
.both input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: ew-resize; touch-action: pan-y; }
.both:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: 2px; }
.both b { position: absolute; top: 10px; left: 10px; padding: 4px 8px; border-radius: var(--r-control); background: rgb(0 0 0 / 0.7); color: #fff; font-size: var(--t-small); }
.both b + b { left: auto; right: 10px; }
</style>
