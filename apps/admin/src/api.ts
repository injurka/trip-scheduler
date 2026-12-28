import type { AdminIdentity, Report, ReportQuery } from '@injurka/trip-contract/admin'
import { ref, shallowRef, watch } from 'vue'

interface Session { accessToken: string, admin: AdminIdentity }

const api = import.meta.env.DEV ? '' : (import.meta.env.VITE_APP_SERVER_URL || '')
const key = 'trip-scheduler.admin.session'
export const session = shallowRef<Session>()
export const loginError = ref('')
export const pending = ref(false)

function setSession(value?: Session) {
  session.value = value
  try {
    if (value)
      sessionStorage.setItem(key, JSON.stringify(value))
    else
      sessionStorage.removeItem(key)
  }
  catch { /* The in-memory session still works. */ }
}

try {
  const saved = JSON.parse(sessionStorage.getItem(key) || 'null')
  if (saved?.admin?.id && typeof saved.accessToken === 'string')
    session.value = saved
}
catch { /* Storage may be disabled. */ }

function post(path: string, body: unknown, signal?: AbortSignal) {
  return fetch(`${api}/api/admin/${path}`, {
    method: 'POST',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
    credentials: 'omit',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(session.value ? { Authorization: `Bearer ${session.value.accessToken}` } : {}),
    },
    body: JSON.stringify(body),
  })
}

export function logout() {
  setSession()
  loginError.value = ''
}

function loginFailure(status: number) {
  switch (status) {
    case 400:
      return 'Проверьте формат электронной почты и заполните пароль.'
    case 401:
      return 'Проверьте почту и пароль. Для входа почта должна быть подтверждена.'
    case 403:
      return 'У этой учётной записи нет прав администратора.'
    case 404:
    case 405:
      return `Вход в панель недоступен на этом сервере (HTTP ${status}). Проверьте адрес и версию API.`
    case 429:
      return 'Слишком много попыток. Попробуйте через минуту.'
    default:
      return `Не удалось войти (HTTP ${status}). Попробуйте позже.`
  }
}

export async function login(email: string, password: string) {
  if (pending.value)
    return
  pending.value = true
  loginError.value = ''
  try {
    const response = await post('login', { email, password })
    if (!response.ok) {
      loginError.value = loginFailure(response.status)
      return
    }
    const result = await response.json().catch(() => null)
    if (typeof result?.accessToken !== 'string' || !result.accessToken || typeof result.admin?.id !== 'string' || !result.admin.id) {
      loginError.value = 'Сервер вернул неожиданный ответ. Проверьте адрес и версию API.'
      return
    }
    setSession(result)
  }
  catch {
    loginError.value = 'Не удалось подключиться к серверу. Попробуйте ещё раз.'
  }
  finally {
    pending.value = false
  }
}

export function useReport(query: () => ReportQuery) {
  const data = shallowRef<Report>()
  const error = ref('')
  const loading = ref(false)
  const updated = ref('')
  const tick = ref(0)
  function refresh() {
    if (!loading.value)
      tick.value++
  }
  watch([query, session, tick], async ([request, auth], [previous, previousAuth], cleanup) => {
    error.value = ''
    if (auth !== previousAuth || JSON.stringify(request) !== JSON.stringify(previous)) {
      data.value = undefined
      updated.value = ''
    }
    if (!auth) {
      loading.value = false
      return
    }
    const controller = new AbortController()
    cleanup(() => controller.abort())
    loading.value = true
    try {
      const result = await post('report', request, controller.signal)
      if (controller.signal.aborted)
        return
      if (result.status === 401 || result.status === 403) {
        logout()
        loginError.value = 'Сеанс завершён или доступ отозван. Войдите заново.'
        return
      }
      if (!result.ok)
        throw new Error('Invalid admin API response')
      const report: Report = await result.json()
      if (report.kind !== request.kind)
        throw new Error('Invalid admin API response')
      if (!controller.signal.aborted) {
        data.value = report
        updated.value = new Date().toISOString().slice(11, 19)
      }
    }
    catch {
      if (!controller.signal.aborted)
        error.value = 'Не удалось загрузить отчёт.'
    }
    finally {
      if (!controller.signal.aborted)
        loading.value = false
    }
  }, { immediate: true })
  return { data, loading, updated, error, refresh }
}
