<script setup lang="ts">
/* In a collage, what has been done to the light of one photo can be done to all of them with one touch. */
import { computed } from 'vue'
import { celled } from '../collage/collage'
import { usePreview, useSession } from './desk'

const { what } = defineProps<{ what: 'recipe' | 'filter' }>()
const oSession = useSession()
const oPreview = usePreview()
const oPhoto = computed(() => {
  const oLayer = oSession.layer.value
  return oLayer?.kind === 'photo' && oLayer.cell && celled(oSession.doc.value).length > 1 ? oLayer : null
})
const bSame = computed(() => celled(oSession.doc.value).every((oOne) => JSON.stringify({ ...oOne.recipe, scan: 0 }) === JSON.stringify({ ...oPhoto.value?.recipe, scan: 0 }) && oOne.filter?.id === oPhoto.value?.filter?.id && oOne.filter?.amount === oPhoto.value?.filter?.amount))
function share(): void {
  const { recipe: oRecipe, filter: oFilter } = oPhoto.value!
  // Correcting looks at what each photo lacks, which is not the same in all of them
  oSession.edit({ ...oSession.doc.value, layers: oSession.doc.value.layers.map((oOne) => (oOne.kind === 'photo' && oOne.cell && oOne.id !== oPhoto.value!.id ? { ...oOne, recipe: { ...oRecipe, scan: oRecipe.fix ? oPreview.value?.scanFor(oOne) : undefined }, filter: oFilter } : oOne)) }, what === 'filter' ? 'El mismo filtro en todas' : 'Los mismos ajustes en todas')
}
</script>

<template>
  <button v-if="oPhoto" type="button" class="all" :disabled="bSame" @click="share">En todas</button>
</template>

<style scoped>
.all { flex: none; height: 34px; padding: 0 12px; border-radius: var(--r-control); background: var(--well); color: #fff; font-size: var(--t-small); font-weight: 600; white-space: nowrap; }
.all:disabled { opacity: 0.4; }
</style>
