import type { CityAliases } from './day-context'
import { readFileSync } from 'node:fs'
import { normalizeGeocodeKeyPart } from './geocode'
import { isRecord } from './value-guards'

export interface CityMappingManifest {
  mappings: Record<string, string>
  aliases: CityAliases
}

const UUID_RE = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i

export function loadCityMappingManifest(path?: string): CityMappingManifest {
  if (!path)
    return { mappings: {}, aliases: {} }

  const parsed = JSON.parse(readFileSync(path, 'utf8')) as { version?: unknown, mappings?: unknown }
  if (parsed.version !== 1 || !Array.isArray(parsed.mappings)) {
    throw new Error('city mapping manifest должен содержать { "version": 1, "mappings": [{ "label", "placeId", "aliases"? }] }.')
  }

  const mappings: Record<string, string> = {}
  const aliases: CityAliases = {}

  const registerAlias = (rawAlias: string, canonical: string): void => {
    const normalizedAlias = normalizeGeocodeKeyPart(rawAlias)
    if (!normalizedAlias)
      return
    const existing = aliases[normalizedAlias]
    if (existing && existing !== canonical)
      throw new Error(`Alias «${rawAlias}» уже привязан к «${existing}» (конфликт с «${canonical}»).`)
    aliases[normalizedAlias] = canonical
  }

  for (const entry of parsed.mappings) {
    if (!entry || typeof entry !== 'object' || !('label' in entry) || !('placeId' in entry))
      throw new Error('Каждое mapping должно содержать label и placeId.')
    const { label, placeId, aliases: rawAliases } = entry as { label: unknown, placeId: unknown, aliases?: unknown }
    if (typeof label !== 'string' || !label.trim() || typeof placeId !== 'string' || !UUID_RE.test(placeId))
      throw new Error('Mapping требует непустой точный label и UUID placeId.')
    if (Object.hasOwn(mappings, label))
      throw new Error(`В city mapping manifest повторяется label «${label}».`)
    mappings[label] = placeId

    if (rawAliases !== undefined) {
      if (!Array.isArray(rawAliases) || rawAliases.some(alias => typeof alias !== 'string' || !alias.trim()))
        throw new Error(`Mapping «${label}»: aliases должен быть массивом непустых строк.`)
      for (const rawAlias of rawAliases)
        registerAlias(rawAlias as string, label)
    }
  }

  // Top-level aliases: { "Сингапур": ["Singapore"], ... } — не требуют placeId.
  const topLevelAliases = (parsed as { aliases?: unknown }).aliases
  if (topLevelAliases !== undefined) {
    if (!isRecord(topLevelAliases))
      throw new Error('Поле aliases в city mapping manifest должно быть объектом canonicalCity → [aliases].')
    for (const [canonical, values] of Object.entries(topLevelAliases)) {
      if (!Array.isArray(values) || values.some(alias => typeof alias !== 'string' || !alias.trim()))
        throw new Error(`Aliases для «${canonical}» должен быть массивом непустых строк.`)
      for (const rawAlias of values)
        registerAlias(rawAlias as string, canonical)
      registerAlias(canonical, canonical)
    }
  }

  // Ensure canonical labels resolve to themselves too.
  for (const label of Object.keys(mappings))
    registerAlias(label, label)

  return { mappings, aliases }
}
