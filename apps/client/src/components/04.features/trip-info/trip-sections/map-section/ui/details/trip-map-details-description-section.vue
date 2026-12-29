<script setup lang="ts">
import type { ActivitySectionText } from '~/shared/types/models/activity'
import { KitMarkdownViewer } from '~/components/01.kit/kit-markdown-viewer'

interface Props {
  section: ActivitySectionText
}

defineProps<Props>()
</script>

<template>
  <KitMarkdownViewer class="description-section" :markdown="section.text" />
</template>

<style scoped lang="scss">
.description-section {
  color: color-mix(in srgb, var(--fg-primary-color) 80%, var(--fg-secondary-color));

  :deep(ul),
  :deep(ol) {
    padding-block: 0;
    padding-inline-end: 0;
  }

  :deep(.kit-markdown-viewer__content > ul:only-child:has(> li:only-child)) {
    padding: 0;
    list-style: none;
  }

  :deep(li::marker) {
    color: var(--fg-accent-color);
  }

  :deep(strong) {
    color: var(--fg-primary-color);
    font-weight: 600;
  }

  @media (max-width: 768px) {
    font-size: 0.875rem;
  }
}
</style>
