import type { ActivityPayload } from '../types'
import { process } from '#platform'
import { getConfig } from '../config/loader'
import { dedentText, explicitActivityTag } from '../parsers/activity'
import { stableId } from './stable-id'

const ACTIVITY_TAGS = ['transport', 'walk', 'food', 'attraction', 'relax', 'activity'] as const
const CLOCK_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function mergeLlmActivitiesWithRawMarkdown(
  llmActs: ActivityPayload[],
  rawActs: ActivityPayload[],
): ActivityPayload[] {
  // An explicit Markdown timeline is authoritative; LLM output may enrich it,
  // but must not append alternative/duplicate activities or change its times.
  if (rawActs.length === 0)
    return [...llmActs].sort((a, b) => a.startTime.localeCompare(b.startTime))

  const merged: ActivityPayload[] = []

  for (let i = 0; i < rawActs.length; i++) {
    const raw = rawActs[i]
    const matchedLlm = llmActs.find((llm) => {
      if (llm.startTime === raw.startTime)
        return true
      const rawNorm = raw.title.toLowerCase()
      const llmNorm = llm.title.toLowerCase()
      return rawNorm.includes(llmNorm.slice(0, 10)) || llmNorm.includes(rawNorm.slice(0, 10))
    })

    if (matchedLlm) {
      merged.push({
        ...raw,
        tag: raw.sections?.some(section => section.type === 'metro' || section.type === 'bus')
          ? 'transport'
          : explicitActivityTag(raw.title) || matchedLlm.tag || raw.tag,
        sections: raw.sections && raw.sections.length > 0 ? raw.sections : matchedLlm.sections,
      })
    }
    else {
      merged.push(raw)
    }
  }

  return merged.sort((a, b) => a.startTime.localeCompare(b.startTime))
}

export async function generateActivitiesViaDirectLlm(
  canvasNote: string,
  modelName?: string,
): Promise<ActivityPayload[] | null> {
  const apiKey = process.env.AI_HUBMIX_KEY || process.env.OPENAI_API_KEY
  if (!apiKey)
    return null

  const cfg = getConfig()
  const isHubMix = !!process.env.AI_HUBMIX_KEY
  const baseUrl = isHubMix
    ? 'https://aihubmix.com/v1/chat/completions'
    : (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1/chat/completions')

  const targetModel = modelName || cfg.defaultModel
  const timeoutMs = cfg.llmTimeoutMs ?? 45000

  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      model: targetModel,
      messages: [
        { role: 'system', content: dayPrompt },
        { role: 'user', content: `Day note content:\n\n${canvasNote}` },
      ],
      temperature: 0.2,
    }),
  })

  if (!response.ok) {
    const errText = await response.text()
    throw new Error(`LLM Error ${response.status}: ${errText}`)
  }

  const result = (await response.json())
  const content = result.choices?.[0]?.message?.content
  return parseDayCompletion(content)
}

export const dayPrompt = `You are an expert travel planner assistant.
Your task is to parse a detailed day markdown schedule for a trip into a structured JSON array of activity objects.

Requirements for the output JSON schema:
Return a JSON array of objects with the following schema:
[
  {
    "startTime": "HH:MM",
    "endTime": "HH:MM",
    "title": "Clear concise activity title",
    "tag": "transport" | "walk" | "food" | "attraction" | "relax" | "activity",
    "sections": [
      {
        "type": "description",
        "text": "Detailed description in Russian. Preserve all important logistics, tips, instructions, and context."
      }
    ]
  }
]

IMPORTANT Guidelines:
1. Every activity MUST have valid startTime and endTime in 24-hour "HH:MM" format.
2. If time in source is "10:00 - 12:30", startTime is "10:00", endTime is "12:30".
3. Assign appropriate tag:
   - "transport" for flights, trains, subway, metro, taxi, transfers, car rides.
   - "food" for breakfast, lunch, dinner, night markets, snacks, cafes, tasting.
   - "walk" for walking tours, hiking, strolling parks, trails.
   - "attraction" for sightseeing, temples, museums, observation decks, landmarks.
   - "relax" for hotel check-in, onsen, swimming, rest, chill.
   - "activity" for workshops, experiences, shows.
4. Keep the output ONLY as pure JSON array without markdown backticks or commentary.`

export function parseDayCompletion(content?: string | null): ActivityPayload[] | null {
  if (!content)
    return null

  let cleanJson = content.trim()
  if (cleanJson.startsWith('```json')) {
    cleanJson = cleanJson.replace(/^```json\n?/, '').replace(/\n?```$/, '')
  }
  else if (cleanJson.startsWith('```')) {
    cleanJson = cleanJson.replace(/^```\n?/, '').replace(/\n?```$/, '')
  }

  try {
    const parsed: unknown = JSON.parse(cleanJson)
    if (Array.isArray(parsed)) {
      const activities: ActivityPayload[] = []
      for (const item of parsed) {
        if (!isRecord(item)
          || typeof item.title !== 'string'
          || !item.title.trim()
          || typeof item.startTime !== 'string'
          || !CLOCK_TIME_PATTERN.test(item.startTime)
          || typeof item.endTime !== 'string'
          || !CLOCK_TIME_PATTERN.test(item.endTime)) {
          return null
        }

        const tag = typeof item.tag === 'string' && (ACTIVITY_TAGS as readonly string[]).includes(item.tag)
          ? item.tag as ActivityPayload['tag']
          : 'activity'
        const rawSections = Array.isArray(item.sections) ? item.sections : []
        const descriptions = rawSections
          .filter(section => isRecord(section) && section.type === 'description' && typeof section.text === 'string')
          .map((section, index) => ({
            id: stableId('llm-section', item.startTime, item.title, index),
            type: 'description' as const,
            text: dedentText(String(section.text)),
          }))

        if (descriptions.length === 0 && typeof item.text === 'string') {
          descriptions.push({
            id: stableId('llm-section', item.startTime, item.title, 0),
            type: 'description',
            text: dedentText(item.text),
          })
        }

        activities.push({
          id: stableId('llm-activity', item.startTime, item.endTime, item.title),
          startTime: item.startTime,
          endTime: item.endTime,
          title: item.title.trim(),
          tag,
          sections: descriptions,
        })
      }
      return activities
    }
  }
  catch {
    // JSON parse error
  }

  return null
}
