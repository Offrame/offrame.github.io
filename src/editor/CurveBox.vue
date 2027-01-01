<script setup lang="ts">
/* The curve, over the photo: what goes in, from left to right; what comes out, from bottom to top. */
import { computed, ref, useTemplateRef } from 'vue'
import type { Points } from '../engine/recipe'
import { lineThrough } from '../engine/tone'
import { changeLayer } from '../project/model'
import { LINES, useDesk, useSession } from './desk'

const oSession = useSession()
const oDesk = useDesk()
const oBox = useTemplateRef('box')
const SIDE = 224
const STRAIGHT: Points = [0, 0, 1, 1]

const oLayer = computed(() => oSession.layer.value)
const oLine = computed(() => LINES.find(({ id: sId }) => sId === oDesk.line)!)
const aPoints = computed<Points>(() => oLayer.value?.recipe.curve?.[oDesk.line] ?? STRAIGHT)
const aSpots = computed(() => Array.from({ length: aPoints.value.length / 2 }, (_, i) => ({ x: aPoints.value[i * 2], y: aPoints.value[i * 2 + 1] })))
const sketch = (aLine: Points | undefined): string => {
  const line = lineThrough(aLine ?? STRAIGHT)
  return Array.from({ length: 57 }, (_, i) => `${i ? 'L' : 'M'}${((i / 56) * SIDE).toFixed(1)} ${((1 - line(i / 56)) * SIDE).toFixed(1)}`).join('')
}
const aOthers = computed(() => LINES.filter(({ id: sId }) => sId !== oDesk.line && oLayer.value?.recipe.curve?.[sId]))

function put(aNew: Points, sJoin = ''): void {
  if (oLayer.value) oSession.edit(changeLayer(oSession.doc.value, oLayer.value.id, { recipe: { ...oLayer.value.recipe, curve: { ...oLayer.value.recipe.curve, [oDesk.line]: aNew } } }), 'Curva', sJoin)
}
const hold = (fValue: number): number => Number(Math.max(0, Math.min(1, fValue)).toFixed(3))
/** Points do not overtake each other. */
function move(i: number, fX: number, fY: number, sJoin: string): void {
  const aNew = [...aPoints.value]
  const fLow = i ? aNew[i * 2 - 2] + 0.03 : 0
  const fHigh = i < aNew.length / 2 - 1 ? aNew[i * 2 + 2] - 0.03 : 1
  aNew[i * 2] = Math.max(fLow, Math.min(fHigh, hold(fX)))
  aNew[i * 2 + 1] = hold(fY)
  put(aNew, sJoin)
}
const drop = (i: number): void => {
  if (i > 0 && i < aSpots.value.length - 1) put(aPoints.value.filter((_, iPlace) => Math.floor(iPlace / 2) !== i))
}

const iHeld = ref(-1)
let oLast = { i: -1, time: 0 }
let sGesture = ''
const at = (oEvent: PointerEvent): { x: number; y: number } => {
  const oEdge = oBox.value!.getBoundingClientRect()
  return { x: (oEvent.clientX - oEdge.left) / oEdge.width, y: 1 - (oEvent.clientY - oEdge.top) / oEdge.height }
}
function down(oEvent: PointerEvent): void {
  oBox.value?.setPointerCapture(oEvent.pointerId)
  const { x: fX, y: fY } = at(oEvent)
  const aFar = aSpots.value.map((oSpot) => Math.hypot(oSpot.x - fX, oSpot.y - fY))
  let i = aFar.indexOf(Math.min(...aFar))
  if (aFar[i] > 0.12) {
    if (aSpots.value.length >= 9) return
    i = aSpots.value.findIndex((oSpot) => oSpot.x > fX)
    if (i < 0) i = aSpots.value.length - 1
    i = Math.max(1, i)
    const aNew = [...aPoints.value]
    aNew.splice(i * 2, 0, hold(Math.max(aNew[i * 2 - 2] + 0.03, Math.min(aNew[i * 2] - 0.03, fX))), hold(fY))
    put(aNew)
  } else if (oLast.i === i && oEvent.timeStamp - oLast.time < 350) {
    drop(i)
    oLast = { i: -1, time: 0 }
    return
  }
  oLast = { i, time: oEvent.timeStamp }
  iHeld.value = i
  sGesture = `curve ${oDesk.line} ${oEvent.timeStamp}`
}
function drag(oEvent: PointerEvent): void {
  if (iHeld.value < 0) return
  const { x: fX, y: fY } = at(oEvent)
  const oSpot = aSpots.value[iHeld.value]
  if (Math.hypot(oSpot.x - fX, oSpot.y - fY) > 0.008) move(iHeld.value, fX, fY, sGesture)
}
function up(): void {
  iHeld.value = -1
  oSession.settle()
}
function key(oEvent: KeyboardEvent, i: number): void {
  const oStep = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, 0.01], ArrowDown: [0, -0.01] }[oEvent.key]
  if (oStep) move(i, aSpots.value[i].x + oStep[0], aSpots.value[i].y + oStep[1], `curve key ${i}`)
  else if (oEvent.key === 'Delete' || oEvent.key === 'Backspace') drop(i)
  else return
  oEvent.preventDefault()
  oEvent.stopPropagation()
}
</script>

<template>
  <svg ref="box" class="curve" :viewBox="`0 0 ${SIDE} ${SIDE}`" role="group" aria-label="Curva" @pointerdown.stop="down" @pointermove.stop="drag" @pointerup.stop="up" @pointercancel.stop="up" @dblclick.stop>
    <path :d="[1, 2, 3].map((i) => `M${(SIDE / 4) * i} 0V${SIDE}M0 ${(SIDE / 4) * i}H${SIDE}`).join('')" class="grid" />
    <path :d="`M0 ${SIDE}L${SIDE} 0`" class="grid" />
    <path v-for="oOne in aOthers" :key="oOne.id" :d="sketch(oLayer?.recipe.curve?.[oOne.id])" :stroke="oOne.colour" class="other" />
    <path :d="sketch(aPoints)" :stroke="oLine.colour" class="line" />
    <circle v-for="(oSpot, i) in aSpots" :key="i" tabindex="0" role="slider" :aria-label="`Punto ${i + 1}`" :aria-valuetext="`Entra ${Math.round(oSpot.x * 100)}, sale ${Math.round(oSpot.y * 100)}`" :aria-valuenow="Math.round(oSpot.y * 100)" :cx="oSpot.x * SIDE" :cy="(1 - oSpot.y) * SIDE" :r="i === iHeld ? 9 : 6.5" @keydown="key($event, i)" />
  </svg>
</template>

<style scoped>
.curve { position: absolute; left: 14px; bottom: 14px; width: 224px; height: 224px; overflow: visible; background: rgb(20 20 20 / 0.66); touch-action: none; cursor: crosshair; }
path { fill: none; }
.grid { stroke: rgb(255 255 255 / 0.2); stroke-width: 1; }
.line { stroke-width: 2.5; }
.other { stroke-width: 1.5; opacity: 0.55; }
circle { fill: #fff; stroke: #1e1e1e; stroke-width: 2; }
circle:focus-visible { outline: none; stroke: var(--accent); stroke-width: 3.5; }
@media (min-width: 1000px) { .curve { left: 20px; bottom: 20px; width: 260px; height: 260px; } }
</style>
