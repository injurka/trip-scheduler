import { ApiClient } from '@injurka/obsidian-importer-core/lib/api-client'
import { expect, it } from 'bun:test'
import { providerErrorCode } from '~/lib/llm/attempt'
import { CreateTripInputSchema, TripSchema, UpdateTripInputSchema } from '~/modules/trip/trip.schemas'

it('only records coarse provider failures', () => {
  expect(providerErrorCode({ status: 429, message: 'private' })).toBe('HTTP_429')
  expect(providerErrorCode({ status: 'private' })).toBe('OTHER')
  expect(providerErrorCode({ status: 12345 })).toBe('OTHER')
  expect(providerErrorCode(new Error('private'))).toBe('OTHER')
  expect(providerErrorCode(Object.assign(new Error('private'), { name: 'APIConnectionTimeoutError' }))).toBe('TIMEOUT')
})

it('allows legacy creation, reserves AI creation for the server and excludes source from edits and responses', () => {
  const title = 'test'
  expect(CreateTripInputSchema.parse({ title })).toEqual({ title })
  for (const creationSource of ['manual', 'import'] as const)
    expect(CreateTripInputSchema.parse({ title, creationSource })).toEqual({ title, creationSource })
  expect(CreateTripInputSchema.safeParse({ title, creationSource: 'ai' }).success).toBeFalse()
  expect(UpdateTripInputSchema.shape.details.parse({ creationSource: 'manual' })).toEqual({})
  expect(TripSchema.partial().parse({ creationSource: 'ai' })).toEqual({})
})

it('marks new trips created by the importer and leaves updates unchanged', async () => {
  const calls: unknown[] = []
  const api = new ApiClient('https://example.invalid', {
    async fetch(_url, init) {
      calls.push(JSON.parse(String(init.body)))
      return Response.json({ id: 'trip' })
    },
  })
  await api.createTrip({ title: 'test' })
  await api.updateTrip('trip', { title: 'updated' })
  expect(calls).toEqual([
    { title: 'test', creationSource: 'import' },
    { id: 'trip', details: { title: 'updated' } },
  ])
})
