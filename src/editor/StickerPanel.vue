<script setup lang="ts">
/* What is cut out of a photo: of this one or of another. What is put on the photo stays; what is only in the tray goes
   away when the project is closed. */
import { computed } from 'vue'
import { addLayer, changeLayer, copyOf, freeName, type StickerLayer } from '../project/model'
import { CUT_SHADOW, DRESSES, marginFor, newSticker, type Dress } from '../sticker/sticker'
import Icon from '../ui/Icon.vue'
import { useDesk, useSession, type Trimmed } from './desk'
import Dials, { type RoundDial } from './Dials.vue'
import { PHOTO_TYPES } from '../ui/picking'

const emit = defineEmits<{ cut: [File | null]; photos: [File[]] }>()
const oSession = useSession()
const oDesk = useDesk()
const oSticker = computed<StickerLayer | null>(() => (oSession.layer.value?.kind === 'sticker' ? oSession.layer.value : null))

function pick(oEvent: Event, take: (aFiles: File[]) => void): void {
  const oInput = oEvent.target as HTMLInputElement
  const aFiles = [...(oInput.files ?? [])]
  oInput.value = ''
  if (aFiles.length) take(aFiles)
}
function putAgain(oOne: Trimmed): void {
  const oDoc = oSession.doc.value
  const oNew = newSticker(freeName(oDoc, 'Sticker'), oOne, oDesk.dress, oDoc)
  oSession.edit(addLayer(oDoc, oNew), 'Poner un sticker')
  oSession.selected.value = oNew.id
}

/** Back to where the next one comes from. */
function letGo(): void {
  oSession.selected.value = oSession.doc.value.layers.find(({ kind: sKind }) => sKind === 'photo')?.id ?? ''
}

function dress(oChange: Dress, sLabel: string, sJoin = ''): void {
  const oOne = oSticker.value
  if (!oOne) return
  oDesk.dress = oChange
  oSession.edit(changeLayer(oSession.doc.value, oOne.id, { dress: oChange, margin: marginFor(oChange, oOne.ratio) }), sLabel, sJoin && `dress ${oOne.id} ${sJoin}`)
}
const oDress = computed<Dress>(() => oSticker.value?.dress ?? {})
const isDress = (oOne: Dress): boolean => !!oOne.outline === !!oDress.value.outline && !!oOne.shadow === !!oDress.value.shadow
const aDials = computed<RoundDial[]>(() => {
  const { outline: oOutline, shadow: oShadow } = oDress.value
  return [
    { id: 'width', name: 'Contorno', value: oOutline?.width ?? 0, min: 0, rest: 22 },
    ...(oOutline ? [{ id: 'edge', name: 'Su color', colour: oOutline.colour }] : []),
    { id: 'opacity', name: 'Sombra', value: oShadow?.opacity ?? 0, min: 0, rest: 45 },
    ...(oShadow ? [{ id: 'blur', name: 'Desenfoque', value: oShadow.blur, min: 0, rest: 30 }, { id: 'far', name: 'Distancia', value: oShadow.far, min: 0, rest: 12 }, { id: 'angle', name: 'Dirección', value: oShadow.angle, min: -180, max: 180, rest: 90, unit: '°' }, { id: 'shade', name: 'Su color', colour: oShadow.colour }] : []),
    { id: 'mirror', name: 'Espejo', icon: 'mirror', on: !!oSticker.value?.place.flipX },
    { id: 'copy', name: 'Duplicar', icon: 'copy' },
  ]
})
function set(sId: string, value: number | string): void {
  const { outline: oOutline, shadow: oShadow } = oDress.value
  if (sId === 'width' || sId === 'edge') return dress({ ...oDress.value, outline: sId === 'width' && !value ? undefined : { colour: '#ffffff', width: 22, ...oOutline, [sId === 'width' ? 'width' : 'colour']: value } }, 'Contorno', sId)
  dress({ ...oDress.value, shadow: sId === 'opacity' && !value ? undefined : { ...CUT_SHADOW, ...oShadow, [sId === 'shade' ? 'colour' : sId]: value } }, 'Sombra', sId)
}
function act(sId: string): void {
  const oOne = oSticker.value
  if (!oOne) return
  const oDoc = oSession.doc.value
  if (sId === 'mirror') return oSession.edit(changeLayer(oDoc, oOne.id, { place: { ...oOne.place, flipX: !oOne.place.flipX } }), 'Voltear')
  const oCopy = copyOf(oOne)
  oSession.edit(addLayer(oDoc, { ...oCopy, name: freeName(oDoc, oCopy.name) }, oOne.id), 'Duplicar el sticker')
  oSession.selected.value = oCopy.id
}
</script>

<template>
  <section class="stickers" aria-label="Stickers">
    <template v-if="oSticker">
      <div class="strip tabs">
        <button type="button" class="lead" @click="letGo"><Icon name="plus" :size="18" />Otro</button>
        <div role="radiogroup" aria-label="Alrededor" class="same"><button v-for="oOne in DRESSES" :key="oOne.id" type="button" role="radio" :aria-checked="isDress(oOne.dress)" @click="dress(oOne.dress, `Sticker: ${oOne.name.toLowerCase()}`)">{{ oOne.name }}</button></div>
      </div>
      <Dials shelf="sticker" :dials="aDials" @change="set" @colour="set" @act="act" @done="oSession.settle()" />
    </template>
    <template v-else>
      <div class="strip chips from">
        <button type="button" class="chip on" @click="emit('cut', null)"><Icon name="sticker" :size="19" />Recortar esta foto</button>
        <label class="chip"><input class="only-read" type="file" :accept="PHOTO_TYPES" @change="pick($event, (aFiles) => emit('cut', aFiles[0]))" />Otra foto</label>
        <label class="chip"><input class="only-read" type="file" :accept="PHOTO_TYPES" multiple @change="pick($event, (aFiles) => emit('photos', aFiles))" />Sin recortar</label>
      </div>
      <template v-if="oDesk.tray.length">
        <div class="strip tray" aria-label="Recortes">
          <button v-for="(oOne, i) in oDesk.tray" :key="oOne.cut" type="button" :aria-label="`Poner el recorte ${i + 1}`" @click="putAgain(oOne)"><img :src="oOne.thumb" alt="" /></button>
        </div>
        <p class="hint">Estos recortes se borran al cerrar el proyecto.</p>
      </template>
      <p v-else class="hint">Recorta algo de una foto y ponlo encima como una pegatina.</p>
    </template>
  </section>
</template>

<style scoped>
.same { display: contents; }
.stickers { display: flex; flex-direction: column; min-height: 172px; }
.from { height: 52px; padding-top: 4px; }
.tray { flex: none; gap: 8px; height: 88px; padding: 4px 14px; }
.tray button { flex: none; display: grid; place-items: center; width: 80px; height: 80px; border-radius: var(--r-control); background: #454545; }
.tray img { max-width: 68px; max-height: 68px; }
@media (min-width: 1000px) {
  .stickers { min-height: 0; }
  .from { height: auto; padding: 0 0 4px; }
  .tray { flex-wrap: wrap; height: auto; padding: 8px 0; }
}
</style>
