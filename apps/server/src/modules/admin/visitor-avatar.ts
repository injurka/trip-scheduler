import { validate as isUuid } from 'uuid'

const legacyAvatars = new Set(['avatars/ghoul.gif', 'avatars/magic-girl.png', 'avatars/maxim.png'])

const providerPaths = new Map([
  ['lh3.googleusercontent.com', /^\/a-?\/[\w-]+(?:=s\d{1,4}(?:-[a-z\d]+)*)?$/],
  ['avatars.githubusercontent.com', /^\/u\/\d+$/],
  ['avatars.yandex.net', /^\/get-yapic\/\d+\/[\w-]+\/islands-200$/],
])

// Users can edit avatarUrl. Only expose known avatar keys and OAuth image paths in reports.
export function visitorAvatar(userId: string | null, value: string | null): string | null {
  if (!userId || !isUuid(userId) || !value || value.length > 1024)
    return null

  const key = value.replace(/^\//, '')
  if (legacyAvatars.has(key))
    return key

  const upload = /^avatars\/([\da-f-]+)\/\d{13}-([\da-f-]+)\.(?:webp|jpe?g|png|gif|avif)$/.exec(key)
  if (upload)
    return upload[1] === userId && isUuid(upload[2]) ? key : null

  const remote = /^https:\/\/([\w.-]+)(\/[^?#]+)/i.exec(value)
  if (!remote)
    return null

  const host = remote[1].toLowerCase()
  const path = remote[2]
  return providerPaths.get(host)?.test(path) ? `https://${host}${path}` : null
}
