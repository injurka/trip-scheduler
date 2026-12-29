<script setup lang="ts">
import type { Page } from './navigation'
import type { Preferences } from '~/03.domain/preferences'
import chevron from '@iconify-icons/mdi/chevron-down'
import close from '@iconify-icons/mdi/close'
import exit from '@iconify-icons/mdi/logout'
import menu from '@iconify-icons/mdi/menu'
import star from '@iconify-icons/mdi/star'
import pin from '@iconify-icons/mdi/star-outline'
import { Icon } from '@iconify/vue'
import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { Brand, vTooltip } from '~/02.kit'
import { headings, pages } from './navigation'

const props = defineProps<{ page: Page, title: string, name?: string | null, incidents: number, drafts: number }>()
const emit = defineEmits<{ navigate: [page: Page], logout: [], openIncidents: [] }>()
const prefs = defineModel<Preferences>('prefs', { required: true })
const sidebar = useTemplateRef('sidebar')
const shortTitles: Partial<Record<Page, string>> = { adoption: 'Использование', alerts: 'Уведомления', system: 'Система' }
const favorites = computed(() => (prefs.value.favorites ?? []).filter(key => Object.hasOwn(pages, key)))
const groups = computed(() => {
  const result = new Map<string, Page[]>()
  if (favorites.value.length)
    result.set('Избранное', favorites.value)
  let current = ''
  for (const key of Object.keys(pages) as Page[]) {
    current = headings[key] ?? current
    if (key !== 'settings' && !favorites.value.includes(key))
      result.set(current, [...(result.get(current) ?? []), key])
  }
  return result
})
const collapsed = (name: string) => !!prefs.value.collapsed?.includes(name)
function toggle(name: string) {
  const entries = prefs.value.collapsed ?? []
  prefs.value.collapsed = entries.includes(name) ? entries.filter(item => item !== name) : [...entries, name]
}
function favorite(page: Page) {
  const items = favorites.value
  prefs.value.favorites = items.includes(page) ? items.filter(key => key !== page) : [...items, page]
  const group = [...groups.value].find(([, keys]) => keys.includes(page))?.[0]
  if (group && collapsed(group))
    toggle(group)
  nextTick(() => sidebar.value?.querySelector<HTMLButtonElement>(`[data-pin="${page}"]`)?.focus())
}
watch(() => props.page, (page) => {
  const group = [...groups.value].find(([, keys]) => keys.includes(page))?.[0]
  if (group && collapsed(group))
    toggle(group)
}, { immediate: true })
const mobile = window.matchMedia('(max-width: 1120px)')
const compact = ref(mobile.matches)
const mobileMenu = ref(false)
const trigger = useTemplateRef('trigger')
const dismiss = useTemplateRef('dismiss')
const signOut = useTemplateRef('signOut')

function closeMenu() {
  mobileMenu.value = false
}

function navigate(page: Page) {
  closeMenu()
  emit('navigate', page)
}

function onMenuKey(event: KeyboardEvent) {
  if (event.defaultPrevented)
    return
  if (event.key === 'Escape') {
    event.preventDefault()
    closeMenu()
    return
  }
  if (event.key !== 'Tab')
    return
  const first = dismiss.value
  const last = signOut.value
  if (!sidebar.value?.contains(document.activeElement) || event.target === (event.shiftKey ? first : last)) {
    event.preventDefault()
    const destination = event.shiftKey ? last : first
    destination?.focus()
  }
}

function syncLayout() {
  const inMenu = mobileMenu.value || sidebar.value?.contains(document.activeElement)
  compact.value = mobile.matches
  closeMenu()
  if (inMenu) {
    nextTick(() => {
      const current = sidebar.value?.querySelector<HTMLAnchorElement>('[aria-current="page"]')
      const destination = compact.value ? trigger.value : current
      destination?.focus({ preventScroll: true })
    })
  }
}

function revealPage() {
  const current = sidebar.value?.querySelector<HTMLAnchorElement>('[aria-current="page"]')
  const list = current?.closest('nav')
  if (list && current) {
    const top = current.getBoundingClientRect().top - list.getBoundingClientRect().top
    if (top < 0 || top + current.offsetHeight > list.clientHeight)
      list.scrollTop += top - list.clientHeight / 2
  }
}
onMounted(revealPage)
watch(() => props.page, () => {
  closeMenu()
  nextTick(revealPage)
})
watch(mobileMenu, (open, _, cleanup) => {
  if (!compact.value)
    return
  if (open && sidebar.value) {
    revealPage()
    document.addEventListener('keydown', onMenuKey)
    cleanup(() => document.removeEventListener('keydown', onMenuKey))
  }
  const destination = open ? dismiss.value : trigger.value
  destination?.focus({ preventScroll: true })
}, { flush: 'post' })
onMounted(() => mobile.addEventListener('change', syncLayout))
onUnmounted(() => mobile.removeEventListener('change', syncLayout))
</script>

<template>
  <div class="shell" :data-density="prefs.density ?? 'compact'">
    <div class="mobile" :inert="mobileMenu">
      <Brand />
      <h1 :key="title" class="report-enter">
        {{ title }}
      </h1>
      <button v-if="incidents" class="count" :aria-label="`Открытые инциденты · ${incidents}`" @click="emit('openIncidents')">
        {{ incidents }}
      </button>
      <button
        ref="trigger" class="nav-button" type="button" aria-label="Меню" aria-controls="admin-navigation"
        aria-haspopup="dialog" :aria-expanded="mobileMenu" @click="mobileMenu = true"
      >
        <Icon :icon="menu" />
      </button>
    </div>
    <div class="shade" :class="{ open: mobileMenu }" aria-hidden="true" @click="closeMenu" />
    <aside ref="sidebar" :class="{ open: mobileMenu }" :inert="compact && !mobileMenu">
      <div
        id="admin-navigation" class="admin-drawer" :role="mobileMenu ? 'dialog' : undefined"
        :aria-modal="mobileMenu || undefined" :aria-label="mobileMenu ? 'Меню' : undefined"
      >
        <div class="masthead">
          <Brand />
          <button
            v-if="incidents && !compact" v-tooltip class="count" :aria-label="`Перейти к открытым инцидентам · ${incidents}`"
            @click="emit('openIncidents')"
          >
            {{ incidents }}
          </button>
          <button ref="dismiss" class="nav-button dismiss" type="button" aria-label="Закрыть меню" @click="closeMenu">
            <Icon :icon="close" />
          </button>
        </div>
        <nav aria-label="Разделы панели">
          <template v-for="[groupTitle, keys] of groups" :key="groupTitle">
            <h2 v-if="groupTitle">
              <button type="button" class="group" :aria-expanded="!collapsed(groupTitle)" @click="toggle(groupTitle)">
                {{ groupTitle }} <Icon :icon="chevron" />
              </button>
            </h2>
            <template v-if="!collapsed(groupTitle)">
              <div v-for="key of keys" :key="key" class="entry">
                <a :href="`#${key}`" :aria-current="page === key ? 'page' : undefined" @click.prevent="navigate(key)">
                  <Icon :icon="pages[key].icon" />{{ shortTitles[key] ?? pages[key].title }}
                  <span v-if="key === 'incidents' && incidents" class="count" aria-hidden="true">{{ incidents }}</span>
                  <span v-if="key === 'alerts' && drafts" class="editing" :title="`Черновиков · ${drafts}`" aria-hidden="true">●</span>
                </a>
                <button
                  v-if="favorites.includes(key) || favorites.length < 6" v-tooltip :data-pin="key" class="pin"
                  :aria-label="`${favorites.includes(key) ? 'Убрать из избранного' : 'В избранное'} · ${pages[key].title}`"
                  @click="favorite(key)"
                >
                  <Icon :icon="favorites.includes(key) ? star : pin" />
                </button>
              </div>
            </template>
          </template>
        </nav>
        <div class="profile">
          <span class="avatar" aria-hidden="true">{{ name?.slice(0, 1).toUpperCase() || 'А' }}</span>
          <div class="identity">
            <strong v-tooltip="name || undefined">{{ name || 'Администратор' }}</strong>
          </div>
          <a
            v-tooltip href="#settings" class="nav-button settings" :aria-current="page === 'settings' ? 'page' : undefined"
            aria-label="Настройки" @click.prevent="navigate('settings')"
          >
            <Icon :icon="pages.settings.icon" />
          </a>
          <button ref="signOut" v-tooltip class="nav-button logout" type="button" aria-label="Выйти" @click="emit('logout')">
            <Icon :icon="exit" />
          </button>
        </div>
      </div>
    </aside>
    <main class="content" :inert="mobileMenu">
      <slot />
    </main>
  </div>
</template>

<style scoped>
.shell {
  --sidebar: radial-gradient(ellipse at 4% 0%, color-mix(in srgb, var(--nav-accent) 9%, transparent), transparent 47%), var(--nav);
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  min-height: 100dvh;
}
.mobile h1 { min-width: 0; overflow-wrap: anywhere; }
.mobile h1, .mobile, .shade, .nav-button.dismiss { display: none; }
aside {
  background: var(--sidebar);
  color: var(--nav-ink);
  align-self: start;
  position: sticky;
  top: 0;
  height: 100dvh;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--nav-muted) transparent;
  border-right: 1px solid var(--line);
}
.admin-drawer {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 20px 11px 12px;
}
.masthead, .profile, nav a, nav h2 { display: flex; align-items: center; }
.masthead { padding-inline: 9px; gap: 8px; justify-content: space-between; }
nav { flex: 1; min-height: 0; overflow-y: auto; margin: 14px -6px 10px; padding: 4px 6px 10px; scrollbar-width: thin; }
nav h2 {
  margin: 6px 6px 1px;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: .14em;
  color: var(--nav-muted);
  font-weight: 650;
  gap: 12px;
}
.entry { display: flex; align-items: center; gap: 1px; }
.group { padding: 3px 5px; font: inherit; letter-spacing: inherit; text-transform: inherit; width: 100%; justify-content: space-between; min-height: 25px; }
.group[aria-expanded=false] svg { transform: rotate(-90deg); }
.pin { flex: none; width: 26px; min-height: 32px; border-radius: 6px; color: var(--nav-muted); }
.pin svg, .group svg { font-size: 15px; }
.pin:hover, .group:hover { color: var(--link); background: var(--nav-active); }
.count { font-size: 12px; color: var(--danger-text); background: var(--bg-error-color); border-radius: 12px; min-width: 22px; text-align: center; padding: 3px 6px; margin-left: auto; }
.editing { color: var(--link); margin-left: auto; }
.masthead .count { min-height: 28px; min-width: 28px; flex: none; }
.mobile .count { min-height: 36px; min-width: 36px; }
@media (hover: hover) {
  .entry:not(:hover):not(:focus-within) .pin { opacity: 0; }
}
nav a {
  position: relative;
  text-decoration: none;
  flex: 1;
  padding: 5px 8px;
  min-height: 33px;
  gap: 7px;
  font-size: 13px;
  margin-top: 1px;
  font-weight: 500;
  color: var(--nav-ink);
  border-radius: var(--control-radius);
  overflow-wrap: anywhere;
}
nav a svg { color: var(--nav-muted); }
nav a::before {
  content: '';
  position: absolute;
  left: 0;
  width: 3px;
  height: 20px;
  border-radius: 0 3px 3px 0;
  background: var(--nav-accent);
  opacity: 0;
  transform: scaleY(.35);
}
nav a[aria-current] {
  background: var(--nav-active);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--nav-accent) 25%, transparent);
  font-weight: 590;
}
nav a[aria-current]::before { opacity: 1; transform: scaleY(1); }
nav a[aria-current] svg { color: var(--nav-accent); }
.profile {
  padding: 10px 8px;
  gap: 9px;
  border-radius: 15px;
  border: 1px solid var(--line);
  background: var(--surface);
}
.avatar {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  font-weight: 620;
  color: var(--on-accent);
  background: var(--nav-accent);
}
.identity { flex: 1; min-width: 0; }
.identity strong { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.identity strong { font-size: 13px; }
.nav-button {
  flex-shrink: 0;
  width: var(--control-height);
  height: var(--control-height);
  border-radius: var(--control-radius);
  color: var(--nav-ink);
  background: var(--surface-soft);
  box-shadow: inset 0 0 0 1px var(--line);
}
.settings { display: grid; place-items: center; }
.settings[aria-current] { color: var(--link); background: var(--nav-active); box-shadow: inset 0 0 0 1px var(--nav-accent); }
.profile .nav-button { width: 34px; height: 34px; }
.profile svg { font-size: 18px; }
.nav-button:focus-visible, nav a:focus-visible { outline: 2px solid var(--nav-accent); outline-offset: 3px; }
@media (hover: hover) {
  nav a:not([aria-current]):hover, .nav-button:hover { background-color: var(--surface-soft); }
  nav a:not([aria-current]):hover svg, .nav-button:hover { color: var(--nav-accent); }
  .logout:hover { background-color: var(--bg-error-color); color: var(--danger-text); box-shadow: inset 0 0 0 1px var(--border-error-color); }
}
.content {
  width: 100%;
  max-width: 1620px;
  margin: 0 auto;
  padding: 30px clamp(18px, 2.45vw, 46px);
  display: flex;
  flex-direction: column;
  gap: var(--gap);
  min-width: 0;
}
@media (min-width: 1121px) and (max-height: 950px) {
  .admin-drawer { padding: 12px 10px 8px; }
  nav { margin-block: 8px 6px; padding-block: 2px; }
  nav h2 { margin-top: 3px; }
  .group { min-height: 22px; }
  .profile { padding-block: 6px; }
  nav a, .pin { min-height: 30px; padding-block: 4px; }
}
@media (min-width: 1121px) and (max-height: 765px) and (pointer: fine) {
  nav a, .pin { min-height: 27px; padding-block: 2px; }
}
@media (max-width: 1120px) {
  :global(html:has(.admin-drawer[aria-modal="true"])) { overflow: hidden; }
  .shell { display: block; }
  .mobile, .nav-button.dismiss, .shade { display: flex; }
  .mobile {
    background: var(--sidebar);
    border-bottom: 1px solid var(--line);
    align-items: center;
    justify-content: space-between;
    padding: 12px 18px;
  }
  .masthead { padding: 0 0 0 5px; }
  .admin-drawer { padding: 12px 14px max(16px, env(safe-area-inset-bottom)); }
  .nav-button, .profile .nav-button { width: 44px; height: 44px; }
  nav a { min-height: 44px; }
  .group, .pin { min-height: 40px; }
  .pin { width: 40px; }
  aside, .shade { position: fixed; visibility: hidden; pointer-events: none; }
  aside {
    inset: 0 auto 0 0;
    width: min(304px, calc(100vw - 42px));
    z-index: 41;
    transform: translateX(-100%);
    box-shadow: 12px 0 56px var(--overlay);
  }
  .shade { inset: 0; z-index: 40; background: var(--overlay); backdrop-filter: blur(3px); opacity: 0; touch-action: none; }
  aside.open, .shade.open { visibility: visible; pointer-events: auto; }
  aside.open { transform: none; }
  .shade.open { opacity: 1; }
}
@media (max-width: 600px) {
  .mobile { padding: 5px 12px; gap: 8px; }
  .mobile h1 { display: block; font-size: 21px; flex: 1; }
  .mobile .brand { display: none; }
  .content { padding: 4px 12px 20px; gap: 10px; }
}
@media (min-width: 601px) and (max-width: 1120px) {
  .mobile { padding: 6px 18px; gap: 10px; }
  .mobile h1 { display: block; flex: 1; font-size: 23px; }
  .mobile .brand { display: none; }
  .content { padding-top: 8px; gap: 12px; }
}
@media (prefers-reduced-motion: no-preference) {
  nav a, .nav-button { transition: background-color .16s, color .16s, box-shadow .16s, transform .16s var(--ease); }
  nav a::before, nav a svg, .nav-button svg { transition: transform .18s var(--ease), opacity .18s, color .18s; }
  nav a:active, .nav-button:active { transform: scale(.975); }
}
@media (prefers-reduced-motion: no-preference) and (hover: hover) {
  nav a:not([aria-current]):hover svg, .logout:hover svg { transform: translateX(2px); }
  .dismiss:hover svg { transform: rotate(8deg); }
}
@media (prefers-reduced-motion: no-preference) and (max-width: 1120px) {
  aside { transition: transform .24s var(--ease), visibility 0s .24s; }
  .shade { transition: opacity .2s, visibility 0s .2s; }
  aside.open, .shade.open { transition-delay: 0s; }
}
</style>
