<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { onClickOutside, onKeyStroke, useElementSize } from '@vueuse/core'
import { KitBtn } from '~/components/01.kit/kit-btn'

interface Props {
  anchor: { x: number, y: number }
  left: number
  items: { id: string, day: number, title: string, time?: string, detail?: string, icon: string }[]
  info: string
}

const props = defineProps<Props>()
const emit = defineEmits<{ close: [], choose: [id: string] }>()

const panel = ref<HTMLElement>()

const { height: panelHeight } = useElementSize(panel, undefined, { box: 'border-box' })

const host = computed(() => panel.value?.parentElement)

const { width, height } = useElementSize(host)

const placement = computed(() => {
  const { x, y } = props.anchor
  const w = Math.min(318, width.value - props.left - 24)
  const right = x + 24 + w <= width.value - 12
  const left = x - 24 - w >= props.left
  const above = y > height.value / 2
  const vertical = !left && !right
  const room = vertical ? (above ? y : height.value - y) - 36 : height.value - 24
  const h = Math.min(room, panelHeight.value)
  const top = vertical ? (above ? y - 24 - h : y + 24) : Math.max(12, Math.min(height.value - h - 12, y - h / 2))
  const side = right ? x + 24 : x - w - 24
  const offset = vertical ? Math.max(props.left, Math.min(x - w / 2, width.value - w - 12)) : side

  return { left: `${offset}px`, top: `${top}px`, width: `${w}px`, maxHeight: `${Math.min(380, room)}px` }
})

onKeyStroke('Escape', () => emit('close'))
onClickOutside(panel, () => emit('close'), { ignore: ['.pin', '.maplibregl-canvas'] })
</script>

<template>
  <section
    ref="panel"
    class="place-menu"
    :style="placement"
    role="dialog"
    aria-label="На карте"
    @wheel.stop
  >
    <header>
      <strong>{{ info ? 'GPS-трек' : 'В этой точке' }}</strong>
      <KitBtn
        variant="text"
        color="secondary"
        icon="mdi:close"
        size="xs"
        aria-label="Закрыть"
        @click="emit('close')"
      />
    </header>
    <div class="entries">
      <p v-if="info">
        {{ info }}
      </p>
      <template v-for="(item, i) in items" :key="item.id">
        <h4 v-if="item.day && item.day !== items[i - 1]?.day">
          День {{ item.day }}
        </h4>
        <KitBtn
          variant="text"
          color="secondary"
          class="entry"
          @click="emit('choose', item.id)"
        >
          <time v-if="item.time">{{ item.time }}</time>
          <Icon v-else :icon="item.icon" />
          <span><b>{{ item.title }}</b><small v-if="item.detail && item.detail !== item.title">{{ item.detail }}</small></span>
          <Icon icon="mdi:chevron-right" />
        </KitBtn>
      </template>
    </div>
  </section>
</template>

<style scoped lang="scss">
.place-menu {
  position: absolute;
  z-index: 26;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: var(--bg-primary-color);
  color: var(--fg-primary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: 18px;
  box-shadow:
    0 6px 28px #14213526,
    0 1px 5px #14213514;
  overflow: hidden;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 10px 8px 16px;
  font-size: 0.88rem;
  border-bottom: 1px solid var(--border-secondary-color);
}
.entries {
  overflow: auto;
  overscroll-behavior: contain;
  padding: 4px 6px 8px;
  scrollbar-width: thin;
  @supports selector(::-webkit-scrollbar) {
    scrollbar-width: auto;
    &::-webkit-scrollbar {
      display: block;
      width: 8px;
      height: 8px;
    }
  }
}
h4 {
  margin: 9px 10px 4px;
  font-size: 0.72rem;
  color: var(--fg-secondary-color);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.entry {
  display: flex;
  height: auto;
  min-height: 46px;
  box-sizing: border-box;
  width: 100%;
  padding: 10px;
  border-radius: 10px;
  text-align: left;
}
.entry :deep(.kit-btn-content) {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr) 14px;
  gap: 9px;
  align-items: start;
  white-space: normal;
  width: 100%;
  line-height: 1.35;
}
time {
  color: var(--fg-accent-color);
  font-variant-numeric: tabular-nums;
  font-size: 0.8rem;
}
b,
small {
  display: block;
  overflow-wrap: anywhere;
}
b {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--fg-primary-color);
}
small,
p {
  margin-top: 3px;
  font-size: 0.77rem;
  font-weight: 400;
  color: var(--fg-secondary-color);
}
p {
  padding: 8px 10px;
}
</style>
