<script setup lang="ts">
/* The layers in a row, the one in front first. Each one shows what it has, and it is taken to another place by holding it. */
import { computed, nextTick, onMounted, watch } from 'vue'
import Icon from '../ui/Icon.vue'
import { calm } from '../ui/calm'
import { useDesk, useSession } from './desk'
import { iconOf, sayOf, useShelf } from './shelf'

const { adding } = defineProps<{ adding: boolean }>()
const emit = defineEmits<{ add: [] }>()
const oSession = useSession()
const oDesk = useDesk()
const { shelf, tiles, urlOf, touch, isChosen, isFree, held, ghost, press, move, letGo } = useShelf(true)
const oLifted = computed(() => tiles.value.find(({ key: sKey }) => sKey === held.value))

const see = async (): Promise<void> => {
  await nextTick()
  shelf.value?.querySelector('[data-on]')?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: calm() ? 'auto' : 'smooth' })
}
onMounted(see)
watch([oSession.selected, () => oDesk.unfolded], see)
</script>

<template>
  <div ref="shelf" class="strip shelf" role="group" aria-label="Capas, de delante a atrás" @pointermove="move" @pointerup="letGo" @pointercancel="letGo" @contextmenu.prevent>
    <button type="button" class="tile add" :aria-pressed="adding" @click="emit('add')"><span class="face"><Icon name="plus" :size="24" /></span><span class="name">Añadir</span></button>
    <TransitionGroup name="slide">
      <template v-for="oTile in tiles" :key="oTile.key">
        <span v-if="oTile.kind === 'end'" class="end" :data-tile="oTile.key" aria-hidden="true" />
        <button v-else type="button" class="tile" :class="{ group: oTile.kind === 'group', open: oTile.kind === 'group' && oTile.open, inside: oTile.kind === 'layer' && oTile.inside, held: held === oTile.key, out: oTile.kind === 'group' ? oTile.group.hidden : oTile.layer.hidden, shut: oDesk.gather && !isFree(oTile) }" :data-tile="oTile.key" :data-on="!oDesk.gather && oSession.selected.value === oTile.key ? '' : undefined" :aria-label="sayOf(oTile)" :aria-pressed="oDesk.gather ? isChosen(oTile) : oSession.selected.value === oTile.key" :aria-expanded="oTile.kind === 'group' ? oTile.open : undefined" @pointerdown="press($event, oTile)" @click="touch(oTile)">
          <span class="face" :class="{ bare: !urlOf(oTile) || (oTile.kind === 'layer' && oTile.layer.kind !== 'photo') }" :style="urlOf(oTile) ? { backgroundImage: `url(${urlOf(oTile)})` } : undefined">
            <Icon v-if="!urlOf(oTile)" :name="oTile.kind === 'group' ? 'folder' : iconOf(oTile.layer)" :size="22" />
            <i v-if="oTile.kind === 'group' ? oTile.group.hidden : oTile.layer.hidden" class="mark left"><Icon name="eyeOff" :size="12" :weight="2.4" /></i>
            <i v-if="oTile.kind === 'group' ? oTile.group.locked : oTile.layer.locked" class="mark"><Icon name="locked" :size="12" :weight="2.4" /></i>
            <i v-if="oDesk.gather && isFree(oTile)" class="tick" :class="{ yes: isChosen(oTile) }"><Icon v-if="isChosen(oTile)" name="tick" :size="13" :weight="3.2" /></i>
          </span>
          <span class="name">{{ oTile.kind === 'group' ? oTile.group.name : oTile.layer.name }}</span>
        </button>
      </template>
    </TransitionGroup>
    <span v-if="oLifted && oLifted.kind !== 'end'" class="ghost" aria-hidden="true" :style="{ backgroundImage: urlOf(oLifted) ? `url(${urlOf(oLifted)})` : undefined, transform: `translate(${ghost.x}px, ${ghost.y}px) translate(-50%, -78%)` }"><Icon v-if="!urlOf(oLifted)" :name="oLifted.kind === 'group' ? 'folder' : iconOf(oLifted.layer)" :size="24" /></span>
  </div>
</template>

<style scoped>
.shelf { position: relative; height: 78px; padding: 5px 14px 0; gap: 0; }
.tile { position: relative; flex: none; width: 62px; height: 70px; display: flex; flex-direction: column; align-items: center; gap: 6px; }
.face { position: relative; display: grid; place-items: center; width: 50px; height: 50px; background: #4a4a4a center / cover no-repeat; color: #e4e4e4; }
.face.bare { background-size: contain; background-color: #585858; }
.name { width: 100%; padding: 0 3px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; font-size: 0.75rem; font-stretch: 84%; color: #c8c8c8; }
.tile[aria-pressed='true'] .face { outline: 2px solid #fff; outline-offset: 2px; }
.tile[aria-pressed='true'] .name { color: #fff; font-weight: 700; }
.add .face { background: none; box-shadow: inset 0 0 0 1px #6a6a6a; color: #fff; }
.add[aria-pressed='true'] .face { outline: none; box-shadow: none; background: #f2f2f2; color: #1a1a1a; }
.out .face { color: #9a9a9a; }
.out .face::before { content: ''; position: absolute; inset: 0; background: rgb(30 30 30 / 0.66); }
.shut { opacity: 0.35; }
.held .face { opacity: 0.25; }
/* A group is a pile, and open it is a tray with what there was in it */
.group .face::after { content: ''; position: absolute; left: 4px; right: 4px; top: -4px; height: 4px; background: #6e6e6e; box-shadow: 0 -1px 0 #1e1e1e; }
.open, .inside, .end { background: #333; }
.open { border-radius: 6px 0 0 6px; }
.end { flex: none; width: 10px; height: 70px; border-radius: 0 6px 6px 0; }
.mark { position: absolute; right: 2px; bottom: 2px; display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; background: rgb(20 20 20 / 0.78); color: #fff; }
.mark.left { right: auto; left: 2px; }
.tick { position: absolute; right: -6px; top: -6px; display: grid; place-items: center; width: 22px; height: 22px; border: 2px solid #1e1e1e; border-radius: 50%; background: #8a8a8a; color: var(--accent-ink); }
.tick.yes { background: var(--accent); }
.ghost { position: fixed; z-index: 20; left: 0; top: 0; display: grid; place-items: center; color: #e4e4e4; width: 58px; height: 58px; background: #585858 center / cover no-repeat; outline: 2px solid var(--accent); box-shadow: 0 8px 20px rgb(0 0 0 / 0.5); pointer-events: none; }
.slide-move { transition: transform var(--quick) var(--ease); }
.held.slide-move { transition: none; }
</style>
