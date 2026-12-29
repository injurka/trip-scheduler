import { beforeEach, expect, it, vi } from 'vitest'
import { bindDiagnostics } from '../src/shared/services/telemetry/diagnostics'

const mocks = vi.hoisted(() => ({
  getUnsent: vi.fn(),
  markSynced: vi.fn(),
  ingest: vi.fn(),
  store: {
    duplicateCount: 0,
    droppedCount: 0,
    isSyncing: false,
    syncError: null as string | null,
    lastSyncAt: null as number | null,
    refreshStatus: vi.fn(),
  },
}))
vi.mock('~/shared/store/auth.store', () => ({ useAuthStore: () => ({ isAuthenticated: true, user: { id: '11111111-1111-4111-8111-111111111111' } }) }))
vi.mock('~/shared/store/tracking.store', () => ({ useTrackingStore: () => Object.assign(mocks.store, { markSynced: mocks.markSynced }) }))
vi.mock('~/shared/services/trpc/trpc.service', () => ({ trpc: { tracking: { ingestBatch: { mutate: mocks.ingest } } } }))
vi.mock('~/shared/services/tracking/geotrack-client', () => ({ geotrack: { getUnsent: mocks.getUnsent, markSynced: mocks.markSynced }, parseTrackPoint: (point: unknown) => point }))
const { runSync, startSyncWorker, stopSyncWorker } = await import('../src/shared/services/tracking/track-sync')
const points = ['a', 'b'].map(clientPointId => ({
  clientPointId,
  tsUtc: 1,
  lat: 1,
  lng: 2,
  altitude: null,
  accuracy: 5,
  speed: 0,
  bearing: null,
  activity: 'still',
  activityConfidence: 90,
  sessionId: 'session',
}))
beforeEach(() => {
  localStorage.setItem('auth_user', JSON.stringify({ id: '11111111-1111-4111-8111-111111111111' }))
  vi.resetAllMocks()
  mocks.store.droppedCount = 0
  mocks.store.lastSyncAt = null
  mocks.store.isSyncing = false
  mocks.store.syncError = null
  mocks.getUnsent.mockResolvedValue(points)
  mocks.markSynced.mockResolvedValue(undefined)
  mocks.store.refreshStatus.mockResolvedValue(undefined)
})
it('retains points on a lost response and acknowledges the retry', async () => {
  mocks.ingest.mockRejectedValueOnce(new Error('Failed to fetch'))
  await expect(runSync()).rejects.toThrow()
  expect(mocks.markSynced).not.toHaveBeenCalled()
  expect(mocks.store.syncError).toContain('сохранены')
  mocks.ingest.mockResolvedValueOnce({ accepted: ['a', 'b'], rejectedCount: 0 })
  await expect(runSync()).resolves.toBe(2)
  expect(mocks.markSynced).toHaveBeenCalledWith(['a', 'b'], '11111111-1111-4111-8111-111111111111')
  expect(mocks.store.syncError).toBeNull()
})
it('retains rejected points and ignores unrelated acknowledgements', async () => {
  const updated = vi.fn()
  window.addEventListener('tracking-summaries-changed', updated, { once: true })
  mocks.ingest.mockResolvedValue({ accepted: ['a', 'foreign'], rejectedCount: 1 })
  await expect(runSync()).rejects.toThrow('часть')
  expect(updated).toHaveBeenCalledOnce()
  expect(mocks.markSynced).toHaveBeenCalledWith(['a'], '11111111-1111-4111-8111-111111111111')
})

it('distinguishes an actual conflict from a partial response and reports recovery only after a successful retry', async () => {
  const record = vi.fn()
  const stop = bindDiagnostics(record)

  try {
    mocks.ingest.mockRejectedValueOnce({ data: { httpStatus: 409 }, message: 'private' })
      .mockResolvedValueOnce({ accepted: ['a'] })
      .mockResolvedValueOnce({ accepted: ['a', 'b'] })
    await expect(runSync()).rejects.toMatchObject({ data: { httpStatus: 409 } })
    await expect(runSync()).rejects.toThrow('часть')
    await expect(runSync()).resolves.toBe(2)
    const diagnostics = record.mock.calls.map(([details]) => details)
    expect(diagnostics).toMatchObject([
      { name: 'sync.conflict', code: 'conflict' },
      { name: 'sync.retry' },
      { name: 'sync.error', code: 'partial' },
      { name: 'sync.retry' },
      { name: 'sync.success', lastSyncAt: mocks.store.lastSyncAt },
      { name: 'sync.recovered', lastSyncAt: mocks.store.lastSyncAt },
    ])
    expect(JSON.stringify(diagnostics)).not.toMatch(/private|clientPointId|lat|lng/)
  }
  finally {
    stop()
  }
})
it('shares one in-flight upload with concurrent callers', async () => {
  let resolve!: (result: { accepted: string[], rejectedCount: number }) => void
  mocks.ingest.mockReturnValue(new Promise((r) => {
    resolve = r
  }))
  const first = runSync()
  const second = runSync()
  expect(first).toBe(second)
  await vi.waitFor(() => expect(mocks.ingest).toHaveBeenCalledOnce())
  resolve({ accepted: ['a', 'b'], rejectedCount: 0 })
  await expect(first).resolves.toBe(2)
  await expect(second).resolves.toBe(2)
  expect(mocks.store.isSyncing).toBe(false)
})
it('retires discarded measurements without claiming a successful upload', async () => {
  mocks.ingest.mockResolvedValue({ accepted: ['a', 'b'], dropped: ['a', 'b'], insertedCount: 0 })
  await expect(runSync()).resolves.toBe(0)
  expect(mocks.store.droppedCount).toBe(2)
  expect(mocks.store.lastSyncAt).toBeNull()
  expect(mocks.markSynced).toHaveBeenCalledWith(['a', 'b'], '11111111-1111-4111-8111-111111111111', false)
})
it('aborts an in-flight browser upload and retries once when forced offline is disabled', async () => {
  const { setForcedOffline } = await import('../src/shared/lib/connectivity')
  mocks.ingest.mockImplementationOnce((_, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')))
  })).mockResolvedValueOnce({ accepted: ['a', 'b'] })
  startSyncWorker()

  try {
    await vi.waitFor(() => expect(mocks.ingest).toHaveBeenCalledOnce())
    setForcedOffline(true)
    await vi.waitFor(() => expect(mocks.store.isSyncing).toBe(false))
    expect(mocks.markSynced).not.toHaveBeenCalled()
    expect(mocks.store.syncError).toBeNull()
    setForcedOffline(false)
    await vi.waitFor(() => expect(mocks.markSynced).toHaveBeenCalledOnce())
    expect(mocks.ingest).toHaveBeenCalledTimes(2)
  }
  finally {
    stopSyncWorker()
    setForcedOffline(false)
  }
})
