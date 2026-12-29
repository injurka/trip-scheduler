<script setup lang="ts">
import type { Theme } from '~/03.domain/preferences'
import { Brand, KitSegments } from '~/02.kit'
import LoginForm from '~/04.features/auth/login-form.vue'

defineProps<{ loginError: string, pending: boolean }>()
const emit = defineEmits<{ login: [email: string, password: string] }>()
const theme = defineModel<Theme>('theme', { required: true })
const themes = [
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
  { value: 'system', label: 'Системная' },
] as const
</script>

<template>
  <main class="login">
    <div class="report-enter">
      <Brand />
      <LoginForm :login-error="loginError" :pending="pending" @login="(email, password) => emit('login', email, password)" />
      <KitSegments v-model="theme" class="theme" label="Тема" :options="themes" />
    </div>
  </main>
</template>

<style scoped>
.login {
  min-height: 100dvh;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-items: center;
  padding: 24px;
  background-color: var(--nav);
  background-image: repeating-radial-gradient(ellipse at 115% 15%, transparent 0 45px, color-mix(in srgb, var(--nav-accent) 7%, transparent) 46px 47px),
    radial-gradient(ellipse at 83% 30%, color-mix(in srgb, var(--nav-accent) 16%, transparent), transparent 60%);
}
.login > div { width: min(390px, 100%); display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; }
.login .brand, .login .theme { justify-self: center; }
@media (max-width: 365px) {
  .login { padding: 12px; }
}
</style>
