<script lang="ts" setup>
import { AppFooter } from '~/components/02.shared/app-footer'
import { AppHeader } from '~/components/02.shared/app-header'
import { BackgroundEffects } from '~/components/02.shared/background-effects'
import { OfflineBanner } from '~/components/02.shared/offline-banner'
import { ThemeManager } from '~/components/02.shared/theme-manager'
</script>

<template>
  <!-- eslint-disable vue/no-multiple-template-root -->
  <AppHeader>
    <template #center>
      <OfflineBanner />
    </template>
  </AppHeader>

  <main class="main">
    <div class="main-content">
      <slot />
    </div>

    <BackgroundEffects />

    <AppFooter />
  </main>

  <ThemeManager />
</template>

<style scoped lang="scss">
.main {
  display: flex;
  flex-direction: column;
  flex: 1;
  position: relative;
  overflow-x: clip;
  min-height: 100dvh;
  box-sizing: border-box;

  @media (max-width: 768px) {
    background-color: var(--bg-primary-color);
  }

  &:has(.is-map-mode) {
    height: 100dvh;
    max-height: 100dvh;
    overflow: hidden;

    :deep(.app-footer) {
      display: none;
    }
  }
}

:global(.is-mobile-app .main),
:global(.is-tauri .main) {
  background-color: var(--bg-primary-color);
}

.main-content {
  height: 100%;
  display: flex;
  flex-grow: 1;
  padding-inline: var(--safe-area-inset-left) var(--safe-area-inset-right);

  // Хедер и футер absolute/fixed (вне потока) — отступы от них лежат на корне страницы
  // (.content-wrapper): фон страницы тянется до краев под хедером и футером,
  // контент начинается и заканчивается с безопасными отступами. !important
  // перебивает scoped padding страниц (специфичность ничья 0,2,0, порядок в бандле ненадёжен)
  > :deep(.content-wrapper) {
    padding-top: calc(var(--header-height) + var(--safe-area-inset-top)) !important;
    padding-bottom: calc(var(--footer-height) + var(--safe-area-inset-bottom) + 16px) !important;

    // Полноэкранный режим карты — в вебе отступ не нужен, но в Tauri он обязателен
    &.is-map-mode {
      padding-top: 0 !important;
      padding-bottom: 0 !important;
    }
  }
}

:global(.is-tauri .main-content > .content-wrapper.is-map-mode) {
  padding-top: calc(var(--header-height) + var(--safe-area-inset-top)) !important;
}
</style>
