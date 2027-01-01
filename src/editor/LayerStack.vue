<script setup lang="ts">
/* The layers pulled apart in space: what is covered can be seen and chosen. */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { isOut } from '../project/groups'
import type { Layer } from '../project/model'
import Icon from '../ui/Icon.vue'
import { usePreview, useSession } from './desk'

const oSession = useSession()
const oPreview = usePreview()
const oRoot = useTemplateRef('root')
const aSheets = useTemplateRef<HTMLCanvasElement[]>('sheets')
const oRoom = ref({ w: 1, h: 1 })
const bOpen = ref(false)
const fTurn = ref(-36)
const fSpread = ref(1)

const doc = computed(() => oSession.doc.value)
const TILT = 57
const rad = (fDegrees: number): number => (fDegrees * Math.PI) / 180
/** How far each sheet is from the next, against its height. With many, they get closer so that they are still large. */
const fShare = computed(() => Math.min(0.34, 1.7 / Math.max(1, doc.value.layers.length - 1)))
/** The largest sheet with which the whole pile fits. */
const oSheet = computed(() => {
  const { w, h } = doc.value
  const fSin = Math.abs(Math.sin(rad(-36)))
  const fCos = Math.cos(rad(-36))
  const fScale = Math.min((oRoom.value.w * 0.88) / (w * fCos + h * fSin), (oRoom.value.h * 0.88) / ((w * fSin + h * fCos) * Math.cos(rad(TILT)) + (doc.value.layers.length - 1) * fShare.value * h * Math.sin(rad(TILT))))
  return { w: w * fScale, h: h * fScale, gap: fShare.value * h * fScale }
})
const rise = (iLayer: number): number => (bOpen.value ? (iLayer - (doc.value.layers.length - 1) / 2) * oSheet.value.gap * fSpread.value : iLayer)

const mPainted = new Map<string, Layer>()
let iFrame = 0
function paint(): void {
  cancelAnimationFrame(iFrame)
  iFrame = requestAnimationFrame(() => {
    for (const oCanvas of aSheets.value ?? []) {
      const oLayer = doc.value.layers.find(({ id: sId }) => sId === oCanvas.dataset.layer)
      if (!oLayer || mPainted.get(oLayer.id) === oLayer) continue
      oPreview.value?.snap(900, [oLayer], oCanvas)
      mPainted.set(oLayer.id, oLayer)
    }
  })
}
let oWatcher: ResizeObserver | undefined
onMounted(async () => {
  oWatcher = new ResizeObserver(([{ contentRect: { width: w, height: h } }]) => (oRoom.value = { w, h }))
  oWatcher.observe(oRoot.value!)
  paint()
  await nextTick()
  requestAnimationFrame(() => requestAnimationFrame(() => (bOpen.value = true)))
})
onBeforeUnmount(() => {
  oWatcher?.disconnect()
  cancelAnimationFrame(iFrame)
})
watch(doc, async () => {
  await nextTick()
  paint()
})

// ---- Turning it --------------------------------------------------------------------------------

let oHeld: { x: number; y: number; turn: number; spread: number; moved: boolean } | null = null
const bHeld = ref(false)
function down(oEvent: PointerEvent): void {
  oHeld = { x: oEvent.clientX, y: oEvent.clientY, turn: fTurn.value, spread: fSpread.value, moved: false }
}
function move(oEvent: PointerEvent): void {
  if (!oHeld || !oEvent.buttons) return
  const fX = oEvent.clientX - oHeld.x
  const fY = oEvent.clientY - oHeld.y
  if (!oHeld.moved && Math.hypot(fX, fY) < 6) return
  if (!oHeld.moved) oRoot.value?.setPointerCapture(oEvent.pointerId)
  oHeld.moved = bHeld.value = true
  fTurn.value = Math.max(-80, Math.min(0, oHeld.turn + fX * 0.3))
  fSpread.value = Math.max(0.15, Math.min(1.8, oHeld.spread - fY * 0.005))
}
function up(): void {
  setTimeout(() => (oHeld = null))
  bHeld.value = false
}
const pick = (sLayer: string): void => {
  if (!oHeld?.moved) oSession.selected.value = sLayer
}
</script>

<template>
  <div ref="root" class="apart" @pointerdown.stop="down" @pointermove.stop="move" @pointerup.stop="up" @pointercancel.stop="up" @wheel.stop.prevent>
    <div class="world" :class="{ held: bHeld }" :style="{ width: `${oSheet.w}px`, height: `${oSheet.h}px`, transform: bOpen ? `rotateX(${TILT}deg) rotateZ(${fTurn}deg)` : 'rotateX(0deg) rotateZ(0deg)' }">
      <button v-for="(oLayer, iLayer) in doc.layers" :key="oLayer.id" type="button" class="sheet" :class="{ on: oLayer.id === oSession.selected.value, off: isOut(doc, oLayer) }" :aria-label="oLayer.name" :aria-pressed="oLayer.id === oSession.selected.value" :style="{ transform: `translateZ(${rise(iLayer)}px)` }" @click="pick(oLayer.id)">
        <canvas v-if="oLayer.kind !== 'adjust'" ref="sheets" :data-layer="oLayer.id" />
        <span v-else class="change"><Icon :name="oLayer.cover ? 'cover' : 'adjust'" :size="34" /></span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.apart { position: absolute; inset: 0; display: grid; place-items: center; overflow: hidden; background: var(--ground); touch-action: none; cursor: grab; animation: in var(--quick); }
.world { position: relative; flex: none; transform-style: preserve-3d; transition: transform var(--slow) var(--ease); }
.sheet { position: absolute; inset: 0; outline: 1px solid rgb(255 255 255 / 0.34); transition: transform var(--slow) var(--ease), opacity var(--quick); }
.held, .held .sheet { transition: none; }
.sheet.on { outline: 2px solid var(--accent); }
.sheet.off { opacity: 0.3; }
canvas { display: block; width: 100%; height: 100%; }
.change { display: grid; place-items: center; width: 100%; height: 100%; background: rgb(255 255 255 / 0.16); color: #fff; }
@keyframes in { from { opacity: 0; } }
</style>
