<script setup lang="ts">
/* A colour that turns into another: each of its colours, the way it goes and some that are ready. */
import { ref } from 'vue'
import Ruler from '../ui/Ruler.vue'
import Colours from './Colours.vue'
import { cssOf, FADES } from './fades'

const { colours, angle } = defineProps<{ colours: string[]; angle: number }>()
/** What changes and, when it is one long gesture, what it is called. */
const emit = defineEmits<{ change: [{ colours?: string[]; angle?: number }, string]; done: [] }>()
/** What is in hand of it: one of its colours or the way it goes. */
const sStop = ref<number | 'angle'>('angle')
</script>

<template>
  <div>
    <div class="strip stops">
      <button v-for="(sColour, i) in colours" :key="i" type="button" :aria-label="`Color ${i + 1} del degradado`" :aria-pressed="sStop === i" @click="sStop = i"><span :style="{ background: sColour }" /></button>
      <button type="button" class="word" :aria-pressed="sStop === 'angle'" @click="sStop = 'angle'">{{ angle }}°</button>
      <span class="gap" />
      <button v-for="aColours in FADES" :key="aColours.join()" type="button" :aria-label="`Degradado de ${aColours.join(' a ')}`" @click="emit('change', { colours: aColours }, '')"><span :style="{ background: cssOf(aColours) }" /></button>
    </div>
    <Colours v-if="sStop !== 'angle' && colours[sStop]" :value="colours[sStop]" @pick="emit('change', { colours: colours.map((sColour, i) => (i === sStop ? $event : sColour)) }, `stop ${sStop}`)" @done="emit('done')" />
    <div v-else class="line"><span>Dirección</span><Ruler label="Dirección del degradado" :value="angle" :min="-180" :max="180" :rest="90" unit="°" @change="emit('change', { angle: $event }, 'angle')" @done="emit('done')" /></div>
  </div>
</template>

<style scoped>
.stops { flex: none; align-items: center; gap: 2px; height: 48px; padding: 0 14px; }
.stops button { flex: none; display: grid; place-items: center; width: 42px; height: 44px; }
.stops button span { width: 30px; height: 30px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.28); }
.stops [aria-pressed='true'] span { outline: 2px solid #fff; outline-offset: 3px; }
.stops .word { width: 56px; color: var(--ink-soft); font-weight: 600; font-variant-numeric: tabular-nums; }
.stops .word[aria-pressed='true'] { color: #fff; }
.gap { flex: none; width: 1px; height: 24px; margin: 0 6px; background: #555; }
.line { display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 var(--edge); }
.line > span { flex: none; color: var(--ink-soft); font-size: 0.9375rem; }
@media (min-width: 1000px) { .line { padding: 0; } .stops { flex-wrap: wrap; height: auto; padding: 4px 0; } }
</style>
