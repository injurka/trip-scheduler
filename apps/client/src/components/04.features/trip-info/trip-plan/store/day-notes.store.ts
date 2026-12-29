import { defineStore } from 'pinia'
import { useRequest } from '~/plugins/request'
import { useToast } from '~/shared/composables/use-toast'

type SaveState = 'pending' | 'saving' | 'failed'
const inFlight = new WeakMap<object, Map<string, Promise<void>>>()

export const useDayNotesStore = defineStore('tripDayNotes', {
  state: () => ({
    notes: new Map<string, string>(),
    status: new Map<string, SaveState>(),
  }),
  actions: {
    async load(dayId: string) {
      if (this.notes.has(dayId))
        return

      const notes = this.notes
      await useRequest({
        key: `trip-plan:fetch-day-note:${dayId}`,
        fn: db => db.days.getNote({ dayId }),
        onSuccess: (text) => {
          if (!notes.has(dayId))
            notes.set(dayId, text ?? '')
        },
      })
    },
    stage(dayId: string, text: string) {
      this.notes.set(dayId, text)
      this.status.set(dayId, 'pending')
    },
    async save(dayId: string) {
      const notes = this.notes
      const status = this.status
      const queue = inFlight.get(notes) ?? new Map<string, Promise<void>>()
      inFlight.set(notes, queue)
      const pending = queue.get(dayId)

      if (pending)
        await pending

      if (!status.has(dayId) || status.get(dayId) === 'saving')
        return

      const note = notes.get(dayId)
      status.set(dayId, 'saving')
      const request = useRequest({
        key: `trip-plan:update-day-note:${dayId}`,
        fn: db => db.days.updateDayDetails(dayId, { note }),
        onError: () => { useToast().error('Не удалось сохранить полотно дня. Повторите отправку.') },
      }).then((result) => {
        if (status.get(dayId) === 'saving') {
          if (result)
            status.delete(dayId)
          else
            status.set(dayId, 'failed')
        }

        queue.delete(dayId)
      })

      queue.set(dayId, request)
      await request
    },
  },
})
