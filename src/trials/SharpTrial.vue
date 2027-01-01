<script setup lang="ts">
import { shallowReactive, shallowRef } from 'vue'
import FilePicker from '../components/FilePicker.vue'
import { sharpen, WAYS, type Sharp } from '../lab/sharpening'
import { now, sayTime } from '../lab/trials'
import Compare from './Compare.vue'
import Film from './Film.vue'
import Rate from './Rate.vue'

const { ready } = defineProps<{ ready: boolean }>()
const oFile = shallowRef<File | null>(null)
const aDone = shallowReactive<Sharp[]>([])

function pick(oPicked: File): void {
  oFile.value = oPicked
  aDone.length = 0
}
/** One way and then the other: if the second one is too much for the device, the first one has already been seen. */
async function start(): Promise<void> {
  const oDone = await sharpen(oFile.value!, WAYS[aDone.length])
  if (oDone) aDone.push(oDone)
}
</script>

<template>
  <FilePicker name="Vídeo con poca calidad" hint="Antiguo, o de WhatsApp. Se usan 20 segundos" accept="video/*" :file="oFile" @pick="pick" />
  <button v-if="!aDone.length" type="button" class="go" :disabled="!ready || !!now || !oFile" @click="start">Mejorar el vídeo</button>
  <article v-for="oDone in aDone" :key="oDone.name">
    <h3>{{ oDone.name === 'rápido' ? 'Rápido' : 'Con más detalle' }}</h3>
    <p>Ha tardado {{ sayTime(oDone.spent) }} para {{ sayTime(oDone.seconds) }} de vídeo.</p>
    <Compare :before="oDone.before" :after="oDone.after" />
    <Rate :trial="oDone.trial" what="nitidez" ask="¿Se ve mejor sin parecer pintado?" />
    <Film :movie="oDone.movie" :name="`mejorado ${oDone.name}`" />
    <Rate :trial="oDone.trial" what="en movimiento" ask="¿Se ve estable, sin parpadeos?" />
  </article>
  <button v-if="aDone.length === 1" type="button" class="go" :disabled="!!now" @click="start">Mejorarlo con más detalle</button>
</template>
