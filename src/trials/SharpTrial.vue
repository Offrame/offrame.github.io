<script setup lang="ts">
import { nextTick, ref, shallowRef, useTemplateRef } from 'vue'
import FilePicker from '../components/FilePicker.vue'
import { sharpen, type Sharp } from '../lab/sharpening'
import { now, sayTime } from '../lab/trials'
import Rate from './Rate.vue'

const { ready } = defineProps<{ ready: boolean }>()
const oFile = shallowRef<File | null>(null)
const oDone = shallowRef<Sharp | null>(null)
const iShare = ref(50)
const aViews = [useTemplateRef('before'), useTemplateRef('after')]

async function start(): Promise<void> {
  oDone.value = null
  oDone.value = await sharpen(oFile.value!)
  await nextTick()
  if (!oDone.value) return
  for (const [i, oPicture] of [oDone.value.before, oDone.value.after].entries()) {
    const oView = aViews[i].value!
    Object.assign(oView, { width: oPicture.width, height: oPicture.height })
    oView.getContext('2d')!.drawImage(oPicture, 0, 0)
    oPicture.close()
  }
}
</script>

<template>
  <FilePicker name="Vídeo con poca calidad" hint="Antiguo, o de WhatsApp" accept="video/*" :file="oFile" @pick="oFile = $event" />
  <button type="button" class="go" :class="{ again: oDone }" :disabled="!ready || !!now || !oFile" @click="start">Mejorar unos fotogramas</button>
  <article v-if="oDone">
    <h3>Un vídeo de 20 segundos tardaría {{ sayTime((oDone.perFrame * 600) / 1000) }}</h3>
    <div class="both" :style="{ '--share': `${iShare}%` }">
      <canvas ref="before" role="img" aria-label="El fotograma como estaba" />
      <canvas ref="after" role="img" aria-label="El fotograma mejorado" />
      <b>Antes</b><b>Después</b>
      <input v-model.number="iShare" type="range" min="0" max="100" aria-label="Comparar antes y después" />
    </div>
    <Rate :trial="oDone.trial" what="nitidez" ask="¿Se ve mejor sin parecer pintado?" />
  </article>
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
