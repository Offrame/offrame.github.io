<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import { copyProject, listProjects, renameProject, type Card } from '../project/session'
import { handOver } from '../lib/handover'
import { WrongPassword } from '../lib/parcel'
import { keepAsTemplate } from '../project/templates'
import { packProject, unpackProject } from '../project/travel'
import { dropProject } from '../project/vault'
import Dialog from '../ui/Dialog.vue'
import IconButton from '../ui/IconButton.vue'
import { say, sayError } from '../ui/notice'

const emit = defineEmits<{ open: [string]; leave: [] }>()
const aCards = shallowRef<Card[] | null>(null)
const oChosen = shallowRef<Card | null>(null)
const bSure = ref(false)
const bNaming = ref(false)
const sName = ref('')

// ---- In a file ---------------------------------------------------------------------------------

const LEAST = 6
const bPacking = ref(false)
const sPassword = ref('')
const fDone = ref(-1)
const oPacked = shallowRef<File | null>(null)
async function pack(): Promise<void> {
  if (!oChosen.value || sPassword.value.length < LEAST) return
  fDone.value = 0
  try {
    oPacked.value = await packProject(oChosen.value, sPassword.value, (fShare) => (fDone.value = fShare))
  } catch (oError) {
    sayError(oError)
  }
  fDone.value = -1
}
async function give(): Promise<void> {
  try {
    if (oPacked.value && (await handOver(oPacked.value))) close()
  } catch (oError) {
    sayError(oError)
  }
}
/** A file that has come from another device and is waiting for its password. */
const oComing = shallowRef<File | null>(null)
const sWrong = ref('')
function receive(oEvent: Event): void {
  const oInput = oEvent.target as HTMLInputElement
  oComing.value = oInput.files?.[0] ?? null
  oInput.value = ''
  sPassword.value = sWrong.value = ''
}
async function unpack(): Promise<void> {
  if (!oComing.value || !sPassword.value) return
  fDone.value = 0
  sWrong.value = ''
  try {
    const sCame = await unpackProject(oComing.value, sPassword.value)
    oComing.value = null
    await load()
    say(`${sCame}: ya está aquí`)
  } catch (oError) {
    if (oError instanceof WrongPassword) sWrong.value = oError.message
    else {
      oComing.value = null
      sayError(oError)
    }
  }
  fDone.value = -1
}
function close(): void {
  oChosen.value = oPacked.value = null
  bSure.value = bNaming.value = bPacking.value = false
  sPassword.value = ''
}

const load = async (): Promise<void> => void (aCards.value = await listProjects())
onMounted(() => load().catch(sayError))

const oClock = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })
function since(iThen: number): string {
  const fMinutes = (iThen - Date.now()) / 60000
  if (fMinutes > -1) return 'ahora mismo'
  if (fMinutes > -60) return oClock.format(Math.round(fMinutes), 'minute')
  if (fMinutes > -1440) return oClock.format(Math.round(fMinutes / 60), 'hour')
  return oClock.format(Math.round(fMinutes / 1440), 'day')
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
</script>

<template>
  <main>
    <header><IconButton icon="back" label="Volver al menú" @click="emit('leave')" /><h1>Proyectos</h1><label class="bring"><input class="only-read" type="file" aria-label="Traer un proyecto de otro dispositivo" @change="receive" />Traer</label></header>
    <p v-if="aCards && !aCards.length" class="empty">Todavía no hay ninguno. Cada foto que abras se guarda aquí sola, cifrada y solo en este dispositivo.</p>
    <ul v-else-if="aCards">
      <li v-for="oCard in aCards" :key="oCard.id">
        <button type="button" class="open" @click="emit('open', oCard.id)">
          <span class="frame"><img v-if="oCard.thumb" :src="oCard.thumb" alt="" /></span>
          <b>{{ oCard.name }}</b>
          <span>{{ since(oCard.changed) }}, {{ oCard.layers === 1 ? '1 capa' : `${oCard.layers} capas` }}</span>
        </button>
        <button type="button" class="more" :aria-label="`Opciones de ${oCard.name}`" @click="oChosen = oCard">Opciones</button>
      </li>
    </ul>

    <Dialog v-if="oChosen" :title="oChosen.name" @close="close">
      <template v-if="bPacking">
        <template v-if="!oPacked">
          <p>Sale un archivo con todo: capas, fotos e historial. Solo se abre en Offrame y con esta contraseña. No se guarda en ningún sitio: si la pierdes, nadie puede recuperar el archivo.</p>
          <form @submit.prevent="pack">
            <input v-model="sPassword" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Contraseña" :placeholder="`Contraseña, ${LEAST} letras o más`" :disabled="fDone >= 0" />
            <button type="submit" :disabled="sPassword.length < LEAST || fDone >= 0">{{ fDone >= 0 ? `${Math.round(fDone * 100)} %` : 'Crear' }}</button>
          </form>
        </template>
        <template v-else>
          <p>{{ oPacked.name }}, {{ (oPacked.size / 1e6).toFixed(1).replace('.', ',') }} MB. Guárdalo en Archivos o pásalo a tu ordenador y ábrelo allí con «Traer».</p>
          <button type="button" class="act" @click="give">Guardar el archivo</button>
        </template>
      </template>
      <form v-else-if="bNaming" @submit.prevent="act(() => renameProject(oChosen!, sName), 'Nombre cambiado')">
        <input v-model="sName" type="text" maxlength="60" aria-label="Nombre del proyecto" @vue:mounted="({ el }: any) => el.select()" />
        <button type="submit" :disabled="!sName.trim()">Guardar</button>
      </form>
      <template v-else-if="!bSure">
        <p>{{ oChosen.w }} × {{ oChosen.h }} píxeles. Creado el {{ new Date(oChosen.created).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) }}.</p>
        <button type="button" class="act" @click="emit('open', oChosen!.id)">Abrir</button>
        <button type="button" class="act" @click="act(() => copyProject(oChosen!), 'Proyecto duplicado')">Duplicar</button>
        <button type="button" class="act" @click="((sName = oChosen!.name), (bNaming = true))">Cambiar el nombre</button>
        <button type="button" class="act" @click="act(() => keepAsTemplate(oChosen!), 'Guardado en Plantillas')">Guardar como plantilla</button>
        <button type="button" class="act" @click="bPacking = true">Llevar a otro dispositivo</button>
        <button type="button" class="act bad" @click="bSure = true">Borrar</button>
      </template>
      <template v-else>
        <p>Se borran el proyecto y las copias de sus fotos que guarda la app. No se puede recuperar. Las fotos de tu galería no se tocan.</p>
        <button type="button" class="act bad" @click="act(() => dropProject(oChosen!.id), 'Proyecto borrado')">Borrar «{{ oChosen.name }}»</button>
        <button type="button" class="act" @click="bSure = false">Cancelar</button>
      </template>
    </Dialog>

    <Dialog v-if="oComing" title="Traer un proyecto" @close="oComing = null">
      <p>{{ oComing.name }}. Escribe la contraseña que le pusiste.</p>
      <form @submit.prevent="unpack">
        <input v-model="sPassword" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Contraseña" :disabled="fDone >= 0" />
        <button type="submit" :disabled="!sPassword || fDone >= 0">{{ fDone >= 0 ? 'Abriendo…' : 'Abrir' }}</button>
      </form>
      <p v-if="sWrong" class="wrong" role="alert">{{ sWrong }}</p>
    </Dialog>
  </main>
</template>

<style scoped>
main { max-width: 1080px; margin: 0 auto; padding: calc(env(safe-area-inset-top) + 4px) var(--edge) calc(env(safe-area-inset-bottom) + 32px); }
header { display: flex; align-items: center; gap: 4px; min-height: 48px; margin-left: -12px; }
h1 { font-size: 1.5rem; font-weight: 750; font-stretch: 112%; letter-spacing: -0.02em; }
.empty { margin-top: 24px; max-width: 42ch; font-size: var(--t-lead); color: var(--ink-soft); }
ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 24px 14px; margin-top: 12px; }
.open { display: grid; width: 100%; text-align: left; line-height: 1.3; }
.frame { position: relative; aspect-ratio: 1; margin-bottom: 10px; background: #1e1e1e; overflow: hidden; }
.frame img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.open b { font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.open > span:last-child { font-size: 0.8125rem; color: var(--ink-soft); }
.more { min-height: 44px; font-size: var(--t-small); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
p { color: var(--ink-soft); }
.act { min-height: 52px; border-radius: var(--r-control); background: var(--ground); font-weight: 650; }
.act.bad, .wrong { color: var(--bad); }
.bring { display: flex; align-items: center; height: 44px; margin-left: auto; padding: 0 4px 0 12px; font-weight: 650; cursor: pointer; }
.bring:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: -3px; }
form { display: flex; gap: 8px; }
form input { flex: 1; min-width: 0; height: 52px; padding: 0 14px; border: 0; border-radius: var(--r-control); background: var(--ground); }
form button { padding: 0 20px; border-radius: var(--r-control); background: var(--accent); color: var(--accent-ink); font-weight: 700; }
</style>
