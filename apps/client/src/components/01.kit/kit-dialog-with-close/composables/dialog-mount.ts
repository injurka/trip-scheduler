import type { InjectionKey, Ref } from 'vue'

export const dialogContentCountKey: InjectionKey<Ref<number>> = Symbol('dialogContentCount')
