<script setup lang="ts">
import type { Overview } from '@injurka/trip-contract/admin'
import android from '@iconify-icons/mdi/android'
import apple from '@iconify-icons/mdi/apple-ios'
import app from '@iconify-icons/mdi/application-outline'
import phone from '@iconify-icons/mdi/cellphone'
import monitor from '@iconify-icons/mdi/monitor'
import web from '@iconify-icons/mdi/web'
import { Icon } from '@iconify/vue'
import { num, pct } from '~/01.shared/lib/format'
import { KitEmptyState, KitMeter } from '~/02.kit'
import { label } from '~/03.domain/telemetry'

defineProps<{ platforms: Overview['platforms'], views: number }>()
const icons: Record<string, { body: string }> = {
  'web': web,
  'mobile-web': phone,
  'tauri': monitor,
  'android': android,
  'ios': apple,
  'pwa': app,
}
</script>

<template>
  <section class="card">
    <div class="heading">
      <h2>Платформы</h2><small>По просмотрам</small>
    </div>
    <KitEmptyState v-if="!platforms.length">
      Просмотров пока нет
    </KitEmptyState>
    <div v-for="platform in platforms" :key="platform.platform" class="platform">
      <div class="platform-label">
        <strong><Icon :icon="icons[platform.platform] || app" />{{ label(platform.platform) }}</strong>
        <span>{{ num(platform.views) }} · {{ pct(platform.views, views) }}</span>
      </div>
      <KitMeter :max="views" :value="platform.views" :label="label(platform.platform)" />
      <small>Посетители {{ num(platform.visitors) }}</small>
    </div>
  </section>
</template>

<style scoped>
.platform { display: grid; gap: 7px; margin-top: 16px; font-size: 13px; overflow-wrap: anywhere; }
.platform-label { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 3px 8px; }
.platform-label strong { display: flex; align-items: center; gap: 7px; }
.platform-label svg { color: var(--blue); font-size: 17px; }
.platform-label span { color: var(--muted); }
.platform small { font-size: 11px; }
</style>
