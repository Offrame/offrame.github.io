<script setup lang="ts">
/* What moves the film, always at hand under the picture. */
import { computed } from 'vue'
import { clearPoses, filmSeconds, poseAt, togglePose } from '../film/strip'
import { findLayer } from '../project/model'
import Icon from '../ui/Icon.vue'
import IconButton from '../ui/IconButton.vue'
import { once } from '../ui/notice'
import { useDeck, useDesk, useSession } from './desk'

const oSession = useSession()
const oDesk = useDesk()
const oDeck = useDeck()
const whole = oSession.whole
/** With tenths: a second is a lot when cutting. */
const fine = (fSeconds: number): string => {
  const iTenths = Math.floor(fSeconds * 10 + 1e-6)
  return `${Math.floor(iTenths / 600)}:${String(Math.floor(iTenths / 10) % 60).padStart(2, '0')},${iTenths % 10}`
}
const oLayer = computed(() => (oDesk.film.tune ? undefined : findLayer(whole.value, oSession.selected.value)))
const oPose = computed(() => (oLayer.value ? poseAt(whole.value, oLayer.value, oDeck.time.value) : undefined))
function note(): void {
  if (!oLayer.value) return
  oDeck.stop()
  once('poses', 'Punto de animación puesto. Ve a otro momento y mueve, gira o agranda lo que has elegido: irá de un punto a otro')
  oSession.editWhole(togglePose(whole.value, oLayer.value.id, oSession.time.value), oPose.value ? 'Quitar un punto de animación' : 'Poner un punto de animación')
}
function calmDown(): void {
  if (oLayer.value) oSession.editWhole(clearPoses(whole.value, oLayer.value.id, oSession.time.value), 'Quitar la animación')
}
</script>

<template>
  <div class="bar">
    <button type="button" class="play" :aria-label="oDeck.playing.value ? 'Pausa' : 'Reproducir'" @click="oDeck.toggle()"><Icon :name="oDeck.playing.value ? 'pause' : 'play'" :size="22" /></button>
    <p><b>{{ fine(oDeck.time.value) }}</b> / {{ fine(filmSeconds(whole)) }}</p>
    <button v-if="oLayer?.poses?.length" type="button" class="none" @click="calmDown">Quitar animación</button>
    <IconButton v-if="oLayer" icon="pose" :label="oPose ? 'Quitar este punto de animación' : 'Poner un punto de animación'" :on="!!oPose" @click="note" />
  </div>
</template>

<style scoped>
.bar { display: flex; flex: none; align-items: center; height: 44px; padding: 0 8px 0 6px; }
.play { display: grid; place-items: center; width: 48px; height: 44px; }
.play :deep(svg) { fill: currentColor; }
p { flex: 1; white-space: nowrap; font-size: var(--t-small); color: var(--ink-dim); font-variant-numeric: tabular-nums; }
b { color: #fff; font-weight: 650; }
.none { height: 44px; padding: 0 10px; color: var(--accent-soft); font-size: var(--t-small); font-weight: 600; }
.bar :deep([aria-pressed='true']) { color: var(--accent); }
.bar :deep([aria-pressed='true'] svg) { fill: currentColor; }
</style>
