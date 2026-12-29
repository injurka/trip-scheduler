<script setup lang="ts">
defineProps<{ current: 'adoption' | 'retention' }>()
</script>

<template>
  <nav aria-label="Как считать возвраты">
    <a href="#adoption" :aria-current="current === 'adoption' ? 'page' : undefined">
      Внутри периода
      <small>Первый просмотр в периоде и возврат до его конца. Учитываем и прежних посетителей.</small>
    </a>
    <a href="#retention" :aria-current="current === 'retention' ? 'page' : undefined">
      По когортам
      <small>Первый просмотр за всю доступную историю пришёлся на период. Возврат может быть позже.</small>
    </a>
  </nav>
</template>

<style scoped>
nav { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
a { display: block; padding: 10px 14px; border: 1px solid var(--line); border-radius: var(--control-radius); background: var(--surface); color: var(--link); font-size: 14px; font-weight: 580; text-decoration: none; }
a:hover { border-color: var(--accent); }
a[aria-current] { background: var(--accent-soft); border-color: var(--accent); color: var(--ink); }
small { margin-top: 4px; white-space: normal; font-weight: 400; line-height: 1.4; }
@media (max-width: 580px) {
  nav { grid-template-columns: minmax(0, 1fr); }
  a { padding: 8px 12px; }
}
</style>
