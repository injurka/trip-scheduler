<script setup lang="ts">
import { Icon } from '@iconify/vue'

export interface Tile {
  title: string
  value: string
  detail: string
  icon?: { body: string }
  color?: string
}
defineProps<{ items: Tile[] }>()
</script>

<template>
  <div class="tiles">
    <article v-for="item in items" :key="item.title" class="card tile" :class="item.color">
      <div class="tile-label">
        <span v-if="item.icon"><Icon :icon="item.icon" /></span>{{ item.title }}
      </div>
      <strong>{{ item.value }}</strong>
      <p>{{ item.detail }}</p>
    </article>
  </div>
</template>
