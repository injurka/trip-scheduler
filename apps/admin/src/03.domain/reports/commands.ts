import type { IssueCommand, MonitoringCommand } from '@injurka/trip-contract/admin'
import type { Ref } from 'vue'
import { onScopeDispose, ref } from 'vue'
import { postAdmin } from '~/00.infrastructure'

export function useCommands(session: Readonly<Ref<{ accessToken: string } | undefined>>, expire: () => void, refresh: () => void) {
  const pending = ref(false)
  const failure = ref('')
  const success = ref('')
  const controller = new AbortController()
  let timer: number
  onScopeDispose(() => {
    controller.abort()
    clearTimeout(timer)
  })

  async function submit(command: MonitoringCommand | IssueCommand) {
    if (pending.value || !session.value)
      return
    const { signal } = controller
    pending.value = true
    failure.value = ''
    success.value = ''
    clearTimeout(timer)
    try {
      const response = await postAdmin('eventId' in command ? 'issue' : 'monitoring', command, { accessToken: session.value.accessToken, signal })
      if (signal.aborted)
        return
      if (response.status === 401 || response.status === 403)
        return expire()
      if (response.status === 409)
        failure.value = 'Запись уже изменилась. Проверьте обновлённые данные и повторите действие.'
      else if (!response.ok)
        throw new Error('Rejected')
      else
        success.value = 'Изменения сохранены'
      refresh()
    }
    catch {
      failure.value = 'Не удалось подтвердить сохранение. Обновите отчёт и проверьте результат.'
    }
    finally {
      pending.value = false
      if (!signal.aborted)
        timer = window.setTimeout(() => { success.value = '' }, 3000)
    }
  }
  return { pending, failure, success, submit }
}
