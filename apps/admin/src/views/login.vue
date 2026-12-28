<script setup lang="ts">
import arrow from '@iconify-icons/mdi/arrow-right'
import { Icon } from '@iconify/vue'
import { ref } from 'vue'
import { login, loginError, pending } from '../api'
import Brand from '../components/brand.vue'

const email = ref('')
const password = ref('')
</script>

<template>
  <main class="login">
    <div>
      <Brand />
      <form class="card" @submit.prevent="login(email.trim(), password)">
        <h1>Вход в панель</h1>
        <p>Для администраторов Trip Scheduler</p>
        <label>Электронная почта<input v-model="email" placeholder="name@example.com" type="email" required autocomplete="username"></label>
        <label>Пароль<input v-model="password" type="password" required autocomplete="current-password"></label>
        <div v-if="loginError" class="danger" role="alert">
          {{ loginError }}
        </div>
        <button class="primary" :disabled="pending">
          {{ pending ? 'Вход…' : 'Войти' }}<Icon :icon="arrow" />
        </button>
      </form>
    </div>
  </main>
</template>
