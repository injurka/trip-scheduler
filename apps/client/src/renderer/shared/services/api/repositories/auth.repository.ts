import type { IAuthRepository } from '../model/types'
import type {
  SignInPayload,
  SignUpPayload,
  UpdateUserPayload,
  User,
} from '~/shared/types/models/auth'
import { onlineFetch } from '~/shared/lib/connectivity'
import { SERVER_URL } from '~/shared/lib/env'
import { refreshTokensIfNeeded, uploadHeaders } from '~/shared/services/trpc/auth-token.service'
import { trpc } from '~/shared/services/trpc/trpc.service'
import { throttle } from '../lib/decorators'

export class AuthRepository implements IAuthRepository {
  @throttle(1000)
  async signUp(payload: SignUpPayload) {
    return trpc.user.signUp.mutate(payload)
  }

  @throttle(1000)
  async verifyEmail(payload: { email: string, token: string }) {
    return trpc.user.verifyEmail.mutate(payload)
  }

  @throttle(1000)
  async signIn(payload: SignInPayload) {
    return trpc.user.signIn.mutate(payload)
  }

  @throttle(1000)
  async signOut() {
    await trpc.user.signOut.mutate()
  }

  @throttle(1000)
  async refresh(refreshToken: string) {
    return trpc.user.refresh.mutate({ refreshToken })
  }

  @throttle(500)
  async me() {
    return trpc.user.me.query()
  }

  async updateStatus(data: { statusText?: string | null, statusEmoji?: string | null }): Promise<User> {
    const result = await trpc.user.updateStatus.mutate(data)

    return result as User
  }

  async updateUser(data: UpdateUserPayload): Promise<User> {
    const result = await trpc.user.update.mutate(data)

    return result as User
  }

  @throttle(1000)
  async uploadAvatar(file: File): Promise<User> {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('entityType', 'avatar')

    let response = await onlineFetch(`${SERVER_URL}/api/upload`, {
      method: 'POST',
      body: formData,
      headers: uploadHeaders(),
    })

    if (response.status === 401) {
      const refreshed = await refreshTokensIfNeeded()

      if (refreshed) {
        response = await onlineFetch(`${SERVER_URL}/api/upload`, {
          method: 'POST',
          body: formData,
          headers: uploadHeaders(),
        })
      }
    }

    if (!response.ok) {
      const errorData = await response.json()
      throw new Error(errorData.message || 'Ошибка при загрузке аватара.')
    }

    return response.json()
  }

  async uploadCover(file: File): Promise<User> {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('entityType', 'user-cover')

    let response = await onlineFetch(`${SERVER_URL}/api/upload`, {
      method: 'POST',
      body: formData,
      headers: uploadHeaders(),
    })

    if (response.status === 401) {
      const refreshed = await refreshTokensIfNeeded()

      if (refreshed) {
        response = await onlineFetch(`${SERVER_URL}/api/upload`, {
          method: 'POST',
          body: formData,
          headers: uploadHeaders(),
        })
      }
    }

    if (!response.ok) {
      const errorData = await response.json()
      throw new Error(errorData.message || 'Ошибка при загрузке обложки.')
    }

    return response.json()
  }
}
