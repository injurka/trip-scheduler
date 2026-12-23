<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useClipboard } from '@vueuse/core'
import { ref } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDisclosure } from '~/components/01.kit/kit-disclosure'

const { copy, copied } = useClipboard({ legacy: true })

const archive = `${import.meta.env.BASE_URL}travel-skills.zip`
const prompt = 'Прочитай skills/travel-trip-creator/SKILL.md и следуй инструкциям из папки skills. Спланируй поездку в Японию на 7 дней с 10 мая 2027 года для двоих. Нам интересны сады и местная кухня. Создай рядом с skills отдельную папку «Япония». Сохрани в ней маршрут, отдельную Markdown-заметку на каждый день с указанием времени и мест, варианты жилья и бюджет. Проверь структуру по travel-importer-compatibility. Если локального импортёра нет, проверь файлы вручную.'
const copyFailed = ref(false)

async function copyPrompt() {
  try {
    await copy(prompt)
    copyFailed.value = !copied.value
  }
  catch {
    copyFailed.value = true
  }
}
</script>

<template>
  <KitDisclosure icon="mdi:help-circle-outline" label="Как подготовить папку для импорта?">
    <div class="guide">
      <p>Для импорта нужна папка одной поездки с маршрутом по дням в формате Markdown и вложениями. Если папка уже готова, переходите к шагу 3.</p>
      <ol>
        <li>
          <strong>Скачайте скиллы для ИИ</strong>
          <p>Это инструкции для агента. Они задают структуру папок и формат заметок. Распакуйте ZIP в рабочую папку, например в хранилище Obsidian. Внутри должна появиться папка skills.</p>
          <a :href="archive" download="travel-skills.zip">
            <Icon icon="mdi:download" aria-hidden="true" />
            Скачать скиллы (ZIP)
          </a>
        </li>
        <li>
          <strong>Попросите агента создать поездку</strong>
          <p>Откройте рабочую папку в Codex, Claude Code или другом агенте, который умеет читать и создавать файлы. Скопируйте запрос, замените детали поездки и отправьте его агенту.</p>
          <div class="example">
            <p class="prompt">
              {{ prompt }}
            </p>
            <KitBtn
              size="sm"
              variant="tonal"
              :icon="copied ? 'mdi:check' : 'mdi:content-copy'"
              @click="copyPrompt"
            >
              {{ copied ? 'Скопировано' : 'Скопировать запрос' }}
            </KitBtn>
            <span v-if="copyFailed" role="status">Выделите и скопируйте текст вручную.</span>
          </div>
        </li>
        <li>
          <strong>Выберите папку одной поездки</strong>
          <p>В этом примере нажмите «Выбрать папку» и укажите «Япония» целиком. Оставьте папку skills и остальные поездки за пределами импорта.</p>
          <div class="example tree">
            <b><Icon icon="mdi:folder-open-outline" />Япония</b>
            <div class="branch">
              <span><Icon icon="mdi:file-document-outline" />Япония.md</span>
              <span><Icon icon="mdi:folder-outline" />02 - Маршрутный план</span>
              <div class="branch">
                <span>Маршрутный план.md</span>
                <span>01 Токио (пн) Сады.md</span>
                <span>02 Токио (вт) Рынки.md</span>
                <span>…</span>
              </div>
            </div>
          </div>
          <p>Нажмите «Подготовить план». Проверьте даты, дни и вложения, затем нажмите «Импортировать». Для заметок по шаблону разбор с ИИ можно оставить выключенным.</p>
        </li>
      </ol>
    </div>
  </KitDisclosure>
</template>

<style scoped lang="scss">
.guide {
  padding: 0 14px 16px;
  color: var(--fg-secondary-color);
}
p,
ol {
  margin: 0;
}
ol {
  list-style: none;
  padding: 0;
  counter-reset: step;
}
li {
  position: relative;
  display: grid;
  gap: 6px;
  margin-top: 16px;
  padding-left: 32px;
  counter-increment: step;

  &::before {
    content: counter(step);
    position: absolute;
    top: -2px;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--bg-secondary-color);
    color: var(--fg-accent-color);
    font-weight: 600;
  }
}
strong,
.example {
  color: var(--fg-primary-color);
}
a,
.tree span,
.tree b {
  display: flex;
  align-items: center;
  gap: 6px;
}
a,
.tree b {
  color: var(--fg-accent-color);
  font-weight: 600;
}
a {
  width: fit-content;
  min-height: 36px;
}
.example,
.branch {
  display: grid;
  gap: 6px;
}
.example {
  justify-items: start;
  padding: 12px;
  background: var(--bg-secondary-color);
  border-radius: var(--r-s);
  font-size: 0.8125rem;
}
.prompt {
  user-select: text;
}
.branch {
  margin-left: 6px;
  border-left: 1px solid var(--border-secondary-color);
  padding-left: 12px;
}
</style>
