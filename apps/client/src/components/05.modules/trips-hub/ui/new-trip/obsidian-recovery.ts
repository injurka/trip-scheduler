import type { ImportPlan } from '@injurka/obsidian-importer-core/types/index'
import { openDB } from 'idb'

export interface Snapshot {
  plan: ImportPlan
  files: { path: string, file: File }[]
  draftKey: string
}

export function recoveryKey(url: string, user: string) {
  return JSON.stringify([url, user])
}

export function recoveryDB() {
  return openDB('obsidian-uploads', 1, {
    upgrade(db) {
      db.createObjectStore('snapshots')
      db.createObjectStore('trips')
      db.createObjectStore('uploads')
    },
  })
}

export async function locked<T>(key: string, task: () => Promise<T>) {
  if (!navigator.locks)
    return task()

  return navigator.locks.request(`obsidian:${key}`, { ifAvailable: true }, async (lock) => {
    if (!lock)
      throw new Error('Импорт выполняется в другой вкладке.')

    return task()
  })
}

export async function clearRecovery(key: string) {
  const db = await recoveryDB()
  const tx = db.transaction(['snapshots', 'trips', 'uploads'], 'readwrite')
  tx.objectStore('snapshots').delete(key)
  tx.objectStore('trips').delete(key)
  tx.objectStore('uploads').delete(IDBKeyRange.bound([key], [key, []]))
  await tx.done
}
