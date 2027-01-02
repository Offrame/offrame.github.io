<script setup lang="ts">
/* How what has been pointed at is going to be followed, and how long there is left. */
import { ref } from 'vue'
import Icon from '../ui/Icon.vue'
import { sayError } from '../ui/notice'
import { useDesk } from './desk'

const emit = defineEmits<{ done: []; follow: [iSide: number] }>()
const oDesk = useDesk()
const oFollow = oDesk.follow!
const { points: aPoints, mask: oMask, wanted: bWanted, busy: bBusy, doing: oDoing } = oFollow
const PACES = [{ side: 512, name: 'Rápido' }, { side: 768, name: 'Fino' }]
const iSide = ref(512)
const sayLeft = (fSeconds: number): string => (fSeconds < 50 ? `quedan ${Math.max(5, Math.ceil(fSeconds / 5) * 5)} s` : `quedan ${Math.ceil(fSeconds / 60)} min`)
const undo = (): Promise<void> => oFollow.untouch().catch(sayError)
</script>

<template>
  <section class="follow" aria-label="Seguir">
    <template v-if="oDoing">
      <div class="head"><h2>Seguir</h2></div>
      <p class="doing" role="status">{{ oDoing.what }}… {{ Math.round(oDoing.done * 100) }} %{{ oDoing.left ? `, ${sayLeft(oDoing.left)}` : '' }}</p>
      <progress :value="oDoing.done" max="1" :aria-label="oDoing.what" />
      <div class="foot"><button type="button" class="chip" @click="emit('done')">Cancelar</button></div>
    </template>
    <template v-else>
      <div class="head"><h2>{{ bBusy ? 'Mirando…' : oMask ? 'Si falta algo, tócalo también' : 'Toca lo que quieras seguir' }}</h2><button type="button" @click="emit('done')">Cancelar</button></div>
      <div class="strip chips">
        <div role="radiogroup" aria-label="Qué hace el siguiente toque">
          <button type="button" role="radio" class="chip" :aria-checked="bWanted" @click="bWanted = true">Añadir</button>
          <button type="button" role="radio" class="chip" :aria-checked="!bWanted" :disabled="!aPoints.length" @click="bWanted = false">Quitar</button>
        </div>
        <button type="button" class="chip icon" aria-label="Deshacer el último toque" :disabled="!aPoints.length || bBusy" @click="undo"><Icon name="undo" :size="19" /></button>
        <span class="gap" />
        <div role="radiogroup" aria-label="Cómo se sigue"><button v-for="oOne in PACES" :key="oOne.side" type="button" role="radio" class="chip" :aria-checked="iSide === oOne.side" @click="iSide = oOne.side">{{ oOne.name }}</button></div>
      </div>
      <div class="foot"><button type="button" class="go" :disabled="!oMask?.there || bBusy" @click="emit('follow', iSide)">Seguir</button></div>
    </template>
  </section>
</template>

<style scoped>
.follow { display: flex; flex-direction: column; height: 172px; }
.head { display: flex; flex: none; align-items: center; gap: 8px; height: 44px; padding: 0 8px 0 var(--edge); }
.head h2 { flex: 1; font-size: 0.9375rem; font-weight: 700; }
.head button { height: 44px; padding: 0 12px; font-size: 0.9375rem; font-weight: 600; color: var(--ink-soft); }
.chips > [role='radiogroup'] { display: flex; flex: none; gap: 6px; }
.foot { display: flex; align-items: center; margin: auto 0; padding: 0 var(--edge); }
.go { width: 100%; height: 48px; border-radius: var(--r-control); background: var(--ink); color: #1a1a1a; font-size: 1rem; font-weight: 700; }
.go:disabled { opacity: 0.38; }
.doing { padding: 4px var(--edge) 10px; font-variant-numeric: tabular-nums; color: var(--ink-soft); }
progress { appearance: none; display: block; width: calc(100% - var(--edge) * 2); height: 6px; margin: 0 var(--edge); border: 0; border-radius: 3px; background: var(--well); overflow: hidden; }
progress::-webkit-progress-bar { background: var(--well); }
progress::-webkit-progress-value { background: var(--accent); }
progress::-moz-progress-bar { background: var(--accent); }
@media (min-width: 1000px) {
  .follow { height: auto; gap: 8px; }
  .head, .foot { padding-left: 0; padding-right: 0; }
  .doing { padding: 0; }
  progress { width: 100%; margin: 0; }
}
</style>
