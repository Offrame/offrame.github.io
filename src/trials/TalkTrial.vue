<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import FilePicker from '../components/FilePicker.vue'
import { EARS, hearAll, INKS, linesOf, putTogether, type EarId, type Heard, type Talk } from '../lab/talking'
import { note, now, sayTime, type Trial } from '../lab/trials'
import Film from './Film.vue'
import Rate from './Rate.vue'

const { ready } = defineProps<{ ready: boolean }>()
const PLACES = [
  { where: 'en silencio', name: 'Hablando en silencio', hint: 'Unos 20 segundos' },
  { where: 'con ruido', name: 'Hablando con ruido', hint: 'Unos 20 segundos' },
  { where: 'varias personas', name: 'Varias personas hablando', hint: 'Para ver si distingue las voces' },
] as const
type Where = (typeof PLACES)[number]['where']
const mFiles = shallowRef<Partial<Record<Where, File>>>({})
const aHeard = ref<Heard[]>([])
const oMovie = shallowRef<{ movie: Blob; trial: Trial; spent: number; seconds: number } | null>(null)
const aTalks = computed(() => PLACES.flatMap(({ where: sWhere }): Talk[] => (mFiles.value[sWhere] ? [{ file: mFiles.value[sWhere], where: sWhere }] : [])))

const clock = (fSeconds: number): string => `${Math.floor(fSeconds / 60)}:${String(Math.floor(fSeconds % 60)).padStart(2, '0')}`
const has = (sName: string): boolean => aHeard.value.some(({ ear: sEar }) => sEar === sName)
/** One and then the other: if the precise one is too much for the device, what the fast one says has already been seen. */
async function hear(sEar: EarId, sName: string): Promise<void> {
  aHeard.value = aHeard.value.filter((oHeard) => oHeard.ear !== sName)
  await hearAll(aTalks.value, sEar, (oHeard) => aHeard.value.push(oHeard))
}
function pick(sWhere: Where, oPicked: File): void {
  mFiles.value = { ...mFiles.value, [sWhere]: oPicked }
  aHeard.value = []
  oMovie.value = null
}
const titleOf = (sWhere: string): string => `${sWhere[0].toUpperCase()}${sWhere.slice(1)}`
/** The voice is said only when it changes. */
const turnsOf = (oHeard: Heard) => linesOf(oHeard).map((oLine, i, aAll) => ({ ...oLine, begins: oLine.who !== undefined && oLine.who !== aAll[i - 1]?.who }))
/** With how many people it knows how to share out what is said. */
const choices = ({ told: oTold }: Heard): number[] => oTold?.by.flatMap((aWho, i) => (aWho ? [i + 1] : [])) ?? []
function putRight(oHeard: Heard, iPeople: number): void {
  oHeard.people = iPeople
  note(oHeard.voices as Trial, { eranEnRealidad: iPeople })
}
async function join(): Promise<void> {
  oMovie.value = null
  oMovie.value = await putTogether(aTalks.value, aHeard.value as Heard[])
}
</script>

<template>
  <FilePicker v-for="{ where: sWhere, name: sName, hint: sHint } in PLACES" :key="sWhere" :name="sName" :hint="sHint" accept="video/*" :file="mFiles[sWhere] ?? null" @pick="pick(sWhere, $event)" />
  <button v-for="{ id: sId, name: sName } in EARS" :key="sId" type="button" class="go" :class="{ again: has(sName) }" :disabled="!ready || !!now || !aTalks.length" @click="hear(sId, sName)">Subtítulos con el modelo {{ sName }}</button>

  <article v-for="oHeard in aHeard" :key="oHeard.where + oHeard.ear">
    <h3>{{ titleOf(oHeard.where) }}, modelo {{ oHeard.ear }}</h3>
    <p>Ha tardado {{ sayTime(oHeard.spent) }} para {{ sayTime(oHeard.seconds) }} de vídeo.</p>
    <dl v-if="oHeard.said.length"><template v-for="(oLine, i) in turnsOf(oHeard as Heard)" :key="i"><dt>{{ clock(oLine.from) }}</dt><dd :class="{ told: oLine.begins }" :style="{ '--ink-of-voice': INKS[oLine.who ?? 0] }"><b v-if="oLine.begins">Voz {{ oLine.who! + 1 }}</b>{{ oLine.text }}</dd></template></dl>
    <p v-else>No ha entendido nada.</p>
    <Rate :trial="oHeard.trial as Trial" what="texto" ask="¿Es lo que dices?" />
    <template v-if="oHeard.voices && (oHeard.told!.found > 1 || oHeard.where === 'varias personas')">
      <div v-if="choices(oHeard as Heard).length > 1" class="people" role="radiogroup" aria-label="Cuántas personas hablan">
        <span>Personas que hablan</span>
        <button v-for="iPeople in choices(oHeard as Heard)" :key="iPeople" type="button" role="radio" :aria-checked="oHeard.people === iPeople" @click="putRight(oHeard as Heard, iPeople)">{{ iPeople }}</button>
      </div>
      <Rate :trial="oHeard.voices as Trial" what="quién habla" ask="¿Distingue bien quién dice cada cosa?" />
    </template>
  </article>

  <template v-if="aHeard.length">
    <button type="button" class="go" :class="{ again: oMovie }" :disabled="!!now" @click="join">Montar el vídeo con subtítulos</button>
    <p class="aside">Une los vídeos, dos veces cada uno, y mide cuánto tarda.</p>
  </template>
  <article v-if="oMovie">
    <h3>Ha tardado {{ sayTime(oMovie.spent) }} para {{ sayTime(oMovie.seconds) }} de vídeo</h3>
    <Film :movie="oMovie.movie" name="montaje" />
    <Rate :trial="oMovie.trial" what="subtítulos a tiempo" ask="¿Salen los subtítulos cuando toca?" />
    <Rate :trial="oMovie.trial" what="imagen y sonido" ask="¿Se ve y se oye bien?" />
  </article>
</template>

<style scoped>
.told b { margin-right: 8px; padding: 1px 7px; border-radius: 999px; background: #1a1a1a; color: var(--ink-of-voice); font-size: var(--t-small); font-weight: 650; }
.people { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: var(--t-small); }
.people span { flex: 1 1 100%; color: var(--ink-soft); }
.people button { min-width: 44px; min-height: 44px; border-radius: var(--r-control); background: var(--ground); font-weight: 650; }
.people [aria-checked='true'] { background: var(--ink); color: var(--paper); }
</style>
