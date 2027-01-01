<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import FilePicker from '../components/FilePicker.vue'
import { toLines } from '../ai/hearing'
import { EARS, hearAll, putTogether, type EarId, type Heard, type Talk } from '../lab/talking'
import { now, sayTime, type Trial } from '../lab/trials'
import Film from './Film.vue'
import Rate from './Rate.vue'

const { ready } = defineProps<{ ready: boolean }>()
const oQuiet = shallowRef<File | null>(null)
const oNoisy = shallowRef<File | null>(null)
const aHeard = ref<Heard[]>([])
const oMovie = shallowRef<{ movie: Blob; trial: Trial; spent: number; seconds: number } | null>(null)
const aTalks = computed(() => [oQuiet.value && { file: oQuiet.value, where: 'en silencio' }, oNoisy.value && { file: oNoisy.value, where: 'con ruido' }].filter((o): o is Talk => !!o))

const clock = (fSeconds: number): string => `${Math.floor(fSeconds / 60)}:${String(Math.floor(fSeconds % 60)).padStart(2, '0')}`
const has = (sName: string): boolean => aHeard.value.some(({ ear: sEar }) => sEar === sName)
/** One and then the other: if the precise one is too much for the device, what the fast one says has already been seen. */
async function hear(sEar: EarId, sName: string): Promise<void> {
  aHeard.value = aHeard.value.filter((oHeard) => oHeard.ear !== sName)
  await hearAll(aTalks.value, sEar, (oHeard) => aHeard.value.push(oHeard))
}
function pick(bNoisy: boolean, oPicked: File): void {
  ;(bNoisy ? oNoisy : oQuiet).value = oPicked
  aHeard.value = []
  oMovie.value = null
}
async function join(): Promise<void> {
  oMovie.value = null
  oMovie.value = await putTogether(aTalks.value, aHeard.value as Heard[])
}
</script>

<template>
  <FilePicker name="Hablando en silencio" hint="Unos 20 segundos" accept="video/*" :file="oQuiet" @pick="pick(false, $event)" />
  <FilePicker name="Hablando con ruido" hint="Unos 20 segundos" accept="video/*" :file="oNoisy" @pick="pick(true, $event)" />
  <button v-for="{ id: sId, name: sName } in EARS" :key="sId" type="button" class="go" :class="{ again: has(sName) }" :disabled="!ready || !!now || !aTalks.length" @click="hear(sId, sName)">Subtítulos con el modelo {{ sName }}</button>

  <article v-for="oHeard in aHeard" :key="oHeard.where + oHeard.ear">
    <h3>{{ oHeard.where === 'en silencio' ? 'En silencio' : 'Con ruido' }}, modelo {{ oHeard.ear }}</h3>
    <p>Ha tardado {{ sayTime(oHeard.spent) }} para {{ sayTime(oHeard.seconds) }} de vídeo.</p>
    <dl v-if="oHeard.said.length"><template v-for="(oLine, i) in toLines(oHeard.said)" :key="i"><dt>{{ clock(oLine.from) }}</dt><dd>{{ oLine.text }}</dd></template></dl>
    <p v-else>No ha entendido nada.</p>
    <Rate :trial="oHeard.trial as Trial" what="texto" ask="¿Es lo que dices?" />
  </article>

  <template v-if="aHeard.length">
    <button type="button" class="go" :class="{ again: oMovie }" :disabled="!!now" @click="join">Montar el vídeo con subtítulos</button>
    <p class="aside">Une los dos vídeos, dos veces cada uno, y mide cuánto tarda.</p>
  </template>
  <article v-if="oMovie">
    <h3>Ha tardado {{ sayTime(oMovie.spent) }} para {{ sayTime(oMovie.seconds) }} de vídeo</h3>
    <Film :movie="oMovie.movie" name="montaje" />
    <Rate :trial="oMovie.trial" what="subtítulos a tiempo" ask="¿Salen los subtítulos cuando toca?" />
    <Rate :trial="oMovie.trial" what="imagen y sonido" ask="¿Se ve y se oye bien?" />
  </article>
</template>
