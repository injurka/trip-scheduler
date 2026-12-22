import { getConfig } from '@injurka/obsidian-importer-core/config/loader'
import { queryNominatim, queryPhoton, reverseNominatim, reversePhoton } from '@injurka/obsidian-importer-core/lib/geocode'
import { dayPrompt, parseDayCompletion } from '@injurka/obsidian-importer-core/lib/llm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { authUtils } from '~/lib/auth.utils'
import { createAiChatRequest, DEFAULT_AI_MODEL } from '~/lib/llm'
import { recordUsage } from '~/modules/ai-trip/ai-trip.service'
import { quotaService } from '~/services/quota.service'

const schema = z.union([
  z.object({ method: z.literal('day'), value: z.string().min(1).max(80000) }),
  z.object({ method: z.enum(['queryPhoton', 'queryNominatim']), value: z.string().min(1).max(500) }),
  z.object({ method: z.enum(['reversePhoton', 'reverseNominatim']), value: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]) }),
])

export const obsidianController = new Hono()
obsidianController.post('/', bodyLimit({ maxSize: 400000 }), async (c) => {
  const user = await authUtils.getUserFromToken(c.req.header('authorization')?.split(' ')[1])
  if (!user)
    return c.json({ error: 'Требуется авторизация' }, 401)
  const input = schema.safeParse(await c.req.json().catch(() => null))
  if (!input.success)
    return c.json({ error: 'Некорректный запрос импорта' }, 400)
  const { method, value } = input.data
  if (method === 'day') {
    await quotaService.checkLlmCreditQuota(user.id)
    const result = await createAiChatRequest({ system: dayPrompt, user: `Day note content:\n\n${value}` }, {
      model: DEFAULT_AI_MODEL,
      temperature: 0.2,
      response_format: { type: 'text' },
      max_tokens: 8000,
    })
    if (result.usage) {
      await recordUsage(user.id, {
        model: DEFAULT_AI_MODEL,
        promptTokens: result.usage.prompt_tokens,
        completionTokens: result.usage.completion_tokens,
      }, 'obsidianDay')
    }
    return c.json(parseDayCompletion(result.choices[0]?.message?.content))
  }
  const cfg = getConfig()
  if (method === 'queryPhoton' || method === 'queryNominatim')
    return c.json(await ({ queryPhoton, queryNominatim })[method](value, cfg))
  if (typeof value === 'string')
    return c.json({ error: 'Ожидались координаты' }, 400)
  return c.json(await ({ reversePhoton, reverseNominatim })[method](value, cfg))
})
