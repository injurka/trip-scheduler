import { statfs } from 'node:fs/promises'
import { pool } from 'db'
import { telemetryStats } from '../../telemetry/recorder'

interface Network {
  received: number
  sent: number
}
export type RuntimeSampler = ReturnType<typeof createRuntimeSampler>

export function networkCounters(contents: string): Network | null {
  let total: Network | null = null
  for (const line of contents.split('\n')) {
    const separator = line.indexOf(':')
    if (separator < 0 || line.slice(0, separator).trim() === 'lo')
      continue
    const values = line.slice(separator + 1).trim().split(/\s+/).map(Number)
    if (![values[0], values[8]].every(Number.isFinite))
      continue
    total ??= { received: 0, sent: 0 }
    total.received += values[0]
    total.sent += values[8]
  }
  return total
}

export function byteRate(current: number | undefined, previous: number | undefined, elapsedMs: number) {
  if (current === undefined || previous === undefined || current < previous || elapsedMs <= 0)
    return null
  return (current - previous) * 1000 / elapsedMs
}

export function createRuntimeSampler() {
  let previous: { time: number, cpu: NodeJS.CpuUsage, network: Network | null } | undefined
  let lastTick = performance.now()
  let lagMs: number | null = null
  let dropped = 0

  const timer = setInterval(() => {
    const now = performance.now()
    lagMs = Math.max(lagMs ?? 0, now - lastTick - 1000)
    lastTick = now
  }, 1000).unref()

  return {
    stop: () => clearInterval(timer),
    async read() {
      const [disk, network] = await Promise.all([
        statfs('.').catch(() => null),
        process.platform === 'linux'
          ? Bun.file('/proc/net/dev').text().then(networkCounters).catch(() => null)
          : null,
      ])
      const { enabled, dropped: totalDropped } = telemetryStats()
      const { rss, heapUsed } = process.memoryUsage()
      const cpu = process.cpuUsage()
      const time = performance.now()
      const elapsedMs = time - (previous?.time ?? time)
      const metrics = {
        uptimeSeconds: Math.floor(process.uptime()),
        cpuPercent: previous && elapsedMs > 0
          ? (cpu.user - previous.cpu.user + cpu.system - previous.cpu.system) / (elapsedMs * 10)
          : null,
        rssBytes: rss,
        heapBytes: heapUsed,
        lagMs,
        freeBytes: disk ? disk.bavail * disk.bsize : null,
        totalBytes: disk ? disk.blocks * disk.bsize : null,
        receivedBps: byteRate(network?.received, previous?.network?.received, elapsedMs),
        sentBps: byteRate(network?.sent, previous?.network?.sent, elapsedMs),
        poolTotal: pool.totalCount,
        poolWaiting: pool.waitingCount,
        poolMax: pool.options.max,
        droppedDelta: enabled ? Math.max(0, totalDropped - dropped) : null,
      }
      lagMs = null
      return {
        metrics,
        acknowledge() {
          previous = { time, cpu, network }
          dropped = totalDropped
        },
        restore() {
          if (metrics.lagMs !== null)
            lagMs = Math.max(lagMs ?? 0, metrics.lagMs)
        },
      }
    },
  }
}
