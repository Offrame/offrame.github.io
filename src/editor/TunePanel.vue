<script setup lang="ts">
/* What is heard in a film: its videos, all at once, and the sounds that are brought from elsewhere. */
import { computed } from 'vue'
import { removeTune, setTune, tuneLength } from '../film/strip'
import { clock } from '../ui/clock'
import Icon from '../ui/Icon.vue'
import Ruler from '../ui/Ruler.vue'
import { useDeck, useDesk, useSession } from './desk'
import { bringTune } from './filming'
import { filesOf } from './sharing'

const oSession = useSession()
const oDesk = useDesk()
const oDeck = useDeck()
const whole = oSession.whole
const oFilm = computed(() => whole.value.film!)
const oTune = computed(() => oFilm.value.tunes.find(({ id: sId }) => sId === oDesk.film.tune) ?? oFilm.value.tunes[0])
const setAll = (fVolume: number): void => oSession.editWhole({ ...whole.value, film: { ...oFilm.value, volume: fVolume } }, 'Volumen de los vídeos', 'loud all')
function choose(sId: string): void {
  oDesk.film.tune = sId
  const oOne = oFilm.value.tunes.find((oTuneOne) => oTuneOne.id === sId)!
  if (oDeck.time.value < oOne.at || oDeck.time.value >= oOne.at + tuneLength(oOne)) oDeck.seek(oOne.at)
}
function drop(): void {
  if (!oTune.value) return
  oSession.editWhole(removeTune(whole.value, oTune.value.id), 'Quitar el sonido')
  oDesk.film.tune = ''
}
</script>

<template>
  <section class="tunes" aria-label="Sonido">
    <div class="line"><span>Vídeos</span><Ruler label="Volumen de todos los vídeos" :value="oFilm.volume" :min="0" :max="200" :rest="100" @change="setAll" @done="oSession.settle()" /><b>{{ oFilm.volume }}</b></div>
    <div v-if="oTune" class="line"><span class="name">{{ oTune.name }}</span><Ruler :label="`Volumen de ${oTune.name}`" :value="oTune.volume" :min="0" :max="200" :rest="100" @change="oSession.editWhole(setTune(whole, oTune.id, { volume: $event }), 'Volumen', `loud ${oTune.id} volume`)" @done="oSession.settle()" /><b>{{ oTune.volume }}</b></div>
    <p v-else class="hint">Pon de fondo el sonido de otro vídeo o un audio tuyo.</p>
    <div class="strip chips">
      <label class="chip"><input class="only-read" type="file" accept="video/*,audio/*" aria-label="Añadir el sonido de un vídeo o un audio" @change="filesOf($event).slice(0, 1).forEach((oFile) => void bringTune(oSession, oDesk, oDeck, oFile))" /><Icon name="plus" :size="17" />Añadir sonido</label>
      <button v-for="oOne in oFilm.tunes" :key="oOne.id" type="button" class="chip" :aria-pressed="oTune?.id === oOne.id" @click="choose(oOne.id)">{{ oOne.name.slice(0, 18) }} <small>{{ clock(tuneLength(oOne)) }}</small></button>
      <button v-if="oTune" type="button" class="chip quiet" @click="drop">Quitar</button>
    </div>
  </section>
</template>

<style scoped>
.tunes { display: flex; flex-direction: column; justify-content: center; gap: 4px; height: 172px; }
.line b { min-width: 34px; }
.line > span { width: 74px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
small { font-size: 0.8125rem; font-weight: 500; opacity: 0.75; font-variant-numeric: tabular-nums; }
@media (min-width: 1000px) { .tunes { height: auto; } }
</style>
