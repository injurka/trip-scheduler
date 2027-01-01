import type { RouteLocationNormalized, Router, RouteRecordRaw, RouterScrollBehavior } from 'vue-router'
import { watch } from 'vue'
import { createRouter, createWebHashHistory, createWebHistory, START_LOCATION } from 'vue-router'
import { loadDefaultLayout } from '~/components/06.layouts/default/loader'
import { canOpenSavedTrip } from '~/plugins/session-restore'
import { AppRouteNames, AppRoutePaths } from '~/shared/constants/routes'
import { isMobileApp, isTauri } from '~/shared/lib/env'
import { useAuthStore } from '~/shared/store/auth.store'
import { useOfflineStore } from '~/shared/store/offline.store'
import { findStaticPage } from '~/static-pages/registry'

// --- Компоненты страниц ---
const Root = () => import('~/pages/root.vue')
const NotFound = () => import('~/pages/not-found.vue')
const About = () => import('~/pages/about.vue')
const Onboarding = () => import('~/pages/onboarding.vue')
const UsefulLinks = () => import('~/pages/useful-links.vue')
const Terms = () => import('~/pages/terms.vue')
const Privacy = () => import('~/pages/privacy.vue')
const OssLicenses = () => import('~/pages/oss-licenses.vue')

// --- Аутентификация ---
const SignIn = () => import('~/pages/auth/sign-in.vue')
const SignUp = () => import('~/pages/auth/sign-up.vue')
const AuthCallback = () => import('~/pages/auth/callback.vue')
const ForgotPassword = () => import('~/pages/auth/forgot-password.vue')

// --- Путешествия ---
const TripList = () => import('~/pages/trip/list.vue')
const TripInfo = () => import('~/pages/trip/[id]/index.vue')

// --- Пользователь (Новая структура) ---
async function UserProfile() {
  // Keep the previous page visible while the default layout loads on the first visit from a trip.
  const [page] = await Promise.all([
    import('~/pages/user/[id]/index.vue'),
    loadDefaultLayout(),
  ])

  return page
}

const UserSettings = () => import('~/pages/user/[id]/settings.vue')
const UserQuota = () => import('~/pages/user/[id]/quota.vue')
const UserStorage = () => import('~/pages/user/[id]/storage.vue')

const ExplorePage = () => import('~/pages/explore.vue')

const PostListPage = () => import('~/pages/post/list.vue')
const PostCreatePage = () => import('~/pages/post/create.vue')
const PostDetailsPage = () => import('~/pages/post/[id].vue')

const BlogList = () => import('~/pages/blog/index.vue')
const BlogArticle = () => import('~/pages/blog/[slug].vue')
const BlogCreate = () => import('~/pages/blog/create.vue')
const BlogEdit = () => import('~/pages/blog/edit/[id].vue')

const ActivityMapPage = () => import('~/pages/activity-map.vue')
const ActivityTrackingPage = () => import('~/pages/activity-tracking.vue')
const ActivityPage = () => import('~/pages/activity.vue')

async function requireOwner(to: RouteLocationNormalized) {
  const authStore = useAuthStore()

  if (!authStore.isInitialized) {
    await new Promise<void>((resolve) => {
      const unsubscribe = authStore.$subscribe((_, state) => {
        if (state.isInitialized) {
          unsubscribe()
          resolve()
        }
      })
    })
  }

  if (authStore.user?.id === to.params.id) {
    return true
  }

  return { name: AppRouteNames.UserProfile, params: { id: to.params.id } }
}

const routes: RouteRecordRaw[] = [
  {
    path: AppRoutePaths.Root,
    name: AppRouteNames.Root,
    component: Root,
    meta: { layout: 'empty' },
  },
  {
    path: AppRoutePaths.About,
    name: AppRouteNames.About,
    component: About,
  },
  {
    path: AppRoutePaths.Onboarding,
    name: AppRouteNames.Onboarding,
    component: Onboarding,
    meta: { layout: 'empty' },
  },
  {
    path: AppRoutePaths.UsefulLinks,
    name: AppRouteNames.UsefulLinks,
    component: UsefulLinks,
    meta: { layout: 'default' },
  },
  {
    path: AppRoutePaths.Terms,
    name: AppRouteNames.Terms,
    component: Terms,
    meta: { layout: 'default' },
  },
  {
    path: AppRoutePaths.Privacy,
    name: AppRouteNames.Privacy,
    component: Privacy,
    meta: { layout: 'default' },
  },
  {
    path: AppRoutePaths.OssLicenses,
    name: AppRouteNames.OssLicenses,
    component: OssLicenses,
    meta: { layout: 'default' },
  },
  {
    path: AppRoutePaths.Auth.SignIn,
    name: AppRouteNames.SignIn,
    component: SignIn,
    meta: { layout: 'empty' },
  },
  {
    path: AppRoutePaths.Auth.SignUp,
    name: AppRouteNames.SignUp,
    component: SignUp,
    meta: { layout: 'empty' },
  },
  {
    path: AppRoutePaths.Auth.ForgotPassword,
    name: AppRouteNames.ForgotPassword,
    component: ForgotPassword,
    meta: { layout: 'empty' },
  },
  {
    path: AppRoutePaths.Auth.Callback,
    name: AppRouteNames.AuthCallback,
    component: AuthCallback,
    meta: { layout: 'empty' },
  },

  // --- Путешествия ---
  {
    path: AppRoutePaths.Trip.List,
    name: AppRouteNames.TripList,
    component: TripList,
    meta: { layout: 'default' },
  },
  {
    path: AppRoutePaths.Trip.Info(':id'),
    name: AppRouteNames.TripInfo,
    component: TripInfo,
    meta: { layout: 'trip-info' },
  },

  // --- Пользователь ---
  {
    path: '/user/:id',
    name: AppRouteNames.UserProfile,
    component: UserProfile,
    meta: { layout: 'default' },
  },
  {
    path: '/user/:id/settings',
    name: AppRouteNames.UserSettings,
    component: UserSettings,
    meta: { layout: 'default', requiresAuth: true },
    beforeEnter: requireOwner,
  },
  {
    path: '/user/:id/quota',
    name: AppRouteNames.UserQuota,
    component: UserQuota,
    meta: { layout: 'default', requiresAuth: true },
    beforeEnter: requireOwner,
  },
  {
    path: '/user/:id/storage',
    name: AppRouteNames.UserStorage,
    component: UserStorage,
    meta: { layout: 'default', requiresAuth: true },
    beforeEnter: requireOwner,
  },

  // --- Посты ---
  {
    path: '/post/list',
    name: AppRouteNames.PostList,
    component: PostListPage,
    meta: { layout: 'default' },
  },
  {
    path: AppRoutePaths.Post.Create,
    name: AppRouteNames.PostCreate,
    component: PostCreatePage,
    meta: { layout: 'default', requiresAuth: true },
  },
  {
    path: '/post/editor/:id',
    name: 'post-edit',
    component: PostCreatePage,
    meta: { layout: 'default', requiresAuth: true },
  },
  {
    path: '/post/:id',
    name: AppRouteNames.PostDetails,
    component: PostDetailsPage,
    meta: { layout: 'default' },
  },

  // --- Блог ---
  {
    path: '/blog',
    name: AppRouteNames.BlogList,
    component: BlogList,
    meta: { layout: 'default', requiresAuth: false },
  },
  {
    path: '/blog/create',
    name: AppRouteNames.BlogCreate,
    component: BlogCreate,
    meta: { layout: 'default', requiresAuth: true },
  },
  {
    path: '/blog/edit/:id',
    name: AppRouteNames.BlogEdit,
    component: BlogEdit,
    meta: { layout: 'default', requiresAuth: true },
  },
  {
    path: '/blog/:slug',
    name: AppRouteNames.BlogArticle,
    component: BlogArticle,
    meta: { layout: 'default', requiresAuth: false },
  },

  // --- Системные маршруты ---
  {
    path: AppRoutePaths.NotFound,
    name: AppRouteNames.NotFound,
    component: NotFound,
    meta: { layout: 'default' },
  },
  {
    path: AppRoutePaths.Explore,
    name: AppRouteNames.Explore,
    component: ExplorePage,
    meta: { layout: 'default' },
  },

  {
    path: AppRoutePaths.ActivityMap,
    name: AppRouteNames.ActivityMap,
    component: ActivityMapPage,
    meta: { layout: 'default' },
  },

  {
    path: AppRoutePaths.ActivityTracking,
    name: AppRouteNames.ActivityTracking,
    component: ActivityTrackingPage,
    meta: { layout: 'default', requiresAuth: true },
  },

  {
    path: AppRoutePaths.Activity,
    name: AppRouteNames.Activity,
    component: ActivityPage,
    meta: { layout: 'default', requiresAuth: true },
  },
]

if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual'
}

const scrollBehavior: RouterScrollBehavior = (to, from, savedPosition) => {
  if (to.name === AppRouteNames.Root || to.path === AppRoutePaths.Root) {
    return { top: 0, left: 0 }
  }

  // Dialog history entries keep the same URL; never restore an older route scroll.
  if (to.fullPath === from.fullPath) {
    return false
  }

  if (savedPosition) {
    return savedPosition
  }

  if (to.path === from.path)
    return false

  return { top: 0 }
}

const router: Router = createRouter({
  history: isTauri ? createWebHashHistory() : createWebHistory('/'),
  routes,
  scrollBehavior,
})

async function waitForRouteSession(to: RouteLocationNormalized, launch: boolean) {
  const auth = useAuthStore()
  const offline = useOfflineStore()
  const ready = () => (auth.isInitialized && (!launch || offline.isInitialized)) || canOpenSavedTrip(to)

  if (ready())
    return

  await new Promise<void>((resolve) => {
    const unsubscribe = watch(ready, () => {
      unsubscribe()
      resolve()
    })
  })
}

function isMobileLaunch(to: RouteLocationNormalized, from: RouteLocationNormalized) {
  return isMobileApp && from === START_LOCATION && to.name === AppRouteNames.Root
}

const guestOnlyRoutes: RouteLocationNormalized['name'][] = [AppRouteNames.SignIn, AppRouteNames.SignUp]

router.beforeEach(async (to, from) => {
  if (import.meta.env.PROD && !isTauri && findStaticPage(to.path)) {
    window.location.assign(to.fullPath)

    return false
  }

  const authStore = useAuthStore()

  const launch = isMobileLaunch(to, from)
  await waitForRouteSession(to, launch)

  if (launch && canOpenSavedTrip(to))
    return { name: AppRouteNames.TripList, replace: true }

  const requiresAuth = to.meta.requiresAuth

  if (requiresAuth && !authStore.isAuthenticated) {
    return {
      name: AppRouteNames.SignIn,
      query: { returnUrl: to.fullPath },
    }
  }

  if (authStore.isAuthenticated && guestOnlyRoutes.includes(to.name)) {
    return { name: AppRouteNames.TripList }
  }

  return true
})

function isChunkLoadError(errorMessage: string): boolean {
  return errorMessage.includes('fetch dynamically imported module')
    || errorMessage.includes('importing a module script failed')
    || errorMessage.includes('failed to fetch')
    || errorMessage.includes('loading chunk')
}

function reloadRouteAfterChunkFailure(fullPath: string): void {
  const reloadCount = Number(sessionStorage.getItem('chunk_reload_count') || '0')

  if (reloadCount >= 2)
    return

  sessionStorage.setItem('chunk_reload_count', String(reloadCount + 1))
  window.location.assign(fullPath)
}

router.onError((error, to) => {
  const errorMessage = error?.message?.toLowerCase() || ''

  if (isChunkLoadError(errorMessage) && typeof window !== 'undefined')
    reloadRouteAfterChunkFailure(to.fullPath)
})

router.afterEach((to) => {
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem('chunk_reload_count')
    }
    catch { /* Continue navigation and guest reporting when storage is disabled. */ }

    if (to.name === AppRouteNames.Root || to.path === AppRoutePaths.Root) {
      window.scrollTo(0, 0)

      if (document.documentElement)
        document.documentElement.scrollTop = 0

      if (document.body)
        document.body.scrollTop = 0
    }
  }
})

export default router
