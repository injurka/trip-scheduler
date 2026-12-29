<script setup lang="ts">
import { KitButton, KitNotice } from '~/02.kit'

defineProps<{ error?: Error }>()
function reload() {
  window.location.reload()
}
</script>

<template>
  <KitNotice role="alert">
    Не удалось загрузить раздел. Проверьте соединение и обновите страницу.
    <template #action>
      <KitButton @click="reload">
        Обновить страницу
      </KitButton>
    </template>
  </KitNotice>
</template>
