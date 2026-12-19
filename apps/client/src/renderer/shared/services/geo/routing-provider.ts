import { useStorage } from '@vueuse/core'

export const usePrivateOsrm = useStorage('app-settings-private-osrm', false)
