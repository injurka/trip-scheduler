import { isValidCoordinate } from './geo-utils'

type Geometry = [number, number][]
export interface RoadMetrics { distance: number, duration: number }
const STORE = 'routes'
const MAX_ROUTES = 500
let database: Promise<IDBDatabase> | undefined

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('trip-scheduler-road-geometry', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE).createIndex('savedAt', 'savedAt')
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      db.onclose = () => {
        database = undefined
      }
      resolve(db)
    }
  })

  return database
}

export async function readRoadGeometries(keys: string[], metrics?: Map<string, RoadMetrics>) {
  const cached = new Map<string, Geometry>()

  try {
    const db = await openDatabase()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE)
      const store = tx.objectStore(STORE)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)

      for (const key of keys) {
        const request = store.get(key)
        request.onsuccess = () => {
          const geometry = request.result?.geometry

          if (Array.isArray(geometry) && geometry.length >= 2 && geometry.every(isValidCoordinate)) {
            cached.set(key, geometry)

            if (request.result.metrics)
              metrics?.set(key, request.result.metrics)
          }
        }
      }
    })
  }
  catch {
    // Storage may be unavailable in private browsing.
    database = undefined
  }

  return cached
}

export async function saveRoadGeometry(key: string, geometry: Geometry, metrics?: RoadMetrics) {
  try {
    const db = await openDatabase()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      store.put({ geometry, metrics, savedAt: Date.now() }, key)
      const count = store.count()
      count.onsuccess = () => {
        if (count.result <= MAX_ROUTES)
          return

        const oldest = store.index('savedAt').openKeyCursor()
        oldest.onsuccess = () => {
          if (oldest.result)
            store.delete(oldest.result.primaryKey)
        }
      }
    })
  }
  catch {
    // The map still has the in-memory route when storage is full.
  }
}
