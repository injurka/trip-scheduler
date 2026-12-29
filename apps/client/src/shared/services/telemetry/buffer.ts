import type { TelemetryBatch } from '@injurka/trip-contract/telemetry'
import { bufferTtlMs, telemetryBatchSchema } from '@injurka/trip-contract/telemetry'
import { isId, isOwner } from './identity'

const key = 'trip-scheduler:telemetry-buffer'
const capacity = 100

interface Entry {
  owner: string
  sessionId: string
  body: TelemetryBatch
}

function valid(entry: unknown): Entry[] {
  if (!entry || typeof entry !== 'object' || !('owner' in entry) || !('sessionId' in entry) || !('body' in entry))
    return []

  const { owner, sessionId } = entry

  if (!isOwner(owner) || !isId(sessionId))
    return []

  const body = telemetryBatchSchema.safeParse(entry.body).data

  if (!body)
    return []

  const now = Date.now()
  body.events = body.events.filter(e => e.clientEventId && e.occurredAt && now - e.occurredAt < bufferTtlMs && e.occurredAt <= now)

  return body.events.length ? [{ owner, sessionId, body }] : []
}

/** No request headers in storage. Validate the entire untrusted snapshot before using it. */
export function createBuffer() {
  let memory: Entry[] = []
  let blocked = false

  function read(): Entry[] {
    try {
      if (!blocked) {
        const raw = localStorage.getItem(key)
        const entries: unknown = raw && raw.length < 65536 ? JSON.parse(raw) : []

        return Array.isArray(entries) ? entries.slice(-capacity).flatMap(valid) : []
      }
    }
    catch (error) {
      if (error instanceof SyntaxError)
        return []

      blocked = true
    }

    return memory.flatMap(valid)
  }

  function write(entries: Entry[]) {
    let room = capacity
    memory = []

    for (const entry of entries.slice().reverse()) {
      if (!room)
        break

      const events = entry.body.events.slice(-room)
      room -= events.length
      memory.unshift({ ...entry, body: { ...entry.body, events } })
    }

    if (!blocked) {
      try {
        if (memory.length)
          localStorage.setItem(key, JSON.stringify(memory))
        else
          localStorage.removeItem(key)
      }
      catch {
        blocked = true
      }
    }
  }

  return {
    add(entry: Entry) {
      const entries = read()
      const [next] = valid(entry)

      if (!next)
        return

      const last = entries.at(-1)

      if (last && last.owner === next.owner && last.sessionId === next.sessionId
        && last.body.events.length + next.body.events.length <= 20
        && last.body.platform === next.body.platform && last.body.release === next.body.release
        && last.body.os === next.body.os && last.body.browser === next.body.browser) {
        last.body.events.push(...next.body.events)
      }
      else {
        entries.push(next)
      }

      write(entries)
    },
    pending(owner: string) {
      const entries = read()
      write(entries)

      return entries.filter(entry => entry.owner === owner)
    },
    remove(body: TelemetryBatch) {
      // A newer batch from another tab may have joined the stored one during the POST.
      const ids = new Set(body.events.map(event => event.clientEventId))
      const entries = read()

      for (const entry of entries)
        entry.body.events = entry.body.events.filter(event => !ids.has(event.clientEventId))

      write(entries.filter(entry => entry.body.events.length))
    },
  }
}
