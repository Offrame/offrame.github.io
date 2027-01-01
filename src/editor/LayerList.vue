<script setup lang="ts">
/* On a wide screen there is room for all that is said of each layer, one under another with the one in front at the top. */
import { ref } from 'vue'
import type { Tile } from '../project/groups'
import Icon from '../ui/Icon.vue'
import IconButton from '../ui/IconButton.vue'
import { useDesk, useSession } from './desk'
import { detailOf, iconOf, useShelf } from './shelf'

const emit = defineEmits<{ name: [Tile, string]; toggle: [Tile, 'hidden' | 'locked'] }>()
const oSession = useSession()
const oDesk = useDesk()
const { tiles, urlOf, touch, isChosen, isFree, held, grab, move, letGo } = useShelf(false)
const sNaming = ref('')
const ownOf = (oTile: Tile): { name: string; hidden: boolean; locked: boolean } => (oTile.kind === 'layer' ? oTile.layer : oTile.group)
function rename(oTile: Tile, oEvent: Event): void {
  if (sNaming.value) emit('name', oTile, (oEvent.target as HTMLInputElement).value)
  sNaming.value = ''
}
defineExpose({ name: (sKey: string) => (sNaming.value = sKey) })
</script>

<template>
  <ul ref="shelf" class="list" @pointermove="move" @pointerup="letGo" @pointercancel="letGo">
    <TransitionGroup name="slide">
      <template v-for="oTile in tiles" :key="oTile.key">
        <li v-if="oTile.kind === 'end'" class="end" :data-tile="oTile.key" aria-hidden="true" />
        <li v-else :data-tile="oTile.key" :class="{ on: oDesk.gather ? isChosen(oTile) : oSession.selected.value === oTile.key, held: held === oTile.key, dim: ownOf(oTile).hidden, inside: oTile.kind === 'layer' && oTile.inside, open: oTile.kind === 'group' && oTile.open, shut: oDesk.gather && !isFree(oTile) }">
          <IconButton :icon="ownOf(oTile).hidden ? 'eyeOff' : 'eye'" :size="20" :label="`${ownOf(oTile).hidden ? 'Mostrar' : 'Ocultar'} ${ownOf(oTile).name}`" @click="emit('toggle', oTile, 'hidden')" />
          <input v-if="sNaming === oTile.key" type="text" class="name" aria-label="Nombre de la capa" maxlength="40" :value="ownOf(oTile).name" @vue:mounted="({ el }: any) => (el.focus(), el.select())" @keydown.enter="($event.target as HTMLInputElement).blur()" @keydown.esc.stop="sNaming = ''" @blur="rename(oTile, $event)" />
          <button v-else type="button" class="pick" :aria-pressed="oDesk.gather ? isChosen(oTile) : oSession.selected.value === oTile.key" :aria-expanded="oTile.kind === 'group' ? oTile.open : undefined" @click="touch(oTile)" @dblclick="sNaming = oTile.key">
            <span class="thumb" :class="{ bare: oTile.kind === 'group' || oTile.layer.kind !== 'photo' }" :style="urlOf(oTile) ? { backgroundImage: `url(${urlOf(oTile)})` } : undefined"><Icon v-if="!urlOf(oTile)" :name="oTile.kind === 'group' ? 'folder' : iconOf(oTile.layer)" :size="18" /></span>
            <span class="words"><b>{{ ownOf(oTile).name }}</b><span v-if="oTile.kind === 'group'">{{ oTile.layers.length === 1 ? '1 capa' : `${oTile.layers.length} capas` }}{{ oTile.group.opacity < 100 ? `, ${oTile.group.opacity} %` : '' }}</span><span v-else-if="detailOf(oTile.layer)">{{ detailOf(oTile.layer) }}</span></span>
            <Icon v-if="oTile.kind === 'group'" name="next" :size="18" class="fold" />
          </button>
          <IconButton :class="{ kept: ownOf(oTile).locked }" :icon="ownOf(oTile).locked ? 'locked' : 'unlocked'" :size="19" :label="`${ownOf(oTile).locked ? 'Desbloquear' : 'Bloquear'} ${ownOf(oTile).name}`" @click="emit('toggle', oTile, 'locked')" />
          <span class="grip" aria-hidden="true" @pointerdown="grab($event, oTile)"><Icon name="grip" :size="19" /></span>
        </li>
      </template>
    </TransitionGroup>
  </ul>
</template>

<style scoped>
.list { position: relative; margin: 0 -8px; }
li { position: relative; display: flex; align-items: center; height: 52px; border-radius: var(--r-control); }
li.inside, li.end { margin-left: 18px; border-radius: 0; box-shadow: inset 2px 0 0 #5c5c5c; }
li.end { height: 8px; }
li.on { background: var(--well); }
li.held { outline: 2px solid var(--accent); outline-offset: -2px; z-index: 1; }
li.dim .pick { opacity: 0.55; }
li.shut { opacity: 0.4; }
.pick { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; height: 100%; text-align: left; }
.thumb { flex: none; display: grid; place-items: center; width: 36px; height: 36px; background: #4a4a4a center / cover no-repeat; color: #fff; }
.thumb.bare { background-size: contain; background-color: #585858; }
.words { flex: 1; min-width: 0; display: grid; line-height: 1.2; }
.words > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.words b { font-weight: 600; }
.words span { font-size: 0.8125rem; color: var(--ink-soft); }
.fold { transition: rotate var(--quick); color: var(--ink-soft); }
.open .fold { rotate: 90deg; }
input.name { flex: 1; min-width: 0; height: 40px; padding: 0 10px; border: 0; border-radius: var(--r-control); background: #111; font-size: 1rem; }
.kept { color: var(--accent-soft); }
.grip { display: grid; place-items: center; width: 40px; height: 100%; color: #9a9a9a; cursor: grab; touch-action: none; }
.slide-move { transition: transform var(--quick) var(--ease); }
</style>
