<script setup lang="ts">
/* Drawing by hand, putting shapes, covering what should not be seen and rubbing out. */
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import type { Cover } from '../engine/renderer'
import { BRUSHES, redraw, SHAPES, shapeOf, unitOf, type LineInk, type ShapeInk } from '../ink/ink'
import { paintMark } from '../ink/paint'
import { penOf } from '../engine/colour'
import { changeLayer, removeLayer, type DrawLayer } from '../project/model'
import Icon from '../ui/Icon.vue'
import Ruler from '../ui/Ruler.vue'
import { say } from '../ui/notice'
import Colours from './Colours.vue'
import { coverIn, drawingIn, useDesk, usePreview, useSession, type InkView } from './desk'

const oSession = useSession()
const oDesk = useDesk()
const oPreview = usePreview()
const oInk = oDesk.ink
const VIEWS: { id: InkView; name: string }[] = [{ id: 'brush', name: 'Pincel' }, { id: 'shape', name: 'Formas' }, { id: 'cover', name: 'Censura' }, { id: 'rub', name: 'Goma' }]

// ---- Brushes -----------------------------------------------------------------------------------

/** A wave, which shows how each brush begins, turns and ends. */
const aWave = Array.from({ length: 17 }, (_, i) => [0.16 + (i / 16) * 0.68, 0.42 + Math.sin((i / 16) * Math.PI * 2) * 0.2]).flat()
const aSamples = useTemplateRef<HTMLCanvasElement[]>('samples')
function paintSamples(): void {
  const iDots = Math.min(3, devicePixelRatio || 1)
  for (const oCanvas of aSamples.value ?? []) {
    oCanvas.width = 62 * iDots
    oCanvas.height = 52 * iDots
    const sBrush = oCanvas.dataset.id as LineInk['brush']
    const oMark: LineInk = { kind: 'line', brush: sBrush, points: aWave, press: aWave.filter((_, i) => i % 2).map((_, i) => 0.5 + Math.sin(i / 3) * 0.4), size: { neon: 0.07, soft: 0.28, spray: 0.3, marker: 0.24, chalk: 0.2, dash: 0.09, brush: 0.14, pen: 0.08 }[sBrush], colour: '#ffffff', opacity: 100 }
    paintMark(penOf(oCanvas, false), { ...oMark, colour: sBrush === 'neon' ? '#ff4fa8' : '#ffffff' }, (oOn) => oOn.setTransform(62 * iDots, 0, 0, 62 * iDots, 0, 0), false)
  }
}
onMounted(paintSamples)
watch(() => oInk.view, () => queueMicrotask(paintSamples))

// ---- The shape in hand -------------------------------------------------------------------------

const oLayer = computed(() => oSession.layer.value)
const oShape = computed(() => (oInk.view === 'shape' ? shapeOf(oLayer.value) : undefined))
function reshape(oChange: Partial<ShapeInk>, sLabel: string, sJoin = ''): void {
  if (!oShape.value || oLayer.value?.kind !== 'draw') return
  oSession.edit(changeLayer(oSession.doc.value, oLayer.value.id, redraw(oLayer.value, [{ ...oShape.value, ...oChange }], oSession.doc.value)), sLabel, sJoin && `shape ${oLayer.value.id} ${sJoin}`)
}
/** What is chosen is for what comes next and, if there is a shape in hand, for it too. */
watch(oShape, (oNow, oWas) => {
  if (oNow && oNow !== oWas) Object.assign(oInk, { colour: oNow.colour, opacity: oNow.opacity, filled: oNow.filled, shape: oNow.shape })
})
function setColour(sColour: string): void {
  oInk.colour = sColour
  reshape({ colour: sColour }, 'Color', 'colour')
}
function setOpacity(fValue: number): void {
  oInk.opacity = fValue
  reshape({ opacity: fValue }, 'Opacidad', 'opacity')
}
function setShape(sShape: ShapeInk['shape']): void {
  oInk.shape = sShape
  // It is for the next one: the one that has just been drawn stays as it is
  if (oShape.value) oSession.selected.value = oSession.doc.value.layers[0].id
}
function setFilled(): void {
  oInk.filled = !oInk.filled
  reshape({ filled: oInk.filled }, oInk.filled ? 'Rellenar' : 'Vaciar')
}
const sDial = ref<'size' | 'opacity'>('size')
const fPoint = (): number => 1 / (oSession.doc.value.w * (oPreview.value?.camera.zoom ?? 1))
function setSize(fValue: number): void {
  const fRatio = fValue / oInk.sizes[oInk.view]
  oInk.sizes[oInk.view] = fValue
  if (oShape.value && oLayer.value?.kind === 'draw') reshape({ size: (fValue * fPoint()) / unitOf(oLayer.value) || oShape.value.size * fRatio }, 'Grosor', 'size')
}
const iSize = computed(() => (oShape.value && oLayer.value?.kind === 'draw' ? Math.max(1, Math.round((oShape.value.size * unitOf(oLayer.value)) / fPoint())) : oInk.sizes[oInk.view]))

// ---- Covering ----------------------------------------------------------------------------------

const KINDS: { id: Cover['kind']; name: string }[] = [{ id: 'mosaic', name: 'Mosaico' }, { id: 'blur', name: 'Desenfoque' }, { id: 'solid', name: 'Bloque' }]
const WAYS = [{ id: 'brush', name: 'Pincel', icon: 'draw' }, { id: 'box', name: 'Cuadro', icon: 'box' }, { id: 'oval', name: 'Círculo', icon: 'oval' }] as const
const oCover = computed(() => coverIn(oDesk, oSession.doc.value))
function setCover(oChange: Partial<Cover>, sLabel: string): void {
  if (oChange.size !== undefined) oInk.covers[oInk.cover] = oChange.size
  if (oChange.colour) oInk.coverColour = oChange.colour
  if (oCover.value?.cover) oSession.edit(changeLayer(oSession.doc.value, oCover.value.id, { cover: { ...oCover.value.cover, ...oChange } }), sLabel, `cover ${oCover.value.id} ${Object.keys(oChange)}`)
}
const iCover = computed(() => oCover.value?.cover?.size ?? oInk.covers[oInk.cover])

// ---- Rubbing out -------------------------------------------------------------------------------

const oDrawing = computed<DrawLayer | undefined>(() => drawingIn(oDesk, oSession.doc.value, oLayer.value, true))
function clear(): void {
  if (!oDrawing.value) return
  const { name: sName, id: sId } = oDrawing.value
  oSession.edit(removeLayer(oSession.doc.value, sId), 'Borrar el dibujo')
  oSession.selected.value = oSession.doc.value.layers.at(-1)?.id ?? ''
  say(`${sName}: borrado. Se recupera al deshacer`)
}
function startAnother(): void {
  oInk.fresh = true
  say('Lo próximo que dibujes irá en una capa nueva')
}
</script>

<template>
  <section class="draw" aria-label="Dibujar">
    <div class="strip views" role="tablist">
      <button v-for="oOne in VIEWS" :key="oOne.id" type="button" role="tab" :aria-selected="oOne.id === oInk.view" @click="oInk.view = oOne.id">{{ oOne.name }}</button>
      <button v-if="oInk.view === 'brush' && drawingIn(oDesk, oSession.doc.value, oLayer)" type="button" class="another" @click="startAnother">Capa nueva</button>
    </div>

    <template v-if="oInk.view === 'brush' || oInk.view === 'shape'">
      <div v-if="oInk.view === 'brush'" class="strip kinds" role="radiogroup" aria-label="Pincel">
        <button v-for="oOne in BRUSHES" :key="oOne.id" type="button" role="radio" :aria-checked="oOne.id === oInk.brush" :aria-label="oOne.name" @click="oInk.brush = oOne.id"><canvas ref="samples" :data-id="oOne.id" /></button>
      </div>
      <div v-else class="strip kinds" role="radiogroup" aria-label="Forma">
        <button v-for="oOne in SHAPES" :key="oOne.id" type="button" role="radio" :aria-checked="oOne.id === oInk.shape" :aria-label="oOne.name" @click="setShape(oOne.id)"><Icon :name="oOne.id" :size="26" /></button>
        <button type="button" role="switch" class="word" :aria-checked="oInk.filled" :disabled="oInk.shape === 'arrow' || oInk.shape === 'line'" @click="setFilled">Relleno</button>
      </div>
      <Colours :value="oInk.colour" @pick="setColour" @done="oSession.settle()" />
      <div class="line two">
        <button type="button" :aria-pressed="sDial === 'size'" @click="sDial = 'size'">{{ oInk.view === 'brush' ? 'Tamaño' : 'Grosor' }}</button>
        <button type="button" :aria-pressed="sDial === 'opacity'" @click="sDial = 'opacity'">Opacidad</button>
        <Ruler v-if="sDial === 'size'" :label="oInk.view === 'brush' ? 'Tamaño del pincel' : 'Grosor de la línea'" :value="iSize" :min="1" :max="oInk.view === 'brush' ? 100 : 40" :rest="oInk.view === 'brush' ? 10 : 7" @change="setSize" @done="oSession.settle()" />
        <Ruler v-else label="Opacidad del trazo" :value="oInk.opacity" :min="5" :rest="100" unit=" %" @change="setOpacity" @done="oSession.settle()" />
        <b>{{ sDial === 'size' ? iSize : oInk.opacity }}</b>
      </div>
    </template>

    <template v-else-if="oInk.view === 'cover'">
      <div class="strip chips">
        <span role="radiogroup" aria-label="Con qué se tapa"><button v-for="oOne in KINDS" :key="oOne.id" type="button" role="radio" class="chip" :aria-checked="oOne.id === oInk.cover" @click="oInk.cover = oOne.id">{{ oOne.name }}</button></span>
        <span class="gap" />
        <span role="radiogroup" aria-label="Cómo se tapa"><button v-for="oOne in WAYS" :key="oOne.id" type="button" role="radio" class="chip icon" :aria-checked="oOne.id === oInk.way" :aria-label="oOne.name" @click="oInk.way = oOne.id"><Icon :name="oOne.icon" :size="21" /></button></span>
      </div>
      <Colours v-if="oInk.cover === 'solid'" :value="oCover?.cover?.colour ?? oInk.coverColour" @pick="setCover({ colour: $event }, 'Color del bloque')" @done="oSession.settle()" />
      <div v-else class="line"><span>{{ oInk.cover === 'mosaic' ? 'Cuadros' : 'Fuerza' }}</span><Ruler :key="oInk.cover" :label="oInk.cover === 'mosaic' ? 'Tamaño de los cuadros' : 'Fuerza del desenfoque'" :value="iCover" :min="0" :rest="oInk.cover === 'mosaic' ? 35 : 45" @change="setCover({ size: $event }, 'Censura')" @done="oSession.settle()" /></div>
      <div v-if="oInk.way === 'brush'" class="line"><span>Pincel</span><Ruler label="Tamaño del pincel" :value="oInk.sizes.cover" :min="8" :max="160" :rest="46" @change="oInk.sizes.cover = $event" /></div>
      <p class="hint">{{ oInk.cover === 'solid' ? 'Lo más seguro para matrículas, números y nombres: no queda nada que adivinar.' : 'Para matrículas, números o nombres usa Bloque: lo pixelado o borroso se puede llegar a adivinar.' }}</p>
    </template>

    <template v-else>
      <div class="line"><span>Tamaño</span><Ruler label="Tamaño de la goma" :value="oInk.sizes.rub" :min="4" :max="160" :rest="40" @change="oInk.sizes.rub = $event" /></div>
      <p class="hint">{{ oDrawing ? `Borra de «${oDrawing.name}». La foto no se toca.` : 'Todavía no hay nada dibujado. La goma solo borra lo que dibujas, no la foto.' }}</p>
      <div v-if="oDrawing" class="strip chips"><button type="button" class="chip" @click="clear">Borrar todo el dibujo</button></div>
    </template>
  </section>
</template>

<style scoped>
.draw { display: flex; flex-direction: column; min-height: 228px; }
.views { flex: none; gap: 22px; padding: 0 var(--edge); }
.views button { flex: none; height: 44px; color: #b0b0b0; font-weight: 500; }
.views [aria-selected='true'] { color: #fff; font-weight: 700; }
.views .another { margin-left: auto; color: var(--accent-soft); font-weight: 600; }
.kinds { flex: none; gap: 6px; height: 60px; padding: 2px 14px 6px; }
.kinds button { flex: none; display: grid; place-items: center; width: 62px; height: 52px; border-radius: var(--r-control); background: #333; color: #e4e4e4; }
.kinds [aria-checked='true'] { box-shadow: inset 0 0 0 2px #fff; color: #fff; }
.kinds .word { width: auto; padding: 0 14px; font-size: 0.9375rem; font-weight: 600; }
.kinds .word[aria-checked='true'] { background: var(--ink); box-shadow: none; color: #1a1a1a; }
.kinds button:disabled { opacity: 0.35; }
canvas { width: 62px; height: 52px; }
.line { display: flex; align-items: center; gap: 10px; height: 46px; padding: 0 var(--edge); }
.line > span { flex: none; color: var(--ink-soft); font-size: 0.9375rem; }
.two button { height: 46px; color: var(--ink-soft); font-size: 0.9375rem; font-weight: 500; }
.two [aria-pressed='true'] { color: #fff; font-weight: 700; }
.line b { flex: none; min-width: 28px; text-align: right; font-variant-numeric: tabular-nums; }
.chips { flex: none; align-items: center; gap: 6px; height: 50px; padding: 0 14px; }
.chips > span:not(.gap) { display: flex; flex: none; gap: 6px; }
.chip { flex: none; display: flex; align-items: center; height: 40px; padding: 0 11px; border-radius: var(--r-control); background: var(--well); font-size: 0.9375rem; font-weight: 600; }
.chip[aria-checked='true'] { background: var(--ink); color: #1a1a1a; }
.chip.icon { padding: 0 9px; }
.gap { flex: none; width: 1px; height: 24px; margin: 0 4px; background: #555; }
.hint { padding: 4px var(--edge); font-size: var(--t-small); line-height: 1.35; color: var(--ink-soft); }
@media (min-width: 1000px) {
  .draw { min-height: 0; }
  .views, .line, .hint, .chips, .kinds { padding-left: 0; padding-right: 0; }
  .kinds, .chips { flex-wrap: wrap; height: auto; padding: 4px 0; }
}
</style>
