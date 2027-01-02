<script setup lang="ts">
/* The frame on which it is said what has to be followed. Each touch says «this is part of it» or «this is not». */
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'
import { sayError } from '../ui/notice'
import { useDesk } from './desk'

const oDesk = useDesk()
const oFollow = oDesk.follow!
const oRoot = useTemplateRef('root')
const oCanvas = useTemplateRef('canvas')
let oSeen = { x: 0, y: 0, w: 1, h: 1 }

function paint(): void {
  const [oBox, oOne] = [oRoot.value, oCanvas.value]
  if (!oBox || !oOne) return
  const fDots = Math.min(3, devicePixelRatio || 1)
  const [iWide, iHigh] = [oBox.clientWidth, oBox.clientHeight]
  oOne.width = Math.round(iWide * fDots)
  oOne.height = Math.round(iHigh * fDots)
  const { first: oFirst } = oFollow
  const fScale = Math.min(iWide / oFirst.width, iHigh / oFirst.height)
  oSeen = { w: oFirst.width * fScale, h: oFirst.height * fScale, x: (iWide - oFirst.width * fScale) / 2, y: (iHigh - oFirst.height * fScale) / 2 }
  const oPen = oOne.getContext('2d')!
  oPen.scale(fDots, fDots)
  oPen.imageSmoothingQuality = 'high'
  oPen.drawImage(oFirst, oSeen.x, oSeen.y, oSeen.w, oSeen.h)
  const { value: oMask } = oFollow.mask
  if (oMask) {
    const oImage = new ImageData(oMask.side, oMask.side)
    oMask.points.forEach((iHow, i) => oImage.data.set([255, 79, 168, iHow * 0.62], i * 4))
    const oInk = new OffscreenCanvas(oMask.side, oMask.side)
    oInk.getContext('2d')!.putImageData(oImage, 0, 0)
    oPen.drawImage(oInk, oSeen.x, oSeen.y, oSeen.w, oSeen.h)
  }
  for (const { x, y, wanted: bYes } of oFollow.points.value) {
    oPen.beginPath()
    oPen.arc(oSeen.x + x * oSeen.w, oSeen.y + y * oSeen.h, 6, 0, Math.PI * 2)
    oPen.fillStyle = bYes ? '#fff' : '#1a1a1a'
    oPen.strokeStyle = bYes ? '#1a1a1a' : '#fff'
    oPen.lineWidth = 2
    oPen.fill()
    oPen.stroke()
  }
}
function touch(oEvent: PointerEvent): void {
  if (oFollow.doing.value) return
  const oBox = oRoot.value!.getBoundingClientRect()
  const [x, y] = [(oEvent.clientX - oBox.left - oSeen.x) / oSeen.w, (oEvent.clientY - oBox.top - oSeen.y) / oSeen.h]
  if (x >= 0 && y >= 0 && x <= 1 && y <= 1) oFollow.touch(x, y).catch(sayError)
}
watch([oFollow.mask, oFollow.points], paint)
let oWatcher: ResizeObserver | undefined
onMounted(() => {
  oWatcher = new ResizeObserver(paint)
  oWatcher.observe(oRoot.value!)
})
onBeforeUnmount(() => oWatcher?.disconnect())
</script>

<template>
  <div ref="root" class="follow" :class="{ busy: oFollow.busy.value }" role="img" aria-label="Fotograma. Toca lo que quieras seguir" @pointerdown.stop @click.stop="touch">
    <canvas ref="canvas" />
  </div>
</template>

<style scoped>
.follow { position: absolute; inset: 0; z-index: 3; background: var(--ground); cursor: crosshair; touch-action: manipulation; }
canvas { display: block; width: 100%; height: 100%; transition: opacity var(--quick); }
.busy canvas { opacity: 0.7; }
</style>
