import { expect, it, spyOn } from 'bun:test'
import { decode } from 'hono/jwt'
import { authUtils } from '~/lib/auth.utils'

it('separates admin, API and OAuth tokens and expires admin sessions after one hour', async () => {
  const account = { id: crypto.randomUUID(), email: 'admin@example.test' }
  const now = Math.floor(Date.now() / 1000)
  const clock = spyOn(Date, 'now').mockReturnValue(now * 1000)
  try {
    const adminToken = await authUtils.generateAdminToken(account)
    const accessToken = await authUtils.generateAccessToken(account)
    const oauth = await authUtils.createOAuthState('test-state', account.id)

    expect(decode(adminToken).payload).toEqual({ id: account.id, purpose: 'admin', exp: now + 3600 })
    expect(await authUtils.verifyAdminToken(adminToken)).toEqual({ id: account.id })
    expect(await authUtils.verifyToken(adminToken)).toBeNull()
    expect(await authUtils.verifyOAuthState(adminToken)).toBeNull()
    expect(await authUtils.verifyAdminToken(accessToken)).toBeNull()
    expect(await authUtils.verifyAdminToken(oauth)).toBeNull()
    expect(await authUtils.verifyAdminToken('invalid')).toBeNull()

    clock.mockReturnValue((now + 3600) * 1000)
    expect(await authUtils.verifyAdminToken(adminToken)).toBeNull()
    expect(await authUtils.verifyToken(accessToken)).toEqual(account)
  }
  finally {
    clock.mockRestore()
  }
})
