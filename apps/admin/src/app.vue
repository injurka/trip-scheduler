<script setup lang="ts">
import type { Period } from '@injurka/trip-contract/admin'
import { ref, watch } from 'vue'
import { createAuth } from '~/03.domain/auth'
import { provideTheme } from '~/03.domain/preferences/theme'
import Login from '~/07.views/login.vue'
import AdminWorkspace from '~/08.app/admin-workspace.vue'
import { useRouter } from '~/08.app/router'

const theme = provideTheme()
const auth = createAuth()
const { session, loginError, pending } = auth
const { page, navigate } = useRouter()
const days = ref<Period>(7)

watch(session, (value) => {
  if (!value)
    navigate('overview')
})
</script>

<template>
  <Login v-if="!session" v-model:theme="theme" :login-error="loginError" :pending="pending" @login="auth.login" />
  <AdminWorkspace v-else :key="session.admin.id" v-model:days="days" :auth="auth" :page="page" @navigate="navigate" />
</template>
