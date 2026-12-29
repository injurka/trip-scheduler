<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDivider } from '~/components/01.kit/kit-divider'
import { FlightGlobe } from '~/components/02.shared/travel-scene'
import { isTauri, SERVER_URL } from '~/shared/lib/env'
import { createOAuthClientState } from '~/shared/lib/oauth-state'
import { openExternalUrl } from '~/shared/lib/opener'

enum OAuthProviders {
  GitHub = 'github',
  Google = 'google',
  Yandex = 'yandex',
}

interface Props {
  scenic?: boolean
  isLoading?: boolean
}

defineProps<Props>()

async function handleOAuth(provider: OAuthProviders) {
  const serverUrl = SERVER_URL
  const query = new URLSearchParams()

  if (isTauri) {
    query.set('redirect_type', 'app')
    query.set('client_state', createOAuthClientState())
  }

  const queryString = query.toString()
  const loginUrl = `${serverUrl}/api/auth/${provider}/login${queryString ? `?${queryString}` : ''}`

  if (isTauri) {
    await openExternalUrl(loginUrl)
  }
  else {
    window.location.href = loginUrl
  }
}
</script>

<template>
  <section class="content" :class="{ scenic }">
    <div v-if="scenic" class="sky">
      <FlightGlobe />
    </div>
    <router-link v-if="scenic" :to="AppRoutePaths.Root" class="brand">
      <Icon icon="mdi:map-marker-path" />
      Trip Scheduler
    </router-link>
    <div class="card">
      <div v-if="isLoading" class="loader-overlay">
        <Icon icon="mdi:loading" class="spinner" />
      </div>

      <h1 v-if="scenic">
        С возвращением!
      </h1>
      <router-link v-else :to="AppRoutePaths.Root" class="logo">
        <Icon icon="mdi:map-marker-path" class="logo-icon" />
        <span class="logo-text">Trip Scheduler</span>
      </router-link>

      <slot name="form" />

      <slot name="utils" />

      <KitDivider class="section-divider" :is-loading="isLoading">
        ИЛИ
      </KitDivider>

      <div class="additional-oauth">
        <KitBtn
          v-if="false"
          variant="outlined"
          color="secondary"
          :disabled="isLoading"
          icon="mdi:google"
          @click="handleOAuth(OAuthProviders.Google)"
        >
          Google
        </KitBtn>

        <KitBtn
          v-if="false"
          variant="outlined"
          color="secondary"
          :disabled="isLoading"
          icon="mdi:github"
          @click="handleOAuth(OAuthProviders.GitHub)"
        >
          GitHub
        </KitBtn>

        <KitBtn
          variant="outlined"
          color="secondary"
          :disabled="isLoading"
          @click="handleOAuth(OAuthProviders.Yandex)"
        >
          <span class="yandex-icon-badge">Я</span>
          Войти через Яндекс
        </KitBtn>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.content {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  width: 100%;
  height: 100%;
  min-height: 100%;
  padding: 16px;
  box-sizing: border-box;
  overflow-y: auto;
}

.card {
  position: relative;
  width: 100%;
  max-width: 420px;
  margin: auto;
  backdrop-filter: blur(8px);
  border: 1px solid var(--border-secondary-color);
  box-shadow: var(--s-l);
  border-radius: var(--r-l);
  padding: 32px;
  overflow: hidden;
  background-color: rgba(var(--bg-primary-color-rgb), 0.5);

  @include media-down(xs) {
    padding: 16px;
  }
}

.loader-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--bg-tertiary-color);
  z-index: 20;

  .spinner {
    font-size: 3rem;
    color: var(--fg-accent-color);
    animation: spin 1s linear infinite;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.logo {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-bottom: 32px;
  text-decoration: none;
  transition: opacity 0.2s ease;

  &:hover {
    opacity: 0.8;
  }
  color: var(--fg-primary-color);

  .logo-icon {
    font-size: 2.5rem;
    color: var(--fg-accent-color);
  }
  .logo-text {
    font-size: 1.5rem;
    font-weight: 600;
  }
}

.section-divider {
  margin-top: 16px;
}

.additional-oauth {
  > * {
    flex-grow: 1;
  }
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-top: 24px;
}

.yandex-icon-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fc3f1d;
  color: #ffffff;
  font-family:
    Arial,
    -apple-system,
    BlinkMacSystemFont,
    sans-serif;
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1;
  flex-shrink: 0;
}

.scenic {
  position: relative;
  isolation: isolate;
  overflow-x: hidden;
  background: var(--bg-primary-color);
  padding: 32px 7vw;
  flex-direction: column;
  align-items: stretch;

  .card {
    flex: none;
    margin-right: 0;
    max-width: min(440px, 42vw);
    background: linear-gradient(
      130deg,
      rgba(var(--bg-primary-color-rgb), 0.95),
      rgba(var(--bg-primary-color-rgb), 0.72)
    );
    backdrop-filter: blur(28px);
    border-radius: 28px;
    padding: clamp(24px, 3vw, 40px);
    box-shadow:
      inset 0 1px color-mix(in srgb, var(--bg-primary-color) 45%, transparent),
      0 24px 80px color-mix(in srgb, var(--fg-accent-color) 13%, transparent);
  }

  h1 {
    font-size: clamp(24px, 2.2vw, 32px);
    letter-spacing: -0.045em;
    margin: 0 0 28px;
    color: var(--fg-primary-color);
  }

  .additional-oauth {
    margin-top: 16px;
  }
  :deep(button[type='submit']),
  .additional-oauth > * {
    min-height: 48px;
    border-radius: 12px;
  }

  :deep(button[type='submit']) {
    background: linear-gradient(
      110deg,
      var(--fg-accent-color),
      color-mix(in srgb, var(--fg-accent-color) 84%, var(--fg-primary-color))
    );
    color: var(--fg-inverted-color);
    opacity: 1;
    transition:
      box-shadow 0.25s,
      transform 0.25s;

    &:disabled {
      opacity: 0.7;
    }
    &:enabled:hover {
      transform: translateY(-2px);
      box-shadow: 0 6px 26px color-mix(in srgb, var(--fg-accent-color) 30%, transparent);
    }
  }

  :deep(input:autofill) {
    -webkit-text-fill-color: var(--fg-primary-color);
    box-shadow: inset 0 0 0 80px var(--bg-secondary-color);
  }
}

.sky {
  position: absolute;
  inset: 0;
  overflow: hidden;
  z-index: -1;
  background:
    radial-gradient(ellipse at 82% 100%, color-mix(in srgb, var(--fg-accent-color) 10%, transparent), transparent 42%),
    radial-gradient(ellipse at 24% 54%, color-mix(in srgb, var(--fg-highlight-color) 33%, transparent), transparent 56%);

  &::before {
    content: '';
    position: absolute;
    inset: -10%;
    background:
      radial-gradient(1px 1px at 40% 15%, color-mix(in srgb, var(--fg-accent-color) 67%, transparent), transparent) 0
        0 / 89px 127px,
      radial-gradient(1.5px 1.5px at 72% 54%, color-mix(in srgb, var(--fg-accent-color) 50%, transparent), transparent)
        0 0 / 157px 193px,
      radial-gradient(1px 1px at 26% 84%, color-mix(in srgb, var(--fg-highlight-color) 50%, transparent), transparent) 0
        0 / 69px 53px;
  }
}

.brand {
  position: absolute;
  top: 6%;
  left: 6%;
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--fg-primary-color);
  font-weight: 750;
  font-size: 24px;
  letter-spacing: -0.045em;
  text-decoration: none;

  svg {
    font-size: 1.5em;
    color: var(--fg-accent-color);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .sky::before {
    animation: drift 26s ease-in-out infinite alternate;
  }
  .scenic .card {
    animation: arrive 0.65s ease-out;
  }
}

@keyframes drift {
  to {
    transform: translate(4%, -6%);
    opacity: 0.55;
  }
}

@keyframes arrive {
  from {
    opacity: 0;
    transform: translateY(18px);
  }
}

@media (max-width: 900px) {
  .scenic {
    padding: 0 14px 20px;

    .card {
      margin: 0 auto auto;
      max-width: 440px;
      padding: clamp(20px, 6vw, 32px);
    }

    h1 {
      font-size: 1.45rem;
      margin-bottom: 18px;
    }
  }

  .brand {
    position: static;
    justify-content: center;
    align-items: flex-start;
    padding-top: 2vh;
    min-height: 32vh;
    font-size: 20px;
  }
}
</style>
