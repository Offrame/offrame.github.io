<script setup lang="ts">
/* What hides part of a layer, and shows it again: a brush and a fade. The same one for any layer. */
import { computed, ref } from 'vue'
import { changeLayer, EMPTY_MASK, type Mask } from '../project/model'
import Ruler from '../ui/Ruler.vue'
import { useDesk, useSession } from './desk'

const { ramp = 'Arrastra sobre la foto: se ve donde empiezas y se oculta hacia donde acabas.' } = defineProps<{ ramp?: string }>()
const oSession = useSession()
const oDesk = useDesk()
const oLayer = computed(() => oSession.layer.value)
const setMask = (oChange: Partial<Mask> | undefined, sLabel: string): void => {
  if (oLayer.value) oSession.edit(changeLayer(oSession.doc.value, oLayer.value.id, { mask: oChange && { ...(oLayer.value.mask ?? EMPTY_MASK), ...oChange } }), sLabel)
}
const sBrush = ref<'size' | 'soft'>('size')
const BRUSHES = [{ id: 'hide', name: 'Ocultar' }, { id: 'show', name: 'Mostrar' }, { id: 'ramp', name: 'Degradado' }] as const
</script>

<template>
  <div class="brush-tools">
    <div class="strip acts">
      <button v-for="oOne in BRUSHES" :key="oOne.id" type="button" :aria-pressed="oDesk.brush.kind === oOne.id" @click="oDesk.brush.kind = oOne.id">{{ oOne.name }}</button>
      <span class="gap" />
      <button type="button" :aria-pressed="oDesk.brush.veil" @click="oDesk.brush.veil = !oDesk.brush.veil">Ver lo oculto</button>
      <button type="button" @click="setMask({ inverse: !(oLayer?.mask?.inverse ?? false) }, 'Invertir la máscara')">Invertir</button>
      <button type="button" :disabled="!oLayer?.mask" @click="setMask(undefined, 'Quitar la máscara')">Quitar</button>
    </div>
    <p v-if="oDesk.brush.kind === 'ramp'" class="hint">{{ ramp }}</p>
    <div v-else class="line">
      <button type="button" :aria-pressed="sBrush === 'size'" @click="sBrush = 'size'">Tamaño</button>
      <button type="button" :aria-pressed="sBrush === 'soft'" @click="sBrush = 'soft'">Suavidad</button>
      <Ruler v-if="sBrush === 'size'" label="Tamaño del pincel" :value="oDesk.brush.size" :min="6" :max="200" :rest="48" @change="oDesk.brush.size = $event" />
      <Ruler v-else label="Suavidad del borde" :value="oDesk.brush.soft" :min="0" :rest="50" unit=" %" @change="oDesk.brush.soft = $event" />
    </div>
  </div>
</template>

<style scoped>
.acts { align-items: center; gap: 6px; height: 50px; padding: 0 12px; }
.acts button { flex: none; height: 40px; padding: 0 12px; border-radius: var(--r-control); background: var(--well); font-size: 0.9375rem; font-weight: 600; }
.acts button:disabled { opacity: 0.35; }
.acts [aria-pressed='true'] { background: var(--ink); color: #1a1a1a; }
.gap { flex: none; width: 1px; height: 24px; margin: 0 4px; background: #555; }
.line { display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 var(--edge); }
.line button { height: 44px; color: var(--ink-soft); font-size: 0.9375rem; font-weight: 500; }
.line [aria-pressed='true'] { color: #fff; font-weight: 700; }
.hint { display: flex; align-items: center; height: 44px; padding: 0 var(--edge); font-size: var(--t-small); line-height: 1.3; color: var(--ink-soft); }
@media (min-width: 1000px) {
  .line, .hint { padding: 0; }
  .acts { flex-wrap: wrap; height: auto; padding: 4px 0; }
}
</style>
