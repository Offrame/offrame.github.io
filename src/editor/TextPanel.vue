<script setup lang="ts">
/* Everything that can be done to a text. What is asked for goes to all of it or, in what a word can have of its own,
   only to the words that are chosen. */
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { addLayer, changeLayer, newId, type Place, type TextLayer } from '../project/model'
import { takePhoto } from '../project/photos'
import { keepStyle } from '../project/own-styles'
import { areReady, fontOf, openFonts } from '../text/fonts'
import { emOf, newText, remake, resized } from '../text/layer'
import { lettersAt, wear, wordsOf, type Stretch } from '../text/spans'
import { BACKING, BASE, colourOf, DEPTH, GLOW, SHADOW, type Align, type Fill, type Letters, type TextBody, type TextStyle } from '../text/style'
import Dialog from '../ui/Dialog.vue'
import Icon from '../ui/Icon.vue'
import { say, sayError } from '../ui/notice'
import Ruler from '../ui/Ruler.vue'
import BrushTools from './BrushTools.vue'
import Colours from './Colours.vue'
import { TEXT_VIEWS, useDesk, useSession } from './desk'
import Dials, { type RoundDial } from './Dials.vue'
import FontGrid from './FontGrid.vue'
import StyleStrip from './StyleStrip.vue'
import { snapTurn } from './view'

const oSession = useSession()
const oDesk = useDesk()
const oText = computed<TextLayer | null>(() => (oSession.layer.value?.kind === 'text' ? oSession.layer.value : null))
const oStyle = computed<TextStyle>(() => oText.value?.text.style ?? BASE)

// ---- Changing it -------------------------------------------------------------------------------

/** One that needs letters that are not open yet waits for them: measured with others, it would come out wrong. */
async function change(make: (oBody: TextBody) => TextBody, sLabel: string, sJoin = ''): Promise<void> {
  const oLayer = oText.value
  if (!oLayer) return
  const oBody = make(oLayer.text)
  if (!areReady(oBody)) await openFonts(oBody)
  const oNow = oSession.doc.value.layers.find(({ id: sId }) => sId === oLayer.id)
  if (oNow?.kind !== 'text') return
  put(remake(oNow, oNow === oLayer ? oBody : make(oNow.text), oSession.doc.value), sLabel, sJoin)
}
const put = (oLayer: TextLayer, sLabel: string, sJoin = ''): void => oSession.edit(changeLayer(oSession.doc.value, oLayer.id, oLayer), sLabel, sJoin && `text ${oLayer.id} ${sJoin}`)
const setStyle = (oChange: Partial<TextStyle>, sLabel: string, sJoin = ''): void => void change((oBody) => ({ ...oBody, style: { ...oBody.style, ...oChange } }), sLabel, sJoin)

// ---- Which words -------------------------------------------------------------------------------

const aWords = computed(() => wordsOf(oText.value?.text.words ?? ''))
const bByWords = computed(() => aWords.value.length > 1 && ['font', 'format', 'colour'].includes(oDesk.textView))
const same = (oOne: Stretch, oOther: Stretch): boolean => oOne.from === oOther.from && oOne.to === oOther.to
const isChosen = (oWord: Stretch): boolean => oDesk.words.some((oOne) => same(oOne, oWord))
const aWhere = computed(() => (bByWords.value ? oDesk.words : []))
function choose(oWord: Stretch): void {
  oDesk.words = isChosen(oWord) ? oDesk.words.filter((oOne) => !same(oOne, oWord)) : [...oDesk.words, { from: oWord.from, to: oWord.to }].sort((oOne, oOther) => oOne.from - oOther.from)
}
watch([() => oText.value?.id, () => oText.value?.text.words], () => (oDesk.words = []))
// The one that is chosen is always whole in sight
const oViews = useTemplateRef('views')
watch([() => oDesk.textView, () => !oText.value], () => void nextTick(() => oViews.value?.querySelector('[aria-selected=true]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })), { immediate: true })
const oLetters = computed<Letters>(() => (oText.value ? lettersAt(oText.value.text, aWhere.value[0]) : BASE))
const setLetters = (oOwn: Partial<Letters>, sLabel: string, sJoin = ''): void => {
  const aNow = aWhere.value
  void change((oBody) => wear(oBody, aNow, oOwn), sLabel, sJoin && `${sJoin} ${aNow.map(({ from: iFrom }) => iFrom).join()}`)
}

// ---- Adding one --------------------------------------------------------------------------------

const SAMPLE = 'Tu texto'
function add(oNew: TextStyle): void {
  const oBody: TextBody = { words: SAMPLE, style: oNew, spans: [] }
  const make = (): void => {
    const oDoc = oSession.doc.value
    // One that falls right on another is not seen
    const iBefore = oDoc.layers.filter((oLayer) => oLayer.kind === 'text' && Math.abs(oLayer.place.x - 0.5) < 0.02).length
    const oLayer = newText(SAMPLE, oNew, oDoc, { x: 0.5, y: 0.5 + (iBefore % 4) * 0.11 })
    oSession.edit(addLayer(oDoc, oLayer), 'Añadir un texto')
    oSession.selected.value = oLayer.id
    oDesk.write?.(true)
  }
  // The keyboard of a phone only opens as an answer to a touch: if there is nothing to wait for, there is no waiting
  if (areReady(oBody)) make()
  else void openFonts(oBody).then(make)
}
const wearStyle = (oNew: TextStyle, sName: string): void => {
  if (oText.value) void change((oBody) => ({ ...oBody, style: oNew, spans: [] }), `Estilo: ${sName}`)
  else add(oNew)
}
const bNaming = ref(false)
const sName = ref('')
function startKeeping(): void {
  sName.value = 'Mi estilo'
  bNaming.value = true
}
async function keep(): Promise<void> {
  if (!sName.value.trim()) return
  try {
    const oKept = await keepStyle(sName.value.trim().slice(0, 18), oStyle.value)
    say(`${oKept.name}: guardado`)
    bNaming.value = false
  } catch (oError) {
    sayError(oError)
  }
}

// ---- Format ------------------------------------------------------------------------------------

/** The size in a number that means something: about that of the points of a document. */
const SIZE = 400
const short = computed(() => Math.min(oSession.doc.value.w, oSession.doc.value.h) / oSession.doc.value.w)
const iSize = computed(() => (oText.value ? Math.round((emOf(oText.value) / short.value) * SIZE) : 0))
const ALIGNS: { id: Align; name: string; icon: 'left' | 'center' | 'right' | 'justify' }[] = [{ id: 'left', name: 'Izquierda', icon: 'left' }, { id: 'center', name: 'Centro', icon: 'center' }, { id: 'right', name: 'Derecha', icon: 'right' }, { id: 'justify', name: 'Justificar', icon: 'justify' }]
const aFormat = computed<RoundDial[]>(() => {
  const { weights: aWeights, free: bFree } = fontOf(oLetters.value.font)
  const oSize: RoundDial = aWhere.value.length ? { id: 'own', name: 'Tamaño', value: oLetters.value.size, min: 30, max: 300, rest: 100, unit: ' %' } : { id: 'size', name: 'Tamaño', value: iSize.value, min: 6, max: 200, rest: 46 }
  return [
    oSize,
    { id: 'weight', name: 'Grosor', value: oLetters.value.weight, min: bFree ? aWeights[0] : 400, max: bFree ? aWeights.at(-1) : 900, rest: 400 },
    { id: 'slant', name: 'Cursiva', value: oLetters.value.slant, min: -30, max: 30, unit: '°' },
    { id: 'caps', name: 'Mayúsculas', icon: 'text', on: oLetters.value.caps },
    { id: 'under', name: 'Subrayado', icon: 'under', on: oLetters.value.under },
    { id: 'struck', name: 'Tachado', icon: 'struck', on: oLetters.value.struck },
    ...ALIGNS.map((oOne) => ({ ...oOne, on: oStyle.value.align === oOne.id })),
  ]
})
function setFormat(sId: string, fValue: number): void {
  if (sId === 'size' && oText.value) put(resized(oText.value, (fValue / SIZE) * short.value, oSession.doc.value), 'Tamaño', 'size')
  else if (sId === 'own') setLetters({ size: fValue }, 'Tamaño', 'own')
  else if (sId === 'weight') setLetters({ weight: fValue }, 'Grosor', 'weight')
  else if (sId === 'slant') setLetters({ slant: fValue }, 'Cursiva', 'slant')
}
function actFormat(sId: string): void {
  if (sId === 'caps' || sId === 'under' || sId === 'struck') setLetters({ [sId]: !oLetters.value[sId] }, { caps: 'Mayúsculas', under: 'Subrayado', struck: 'Tachado' }[sId])
  else setStyle({ align: sId as Align }, 'Alinear')
}

// ---- Colour ------------------------------------------------------------------------------------

const KINDS: { id: Fill['kind']; name: string }[] = [{ id: 'colour', name: 'Color' }, { id: 'blend', name: 'Degradado' }, { id: 'picture', name: 'Foto' }, { id: 'none', name: 'Hueco' }]
const BLENDS = [['#ffd166', '#ef476f'], ['#ff4fa8', '#7b5cff'], ['#7ef0ff', '#3d6bff'], ['#fff1b8', '#d9a441', '#8a5a16'], ['#f5f7fa', '#8d99ae'], ['#b8ff6b', '#12a37f'], ['#ff8a3d', '#c01048'], ['#ffffff', '#ffb3d9'], ['#232526', '#8e9eab']]
const oFill = computed(() => oLetters.value.fill)
/** What is in hand of a fade: one of its colours or the way it goes. */
const sStop = ref<number | 'angle'>('angle')
function setKind(sKind: Fill['kind']): void {
  if (sKind === oFill.value.kind) return
  if (sKind === 'colour') setLetters({ fill: { kind: 'colour', colour: colourOf(oFill.value) } }, 'Color')
  else if (sKind === 'blend') setLetters({ fill: { kind: 'blend', colours: oFill.value.kind === 'colour' && !['#ffffff', '#000000'].includes(oFill.value.colour) ? [oFill.value.colour, '#ffffff'] : BLENDS[0], angle: 90 } }, 'Degradado')
  else if (sKind === 'none') {
    setLetters({ fill: { kind: 'none' } }, 'Hueco')
    // With nothing inside and nothing around, there would be nothing
    if (!oStyle.value.outlines.length) setStyle({ outlines: [{ colour: colourOf(oFill.value), width: 3 }] }, 'Hueco')
  }
}
async function fillWith(oEvent: Event): Promise<void> {
  const oInput = oEvent.target as HTMLInputElement
  const [oFile] = oInput.files ?? []
  oInput.value = ''
  if (!oFile) return
  try {
    const oPicture = await takePhoto(oFile, newId(), oSession.id)
    oPicture.kept.catch(() => say('No se ha podido guardar la foto. ¿Queda sitio en el dispositivo?', true))
    setLetters({ fill: { kind: 'picture', picture: oPicture.id, ratio: oPicture.note.w / oPicture.note.h, zoom: 100 } }, 'Rellenar con una foto')
  } catch (oError) {
    sayError(oError)
  }
}
const setBlend = (oChange: { colours?: string[]; angle?: number }, sJoin = ''): void => {
  if (oFill.value.kind === 'blend') setLetters({ fill: { ...oFill.value, ...oChange } }, 'Degradado', sJoin)
}
const cssOf = (aColours: string[], iAngle = 90): string => `linear-gradient(${iAngle + 90}deg, ${aColours.join(', ')})`
const setOpacity = (fValue: number): void => {
  if (oText.value) oSession.edit(changeLayer(oSession.doc.value, oText.value.id, { opacity: fValue }), 'Opacidad', `opacity ${oText.value.id}`)
}

// ---- Around the letters ------------------------------------------------------------------------

const aOutlines = computed<RoundDial[]>(() => {
  const { outlines: aNow } = oStyle.value
  const number = (i: number): string => (aNow.length > 1 ? ` ${i + 1}` : '')
  return [
    ...aNow.flatMap(({ colour: sColour, width: iWidth }, i): RoundDial[] => [{ id: `width ${i}`, name: `Grosor${number(i)}`, value: iWidth, min: 0, max: 40 }, { id: `colour ${i}`, name: `Color${number(i)}`, colour: sColour }]),
    ...(aNow.length < 4 ? [{ id: 'add', name: aNow.length ? 'Otro' : 'Añadir', icon: 'plus' as const }] : []),
    ...(aNow.length ? [{ id: 'remove', name: 'Quitar', icon: 'bin' as const }] : []),
  ]
})
const setOutline = (sId: string, oChange: { width?: number; colour?: string }): void => {
  const iAt = Number(sId.split(' ')[1])
  setStyle({ outlines: oStyle.value.outlines.map((oOne, i) => (i === iAt ? { ...oOne, ...oChange } : oOne)) }, 'Contorno', `outline ${sId}`)
}
function actOutline(sId: string): void {
  const { outlines: aNow } = oStyle.value
  if (sId === 'remove') return setStyle({ outlines: aNow.slice(0, -1) }, 'Quitar el contorno')
  // One that can be told apart from what it is next to
  const sBeside = aNow.at(-1)?.colour ?? colourOf(oLetters.value.fill)
  const fLight = [1, 3, 5].reduce((iSum, i) => iSum + parseInt(sBeside.slice(i, i + 2), 16), 0) / 765
  setStyle({ outlines: [...aNow, { colour: fLight > 0.55 ? '#111111' : '#ffffff', width: 5 }] }, 'Contorno')
  oDesk.dials.outline = `width ${aNow.length}`
}

type Effect = 'shadow' | 'depth' | 'glow'
const EFFECTS: { id: Effect; name: string }[] = [{ id: 'shadow', name: 'Sombra' }, { id: 'depth', name: 'Volumen' }, { id: 'glow', name: 'Brillo' }]
const sEffect = ref<Effect>('shadow')
const PLAIN_EFFECTS = { shadow: SHADOW, depth: DEPTH, glow: GLOW }
watch(() => oText.value?.id, () => (sEffect.value = EFFECTS.find(({ id: sId }) => oStyle.value[sId])?.id ?? 'shadow'), { immediate: true })
/** The first touch puts it on, and the one on what is already in hand takes it off. */
function touchEffect(sId: Effect): void {
  if (!oStyle.value[sId]) setStyle({ [sId]: PLAIN_EFFECTS[sId] }, EFFECTS.find((oOne) => oOne.id === sId)!.name)
  else if (sEffect.value === sId) setStyle({ [sId]: undefined }, `Quitar: ${EFFECTS.find((oOne) => oOne.id === sId)!.name.toLowerCase()}`)
  sEffect.value = sId
}
const aEffect = computed<RoundDial[]>(() => {
  const { shadow: oShadow, depth: oDepth, glow: oGlow } = oStyle.value
  if (sEffect.value === 'shadow' && oShadow) return [{ id: 'far', name: 'Distancia', value: oShadow.far, min: 0, rest: 12 }, { id: 'blur', name: 'Desenfoque', value: oShadow.blur, min: 0, rest: 25 }, { id: 'opacity', name: 'Opacidad', value: oShadow.opacity, min: 0, rest: 55, unit: ' %' }, { id: 'angle', name: 'Dirección', value: oShadow.angle, min: -180, max: 180, rest: 60, unit: '°' }, { id: 'colour', name: 'Color', colour: oShadow.colour }]
  if (sEffect.value === 'depth' && oDepth) return [{ id: 'far', name: 'Fondo', value: oDepth.far, min: 0, rest: 18 }, { id: 'angle', name: 'Dirección', value: oDepth.angle, min: -180, max: 180, rest: 45, unit: '°' }, { id: 'colour', name: 'Color', colour: oDepth.colour }]
  if (sEffect.value === 'glow' && oGlow) return [{ id: 'power', name: 'Fuerza', value: oGlow.power, min: 0, rest: 60 }, { id: 'size', name: 'Alcance', value: oGlow.size, min: 0, rest: 45 }, { id: 'colour', name: 'Color', colour: oGlow.colour }]
  return []
})
const setEffect = (sId: string, value: number | string): void => setStyle({ [sEffect.value]: { ...oStyle.value[sEffect.value], [sId]: value } }, EFFECTS.find((oOne) => oOne.id === sEffect.value)!.name, `${sEffect.value} ${sId}`)

const SHAPES = [{ id: 'lines', name: 'Por líneas' }, { id: 'block', name: 'Bloque' }] as const
const touchBacking = (sShape: 'lines' | 'block'): void => {
  const { backing: oNow } = oStyle.value
  if (oNow?.shape === sShape) return setStyle({ backing: undefined }, 'Quitar el fondo')
  const sInk = colourOf(oLetters.value.fill)
  const fLight = [1, 3, 5].reduce((iSum, i) => iSum + parseInt(sInk.slice(i, i + 2), 16), 0) / 765
  setStyle({ backing: { ...(oNow ?? { ...BACKING, colour: fLight > 0.5 ? '#000000' : '#ffffff' }), shape: sShape } }, 'Fondo')
}
const aBacking = computed<RoundDial[]>(() => {
  const { backing: oNow } = oStyle.value
  return oNow ? [{ id: 'colour', name: 'Color', colour: oNow.colour }, { id: 'opacity', name: 'Opacidad', value: oNow.opacity, min: 0, rest: 100, unit: ' %' }, { id: 'room', name: 'Margen', value: oNow.room, min: 0, rest: 30 }, { id: 'round', name: 'Esquinas', value: oNow.round, min: 0, rest: 30 }] : []
})
const setBacking = (sId: string, value: number | string): void => {
  if (oStyle.value.backing) setStyle({ backing: { ...oStyle.value.backing, [sId]: value } }, 'Fondo', `backing ${sId}`)
}

// ---- Shape and gaps ----------------------------------------------------------------------------

const aBend = computed<RoundDial[]>(() => {
  const { leanX: fBack = 0, leanY: fSide = 0, turn: fTurn = 0 } = oText.value?.place ?? {}
  return [
    { id: 'bend', name: 'Curva', value: oStyle.value.bend },
    { id: 'leanX', name: 'Inclinar', value: Math.round(fBack * 100) },
    { id: 'leanY', name: 'Ladear', value: Math.round(fSide * 100) },
    { id: 'turn', name: 'Giro', value: Math.round((fTurn * 180) / Math.PI), min: -180, max: 180, unit: '°' },
  ]
})
function setBend(sId: string, fValue: number): void {
  if (sId === 'bend') return setStyle({ bend: fValue }, 'Curva', 'bend')
  if (!oText.value) return
  const oChange: Partial<Place> = sId === 'turn' ? { turn: snapTurn((fValue * Math.PI) / 180, 0.02) } : { [sId]: fValue / 100 }
  put({ ...oText.value, place: { ...oText.value.place, ...oChange } }, sId === 'turn' ? 'Girar' : 'Inclinar', sId)
}
/** How much of the page a line can take up. */
const iWrap = computed(() => (oText.value?.text.wrap ? Math.round(oText.value.text.wrap * emOf(oText.value) * 100) : 200))
const aGaps = computed<RoundDial[]>(() => [
  { id: 'letters', name: 'Letras', value: oStyle.value.letters, min: -20, max: 100 },
  { id: 'lines', name: 'Líneas', value: oStyle.value.lines, min: 50, max: 250, rest: 112, unit: ' %' },
  { id: 'wrap', name: 'Ancho', value: Math.min(200, iWrap.value), min: 10, max: 200, rest: 88, unit: ' %' },
])
function setGap(sId: string, fValue: number): void {
  if (sId === 'wrap') {
    const fEm = oText.value ? emOf(oText.value) : 1
    return void change((oBody) => ({ ...oBody, wrap: fValue / 100 / fEm }), 'Ancho de línea', 'wrap')
  }
  setStyle({ [sId]: fValue }, sId === 'letters' ? 'Espacio entre letras' : 'Espacio entre líneas', sId)
}
</script>

<template>
  <section class="text" aria-label="Texto">
    <template v-if="!oText">
      <div class="start">
        <h2>Texto</h2>
        <button type="button" class="add" @click="add(BASE)"><Icon name="plus" :size="18" />Añadir texto</button>
      </div>
      <StyleStrip @pick="wearStyle"><p class="hint">Empieza por un estilo, o toca un texto de la foto para cambiarlo.</p></StyleStrip>
    </template>

    <template v-else>
      <div ref="views" class="strip views" role="tablist">
        <button type="button" class="write" @click="oDesk.write?.()"><Icon name="write" :size="18" />Escribir</button>
        <button v-for="oOne in TEXT_VIEWS" :key="oOne.id" type="button" role="tab" :aria-selected="oOne.id === oDesk.textView" @click="oDesk.textView = oOne.id">{{ oOne.name }}</button>
      </div>
      <div v-if="bByWords" class="strip words" role="group" aria-label="A qué palabras">
        <button type="button" :aria-pressed="!oDesk.words.length" @click="oDesk.words = []">Todo</button>
        <button v-for="oWord in aWords" :key="oWord.from" type="button" :aria-pressed="isChosen(oWord)" @click="choose(oWord)">{{ oWord.text }}</button>
      </div>

      <StyleStrip v-if="oDesk.textView === 'styles'" keeps @pick="wearStyle" @keep="startKeeping"><p class="hint">Cambia el aspecto y deja las palabras, el sitio y el tamaño.</p></StyleStrip>

      <FontGrid v-else-if="oDesk.textView === 'font'" :font="oLetters.font" @pick="(sFont, sFontName) => setLetters({ font: sFont }, `Fuente: ${sFontName}`)" />

      <Dials v-else-if="oDesk.textView === 'format'" shelf="format" :dials="aFormat" @change="setFormat" @act="actFormat" @done="oSession.settle()" />

      <template v-else-if="oDesk.textView === 'colour'">
        <div class="strip chips" role="radiogroup" aria-label="Relleno">
          <template v-for="oOne in KINDS" :key="oOne.id">
            <label v-if="oOne.id === 'picture'" class="chip" :class="{ on: oFill.kind === 'picture' }"><input class="only-read" type="file" accept="image/*" aria-label="Rellenar con una foto" @change="fillWith" />{{ oOne.name }}</label>
            <button v-else type="button" role="radio" class="chip" :aria-checked="oFill.kind === oOne.id" @click="setKind(oOne.id)">{{ oOne.name }}</button>
          </template>
        </div>
        <Colours v-if="oFill.kind === 'colour'" :value="oFill.colour" @pick="setLetters({ fill: { kind: 'colour', colour: $event } }, 'Color', 'fill')" @done="oSession.settle()" />
        <template v-else-if="oFill.kind === 'blend'">
          <div class="strip stops">
            <button v-for="(sColour, i) in oFill.colours" :key="i" type="button" :aria-label="`Color ${i + 1} del degradado`" :aria-pressed="sStop === i" @click="sStop = i"><span :style="{ background: sColour }" /></button>
            <button type="button" class="word" :aria-pressed="sStop === 'angle'" @click="sStop = 'angle'">{{ oFill.angle }}°</button>
            <span class="gap" />
            <button v-for="aColours in BLENDS" :key="aColours.join()" type="button" :aria-label="`Degradado de ${aColours.join(' a ')}`" @click="setBlend({ colours: aColours })"><span :style="{ background: cssOf(aColours) }" /></button>
          </div>
          <Colours v-if="sStop !== 'angle' && oFill.colours[sStop]" :value="oFill.colours[sStop]" @pick="setBlend({ colours: oFill.colours.map((sColour, i) => (i === sStop ? $event : sColour)) }, `stop ${sStop}`)" @done="oSession.settle()" />
          <div v-else class="line"><span>Dirección</span><Ruler label="Dirección del degradado" :value="oFill.angle" :min="-180" :max="180" :rest="90" unit="°" @change="setBlend({ angle: $event }, 'angle')" @done="oSession.settle()" /></div>
        </template>
        <div v-else-if="oFill.kind === 'picture'" class="line"><span>Tamaño de la foto</span><Ruler label="Tamaño de la foto" :value="oFill.zoom" :min="100" :max="400" :rest="100" unit=" %" @change="setLetters({ fill: { ...oFill, zoom: $event } }, 'Tamaño de la foto', 'zoom')" @done="oSession.settle()" /><b>{{ oFill.zoom }}</b></div>
        <p v-else class="hint">Solo queda el contorno. Cambia su grosor y su color en Contorno.</p>
        <div v-if="oFill.kind !== 'blend' && !oDesk.wide" class="line"><span>Opacidad</span><Ruler label="Opacidad del texto" :value="oText.opacity" :min="0" :rest="100" unit=" %" @change="setOpacity" @done="oSession.settle()" /><b>{{ oText.opacity }}</b></div>
      </template>

      <template v-else-if="oDesk.textView === 'outline'">
        <Dials shelf="outline" :dials="aOutlines" @change="(sId, fValue) => setOutline(sId, { width: fValue })" @colour="(sId, sColour) => setOutline(sId, { colour: sColour })" @act="actOutline" @done="oSession.settle()" />
        <p v-if="!oStyle.outlines.length" class="hint">Puedes poner hasta cuatro, uno alrededor de otro.</p>
      </template>

      <template v-else-if="oDesk.textView === 'shadow'">
        <div class="strip chips"><button v-for="oOne in EFFECTS" :key="oOne.id" type="button" class="chip" :class="{ held: oOne.id === sEffect }" :aria-pressed="!!oStyle[oOne.id]" @click="touchEffect(oOne.id)">{{ oOne.name }}</button></div>
        <Dials v-if="aEffect.length" :shelf="sEffect" :dials="aEffect" @change="setEffect" @colour="setEffect" @done="oSession.settle()" />
        <p v-else class="hint">Toca uno para ponerlo y otra vez para quitarlo. Se pueden juntar.</p>
      </template>

      <template v-else-if="oDesk.textView === 'back'">
        <div class="strip chips"><button v-for="oOne in SHAPES" :key="oOne.id" type="button" class="chip" :aria-pressed="oStyle.backing?.shape === oOne.id" @click="touchBacking(oOne.id)">{{ oOne.name }}</button></div>
        <Dials v-if="aBacking.length" shelf="backing" :dials="aBacking" @change="setBacking" @colour="setBacking" @done="oSession.settle()" />
        <p v-else class="hint">Una etiqueta detrás de las letras: ceñida a cada línea o de una pieza.</p>
      </template>

      <Dials v-else-if="oDesk.textView === 'bend'" shelf="bend" :dials="aBend" @change="setBend" @done="oSession.settle()" />
      <Dials v-else-if="oDesk.textView === 'gaps'" shelf="gaps" :dials="aGaps" @change="setGap" @done="oSession.settle()" />

      <template v-else>
        <p class="hint behind">Pinta sobre lo que tiene que quedar delante del texto. Aunque luego muevas el texto, eso se queda en su sitio.</p>
        <BrushTools ramp="Arrastra sobre la foto: el texto se ve donde empiezas y desaparece hacia donde acabas." />
      </template>
    </template>

    <Dialog v-if="bNaming" title="Guardar como estilo" @close="bNaming = false">
      <p class="about">Guarda la fuente, los colores y los efectos, no las palabras. Se queda cifrado en este dispositivo.</p>
      <form @submit.prevent="keep">
        <input v-model="sName" type="text" maxlength="18" aria-label="Nombre del estilo" @vue:mounted="({ el }: any) => el.select()" />
        <button type="submit" :disabled="!sName.trim()">Guardar</button>
      </form>
    </Dialog>
  </section>
</template>

<style scoped>
.text { display: flex; flex-direction: column; min-height: 228px; }
.start { display: flex; align-items: center; justify-content: space-between; height: 60px; padding: 0 14px 0 var(--edge); }
h2 { font-size: var(--t-body); font-weight: 700; }
.add { display: flex; align-items: center; gap: 6px; height: 44px; padding: 0 16px; border-radius: var(--r-control); background: var(--ink); color: #1a1a1a; font-size: 0.9375rem; font-weight: 700; }
.views { flex: none; gap: 20px; padding: 0 var(--edge); }
.views button { flex: none; height: 44px; color: #b0b0b0; font-weight: 500; }
.views [aria-selected='true'] { color: #fff; font-weight: 700; }
.views .write { display: flex; align-items: center; gap: 6px; color: var(--accent-soft); font-weight: 600; }
.words { flex: none; gap: 6px; padding: 0 14px 4px; }
.words button { flex: none; max-width: 150px; height: 34px; padding: 0 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-radius: var(--r-control); box-shadow: inset 0 0 0 1px #4c4c4c; color: #c4c4c4; font-size: 0.875rem; font-weight: 500; }
.words [aria-pressed='true'] { box-shadow: inset 0 0 0 2px #fff; color: #fff; font-weight: 650; }
.chips { flex: none; align-items: center; gap: 6px; height: 46px; padding: 0 14px; }
.chip { flex: none; display: flex; align-items: center; height: 38px; padding: 0 14px; border-radius: var(--r-control); background: var(--well); font-size: 0.9375rem; font-weight: 600; cursor: pointer; }
.chip[aria-checked='true'], .chip[aria-pressed='true'], .chip.on { background: var(--ink); color: #1a1a1a; }
.chip:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: -3px; }
.chip.held[aria-pressed='true'] { box-shadow: inset 0 -3px 0 var(--accent); }
.stops { flex: none; align-items: center; gap: 2px; height: 48px; padding: 0 14px; }
.stops button { flex: none; display: grid; place-items: center; width: 42px; height: 44px; }
.stops button span { width: 30px; height: 30px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.28); }
.stops [aria-pressed='true'] span { outline: 2px solid #fff; outline-offset: 3px; }
.stops .word { width: 56px; color: var(--ink-soft); font-weight: 600; font-variant-numeric: tabular-nums; }
.stops .word[aria-pressed='true'] { color: #fff; }
.gap { flex: none; width: 1px; height: 24px; margin: 0 6px; background: #555; }
.line { display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 var(--edge); }
.line > span { flex: none; color: var(--ink-soft); font-size: 0.9375rem; }
.line > b { flex: none; min-width: 32px; text-align: right; font-variant-numeric: tabular-nums; }
.hint { padding: 8px var(--edge); font-size: var(--t-small); line-height: 1.35; color: var(--ink-soft); }
.behind { padding-bottom: 6px; }
.about { font-size: var(--t-small); color: #cfcfcf; }
form { display: flex; gap: 8px; margin-top: 4px; }
form input { flex: 1; min-width: 0; height: 52px; padding: 0 14px; border: 0; border-radius: var(--r-control); background: #1a1a1a; }
form button { padding: 0 20px; border-radius: var(--r-control); background: var(--accent); color: var(--accent-ink); font-weight: 700; }
@media (min-width: 1000px) {
  .text { min-height: 0; }
  .start, .line, .hint { padding-left: 0; padding-right: 0; }
  .views { flex-wrap: wrap; gap: 0 16px; padding: 0; }
  .views button { height: 36px; }
  .words, .chips, .stops { flex-wrap: wrap; height: auto; padding: 4px 0; }
}
</style>
