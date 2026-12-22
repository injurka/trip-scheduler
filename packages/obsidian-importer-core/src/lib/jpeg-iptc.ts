// Replace trailing NUL padding in Photoshop IPTC keywords with spaces.
// Keep segment lengths intact and stop before compressed image data.
export function normalizeJpegKeywords(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes[0] !== 0xFF || bytes[1] !== 0xD8)
    return bytes
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  let copy: Uint8Array<ArrayBuffer> | undefined
  for (let pos = 2; pos + 4 <= bytes.length && bytes[pos] === 0xFF;) {
    const marker = bytes[pos + 1]
    if (marker === 0xDA || marker === 0xD9)
      break
    const length = view.getUint16(pos + 2)
    const end = pos + 2 + length
    if (length < 2 || end > bytes.length)
      break
    const start = pos + 4
    pos = end
    if (marker !== 0xED || String.fromCharCode(...bytes.subarray(start, start + 14)) !== 'Photoshop 3.0\0')
      continue
    for (let resource = start + 14; resource + 12 <= end;) {
      if (view.getUint32(resource) !== 0x3842494D) // 8BIM
        break
      const id = view.getUint16(resource + 4)
      const sizeAt = resource + 6 + ((bytes[resource + 6] + 2) & ~1)
      if (sizeAt + 4 > end)
        break
      const size = view.getUint32(sizeAt)
      const limit = sizeAt + 4 + size
      if (limit > end)
        break
      resource = limit + size % 2
      if (id !== 0x0404) // IPTC
        continue
      for (let field = sizeAt + 4; field + 5 <= limit && bytes[field] === 0x1C;) {
        const tag = view.getUint16(field + 1)
        const count = view.getUint16(field + 3)
        field += 5 + count
        if (count >= 0x8000 || field > limit)
          break
        if (tag !== 0x0219 || !count || bytes[field - 1] !== 0)
          continue
        let from = field
        while (from > field - count && bytes[from - 1] === 0)
          from--
        copy ??= new Uint8Array(bytes)
        copy.fill(32, from, field)
      }
    }
  }
  return copy ?? bytes
}
