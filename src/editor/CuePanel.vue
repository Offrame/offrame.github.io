<script setup lang="ts">
/* Subtitles that are made on their own: what is said in the film is heard in the device and written over it. */
import { computed, markRaw, onBeforeUnmount, ref, watch } from 'vue'
import { stillToCome } from '../ai/shelf'
import { cuesFrom, cuesIn, LIT } from '../film/cues'
import type { Ear } from '../film/listen'
import { filmSeconds } from '../film/strip'
import { voicesOf } from '../film/voices'
import { BASE } from '../text/style'
import { openFonts } from '../text/fonts'
import { say, sayError } from '../ui/notice'
import { useDeck, useDesk, useSession } from './desk'

const oSession = useSession()
const oDesk = useDesk()
const oDeck = useDeck()
const whole = oSession.whole
const aCues = computed(() => cuesIn(whole.value))
const bAgain = ref(false)
const bMaking = computed(() => !aCues.value.length || bAgain.value)

// ---- Making them -------------------------------------------------------------------------------

const EARS: { id: Ear; name: string }[] = [{ id: 'hearFast', name: 'Rápido' }, { id: 'hearFine', name: 'Preciso' }]
const sEar = ref<Ear>('hearFine')
const bVoices = ref(false)
const iToCome = ref(0)
watch([sEar, bVoices], async () => {
  const { modelsFor } = await import('../film/listen')
  iToCome.value = await stillToCome(modelsFor(sEar.value, bVoices.value)).catch(() => 0)
}, { immediate: true })
const oDoing = ref<{ what: string; done: number } | null>(null)
let oStop: AbortController | null = null
async function make(): Promise<void> {
  if (!voicesOf({ ...whole.value, film: { ...whole.value.film!, volume: 100, tunes: [] } }).length) return say('Ninguno de estos vídeos tiene sonido')
  oDeck.stop()
  const oOwn = (oStop = new AbortController())
  const fEnd = filmSeconds(whole.value)
  oDoing.value = { what: iToCome.value ? 'Descargando' : 'Escuchando', done: 0 }
  // While the screen is off, a phone stops working
  const oAwake = await navigator.wakeLock?.request('screen').catch(() => null)
  try {
    const { listen } = await import('../film/listen')
    const oHeard = await oSession.during(listen(whole.value, sEar.value, bVoices.value, (sWhat, fDone = 0) => (oDoing.value = { what: sWhat, done: fDone }), oOwn.signal))
    if (oOwn.signal.aborted) return
    if (!oHeard.said.length) return say('No se ha oído hablar a nadie en este vídeo')
    Object.assign(oDesk.cues, { heard: markRaw(oHeard), people: oHeard.told?.found ?? 1 })
    await put(fEnd)
    bAgain.value = false
  } catch (oError) {
    if (!oOwn.signal.aborted) sayError(oError)
  } finally {
    void oAwake?.release()
    if (oStop === oOwn) {
      oStop = null
      oDoing.value = null
      iToCome.value = 0
    }
  }
}
/** In the place of the ones that there were, and the first one is left in hand. */
async function put(fEnd = filmSeconds(whole.value)): Promise<void> {
  const { heard: oHeard, people: iPeople } = oDesk.cues
  if (!oHeard) return
  const [{ heardBy }] = await Promise.all([import('../film/listen'), openFonts({ words: '', spans: [], style: aCues.value[0]?.text.style ?? BASE })])
  const { value: oWhole } = whole
  const aNew = cuesFrom(heardBy(oHeard, iPeople), oWhole, fEnd)
  if (!aNew.length) return
  const aOld = new Set(aCues.value.map(({ id: sId }) => sId))
  oSession.editWhole({ ...oWhole, layers: [...oWhole.layers.filter(({ id: sId }) => !aOld.has(sId)), ...aNew] }, 'Subtítulos')
  const oFirst = aNew.find(({ span: oSpan }) => oSpan!.to > oSession.time.value) ?? aNew[0]
  if (oSession.time.value < oFirst.span!.from || oSession.time.value >= oFirst.span!.to) oDeck.seek(oFirst.span!.from)
  oSession.selected.value = oFirst.id
}
function cancel(): void {
  oStop?.abort()
  oDoing.value = null
}
onBeforeUnmount(cancel)

// ---- Once they are made ------------------------------------------------------------------------

/** With how many people it knows how to share out what is said. */
const aPeople = computed(() => oDesk.cues.heard?.told?.by.flatMap((aWho, i) => (aWho ? [i + 1] : [])) ?? [])
function share(iPeople: number): void {
  oDesk.cues.people = iPeople
  void put()
}
const bLit = computed(() => !!aCues.value[0]?.cue.lit)
function light(): void {
  const sLit = bLit.value ? undefined : LIT
  const [oFirst] = aCues.value
  const aOwn = new Set(aCues.value.map(({ id: sId }) => sId))
  oSession.editWhole({ ...whole.value, layers: whole.value.layers.map((oLayer) => (oLayer.kind === 'text' && oLayer.cue && aOwn.has(oLayer.id) ? { ...oLayer, cue: { ...oLayer.cue, lit: sLit } } : oLayer)) }, sLit ? 'Resaltar cada palabra' : 'Sin resaltar')
  if (!sLit) return
  // It can only be seen while it is being said
  const oNow = aCues.value.find(({ span: oSpan }) => oSpan!.to > oSession.time.value + 0.3) ?? oFirst
  oDeck.seek(oNow.span!.from)
  void oDeck.play(oNow.span!.to)
}
function drop(): void {
  const aOwn = new Set(aCues.value.map(({ id: sId }) => sId))
  oSession.editWhole({ ...whole.value, layers: whole.value.layers.filter(({ id: sId }) => !aOwn.has(sId)) }, 'Quitar los subtítulos')
  oDeck.seek(oSession.time.value)
  say('Subtítulos quitados. Se recuperan al deshacer')
}
const close = (): void => void (oDesk.cues.open = false)
</script>

<template>
  <section class="cues" aria-label="Subtítulos">
    <div class="head"><h2>Subtítulos</h2><button v-if="!bMaking" type="button" @click="drop">Quitar todos</button><button v-else-if="bAgain && !oDoing" type="button" @click="bAgain = false">Dejar los que hay</button><button type="button" class="done" @click="close">Listo</button></div>
    <template v-if="oDoing">
      <p class="doing" role="status">{{ oDoing.what }}… {{ Math.round(oDoing.done * 100) }} %</p>
      <progress :value="oDoing.done" max="1" :aria-label="oDoing.what" />
      <div class="foot"><button type="button" class="chip" @click="cancel">Cancelar</button></div>
    </template>
    <template v-else-if="bMaking">
      <div class="strip chips">
        <div role="radiogroup" aria-label="Modelo"><button v-for="oOne in EARS" :key="oOne.id" type="button" role="radio" class="chip" :aria-checked="sEar === oOne.id" @click="sEar = oOne.id">{{ oOne.name }}</button></div>
        <span class="gap" />
        <button type="button" class="chip" :aria-pressed="bVoices" @click="bVoices = !bVoices">Un color por voz</button>
      </div>
      <div class="foot"><button type="button" class="go" @click="make">{{ iToCome ? `Descargar ${Math.ceil(iToCome / 1e6)} MB y crearlos` : 'Crear subtítulos' }}</button></div>
    </template>
    <template v-else>
      <div class="strip chips">
        <button type="button" class="chip" :aria-pressed="bLit" @click="light">Resaltar cada palabra</button>
        <button type="button" class="chip" @click="bAgain = true">Crear otra vez</button>
        <template v-if="aPeople.length > 1">
          <span class="gap" />
          <div role="radiogroup" aria-label="Cuántas personas hablan"><button v-for="iOne in aPeople" :key="iOne" type="button" role="radio" class="chip" :aria-checked="oDesk.cues.people === iOne" :aria-label="iOne === 1 ? 'Una voz' : `${iOne} voces`" @click="share(iOne)">{{ iOne === 1 ? '1 voz' : iOne }}</button></div>
        </template>
      </div>
      <p class="hint">El estilo, el tamaño y el sitio se cambian en todos a la vez. Las palabras, en cada uno.</p>
    </template>
  </section>
</template>

<style scoped>
.cues { display: flex; flex-direction: column; height: 172px; }
.head { display: flex; flex: none; align-items: center; gap: 8px; height: 44px; padding: 0 8px 0 var(--edge); }
.head h2 { flex: 1; font-size: 0.9375rem; font-weight: 700; }
.head button { height: 44px; padding: 0 12px; font-size: 0.9375rem; font-weight: 600; color: var(--ink-soft); }
.head .done { color: var(--accent-soft); font-weight: 700; }
.chips > [role='radiogroup'] { display: flex; flex: none; gap: 6px; }
.foot { display: flex; align-items: center; margin: auto 0; padding: 0 var(--edge); }
.go { width: 100%; height: 48px; border-radius: var(--r-control); background: var(--ink); color: #1a1a1a; font-size: 1rem; font-weight: 700; }
.doing { padding: 10px var(--edge) 8px; font-variant-numeric: tabular-nums; color: var(--ink-soft); }
progress { appearance: none; display: block; width: calc(100% - var(--edge) * 2); height: 6px; margin: 0 var(--edge); border: 0; border-radius: 3px; background: var(--well); overflow: hidden; }
progress::-webkit-progress-bar { background: var(--well); }
progress::-webkit-progress-value { background: var(--accent); }
progress::-moz-progress-bar { background: var(--accent); }
@media (min-width: 1000px) {
  .cues { height: auto; gap: 8px; }
  .head, .foot { padding-left: 0; padding-right: 0; }
  .doing { padding: 0; }
  progress { width: 100%; margin: 0; }
}
</style>
