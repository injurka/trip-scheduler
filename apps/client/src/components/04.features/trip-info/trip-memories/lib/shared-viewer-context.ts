import type { InjectionKey } from 'vue'
import type { IMemory } from '~/components/03.domain/trip-info/models/types'

export interface SharedMemoryViewerContext {
  openImageViewer: (memory: IMemory) => void
}

export const SHARED_VIEWER_KEY: InjectionKey<SharedMemoryViewerContext> = Symbol('shared-memory-viewer')
