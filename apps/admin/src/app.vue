<script setup lang="ts">
import type { Period } from '@injurka/trip-contract/admin'
import { ref } from 'vue'
import { createAuth } from '~/03.domain/auth'
import { provideTheme } from '~/03.domain/preferences/theme'
import Login from '~/07.views/login.vue'
import AdminWorkspace from '~/08.app/admin-workspace.vue'
import { useRouter } from '~/08.app/router'
import { provideReportResume } from '~/08.app/use-report-resume'

const theme = provideTheme()
const auth = createAuth()
const { session, loginError, pending } = auth
const { page, navigate, replace } = useRouter()
const days = ref<Period>(7)

provideReportResume(auth, (target) => {
  if (!session.value)
    days.value = 7
  replace(target)
})
</script>

<template>
  <Login v-if="!session" v-model:theme="theme" :login-error="loginError" :pending="pending" @login="auth.login" />
  <AdminWorkspace v-else :key="session.admin.id" v-model:days="days" :auth="auth" :page="page" @navigate="navigate" />
</template>
