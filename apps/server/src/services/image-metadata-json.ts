// PostgreSQL jsonb rejects NUL padding found in some IPTC and EXIF strings.
export function stripMetadataNulls<T>(value: T): T {
  if (typeof value === 'string')
    return value.replaceAll('\0', '') as T

  if (Array.isArray(value))
    return value.map(stripMetadataNulls) as T

  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, stripMetadataNulls(item)]),
    ) as T
  }

  return value
}
