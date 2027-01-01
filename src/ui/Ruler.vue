<script setup lang="ts">
/* A control that is moved from anywhere on it, without having to hit the needle: the finger covers what it touches. */
import { computed, useTemplateRef } from 'vue'

const { label, value, min = -100, max = 100, rest = 0, unit = '' } = defineProps<{ label: string; value: number; min?: number; max?: number; rest?: number; unit?: string }>()
const emit = defineEmits<{ change: [number]; done: [] }>()

const oTrack = useTemplateRef('track')
const fShare = computed(() => (value - min) / (max - min))
const fRest = computed(() => (rest - min) / (max - min))
let oHeld: { x: number; value: number; wide: number; moved: boolean } | null = null
let iLastTap = 0

const set = (fValue: number): void => {
  const fClean = Math.max(min, Math.min(max, fValue))
  // It holds on for a moment where nothing is done, which is what is looked for most often
  const iClean = Math.round(Math.abs(fClean - rest) < (max - min) * 0.012 ? rest : fClean)
  if (iClean !== value) emit('change', iClean)
}
function down(oEvent: PointerEvent): void {
  if (oEvent.button) return
  (oEvent.currentTarget as HTMLElement).setPointerCapture(oEvent.pointerId)
  oHeld = { x: oEvent.clientX, value, wide: oTrack.value?.clientWidth ?? 1, moved: false }
}
function move(oEvent: PointerEvent): void {
  if (!oHeld) return
  const fAway = oEvent.clientX - oHeld.x
  if (!oHeld.moved && Math.abs(fAway) < 3) return
  oHeld.moved = true
  set(oHeld.value + (fAway / oHeld.wide) * (max - min))
}
function up(oEvent: PointerEvent): void {
  if (!oHeld) return
  const bMoved = oHeld.moved
  oHeld = null
  if (bMoved) iLastTap = 0
  else if (oEvent.timeStamp - iLastTap < 350) {
    set(rest)
    iLastTap = 0
  } else iLastTap = oEvent.timeStamp
  emit('done')
}
</script>

<template>
  <div class="ruler" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up">
    <div ref="track" class="track">
      <span aria-hidden="true" class="ticks" />
      <span aria-hidden="true" class="fill" :style="{ left: `${Math.min(fShare, fRest) * 100}%`, width: `${Math.abs(fShare - fRest) * 100}%` }" />
      <span aria-hidden="true" class="rest" :style="{ left: `${fRest * 100}%` }" />
      <span aria-hidden="true" class="needle" :style="{ left: `${fShare * 100}%` }" />
    </div>
    <input type="range" class="only-read" :aria-label="label" :aria-valuetext="`${value}${unit}`" :min="min" :max="max" :value="value" @input="set(Number(($event.target as HTMLInputElement).value))" @change="emit('done')" />
  </div>
</template>

<style scoped>
.ruler { position: relative; flex: 1; min-width: 0; height: 44px; cursor: ew-resize; touch-action: none; user-select: none; -webkit-user-select: none; }
.track { position: absolute; inset: 0 6px; }
.track > * { position: absolute; top: 50%; translate: 0 -50%; pointer-events: none; }
.ticks { left: 0; right: 0; height: 12px; background: repeating-linear-gradient(90deg, #8a8a8a 0 1px, transparent 1px calc((100% - 1px) / 40)); }
.fill { height: 2px; background: var(--accent); }
.rest { width: 2px; height: 22px; margin-left: -1px; background: #c9c9c9; }
.needle { width: 3px; height: 32px; margin-left: -1.5px; background: var(--accent); }
.ruler:has(:focus-visible) { outline: 2px solid var(--focus); outline-offset: -2px; }
</style>
