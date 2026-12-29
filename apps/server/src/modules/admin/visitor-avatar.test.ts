import { expect, it } from 'bun:test'
import { visitorAvatar } from './visitor-avatar'

const userId = crypto.randomUUID()
const key = `avatars/${userId}/1735216000000-${crypto.randomUUID()}.webp`
const github = 'https://avatars.githubusercontent.com/u/123'

it('returns only an avatar upload belonging to this user', () => {
  expect(visitorAvatar(userId, key)).toBe(key)
  expect(visitorAvatar(userId, `/${key}`)).toBe(key)
  const multipartKey = key.replace('.webp', '.jpg')
  expect(visitorAvatar(userId, multipartKey)).toBe(multipartKey)
  expect(visitorAvatar(crypto.randomUUID(), key)).toBeNull()
  expect(visitorAvatar(userId, null)).toBeNull()
  expect(visitorAvatar(null, key)).toBeNull()
  expect(visitorAvatar(null, github)).toBeNull()
})

it('normalizes known legacy avatars without exposing arbitrary files', () => {
  for (const key of ['avatars/ghoul.gif', 'avatars/magic-girl.png', 'avatars/maxim.png']) {
    expect(visitorAvatar(userId, `/${key}`)).toBe(key)
    expect(visitorAvatar(userId, key)).toBe(key)
  }
  expect(visitorAvatar(null, '/avatars/ghoul.gif')).toBeNull()
  expect(visitorAvatar(userId, '/avatars/other.gif')).toBeNull()
  expect(visitorAvatar(userId, '/avatars/ghoul.gif?token=secret')).toBeNull()
})

it('allows provider images and removes query parameters and fragments from reports', () => {
  const google = 'https://lh3.googleusercontent.com/a/ACg8_X-y=s96-c'
  const googleAlternate = 'https://lh3.googleusercontent.com/a-/ACg8_X-y'
  const yandex = 'https://avatars.yandex.net/get-yapic/12345/abc-def/islands-200'
  expect(visitorAvatar(userId, `${github}?v=4&token=secret#id`)).toBe(github)
  expect(visitorAvatar(userId, `${google}#fragment`)).toBe(google)
  expect(visitorAvatar(userId, googleAlternate)).toBe(googleAlternate)
  expect(visitorAvatar(userId, yandex.replace('yandex', 'YANDEX'))).toBe(yandex)
})

it('rejects arbitrary URLs, unrelated storage keys and malformed paths', () => {
  for (const value of [
    `/${key}/../other.webp`,
    `//${key}`,
    `${key}?token=secret`,
    key.replace('avatars/', 'trips/'),
    key.replace('.webp', '.svg'),
    `avatars/${userId}/1735216000000-abcdef.webp`,
    'https://example.test/avatar.jpg',
    'http://avatars.githubusercontent.com/u/123',
    '//avatars.githubusercontent.com/u/123',
    'https://avatars.githubusercontent.com.example.test/u/123',
    'https://user:pass@avatars.githubusercontent.com/u/123',
    'https://avatars.githubusercontent.com:8080/u/123',
    'https://avatars.githubusercontent.com/other/../u/123',
    'https://avatars.githubusercontent.com/u/123%2Fsecret',
    'https://lh3.googleusercontent.com/u/123',
    'https://avatars.yandex.net/get-yapic/123/foo/other',
    'data:image/svg+xml,test',
    `${github}?${'a'.repeat(1024)}`,
  ]) {
    expect(visitorAvatar(userId, value)).toBeNull()
  }
})
