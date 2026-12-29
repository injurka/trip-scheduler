<script setup lang="ts">
import type { Actor, Visitor } from '@injurka/trip-contract/admin'
import application from '@iconify-icons/mdi/application-outline'
import earth from '@iconify-icons/mdi/earth'
import translate from '@iconify-icons/mdi/translate'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { date } from '~/01.shared/lib/format'
import { KitCopy } from '~/02.kit'
import { label } from '~/03.domain/telemetry'
import VisitorAvatar from './avatar.vue'
import VisitorDevice from './device.vue'
import { deviceTime, languageName } from './environment'
import VisitorLocation from './location.vue'

const props = defineProps<{ actor: Actor, visitor?: Visitor | null }>()
const guest = computed(() => props.actor.kind === 'guest')
const env = computed(() => props.visitor?.environment)
</script>

<template>
  <div class="heading">
    <div class="identity">
      <VisitorAvatar v-if="visitor" :visitor="visitor" large />
      <div>
        <div class="name">
          <h2>{{ guest ? 'Гость' : visitor?.name || 'Аккаунт' }}</h2>
          <span v-if="!guest && visitor?.name">Аккаунт</span>
        </div>
        <div class="identifier">
          <code>{{ guest ? 'Guest ID' : 'User ID' }} · {{ actor.id }}</code>
          <KitCopy :value="actor.id" />
        </div>
      </div>
    </div>
    <slot />
  </div>
  <dl v-if="env" class="environment">
    <div>
      <dt>Устройство</dt>
      <dd><VisitorDevice :environment="env" /></dd>
    </div>
    <div v-if="env.geo" class="last-place">
      <dt>Последнее место по IP · <a class="link" href="https://db-ip.com/" target="_blank" rel="noopener noreferrer">DB-IP</a></dt>
      <dd>
        <VisitorLocation :geo="env.geo" />
        <time v-if="env.geo.observedAt" :datetime="env.geo.observedAt">{{ date(env.geo.observedAt) }} UTC</time>
      </dd>
    </div>
    <div v-if="env.timeZone">
      <dt>Часовой пояс устройства</dt>
      <dd>
        <Icon :icon="earth" />
        <span>{{ env.timeZone }}<small>{{ deviceTime(env) }}</small></span>
      </dd>
    </div>
    <div v-if="env.language">
      <dt>Язык браузера</dt>
      <dd><Icon :icon="translate" />{{ languageName(env.language) }}</dd>
    </div>
    <div v-if="env.screen">
      <dt>Последний экран</dt>
      <dd>
        <Icon :icon="application" />
        <span>{{ label(env.screen) }}<small>{{ date(env.observedAt) }} UTC</small></span>
      </dd>
    </div>
  </dl>
</template>

<style scoped>
.identity, .name, .identifier, dd { display: flex; align-items: center; gap: 8px; min-width: 0; }
.identity { gap: 14px; max-width: 100%; }
.identity > div { min-width: 0; }
.identifier { display: grid; grid-template-columns: minmax(0, auto) auto; justify-content: start; gap: 2px 6px; }
.name { flex-wrap: wrap; }
.name h2 { font-size: 21px; }
.name span { font-size: 11px; font-weight: 550; color: var(--link); background: var(--accent-soft); padding: 3px 8px; border-radius: 6px; }
.environment {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(170px, 100%), 1fr));
  gap: 14px 20px;
  padding-block: 15px;
  margin-block: 16px;
  border-block: 1px solid var(--line);
  overflow-wrap: anywhere;
}
dt { font-size: 12px; color: var(--muted); margin-bottom: 5px; }
dd { font-size: 14px; }
dd svg { font-size: 18px; color: var(--muted); }
.last-place dd { align-items: start; flex-direction: column; gap: 3px; }
.last-place time { font-size: 12px; color: var(--muted); }
small { font-weight: 430; }
@container (max-width: 739px) {
  .environment { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 520px) {
  .name h2 { font-size: 18px; }
  .identity { gap: 10px; }
  code { font-size: 10px; }
  .environment { gap: 14px 10px; }
  dd { font-size: 13px; gap: 5px; }
  dt, small { font-size: 11px; }
  dd :deep(svg) { display: none; }
}
</style>
