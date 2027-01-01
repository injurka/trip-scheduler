import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  vi.stubGlobal('navigator', { onLine: true })
})
afterEach(() => vi.unstubAllGlobals())

describe('offline preference', () => {
  it('restores the preference before dispatch', async () => {
    localStorage.setItem('trip-scheduler:forced-offline', 'true')
    const { useConnectivity, onlineFetch } = await import('../src/shared/lib/connectivity')
    expect(useConnectivity().forcedOffline.value).toBe(true)
    await expect(onlineFetch('https://example.com')).rejects.toThrow('офлайн')
  })

  it('persists changes and synchronizes other tabs', async () => {
    const { setForcedOffline, useConnectivity } = await import('../src/shared/lib/connectivity')
    setForcedOffline(true)
    expect(localStorage.getItem('trip-scheduler:forced-offline')).toBe('true')
    localStorage.setItem('trip-scheduler:forced-offline', 'false')
    window.dispatchEvent(new StorageEvent('storage', { key: 'trip-scheduler:forced-offline' }))
    expect(useConnectivity().isOnline.value).toBe(true)
  })

  it('keeps manual offline mode through network flaps until the user resumes', async () => {
    const { setForcedOffline, useConnectivity, onlineFetch } = await import('../src/shared/lib/connectivity')
    const fetch = vi.fn().mockResolvedValue(new Response('ok'))
    vi.stubGlobal('fetch', fetch)
    setForcedOffline(true)
    vi.stubGlobal('navigator', { onLine: false })
    window.dispatchEvent(new Event('offline'))
    await expect(onlineFetch('/trpc')).rejects.toThrow('офлайн')
    expect(fetch).not.toHaveBeenCalled()

    vi.stubGlobal('navigator', { onLine: true })
    window.dispatchEvent(new Event('online'))
    expect(useConnectivity().forcedOffline.value).toBe(true)
    expect(useConnectivity().isOnline.value).toBe(false)
    expect(localStorage.getItem('trip-scheduler:forced-offline')).toBe('true')
    await expect(onlineFetch('/trpc')).rejects.toThrow('офлайн')
    setForcedOffline(false)
    await onlineFetch('/trpc')
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('recovers a missed reconnect on resume without lifting a manual block', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const { setForcedOffline, useConnectivity } = await import('../src/shared/lib/connectivity')
    vi.stubGlobal('navigator', { onLine: true })
    window.dispatchEvent(new Event('focus'))
    expect(useConnectivity().isOnline.value).toBe(true)

    setForcedOffline(true)
    window.dispatchEvent(new Event('focus'))
    expect(useConnectivity().forcedOffline.value).toBe(true)
  })

  it('does not override physical network loss', async () => {
    const { setForcedOffline, useConnectivity, isAppOnline } = await import('../src/shared/lib/connectivity')
    setForcedOffline(true)
    vi.stubGlobal('navigator', { onLine: false })
    window.dispatchEvent(new Event('offline'))
    setForcedOffline(false)
    expect(useConnectivity().isOnline.value).toBe(false)
    expect(isAppOnline()).toBe(false)
    vi.stubGlobal('navigator', { onLine: true })
    window.dispatchEvent(new Event('online'))
    expect(useConnectivity().isOnline.value).toBe(true)
  })
})
