<script setup lang="ts">
import alert from '@iconify-icons/mdi/alert-circle-outline'
import arrow from '@iconify-icons/mdi/arrow-right'
import mail from '@iconify-icons/mdi/email-outline'
import lock from '@iconify-icons/mdi/lock-outline'
import { Icon } from '@iconify/vue'
import { ref, useTemplateRef } from 'vue'
import { apiHost } from '~/00.infrastructure'
import { KitButton, KitTextField } from '~/02.kit'

const props = defineProps<{ loginError: string, pending: boolean }>()
const emit = defineEmits<{ login: [email: string, password: string] }>()

const email = ref('')
const password = ref('')
const emailField = useTemplateRef('emailField')
const passwordField = useTemplateRef('passwordField')
const emailError = ref('')
const passwordError = ref('')

function submit() {
  if (props.pending)
    return
  emailError.value = emailField.value?.isValid() ? '' : 'Введите корректный адрес почты.'
  passwordError.value = password.value ? '' : 'Введите пароль.'
  if (emailError.value)
    emailField.value?.focus()
  else if (passwordError.value)
    passwordField.value?.focus()
  else
    emit('login', email.value.trim(), password.value)
}
</script>

<template>
  <form class="card" novalidate @submit.prevent="submit">
    <div>
      <h1>Вход в панель</h1>
      <p class="environment">
        Сервер · {{ apiHost() }}
      </p>
    </div>
    <KitTextField
      ref="emailField" v-model="email" type="email" label="Электронная почта"
      :icon="mail" placeholder="name@example.com" autocomplete="username" required
      :error="emailError" @update:model-value="emailError = ''"
    />
    <KitTextField
      ref="passwordField" v-model="password" type="password" label="Пароль"
      :icon="lock" autocomplete="current-password" required
      :error="passwordError" @update:model-value="passwordError = ''"
    />
    <div v-if="loginError" class="danger report-enter" role="alert">
      <Icon :icon="alert" />{{ loginError }}
    </div>
    <KitButton type="submit" :busy="pending" variant="primary">
      {{ pending ? 'Вход…' : 'Войти' }}
      <span v-if="pending" class="spinner" aria-hidden="true" />
      <Icon v-else :icon="arrow" />
    </KitButton>
  </form>
</template>

<style scoped>
.environment { overflow-wrap: anywhere; }
form.card {
  --control-height: 46px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  padding: 32px;
  gap: 20px;
  box-shadow: 0 25px 65px -20px var(--overlay);
}
p { margin-top: 7px; }
form :deep(input) { font-size: 16px; }
.danger { background: var(--bg-error-color); display: flex; gap: 8px; font-size: 13px; padding: 12px; border-radius: 10px; }
.primary { font-size: 14px; }
.primary svg { transition: transform .2s var(--ease); }
.primary:hover svg { transform: translateX(3px); }
.spinner { width: 17px; height: 17px; border: 2px solid color-mix(in srgb, currentColor 35%, transparent); border-top-color: currentColor; border-radius: 50%; animation: spin .75s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (max-width: 520px) {
  form.card { padding: 24px; }
}
</style>
