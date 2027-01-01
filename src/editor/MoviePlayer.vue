<script setup lang="ts">
/* The collage in movement, on top of the stage. What is changed in it closes it, except for what is heard. */
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import type { Player } from '../movie/player'
import { movieSize } from '../movie/pace'
import { aspectOf, soundOf } from '../project/model'
import { clock } from '../ui/clock'
import Icon from '../ui/Icon.vue'
import { sayError } from '../ui/notice'
import { useDesk, useSession } from './desk'

const { player: oPlayer } = defineProps<{ player: Player }>()
const emit = defineEmits<{ close: [] }>()
const oSession = useSession()
const oDesk = useDesk()
const oScreen = useTemplateRef('screen')
const bOpening = ref(true)
const bPlaying = ref(false)
const fAt = ref(0)
const fTotal = oPlayer.seconds

function play(): void {
  bPlaying.value = true
  void oPlayer.play()
}
function pause(): void {
  bPlaying.value = false
  oPlayer.pause()
}
function toggle(): void {
  if (bOpening.value) return
  if (bPlaying.value) return pause()
  if (soundOf(oSession.doc.value)) oPlayer.ready()
  play()
}
function seek(oEvent: Event): void {
  bPlaying.value = false
  void oPlayer.seek(Number((oEvent.target as HTMLInputElement).value))
}
function fail(oError: unknown): void {
  sayError(oError)
  emit('close')
}

watch(oSession.doc, async (oDoc, oWas) => {
  const { sound: _sound, ...oNow } = oDoc
  const { sound: _was, ...oBefore } = oWas
  if (Object.entries(oNow).some(([sKey, oValue]) => oBefore[sKey as keyof typeof oBefore] !== oValue)) return emit('close')
  // What has just been touched is what lets it sound
  if (soundOf(oDoc)) oPlayer.ready()
  await oPlayer.setSound(soundOf(oDoc)).catch(sayError)
  if (bPlaying.value) play()
}, { flush: 'sync' })
watch(() => !!oDesk.cut || oDesk.apart || oDesk.writing || !!oDesk.picking, (bBusy) => bBusy && emit('close'))

function key(oEvent: KeyboardEvent): void {
  if (oEvent.key !== 'Escape' && (oEvent.key !== ' ' || (oEvent.target as HTMLElement).closest('button, textarea, input[type=text]'))) return
  oEvent.preventDefault()
  oEvent.stopPropagation()
  if (oEvent.key === 'Escape') emit('close')
  else toggle()
}
const hide = (): void => {
  if (document.hidden) pause()
}
onMounted(async () => {
  addEventListener('keydown', key, true)
  document.addEventListener('visibilitychange', hide)
  oPlayer.tell = { at: (fSeconds) => (fAt.value = fSeconds), failed: fail }
  const oDoc = oSession.doc.value
  const oRoom = oScreen.value!.parentElement!.getBoundingClientRect()
  const fAspect = aspectOf(oDoc)
  // No finer than what the screen can show, nor than what the phone can keep up with
  const fHigh = Math.min(oRoom.height, oRoom.width / fAspect) * devicePixelRatio
  const oSize = movieSize(oDoc, Math.min(1080, fHigh * Math.min(1, fAspect)))
  try {
    const { Scene } = await import('../movie/scene')
    await oPlayer.setSound(soundOf(oDoc))
    oPlayer.setScene(await Scene.open(oDoc, oSize, oScreen.value!))
    bOpening.value = false
    if (oScreen.value) play()
  } catch (oError) {
    if (oScreen.value) fail(oError)
  }
})
onBeforeUnmount(() => {
  removeEventListener('keydown', key, true)
  document.removeEventListener('visibilitychange', hide)
  oPlayer.close()
})
const sTime = computed(() => `${clock(Math.floor(fAt.value))} / ${clock(fTotal)}`)
</script>

<template>
  <section class="movie" aria-label="Collage en movimiento" @pointerdown.stop @click.stop @wheel.stop>
    <div class="room" @click="toggle">
      <canvas ref="screen" width="2" height="2" role="img" aria-label="Vídeo del collage" />
      <p v-if="bOpening" role="status">Preparando…</p>
    </div>
    <div class="bar">
      <button type="button" :aria-label="bPlaying ? 'Pausa' : 'Reproducir'" :disabled="bOpening" @click="toggle"><Icon :name="bPlaying ? 'pause' : 'play'" :size="22" /></button>
      <input type="range" aria-label="Momento del vídeo" min="0" :max="fTotal" step="0.01" :value="fAt" :aria-valuetext="sTime" :style="{ '--done': `${(fAt / fTotal) * 100}%` }" :disabled="bOpening" @input="seek" />
      <span>{{ sTime }}</span>
      <button type="button" aria-label="Volver a editar" @click="emit('close')"><Icon name="close" :size="22" /></button>
    </div>
  </section>
</template>

<style scoped>
.movie { position: absolute; z-index: 3; inset: 0; display: flex; flex-direction: column; background: var(--stage, #1e1e1e); touch-action: manipulation; }
.room { position: relative; flex: 1; min-height: 0; margin: 10px 10px 0; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
p { position: absolute; inset: 0; display: grid; place-items: center; color: var(--ink-soft); }
.bar { flex: none; display: flex; align-items: center; gap: 4px; height: 52px; padding: 0 6px; }
.bar button { flex: none; display: grid; place-items: center; width: 44px; height: 44px; }
.bar button:disabled { opacity: 0.4; }
.bar span { flex: none; min-width: 76px; font-size: var(--t-small); text-align: center; color: #d6d6d6; font-variant-numeric: tabular-nums; }
input { flex: 1; min-width: 0; height: 44px; margin: 0; background: none; appearance: none; -webkit-appearance: none; touch-action: none; }
input::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(to right, var(--accent) var(--done), #5a5a5a var(--done)); }
input::-moz-range-track { height: 4px; border-radius: 2px; background: linear-gradient(to right, var(--accent) var(--done), #5a5a5a var(--done)); }
input::-webkit-slider-thumb { appearance: none; -webkit-appearance: none; width: 18px; height: 18px; margin-top: -7px; border-radius: 50%; background: #fff; }
input::-moz-range-thumb { width: 18px; height: 18px; border: 0; border-radius: 50%; background: #fff; }
</style>
