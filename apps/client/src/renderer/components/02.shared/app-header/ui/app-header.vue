<script lang="ts" setup>
import { Icon } from '@iconify/vue'
import { DropdownMenuItem } from 'reka-ui'
import { useRoute, useRouter } from 'vue-router'
import { KitAvatar } from '~/components/01.kit/kit-avatar'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { ProfileDrawer } from '~/components/02.shared/profile-drawer'
import { ThemePopover } from '~/components/02.shared/theme-manager'
import { useAppStore } from '~/shared/composables/use-store'
import { AppRouteNames, AppRoutePaths } from '~/shared/constants/routes'
import { isMobileApp } from '~/shared/lib/env'

interface Props {
  floating?: boolean
  startInset?: string
}

defineProps<Props>()

const router = useRouter()
const route = useRoute()
const appStore = useAppStore(['auth', 'layout'])

const isProfileDrawerOpen = ref(false)
const isNavMenuOpen = ref(false)
const isScrolled = ref(false)
const isScrolling = ref(false)
let scrollTimeout: ReturnType<typeof setTimeout> | null = null
const isHeaderVisible = ref(true)
const lastScrollY = ref(0)
const isSmallScreen = ref(false)
const navItems = [
  {
    id: 'trips',
    label: 'Приключения',
    desc: 'Ваши планы и маршруты',
    icon: 'mdi:map-outline',
    color: 'var(--fg-accent-color)',
  },
  // {
  //   id: 'activity-map',
  //   label: 'Карта активностей',
  //   desc: 'Планируйте дела на карте',
  //   icon: 'mdi:map-marker-radius',
  //   color: '#00bcd4',
  // },
  {
    id: 'posts',
    label: 'Посты',
    desc: 'Заметки и истории',
    icon: 'mdi:image-text',
    color: '#8e44ad',
  },
  {
    id: 'links',
    label: 'Полезное',
    desc: 'Сервисы для туристов',
    icon: 'mdi:link-variant',
    color: '#27ae60',
  },
]
const activeRouteChecks: Record<string, () => boolean> = {
  trips: () => route.path === '/' || route.path.startsWith('/trip') || route.name === AppRouteNames.TripList || route.name === AppRouteNames.TripInfo,
  posts: () => route.path.startsWith('/post') || route.name === AppRouteNames.PostList || route.name === AppRouteNames.PostDetails || route.name === AppRouteNames.PostCreate,
  links: () => route.name === AppRouteNames.UsefulLinks || route.path.startsWith('/useful-links'),
  blog: () => route.path.startsWith('/blog') || route.name === AppRouteNames.BlogList || route.name === AppRouteNames.BlogArticle,
}

watch(isHeaderVisible, isVisible => appStore.layout.setHeaderVisibility(isVisible))

function isItemActive(item: typeof navItems[0]): boolean {
  return activeRouteChecks[item.id]?.() ?? false
}
function handleNavigation(item: typeof navItems[0]) {
  switch (item.id) {
    case 'trips':
      router.push({ name: AppRouteNames.TripList })
      break
    case 'activity-map':
      router.push({ name: AppRouteNames.ActivityMap })
      break
    case 'posts':
      router.push({ name: AppRouteNames.PostList })
      break
    case 'links':
      router.push({ name: AppRouteNames.UsefulLinks })
      break
    case 'blog':
      router.push({ name: AppRouteNames.BlogList })
      break
  }

  isNavMenuOpen.value = false
}
function checkScreenSize() {
  isSmallScreen.value = window.innerWidth < 1400
}
function goToSignIn() {
  router.push({
    path: AppRoutePaths.Auth.SignIn,
    query: { returnUrl: route.fullPath },
  })
}
function openAccount() {
  isNavMenuOpen.value = false

  if (appStore.auth.isAuthenticated)
    handleClickProfile()
  else
    goToSignIn()
}
function handleClickProfile() {
  if (appStore.auth.isAuthenticated)
    isProfileDrawerOpen.value = true
}

onMounted(() => {
  let ticking = false

  const handleScroll = () => {
    if (isNavMenuOpen.value) {
      isNavMenuOpen.value = false
    }

    if (!ticking) {
      requestAnimationFrame(() => {
        const currentScrollY = window.scrollY

        isScrolling.value = true

        if (scrollTimeout) {
          clearTimeout(scrollTimeout)
        }

        scrollTimeout = setTimeout(() => {
          isScrolling.value = false
        }, 150)

        if (currentScrollY > lastScrollY.value && currentScrollY > 100) {
          isHeaderVisible.value = false
        }
        else if (currentScrollY < lastScrollY.value || currentScrollY <= 100) {
          isHeaderVisible.value = true
        }

        isScrolled.value = currentScrollY > 10
        lastScrollY.value = currentScrollY
        ticking = false
      })
      ticking = true
    }
  }
  window.addEventListener('scroll', handleScroll, { passive: true })
  onUnmounted(() => {
    window.removeEventListener('scroll', handleScroll)

    if (scrollTimeout) {
      clearTimeout(scrollTimeout)
    }
  })
})
onMounted(() => {
  checkScreenSize()
  window.addEventListener('resize', checkScreenSize)
  onUnmounted(() => {
    window.removeEventListener('resize', checkScreenSize)
  })
})
</script>

<template>
  <div v-if="isMobileApp" class="header-system-bar" aria-hidden="true" />
  <header
    class="header"
    :class="{
      'header--scrolled': isScrolled,
      'header--hidden': !isHeaderVisible,
      'header--small-screen': isSmallScreen,
      'header--mobile-app': isMobileApp,
      'header--scrolling': isScrolling,
      'header--floating': floating,
      'header--inset': startInset,
    }"
  >
    <!-- Топографический узор и фоновый градиент в зоне системного бара только в Tauri APK -->
    <div v-if="isMobileApp" class="header-topo-bg" aria-hidden="true">
      <svg
        class="topo-pattern-svg"
        viewBox="0 0 1440 160"
        preserveAspectRatio="xMidYMid slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <g
          fill="none"
          stroke="currentColor"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <!-- Контурные изолинии высот -->
          <path stroke-width="1" d="M -20,145 C 200,165 300,110 490,130 C 670,155 800,95 1030,120 C 1240,145 1380,110 1460,135" />
          <path stroke-width="1" d="M -20,120 C 180,140 320,80 500,105 C 680,130 820,70 1020,95 C 1220,120 1360,85 1460,110" />
          <path stroke-width="1.8" d="M -20,95 C 160,115 340,60 510,80 C 690,105 840,45 1010,70 C 1200,95 1340,65 1460,85" />
          <path stroke-width="1" d="M -20,70 C 140,85 360,40 520,55 C 700,75 860,25 1000,45 C 1180,70 1320,45 1460,60" />
          <path stroke-width="1.8" d="M -20,45 C 120,60 380,20 530,30 C 710,50 880,10 990,25 C 1160,45 1300,25 1460,40" />
          <path stroke-width="1" d="M -20,25 C 100,35 240,5 390,10 C 540,15 700,30 850,5 C 1000,5 1150,25 1300,10 C 1380,5 1420,15 1460,20" />

          <!-- Замкнутые контуры высот (вершины и холмы) -->
          <path stroke-width="1.5" d="M 330,65 C 380,50 430,50 470,65 C 440,80 360,80 330,65 Z" />
          <path stroke-width="1.2" d="M 355,65 C 385,55 415,55 445,65 C 425,75 375,75 355,65 Z" />
          <path stroke-width="1.5" d="M 820,40 C 860,25 910,25 940,40 C 920,55 850,55 820,40 Z" />
          <path stroke-width="1.2" d="M 845,40 C 865,30 895,30 915,40 C 900,48 860,48 845,40 Z" />
          <path stroke-width="1" d="M 80,45 C 180,45 220,15 320,15 C 420,15 460,40 560,40" />
          <path stroke-width="1" d="M 720,35 C 800,10 880,5 960,25 C 1040,45 1100,20 1180,20" />
        </g>
        <!-- Высотные отметки (изолинии рельефа) -->
        <text
          x="140"
          y="92"
          font-size="9"
          font-family="var(--font-mono)"
          fill="currentColor"
          opacity="0.6"
          transform="rotate(8 140 92)"
        >1150</text>
        <text
          x="400"
          y="78"
          font-size="9"
          font-family="var(--font-mono)"
          fill="currentColor"
          opacity="0.6"
          transform="rotate(-5 400 78)"
        >1250</text>
        <text
          x="890"
          y="42"
          font-size="9"
          font-family="var(--font-mono)"
          fill="currentColor"
          opacity="0.6"
          transform="rotate(6 890 42)"
        >1400</text>
      </svg>
      <div class="topo-overlay-gradient" />
    </div>

    <div class="header-content" :class="{ 'has-context': $slots.context }">
      <slot name="context" />
      <div class="header-left">
        <KitDropdown
          :key="$slots.context ? 'context' : 'default'"
          v-model:open="isNavMenuOpen"
          :align="$slots.context ? 'end' : 'start'"
          :side-offset="8"
          class="nav-dropdown"
          :content-class="$slots.context ? 'trip-dropdown-menu' : 'nav-dropdown-menu'"
        >
          <template #trigger>
            <button
              class="logo-wrapper"
              :class="{ 'is-open': isNavMenuOpen }"
              type="button"
              aria-label="Навигация Trip Scheduler"
            >
              <Icon v-if="$slots.context" icon="mdi:dots-vertical" width="24" />
              <div v-else class="logo">
                <Icon
                  width="20"
                  height="20"
                  class="logo-icon"
                  icon="mdi:map-marker-path"
                />
                <span class="logo-text">Trip Scheduler</span>
              </div>
              <Icon
                v-if="!$slots.context"
                icon="mdi:chevron-down"
                class="logo-chevron"
                :class="{ 'is-open': isNavMenuOpen }"
              />
            </button>
          </template>

          <div v-if="$slots.context" class="trip-menu">
            <div class="trip-menu-account">
              <DropdownMenuItem class="trip-menu-item" @select="openAccount">
                <Icon icon="mdi:account-circle-outline" />
                {{ appStore.auth.isAuthenticated ? 'Профиль' : 'Войти' }}
              </DropdownMenuItem>
              <ThemePopover />
            </div>
            <DropdownMenuItem
              v-for="item in navItems"
              :key="item.id"
              class="trip-menu-item"
              :aria-current="isItemActive(item) ? 'location' : undefined"
              @select="handleNavigation(item)"
            >
              <Icon :icon="item.icon" />
              {{ item.label }}
              <Icon v-if="isItemActive(item)" class="trip-menu-check" icon="mdi:check" />
            </DropdownMenuItem>
          </div>

          <div v-else class="nav-menu-content">
            <div class="nav-grid">
              <button
                v-for="item in navItems"
                :key="item.id"
                class="nav-item"
                :class="{ 'is-active': isItemActive(item) }"
                :style="{ '--item-color': item.color }"
                type="button"
                @click="handleNavigation(item)"
              >
                <div class="nav-item-icon-box">
                  <Icon :icon="item.icon" class="nav-item-icon" />
                </div>
                <div class="nav-item-info">
                  <span class="nav-item-title">{{ item.label }}</span>
                  <span class="nav-item-desc">{{ item.desc }}</span>
                </div>
                <div class="nav-item-end">
                  <span v-if="isItemActive(item)" class="nav-item-active-indicator" data-kit-tooltip="Текущий раздел" />
                  <Icon v-else icon="mdi:chevron-right" class="nav-arrow" />
                </div>
              </button>
            </div>
          </div>
        </KitDropdown>
      </div>

      <div v-if="!$slots.context" class="header-center">
        <slot name="center" />
      </div>

      <div v-if="!$slots.context" class="header-right">
        <ThemePopover />

        <div class="vr" />

        <div class="profile" @click="handleClickProfile">
          <KitAvatar
            v-if="appStore.auth.isAuthenticated"
            :src="`${appStore.auth.user?.avatarUrl}`"
          />
          <div
            v-else
            class="profile-img"
            @click.stop="goToSignIn"
          >
            <Icon
              icon="mdi:face-man-profile"
              style="font-size: 32px;"
            />
          </div>
        </div>
      </div>
    </div>

    <div v-if="isMobileApp" class="header-border" />
  </header>
  <ProfileDrawer v-model:open="isProfileDrawerOpen" />
</template>

<style lang="scss" scoped>
.header-system-bar {
  position: fixed;
  inset: 0 0 auto;
  height: var(--safe-area-inset-top, 0px);
  background-color: var(--bg-primary-color);
  pointer-events: none;
  z-index: 7;
}

.header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  flex-direction: row;
  width: 100%;
  z-index: 7;
  transition:
    backdrop-filter 0.3s ease,
    background-color 0.3s ease,
    transform 0.3s cubic-bezier(0.4, 0, 0.2, 1),
    box-shadow 0.3s ease;
  padding-top: var(--safe-area-inset-top);

  &--scrolling {
    transition:
      backdrop-filter 0.3s ease,
      background-color 0.3s ease,
      transform 0.3s cubic-bezier(0.4, 0, 0.2, 1),
      box-shadow 0.3s ease;
  }

  &-topo-bg {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    pointer-events: none;
    overflow: hidden;
    z-index: -1;
    transition: opacity 0.3s ease;

    .topo-pattern-svg {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      color: var(--fg-accent-color);
      opacity: 0.2;
      mask-image: linear-gradient(to bottom, black 0%, black 50%, transparent 100%);
      -webkit-mask-image: linear-gradient(to bottom, black 0%, black 50%, transparent 100%);
      transition: opacity 0.3s ease;
    }

    .topo-overlay-gradient {
      position: absolute;
      inset: 0;
      background: linear-gradient(
        to bottom,
        rgba(var(--bg-primary-color-rgb), 0.95) 0%,
        rgba(var(--bg-primary-color-rgb), 0.75) calc(var(--safe-area-inset-top) + 20px),
        transparent 100%
      );
      transition: background 0.3s ease;
    }
  }

  // В покое (страница не прокручена) шапка полностью прозрачна: подложка страницы
  // тянется до самого верха под system bar без полосы цвета body.
  // Градиент и узор появляются только при скролле — для читаемости иконок статус-бара.
  &:not(&--scrolled) .header-topo-bg {
    opacity: 0;
  }

  &--scrolled {
    .header-topo-bg .topo-pattern-svg {
      opacity: 0.12;
    }
  }

  // Мобильное приложение (APK/iOS): у шапки плотная подложка и разделитель.
  // В вебе шапка прозрачная — контент скроллится прямо под ней.
  &--mobile-app {
    &.header--scrolled {
      backdrop-filter: blur(8px);
      background-color: rgba(var(--bg-primary-color-rgb), 0.88);
      box-shadow: var(--s-s);
    }

    .header-border {
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      height: 1px;
      background: linear-gradient(90deg, transparent, var(--border-accent-color), transparent);
      opacity: 0;
      transform: scaleX(0);
      transition:
        opacity 0.3s ease,
        transform 0.3s ease;
    }

    &.header--scrolled .header-border {
      opacity: 1;
      transform: scaleX(1);
    }
  }

  &--hidden {
    transform: translateY(-100%);
  }

  &--inset {
    .header-left {
      padding-inline-start: v-bind(startInset);
    }

    &:not(.header--small-screen) .header-content {
      // Keep the profile aligned to the full-width header when the left track grows.
      --header-side-width: max(0px, calc((100% - var(--header-center-width)) / 2));

      grid-template-columns: minmax(max-content, var(--header-side-width)) minmax(0, 1fr) var(--header-side-width);
    }

    &.header--small-screen .header-content {
      grid-template-columns: minmax(max-content, 1fr) auto minmax(0, 1fr);
    }
  }

  &--small-screen {
    .header-content {
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      gap: 8px;
    }
    .header-center {
      display: flex;
    }
    .header-left {
      justify-self: start;
    }
    .header-right {
      justify-self: end;
    }
  }

  &-content {
    --header-center-width: 1040px;

    width: 100%;
    height: var(--header-height);
    margin: 0 auto;
    font-family: var(--font-base);
    padding: 0 max(12px, var(--safe-area-inset-right, 0px), var(--safe-area-inset-left, 0px));
    align-items: center;

    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, var(--header-center-width)) minmax(0, 1fr);
  }

  &-left {
    justify-self: end;
    display: flex;
    align-items: center;
    margin: 8px;
    height: 40px;

    .logo-wrapper {
      padding: 0 10px 0 14px;
      background-color: var(--bg-secondary-color);
      border: 1px solid transparent;
      border-radius: 20px;
      transition:
        border-radius 0.3s cubic-bezier(0.4, 0, 0.2, 1),
        transform 0.2s ease,
        background-color 0.2s ease,
        border-color 0.2s ease,
        box-shadow 0.2s ease;
      height: 100%;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      cursor: pointer;
      overflow: hidden;
      outline: none;

      @include hover {
        border-radius: 12px;
        box-shadow: var(--s-m);
        border-color: var(--border-secondary-color);

        .logo-icon {
          transform: rotate(8deg) scale(1.08);
        }

        .logo-chevron {
          color: var(--fg-primary-color);
        }
      }

      &.is-open {
        border-radius: 12px;
        background-color: var(--bg-hover-color);
        border-color: var(--border-accent-color);
        box-shadow: var(--s-s);

        .logo-icon {
          color: var(--fg-accent-color);
        }
      }

      &:active {
        transform: translateY(0);
      }

      .logo-chevron {
        font-size: 1.15rem;
        color: var(--fg-tertiary-color);
        transition:
          transform 0.25s cubic-bezier(0.4, 0, 0.2, 1),
          color 0.2s ease;
        margin-left: 2px;
        flex-shrink: 0;

        &.is-open {
          transform: rotate(180deg);
          color: var(--fg-accent-color);
        }
      }
    }

    .logo {
      display: inline-flex;
      align-items: center;
      gap: 6px;

      &-icon {
        transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        color: var(--fg-primary-color);
      }

      &-text {
        font-family: var(--font-accent);
        font-size: 1rem;
        font-weight: 600;
        position: relative;
        white-space: nowrap;
        color: var(--fg-primary-color);
      }
    }
  }

  &-center {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 40px;
    position: relative;
    min-width: 0;
  }

  &-right {
    justify-self: start;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 4px;
    margin: 8px;
    background-color: var(--bg-secondary-color);
    border-radius: 20px;
    transition:
      border-radius 0.5s cubic-bezier(0.4, 0, 0.2, 1),
      transform 0.2s ease,
      box-shadow 0.2s ease;
    height: 40px;

    @include hover {
      & {
        border-radius: 10px;
        box-shadow: var(--s-l);
      }
    }

    &:active {
      transform: translateY(0);
    }

    .profile {
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;

      &-img {
        border-radius: var(--r-full);
        border: 1px solid var(--border-primary-color);
        overflow: hidden;
        cursor: pointer;
        width: 32px;
        height: 32px;
        display: flex;
        align-items: center;
        justify-content: center;
        transition:
          border-color 0.2s ease-in-out,
          transform 0.2s ease,
          box-shadow 0.2s ease;

        @include hover {
          & {
            border-color: var(--border-accent-color);
            transform: scale(1.05);
            box-shadow: 0 2px 8px var(--border-accent-color);
          }
        }
      }
    }
  }

  &--floating {
    pointer-events: none;
    transform: none;

    .header-content {
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      padding-inline: max(12px, var(--safe-area-inset-left), var(--safe-area-inset-right));
    }

    .header-left,
    .header-right,
    .header-center > * {
      pointer-events: auto;
    }

    .header-left,
    .header-right {
      margin-inline: 0;
    }

    .header-left {
      justify-self: start;

      .logo-wrapper {
        box-shadow: var(--s-m);
      }
    }

    .header-right {
      justify-self: end;
      box-shadow: var(--s-m);
    }
  }

  .vr {
    margin: 0;
    height: 20px;
    width: 1px;
    background-color: var(--border-secondary-color);
    opacity: 0.6;
    transition: opacity 0.2s ease;
  }
}

:global(.nav-dropdown-menu) {
  width: 308px !important;
  max-width: calc(100vw - 20px) !important;
  padding: 8px !important;
  background-color: var(--bg-primary-color) !important;
  border: 1px solid var(--border-secondary-color) !important;
  border-radius: var(--r-l) !important;
  box-shadow: var(--s-xl) !important;
  backdrop-filter: blur(16px);
  overflow: hidden;
}

.nav-menu-content {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
}

.nav-grid {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border-radius: var(--r-m);
  border: 1px solid transparent;
  background-color: transparent;
  cursor: pointer;
  text-align: left;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease,
    transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
  width: 100%;
  user-select: none;
  outline: none;

  &-icon-box {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    background-color: color-mix(in srgb, var(--item-color) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--item-color) 24%, transparent);
    color: var(--item-color);
    transition:
      background-color 0.2s ease,
      border-color 0.2s ease,
      color 0.2s ease,
      transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1),
      box-shadow 0.2s ease;
  }

  &-icon {
    font-size: 1.35rem;
    transition: transform 0.2s ease;
  }

  &-info {
    flex-grow: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &-title {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--fg-primary-color);
    line-height: 1.25;
    transition: color 0.2s ease;
  }

  &-desc {
    font-size: 0.78rem;
    color: var(--fg-secondary-color);
    line-height: 1.2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &-end {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    flex-shrink: 0;
  }

  &-active-indicator {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background-color: var(--item-color);
    box-shadow: 0 0 8px var(--item-color);
  }

  .nav-arrow {
    color: var(--fg-tertiary-color);
    font-size: 1.15rem;
    opacity: 0;
    transform: translateX(-4px);
    transition:
      opacity 0.2s ease,
      transform 0.2s ease,
      color 0.2s ease;
  }

  @include hover {
    background-color: var(--bg-hover-color);
    border-color: var(--border-secondary-color);

    .nav-item-icon-box {
      background-color: color-mix(in srgb, var(--item-color) 18%, transparent);
      border-color: color-mix(in srgb, var(--item-color) 50%, transparent);
      transform: scale(1.05);
      box-shadow: 0 2px 10px color-mix(in srgb, var(--item-color) 25%, transparent);
    }

    .nav-arrow {
      opacity: 1;
      transform: translateX(0);
      color: var(--item-color);
    }
  }

  // Стилизация активного пункта (по референсу с цветом каждого раздела)
  &.is-active {
    background-color: color-mix(in srgb, var(--item-color) 8%, transparent);
    border-color: color-mix(in srgb, var(--item-color) 28%, transparent);

    .nav-item-icon-box {
      background-color: color-mix(in srgb, var(--item-color) 18%, transparent);
      border-color: color-mix(in srgb, var(--item-color) 60%, transparent);
      color: var(--item-color);
      box-shadow: 0 2px 10px color-mix(in srgb, var(--item-color) 30%, transparent);
    }

    .nav-item-title {
      color: var(--item-color);
      font-weight: 700;
    }

    @include hover {
      background-color: color-mix(in srgb, var(--item-color) 12%, transparent);
      border-color: color-mix(in srgb, var(--item-color) 40%, transparent);

      .nav-item-icon-box {
        border-color: var(--item-color);
      }
    }
  }
}

:deep(.nav-dropdown) {
  padding: 0 !important;
  background: transparent !important;
  border: none !important;
  box-shadow: none !important;
  overflow: visible !important;
}

@include media-down(sm) {
  .header {
    &-content {
      padding: 0 max(8px, var(--safe-area-inset-right, 0px), var(--safe-area-inset-left, 0px));
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      gap: 4px;
    }

    &-center {
      display: flex;
    }

    &-left {
      margin: 6px;
      width: 40px;
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;

      .logo-wrapper {
        padding: 0;
        justify-content: center;
        width: 100%;
      }

      .logo-text,
      .logo-chevron {
        display: none;
        white-space: nowrap;
      }
    }

    &-right {
      margin: 4px;
      gap: 4px;
    }
  }
}

.header .header-content.has-context {
  display: flex;
  gap: 4px;
  background: color-mix(in srgb, var(--bg-primary-color) 94%, transparent);

  .header-left {
    margin: 0;
    width: 44px;
    flex-shrink: 0;
  }

  .logo-wrapper {
    width: 44px;
    height: 44px;
    padding: 0;
    justify-content: center;
    background: transparent;
    color: var(--fg-primary-color);
    border: 0;
    box-shadow: none;
    border-radius: 50%;

    &.is-open,
    &:focus-visible {
      background: var(--bg-secondary-color);
    }
  }
}

:global(.kit-dropdown-content.trip-dropdown-menu) {
  width: min(224px, calc(100vw - 24px));
  padding: 6px;
  border: 1px solid var(--border-secondary-color);
  border-radius: 16px;
  box-shadow: var(--s-l);
}

.trip-menu-account {
  display: flex;
  align-items: center;
  border-bottom: 1px solid var(--border-secondary-color);
  padding-bottom: 4px;
  margin-bottom: 4px;

  :deep(.util-btn) {
    width: 44px;
    height: 44px;
    font-size: 20px;
  }
}

.trip-menu-item {
  display: flex;
  align-items: center;
  flex: 1;
  gap: 12px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 10px;
  font: 500 0.9375rem/1.3 var(--font-base);
  color: var(--fg-primary-color);
  cursor: pointer;
  outline: none;

  :deep(svg) {
    font-size: 20px;
    color: var(--fg-secondary-color);
  }

  &[aria-current] {
    color: var(--fg-accent-color);
    background: color-mix(in srgb, currentColor 8%, transparent);

    :deep(svg) {
      color: inherit;
    }
  }

  &[data-highlighted],
  &:active {
    background: var(--bg-hover-color);
  }

  .trip-menu-check {
    margin-left: auto;
    font-size: 17px;
  }
}
</style>
