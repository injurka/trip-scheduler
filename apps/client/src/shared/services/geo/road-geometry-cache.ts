import { isValidCoordinate } from './geo-utils'

type Geometry = [number, number][]
export interface RoadMetrics { distance: number, duration: number }
export interface RoadRecord extends RoadMetrics {
  geometry: Geometry
  savedAt: number
  syncedTripId?: string
}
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

export async function readRoadGeometries(keys: string[]) {
  const cached = new Map<string, RoadRecord>()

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
            const { metrics, savedAt, syncedTripId } = request.result
            cached.set(key, { geometry, ...metrics, savedAt, syncedTripId })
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

export async function saveRoadGeometry(key: string, {
  geometry,
  savedAt,
  syncedTripId,
  distance,
  duration,
}: RoadRecord) {
  try {
    const db = await openDatabase()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      store.put({ geometry, metrics: { distance, duration }, savedAt, syncedTripId }, key)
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

// A delayed upload must not resurrect an evicted route or replace a newer calculation.
export async function markRoadSynced(key: string, savedAt: number, tripId: string) {
  try {
    const db = await openDatabase()
    const store = db.transaction(STORE, 'readwrite').objectStore(STORE)
    const request = store.get(key)
    request.onsuccess = () => {
      if (request.result?.savedAt === savedAt)
        store.put({ ...request.result, syncedTripId: tripId }, key)
    }
  }
  catch {
    // A missing marker only causes a redundant upload on the next visit.
  }
}
