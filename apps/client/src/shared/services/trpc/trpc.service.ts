import type { AppRouter } from '~/shared/types/trpc'
import { createTRPCProxyClient, httpBatchLink, httpLink, loggerLink, splitLink } from '@trpc/client'
import { onlineFetch } from '~/shared/lib/connectivity'
import { SERVER_URL } from '~/shared/lib/env'
import { apiHeaders } from '~/shared/services/telemetry/identity'
import { useAuthStore } from '~/shared/store/auth.store'
import { authRefreshLink } from './auth-refresh.link'

const httpOptions = {
  fetch: onlineFetch,
  url: `${SERVER_URL}/trpc`,
  async headers() {
    const authStore = useAuthStore()

    return apiHeaders(authStore.tokenPair?.accessToken, authStore.user?.id)
  },
}

export const trpc = createTRPCProxyClient<AppRouter>({
  links: [
    authRefreshLink,
    loggerLink({
      enabled: op =>
        (import.meta.env.NODE_ENV === 'development')
        || (op.direction === 'down' && op.result instanceof Error),
    }),
    splitLink({
      // A slow sibling in a batch must not hold up a trip refresh or its cancellation.
      condition: op => op.path === 'trip.getByIdWithDays'
        || op.path === 'trip.getByShareSlug'
        || op.path === 'geo.readRoadCache'
        || op.path === 'geo.writeRoadCache'
        || op.path === 'tracking.getTripDaySummary'
        || op.path === 'tracking.getSummaries'
        || op.path === 'tracking.getDay'
        || op.path === 'tracking.getTripDay',
      true: httpLink(httpOptions),
      false: httpBatchLink(httpOptions),
    }),
  ],
})
