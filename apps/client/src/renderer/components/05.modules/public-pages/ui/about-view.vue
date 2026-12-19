<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { RouterLink } from 'vue-router'
import { FlightGlobe, ReliefMap } from '~/components/02.shared/travel-scene'
import { AppRoutePaths } from '~/shared/constants/routes'

interface Props { standalone?: boolean }

defineProps<Props>()
</script>

<template>
  <main class="about">
    <ReliefMap />
    <div class="page">
      <a v-if="standalone" :href="AppRoutePaths.Root" class="back">
        <Icon ssr icon="mdi:arrow-left" /> На главную
      </a>
      <RouterLink v-else :to="AppRoutePaths.Root" class="back">
        <Icon ssr icon="mdi:arrow-left" /> На главную
      </RouterLink>

      <article class="postcard">
        <header class="cover">
          <div class="label">
            <Icon ssr icon="mdi:map-marker-path" /> О проекте
          </div>
          <h1>Trip <span>Scheduler</span></h1>
          <div class="world" aria-hidden="true">
            <FlightGlobe />
            <div class="route">
              <span><Icon ssr icon="mdi:airplane" /></span>
            </div>
          </div>
        </header>

        <div class="letter">
          <div class="heading">
            <h2>Привет, я Иван!</h2>
            <div class="stamp" aria-hidden="true">
              <Icon ssr icon="mdi:compass-rose" />
            </div>
          </div>
          <p>
            Я люблю путешествовать и создавать сайты. Мне хотелось собрать всё для поездки
            в одном месте, чтобы больше времени оставалось на выбор интересных мест.
          </p>
          <p>
            Так появился Trip Scheduler. Здесь есть карта, план по дням,
            бронирования и бюджет. А после поездки здесь можно сохранить фотографии и заметки.
          </p>
          <hr>
          <h3>Как развивается проект</h3>
          <p>
            Это мой личный некоммерческий проект и часть портфолио.
            Здесь я пробую новые технологии, поэтому некоторые функции ещё в работе.
          </p>
          <p>Код открыт. Буду рад идеям, отзывам и вашим правкам на GitHub.</p>
          <a
            class="source"
            href="https://github.com/injurka/trip-scheduler"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon ssr icon="mdi:github" />
            Открыть на GitHub
            <Icon ssr icon="mdi:arrow-top-right" />
          </a>
        </div>
      </article>
    </div>
  </main>
</template>

<style scoped lang="scss">
.about {
  --accent: var(--fg-accent-color);
  --paper: var(--bg-primary-color);
  --tint: color-mix(in srgb, var(--accent) 15%, transparent);
  position: relative;
  width: 100%;
  min-height: 100svh;
  display: grid;
  place-items: center;
  color: var(--fg-primary-color);
  padding: calc(32px + var(--safe-area-inset-top, 0px)) 5% calc(64px + var(--safe-area-inset-bottom, 0px));
  background: radial-gradient(ellipse at 24% 62%, var(--tint), transparent 60%), var(--paper);
}

.page {
  position: relative;
  width: min(100%, 1120px);
  min-width: 0;
}

.back,
.source {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  text-decoration: none;
  font-weight: 600;
  svg {
    font-size: 21px;
  }
  &:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 5px;
  }
}

.back {
  margin-bottom: 16px;
  color: var(--fg-secondary-color);
  &:hover {
    color: var(--accent);
  }
}

.postcard {
  display: grid;
  grid-template-columns: 42% 58%;
  border-radius: 36px;
  overflow: hidden;
  border: 1px solid var(--border-secondary-color);
  background: var(--paper);
  box-shadow:
    var(--s-xl),
    0 25px 95px var(--tint);
}

.cover {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  padding: clamp(32px, 4vw, 58px);
  background: linear-gradient(155deg, var(--tint), transparent 55%), var(--bg-secondary-color);
  border-right: 1px dashed var(--border-primary-color);
}

.label {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  svg {
    font-size: 30px;
    color: var(--accent);
  }
}

h1 {
  margin: 32px 0 0;
  font-size: clamp(44px, 5.85vw, 74px);
  letter-spacing: -0.012em;
  line-height: 1.08;
  font-weight: 700;
  span {
    display: block;
    color: var(--accent);
  }
}

.world {
  position: absolute;
  z-index: -1;
  width: 116%;
  aspect-ratio: 1;
  bottom: -19%;
  left: -9%;
  .globe {
    width: 126%;
    left: 50%;
    top: 50%;
  }
}

.route {
  position: absolute;
  inset: 5% 2%;
  rotate: -25deg;
  border: 1px dashed color-mix(in srgb, var(--accent) 48%, transparent);
  border-radius: 50%;
  span {
    display: flex;
    position: absolute;
    color: var(--accent);
    offset-path: ellipse(50% 50% at center);
    offset-rotate: auto 45deg;
    offset-distance: 77%;
    font-size: 32px;
  }
}

.letter {
  padding: clamp(32px, 4vw, 58px);
  align-self: center;
}

.heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

h2,
h3 {
  margin: 0;
  letter-spacing: -0.04em;
  line-height: 1.15;
}
h2 {
  font-size: clamp(30px, 3.2vw, 46px);
}
h3 {
  font-size: 23px;
}

.stamp {
  display: grid;
  place-items: center;
  color: var(--accent);
  border: 1px dashed;
  outline: 1px solid;
  outline-offset: 4px;
  border-radius: 50%;
  width: 58px;
  aspect-ratio: 1;
  rotate: 18deg;
  font-size: 40px;
  flex: none;
}

p {
  margin: 16px 0 0;
  color: var(--fg-secondary-color);
  font-size: 17px;
  line-height: 1.6;
}

hr {
  margin: 26px 0;
  border: 0;
  border-top: 1px dashed var(--border-primary-color);
}

.source {
  margin-top: 26px;
  padding: 14px 22px;
  border-radius: 32px;
  color: var(--fg-inverted-color);
  background: var(--accent);
  box-shadow: 0 8px 26px var(--tint);
  svg:last-child {
    font-size: 17px;
  }
}

@media (max-width: 800px) {
  .about {
    padding: calc(10px + var(--safe-area-inset-top, 0px)) 4% calc(32px + var(--safe-area-inset-bottom, 0px));
  }
  .back {
    margin-bottom: 6px;
  }
  .postcard {
    grid-template-columns: 100%;
    border-radius: 24px;
  }
  .cover {
    padding: 24px;
    min-height: 218px;
    border-right: none;
    border-bottom: 1px dashed var(--border-primary-color);
  }
  h1 {
    font-size: clamp(28px, 9vw, 60px);
    margin-top: 18px;
  }
  .world {
    width: min(56%, 315px);
    left: auto;
    right: -19%;
    top: 26%;
  }
  .letter {
    padding: 26px 22px;
  }
  .stamp {
    width: 39px;
    font-size: 26px;
  }
  h2 {
    font-size: clamp(22px, 6.5vw, 32px);
  }
  h3 {
    font-size: 20px;
  }
  p {
    font-size: 16px;
  }
  .source {
    width: 100%;
    justify-content: center;
    padding-inline: 8px;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .postcard {
    animation: arrive 0.65s ease-out;
  }
  .route span {
    animation: fly 22s linear -16s infinite;
  }
  .stamp,
  .source,
  .back svg {
    transition: transform 0.4s ease;
  }
  .postcard:hover .stamp {
    transform: rotate(-35deg);
  }
  .source:hover {
    transform: translateY(-3px);
  }
  .back:hover svg {
    transform: translateX(-4px);
  }
}

@keyframes arrive {
  from {
    opacity: 0;
    transform: translateY(18px);
  }
}
@keyframes fly {
  from {
    offset-distance: 0%;
  }
  to {
    offset-distance: 100%;
  }
}
</style>
