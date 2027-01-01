<script setup lang="ts">
/* What is heard in a collage with videos: nothing, one of them, or the sound of another one that is not seen. */
import { computed, ref, watch } from 'vue'
import { takeSound } from '../project/clips'
import { heardIn, movingIn, secondsOf, type Sound } from '../project/model'
import { clock } from '../ui/clock'
import Icon from '../ui/Icon.vue'
import { meanwhile, say, sayError } from '../ui/notice'
import { usePreview, useSession } from './desk'
import { filesOf } from './sharing'

const oSession = useSession()
const oPreview = usePreview()
const doc = oSession.doc
const aClips = computed(() => movingIn(doc.value).filter(({ clip: oClip }) => oClip.sound))
const oHeard = computed(() => heardIn(doc.value))
const oFile = computed(() => (doc.value.sound?.kind === 'file' ? doc.value.sound : undefined))
const set = (oSound: Sound): void => oSession.edit({ ...doc.value, sound: oSound }, 'Cambiar el sonido')

const mThumbs = ref<Record<string, string>>({})
watch([aClips, oPreview], async () => {
  for (const oLayer of aClips.value) if (!mThumbs.value[oLayer.picture]) mThumbs.value[oLayer.picture] = (await oPreview.value?.thumbOf(oLayer)) ?? ''
}, { immediate: true })

async function bring([oChosen]: File[]): Promise<void> {
  if (!oChosen) return
  try {
    const { clip: oClip, kept: oKept } = await oSession.during(meanwhile('Sacando el sonido…', takeSound(oChosen, oSession.id)))
    oKept.catch(() => say('No se ha podido guardar el sonido. ¿Queda sitio en el dispositivo?', true))
    set({ kind: 'file', name: oChosen.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Otro vídeo', clip: oClip })
  } catch (oError) {
    sayError(oError)
  }
}
const bRepeats = computed(() => movingIn(doc.value).some(({ clip: oClip }) => secondsOf(doc.value) - oClip.seconds > 0.1))
</script>

<template>
  <div class="strip tiles" role="radiogroup" aria-label="Qué se oye">
    <button type="button" role="radio" :aria-checked="!oHeard && !oFile" @click="set({ kind: 'none' })"><span><Icon name="mute" :size="24" /></span>Nada</button>
    <button v-for="oLayer in aClips" :key="oLayer.id" type="button" role="radio" :aria-checked="oHeard?.id === oLayer.id" @click="set({ kind: 'layer', layer: oLayer.id })"><span :style="{ backgroundImage: `url(${mThumbs[oLayer.picture] ?? ''})` }" />{{ oLayer.name }}</button>
    <label :class="{ on: oFile }"><input class="only-read" type="file" accept="video/*,audio/*" aria-label="Usar el sonido de otro vídeo" @change="bring(filesOf($event))" /><span><Icon :name="oFile ? 'sound' : 'plus'" :size="24" /></span>{{ oFile?.name ?? 'De otro vídeo' }}</label>
  </div>
  <p>El collage dura {{ clock(secondsOf(doc)) }}, lo que el vídeo más largo{{ bRepeats ? '. Los más cortos se repiten' : '' }}.</p>
</template>

<style scoped>
.tiles { flex: none; gap: 2px; height: 108px; padding: 8px 8px 0; }
.tiles > * { flex: none; display: flex; flex-direction: column; align-items: center; gap: 7px; width: 84px; padding: 0 4px; overflow: hidden; font-size: 0.8125rem; color: #c4c4c4; text-align: center; white-space: nowrap; text-overflow: ellipsis; cursor: pointer; }
span { flex: none; display: grid; place-items: center; width: 60px; height: 60px; margin-top: 4px; border-radius: var(--r-control); background: #4a4a4a center / cover; color: #fff; }
[aria-checked='true'], .on { color: #fff; font-weight: 700; }
[aria-checked='true'] span, .on span { outline: 2.5px solid var(--accent); outline-offset: 2px; }
label:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: -3px; }
p { padding: 6px var(--edge); font-size: var(--t-small); line-height: 1.35; color: var(--ink-soft); font-variant-numeric: tabular-nums; }
@media (min-width: 1000px) {
  .tiles { flex-wrap: wrap; height: auto; padding: 4px 0; }
  p { padding-left: 0; padding-right: 0; }
}
</style>
