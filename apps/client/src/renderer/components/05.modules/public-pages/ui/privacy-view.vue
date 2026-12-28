<script setup lang="ts">
import { NavigationBack } from '~/components/02.shared/navigation-back'
import { PageContent } from '~/components/02.shared/page-content'

interface Props {
  standalone?: boolean
}

withDefaults(defineProps<Props>(), { standalone: false })
</script>

<template>
  <PageContent as="div" :waves="!standalone">
    <NavigationBack :href="standalone ? '/' : undefined" />
    <article class="legal-doc">
      <h1>Политика конфиденциальности</h1>
      <p class="subtitle">
        Последнее обновление: 28 декабря 2026 г.
      </p>

      <section>
        <h2>1. Общие положения</h2>
        <p>
          Мы уважаем вашу конфиденциальность и стремимся защищать ваши личные данные. Эта Политика конфиденциальности объясняет, как мы собираем, используем и защищаем информацию при использовании Trip Scheduler.
        </p>
      </section>

      <section>
        <h2>2. Сбор данных</h2>
        <p>
          Для работы сервиса и оценки его качества мы собираем следующие данные.
        </p>
        <ul>
          <li><strong>Учетная запись:</strong> Имя, адрес электронной почты и (опционально) фото профиля при регистрации.</li>
          <li><strong>Контент путешествий:</strong> Данные о ваших поездках, маршрутах, заметках и загруженных файлах.</li>
          <li><strong>Технические данные:</strong> IP-адрес, тип браузера и данные cookie для обеспечения безопасности и улучшения работы сайта.</li>
          <li>
            <strong>Статистика использования.</strong> Мы записываем время посещения, тип приложения, названия экранов и разделов, длительность загрузки, коды ошибок, операции сервера и объём загрузок. В журнал статистики не попадают тексты заметок и ошибок, содержимое файлов, координаты и адреса страниц.
          </li>
        </ul>
        <p>
          Для гостя мы сохраняем случайный идентификатор в локальном хранилище браузера или приложения. После очистки данных сайта он изменится. После входа мы используем идентификатор учётной записи. Гостевую историю к ней не присоединяем. Отдельный идентификатор сеанса обновляется при смене пользователя или после 30 минут бездействия.
        </p>
      </section>

      <section>
        <h2>3. Использование данных</h2>
        <p>
          Данные помогают создавать и хранить маршруты, синхронизировать их между устройствами и планировать поездки вместе. По статистике мы оцениваем востребованность функций, находим сбои и медленные операции.
        </p>
      </section>

      <section>
        <h2>4. Хранение и защита</h2>
        <p>
          Журнал статистики доступен администраторам Trip Scheduler. При автоматической очистке мы удаляем события старше 90 дней.
        </p>
        <p>
          Мы принимаем разумные меры безопасности для защиты ваших данных от несанкционированного доступа. Пароли хранятся в зашифрованном виде. Файлы хранятся в защищенном облачном хранилище.
        </p>
      </section>

      <section>
        <h2>5. Передача третьим лицам</h2>
        <p>
          Мы не продаем и не передаем ваши личные данные третьим лицам в маркетинговых целях. Мы можем использовать сторонние сервисы (например, для хостинга или аналитики), которые обрабатывают данные в соответствии с их политиками конфиденциальности.
        </p>
      </section>

      <section>
        <h2>6. Удаление данных</h2>
        <p>
          Вы имеете право в любой момент удалить свою учетную запись и все связанные с ней данные через настройки профиля.
        </p>
      </section>
    </article>
  </PageContent>
</template>

<style scoped lang="scss">
.content-wrapper {
  max-width: 800px;
  width: 100%;
  margin: 0 auto;
  padding: 24px 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.legal-doc {
  overflow-wrap: anywhere;
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-l);
  padding: 32px;
  color: var(--fg-primary-color);

  h1 {
    font-size: 2rem;
    margin: 0 0 8px;
    color: var(--fg-primary-color);
  }

  .subtitle {
    color: var(--fg-secondary-color);
    font-size: 0.9rem;
    margin-bottom: 32px;
  }

  section {
    margin-bottom: 24px;

    h2 {
      font-size: 1.25rem;
      margin-bottom: 12px;
      color: var(--fg-accent-color);
    }

    p {
      line-height: 1.6;
      margin-bottom: 12px;
      color: var(--fg-secondary-color);
    }

    ul {
      list-style-type: disc;
      padding-left: 24px;
      color: var(--fg-secondary-color);

      li {
        margin-bottom: 8px;
        line-height: 1.5;
      }
    }
  }
}

@include media-down(sm) {
  .legal-doc {
    overflow-wrap: anywhere;
    padding: 20px;
  }
}
@media (max-width: 600px) {
  .legal-doc {
    padding: 20px;

    h1 {
      font-size: 1.6rem;
    }
  }
}
</style>
