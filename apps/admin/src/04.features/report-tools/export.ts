function cell(text: string) {
  // Guard formula prefixes even when a user-controlled name starts with whitespace.
  const value = /^\s*[=+@-]/.test(text) ? `'${text}` : text
  return `"${value.replaceAll('"', '""')}"`
}

export function asCsv(rows: string[][]) {
  return `\uFEFF${rows.map(row => row.map(cell).join(';')).join('\r\n')}`
}

export function reportCsv(report: object) {
  const rows = [['Поле', 'Значение']]
  function visit(path: string, value: unknown) {
    if (value !== null && typeof value === 'object') {
      for (const [key, child] of Object.entries(value))
        visit(Array.isArray(value) ? `${path}[${key}]` : path ? `${path}.${key}` : key, child)
    }
    else {
      rows.push([path, value == null ? '' : String(value)])
    }
  }
  visit('', report)
  return asCsv(rows)
}

export function saveFile(filename: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
