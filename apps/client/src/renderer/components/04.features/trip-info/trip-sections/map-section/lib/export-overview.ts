import type { Map as LibreMap } from 'maplibre-gl'

export function exportOverview(map: LibreMap, title: string, labels: { x: number, y: number, name: string }[]) {
  return new Promise<void>((resolve, reject) => {
    function render() {
      try {
        const source = map.getCanvas()
        const canvas = document.createElement('canvas')
        canvas.width = source.width
        canvas.height = source.height
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(source, 0, 0)
        ctx.scale(canvas.width / source.clientWidth, canvas.height / source.clientHeight)
        ctx.font = 'bold 14px sans-serif'
        ctx.fillStyle = '#152b42'
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 4
        ctx.lineJoin = 'round'
        const centered = labels.map(({ x, y, name }) => {
          const label = name.split(' · ')[0]!.slice(0, 16)
          const width = ctx.measureText(label).width

          return { x: Math.max(4, Math.min(source.clientWidth - width - 4, x - width / 2)), y: y - 14, name: label }
        })

        for (const { x, y, name } of [...centered, { x: 16, y: 25, name: title }, { x: 16, y: source.clientHeight - 12, name: '© OpenStreetMap contributors' }]) {
          ctx.strokeText(name, x, y)
          ctx.fillText(name, x, y)
        }

        canvas.toBlob((blob) => {
          if (!blob)
            return reject(new Error('PNG'))

          const a = document.createElement('a')
          a.href = URL.createObjectURL(blob)
          a.download = 'trip-overview.png'
          a.click()
          setTimeout(() => URL.revokeObjectURL(a.href), 30000)
          resolve()
        })
      }
      catch (error) {
        reject(error)
      }
    }
    map.once('render', render)
    map.triggerRepaint()
  })
}
