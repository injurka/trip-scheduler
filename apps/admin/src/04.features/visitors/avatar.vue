<script setup lang="ts">
import type { Visitor } from '@injurka/trip-contract/admin'
import account from '@iconify-icons/mdi/account-outline'
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'
import { avatarImage } from '~/00.infrastructure'

const props = defineProps<{
  visitor: Pick<Visitor, 'userId' | 'guestId' | 'name' | 'avatarUrl'>
  large?: boolean
}>()
const failed = ref<string>()
const image = computed(() => props.visitor.userId ? avatarImage(props.visitor.avatarUrl) : undefined)
const initials = computed(() => props.visitor.name?.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase())

// A small mirrored mosaic lets an anonymous visitor be recognised across reports without a photo.
const mosaic = computed(() => {
  const id = props.visitor.guestId
  if (!id)
    return
  const seed = Number.parseInt(id.slice(0, 8), 16)
  const cells = Array.from({ length: 25 }, (_, i) => {
    const row = Math.floor(i / 5)
    const col = Math.abs(i % 5 - 2)
    return ((seed >>> (row * 3 + col)) & 1) === 1 || i === 12
  })
  return { cells, tone: ['blue', 'green', 'gold', 'rose'][seed >>> 30] }
})
</script>

<template>
  <span class="avatar" :class="[mosaic?.tone, { large }]" aria-hidden="true">
    <span v-if="mosaic" class="mosaic">
      <i v-for="(filled, index) in mosaic.cells" :key="index" :class="{ filled }" />
    </span>
    <img
      v-else-if="image && failed !== image" :key="image" :src="image"
      alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="failed = image"
    >
    <span v-else-if="initials" :data-initials="initials" />
    <Icon v-else :icon="account" />
  </span>
</template>

<style scoped>
.avatar {
  --tone: var(--link);
  --diameter: 40px;
  width: var(--diameter);
  height: var(--diameter);
  display: grid;
  place-items: center;
  flex: none;
  border-radius: 50%;
  overflow: hidden;
  color: var(--tone);
  background: color-mix(in srgb, var(--tone) 12%, var(--page));
  font-size: calc(var(--diameter) * .38);
  font-weight: 650;
}
.large { --diameter: 56px; }
.blue { --tone: color-mix(in srgb, var(--blue) 78%, var(--ink)); }
.gold { --tone: color-mix(in srgb, var(--sand) 78%, var(--ink)); }
.rose { --tone: color-mix(in srgb, var(--danger) 78%, var(--ink)); }
.mosaic { display: grid; grid-template-columns: repeat(5, 1fr); gap: 1px; width: 57%; height: 57%; }
.filled { background: currentColor; border-radius: 25%; }
[data-initials]::before { content: attr(data-initials); }
img { width: 100%; height: 100%; object-fit: cover; }
svg { font-size: 1.4em; }
@media (max-width: 520px) {
  .large { --diameter: 46px; }
}
</style>
