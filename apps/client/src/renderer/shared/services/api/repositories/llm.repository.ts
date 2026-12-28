import type { ChecklistMatchResponse, GeneratedBooking, GeneratedTransaction, ILLMRepository } from '../model/types'
import { onlineFetch } from '~/shared/lib/connectivity'
import { SERVER_URL } from '~/shared/lib/env'
import { refreshTokensIfNeeded, uploadHeaders } from '~/shared/services/trpc/auth-token.service'

export class LLMRepository implements ILLMRepository {
  private async sendAuthorizedFormData<T>(endpoint: string, formData: FormData, defaultErrorMsg: string): Promise<T> {
    let response = await onlineFetch(`${SERVER_URL}${endpoint}`, {
      method: 'POST',
      body: formData,
      headers: uploadHeaders(),
    })

    if (response.status === 401) {
      const refreshed = await refreshTokensIfNeeded()

      if (refreshed) {
        response = await onlineFetch(`${SERVER_URL}${endpoint}`, {
          method: 'POST',
          body: formData,
          headers: uploadHeaders(),
        })
      }
    }

    if (!response.ok) {
      let message = defaultErrorMsg

      try {
        const errorData = await response.json()
        message = errorData.message || defaultErrorMsg
      }
      catch {
        // ignore JSON parse error
      }

      throw new Error(message)
    }

    return response.json()
  }

  async generateBookingFromData(formData: FormData): Promise<GeneratedBooking> {
    return this.sendAuthorizedFormData<GeneratedBooking>('/api/llm/booking/generate', formData, 'Ошибка при генерации бронирования.')
  }

  async generateFinancesFromData(formData: FormData): Promise<GeneratedTransaction[]> {
    return this.sendAuthorizedFormData<GeneratedTransaction[]>('/api/llm/finances/generate', formData, 'Ошибка при генерации транзакций.')
  }

  async matchChecklistFromData(formData: FormData): Promise<ChecklistMatchResponse> {
    return this.sendAuthorizedFormData<ChecklistMatchResponse>('/api/llm/checklist/match', formData, 'Ошибка при проверке чек-листа.')
  }

  async transcribeChecklistVoice(formData: FormData): Promise<{ text: string }> {
    return this.sendAuthorizedFormData<{ text: string }>('/api/llm/checklist/transcribe', formData, 'Ошибка при распознавании голоса.')
  }

  async transcribeMemoryVoice(formData: FormData): Promise<{ text: string }> {
    return this.sendAuthorizedFormData<{ text: string }>('/api/llm/memories/transcribe', formData, 'Ошибка при распознавании голоса.')
  }
}
