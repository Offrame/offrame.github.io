<script setup lang="ts">
/* The designs that the person has kept. Choosing one asks for the photos at once. */
import { onMounted, ref, shallowRef } from 'vue'
import { renameProject, type Card } from '../project/session'
import { listTemplates } from '../project/templates'
import { dropProject } from '../project/vault'
import Dialog from '../ui/Dialog.vue'
import IconButton from '../ui/IconButton.vue'
import { say, sayError } from '../ui/notice'
import { MEDIA_TYPES, PHOTO_TYPES } from '../ui/picking'

const { opening } = defineProps<{ opening: boolean }>()
const emit = defineEmits<{ use: [Card, File[]]; leave: [] }>()
const aCards = shallowRef<Card[] | null>(null)
const oChosen = shallowRef<Card | null>(null)
const sView = ref<'' | 'name' | 'sure'>('')
const sName = ref('')

const load = async (): Promise<void> => void (aCards.value = await listTemplates())
onMounted(() => load().catch(sayError))
function close(): void {
  oChosen.value = null
  sView.value = ''
}
async function act(work: () => Promise<void>, sDone: string): Promise<void> {
  try {
    await work()
    await load()
    say(sDone)
  } catch (oError) {
    sayError(oError)
  } finally {
    close()
  }
}
const photosOf = ({ slots: iSlots = 1 }: Card): string => (iSlots === 1 ? '1 foto' : `${iSlots} fotos`)
function choose(oCard: Card, oEvent: Event): void {
  const oInput = oEvent.target as HTMLInputElement
  const aFiles = [...(oInput.files ?? [])]
  oInput.value = ''
  if (aFiles.length) emit('use', oCard, aFiles)
}
</script>

<template>
  <main>
    <header><IconButton icon="back" label="Volver al menú" @click="emit('leave')" /><h1>Plantillas</h1></header>
    <div v-if="aCards && !aCards.length" class="empty">
      <p>Todavía no hay ninguna. Cuando tengas una foto o un collage que quieras repetir, guárdalo como plantilla desde Exportar o desde las opciones del proyecto.</p>
      <p>Luego la eliges aquí, le pones otras fotos y conserva todo lo demás: textos, filtros, ajustes, dibujos, fondo y huecos.</p>
    </div>
    <ul v-else-if="aCards">
      <li v-for="oCard in aCards" :key="oCard.id">
        <label class="open" :class="{ busy: opening }">
          <input class="only-read" type="file" :accept="(oCard.slots ?? 1) > 1 ? MEDIA_TYPES : PHOTO_TYPES" :multiple="(oCard.slots ?? 1) > 1" :aria-label="`Usar la plantilla ${oCard.name}: elegir ${photosOf(oCard)}`" :disabled="opening" @change="choose(oCard, $event)" />
          <span class="frame"><img v-if="oCard.thumb" :src="oCard.thumb" alt="" /></span>
          <b>{{ oCard.name }}</b>
          <span>{{ opening ? 'Abriendo…' : `Elegir ${photosOf(oCard)}` }}</span>
        </label>
        <button type="button" class="more" :aria-label="`Opciones de ${oCard.name}`" @click="oChosen = oCard">Opciones</button>
      </li>
    </ul>

    <Dialog v-if="oChosen" :title="oChosen.name" @close="close">
      <template v-if="sView === ''">
        <p>{{ photosOf(oChosen) }} para cambiar. Si eliges menos, las demás se quedan como están.</p>
        <button type="button" class="act" @click="((sName = oChosen.name), (sView = 'name'))">Cambiar el nombre</button>
        <button type="button" class="act bad" @click="sView = 'sure'">Borrar</button>
      </template>
      <form v-else-if="sView === 'name'" @submit.prevent="act(() => renameProject(oChosen!, sName), 'Nombre cambiado')">
        <input v-model="sName" type="text" maxlength="60" aria-label="Nombre de la plantilla" @vue:mounted="({ el }: any) => el.select()" />
        <button type="submit" :disabled="!sName.trim()">Guardar</button>
      </form>
      <template v-else>
        <p>Se borra la plantilla. Lo que hayas hecho con ella sigue en Proyectos.</p>
        <button type="button" class="act bad" @click="act(() => dropProject(oChosen!.id), 'Plantilla borrada')">Borrar «{{ oChosen.name }}»</button>
        <button type="button" class="act" @click="sView = ''">Cancelar</button>
      </template>
    </Dialog>
  </main>
</template>

<style scoped>
main { max-width: 1080px; margin: 0 auto; padding: calc(env(safe-area-inset-top) + 4px) var(--edge) calc(env(safe-area-inset-bottom) + 32px); }
header { display: flex; align-items: center; gap: 4px; min-height: 48px; margin-left: -12px; }
h1 { font-size: 1.5rem; font-weight: 750; font-stretch: 112%; letter-spacing: -0.02em; }
.empty { display: grid; gap: 14px; margin-top: 24px; max-width: 42ch; font-size: var(--t-lead); color: var(--ink-soft); }
ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 24px 14px; margin-top: 12px; }
.open { display: grid; width: 100%; line-height: 1.3; cursor: pointer; }
.open:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: 3px; }
.busy { opacity: 0.5; }
.frame { position: relative; aspect-ratio: 1; margin-bottom: 10px; background: #1e1e1e; overflow: hidden; }
.frame img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.open b { font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.open > span:last-child { font-size: 0.8125rem; color: var(--ink-soft); }
.more { min-height: 44px; font-size: var(--t-small); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
p { color: var(--ink-soft); }
.act { min-height: 52px; border-radius: var(--r-control); background: var(--ground); font-weight: 650; }
.act.bad { color: var(--bad); }
form { display: flex; gap: 8px; }
form input { flex: 1; min-width: 0; height: 52px; padding: 0 14px; border: 0; border-radius: var(--r-control); background: var(--ground); }
form button { padding: 0 20px; border-radius: var(--r-control); background: var(--accent); color: var(--accent-ink); font-weight: 700; }
</style>
