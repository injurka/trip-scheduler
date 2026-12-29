<script setup lang="ts">
import { Brand } from '~/02.kit'
import LoginForm from '~/04.features/auth/login-form.vue'

defineProps<{ loginError: string, pending: boolean }>()
const emit = defineEmits<{ login: [email: string, password: string] }>()
</script>

<template>
  <main class="login">
    <div class="report-enter">
      <Brand />
      <LoginForm :login-error="loginError" :pending="pending" @login="(email, password) => emit('login', email, password)" />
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
  background-image: repeating-radial-gradient(ellipse at 115% 15%, transparent 0 45px, #82e1cb0a 46px 47px),
    radial-gradient(ellipse at 83% 30%, #1a5258, transparent 60%);
}
.login > div { width: min(390px, 100%); }
.login .brand { margin: 0 auto 28px; justify-content: center; }
@media (max-width: 365px) {
  .login { padding: 12px; }
}
</style>
