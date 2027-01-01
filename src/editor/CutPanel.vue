<script setup lang="ts">
import Ruler from '../ui/Ruler.vue'
import { useDesk } from './desk'
import type { CutWay } from '../cut/cutting'

const emit = defineEmits<{ done: [boolean] }>()
const oCut = useDesk().cut!
const WAYS: { id: CutWay; name: string }[] = [{ id: 'around', name: 'Rodear' }, { id: 'add', name: 'Añadir' }, { id: 'take', name: 'Quitar' }]
const HINTS: Record<CutWay, string> = {
  around: 'Deja un poco de aire alrededor: el borde se busca solo.',
  add: 'Pinta lo que falte. No hace falta llegar al borde.',
  take: 'Pinta lo que sobre y se quita hasta su borde.',
}
</script>

<template>
  <section class="cutting" aria-label="Recortar un sticker">
    <header>
      <button type="button" @click="emit('done', false)">Cancelar</button>
      <h2>Recortar</h2>
      <button type="button" class="yes" :disabled="!oCut.some.value || oCut.busy.value" @click="emit('done', true)">Listo</button>
    </header>
    <div class="strip ways" role="radiogroup" aria-label="Cómo se recorta">
      <button v-for="oOne in WAYS" :key="oOne.id" type="button" role="radio" :aria-checked="oOne.id === oCut.way.value" @click="oCut.way.value = oOne.id">{{ oOne.name }}</button>
    </div>
    <template v-if="oCut.way.value !== 'around'">
      <div class="line"><span>Pincel</span><Ruler label="Tamaño del pincel" :value="oCut.size.value" :min="4" :max="120" :rest="34" @change="oCut.size.value = $event" /></div>
      <button type="button" role="switch" class="exact" :aria-checked="!oCut.exact.value" @click="oCut.exact.value = !oCut.exact.value"><span>Seguir los bordes</span><i aria-hidden="true" /></button>
    </template>
    <p class="hint">{{ oCut.way.value !== 'around' && oCut.exact.value ? 'Se pinta justo por donde pasas. Amplía con dos dedos para afinar.' : HINTS[oCut.way.value] }}</p>
  </section>
</template>

<style scoped>
.cutting { display: flex; flex-direction: column; min-height: 228px; }
header { display: flex; align-items: center; justify-content: space-between; height: 48px; padding: 0 var(--edge); }
header button { min-width: 76px; height: 44px; text-align: left; font-weight: 600; color: var(--ink-soft); }
header .yes { text-align: right; color: var(--accent-soft); font-weight: 700; }
.yes:disabled { opacity: 0.4; }
h2 { font-size: var(--t-body); font-weight: 700; }
.ways { gap: 6px; padding: 4px 14px; }
.ways button { flex: 1; height: 42px; border-radius: var(--r-control); background: var(--well); font-size: 0.9375rem; font-weight: 600; }
.ways [aria-checked='true'] { background: var(--ink); color: #1a1a1a; }
.line { display: flex; align-items: center; gap: 12px; height: 46px; padding: 0 var(--edge); }
.line span { flex: none; color: var(--ink-soft); font-size: 0.9375rem; }
.exact { display: flex; align-items: center; justify-content: space-between; height: 44px; padding: 0 var(--edge); font-size: 0.9375rem; text-align: left; }
.exact i { position: relative; width: 44px; height: 26px; border-radius: 13px; background: #5c5c5c; transition: background var(--quick); }
.exact i::after { content: ''; position: absolute; left: 3px; top: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff; transition: transform var(--quick); }
.exact[aria-checked='true'] i { background: var(--accent-soft); }
.exact[aria-checked='true'] i::after { transform: translateX(18px); }
.hint { padding: 6px var(--edge); font-size: var(--t-small); line-height: 1.35; color: var(--ink-soft); }
@media (min-width: 1000px) { .cutting { min-height: 0; } header, .ways, .line, .exact, .hint { padding-left: 0; padding-right: 0; } }
</style>
