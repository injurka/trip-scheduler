import type { AdminIdentity } from '@injurka/trip-contract/admin'
import { computed, onScopeDispose, ref, shallowReadonly, shallowRef } from 'vue'
import { postAdmin, readTabSession, writeTabSession } from '../../00.infrastructure'

interface Session {
  accessToken: string
  admin: AdminIdentity
}

function parseSession(value: unknown): Session | undefined {
  if (!value || typeof value !== 'object' || !('accessToken' in value) || !('admin' in value))
    return
  const { accessToken, admin } = value
  if (!accessToken || typeof accessToken !== 'string' || !admin || typeof admin !== 'object')
    return
  if (!('id' in admin) || typeof admin.id !== 'string' || !admin.id)
    return
  const name = 'name' in admin && typeof admin.name === 'string' ? admin.name : null
  return { accessToken, admin: { id: admin.id, name } }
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

export function createAuth(post = postAdmin) {
  const session = shallowRef(parseSession(readTabSession()))
  const expired = ref(false)
  const loginError = ref('')
  const request = shallowRef<AbortController>()

  function cancelLogin() {
    request.value?.abort()
    request.value = undefined
  }
  onScopeDispose(cancelLogin, true)

  function setSession(value?: Session, didExpire = false) {
    expired.value = didExpire
    session.value = value
    writeTabSession(value)
  }

  function logout() {
    cancelLogin()
    setSession()
    loginError.value = ''
  }

  function expire() {
    cancelLogin()
    setSession(undefined, true)
    loginError.value = 'Сеанс завершён или доступ отозван. Войдите заново.'
  }

  async function login(email: string, password: string) {
    if (request.value)
      return
    const controller = new AbortController()
    request.value = controller
    loginError.value = ''
    try {
      const response = await post('login', { email, password }, { signal: controller.signal })
      if (controller.signal.aborted)
        return
      if (!response.ok) {
        loginError.value = loginFailure(response.status)
        return
      }
      const result = parseSession(await response.json().catch(() => undefined))
      if (controller.signal.aborted)
        return
      if (result)
        setSession(result)
      else
        loginError.value = 'Сервер вернул неожиданный ответ. Проверьте адрес и версию API.'
    }
    catch {
      if (!controller.signal.aborted)
        loginError.value = 'Не удалось подключиться к серверу. Попробуйте ещё раз.'
    }
    finally {
      if (request.value === controller)
        request.value = undefined
    }
  }

  return {
    session: shallowReadonly(session),
    expired: shallowReadonly(expired),
    loginError: shallowReadonly(loginError),
    pending: computed(() => Boolean(request.value)),
    login,
    logout,
    expire,
  }
}

export type Auth = ReturnType<typeof createAuth>
