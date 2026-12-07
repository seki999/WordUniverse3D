import {
  DEFAULT_USER_PREFERENCES,
  type ReviewSessionLog,
  type UserPreferences,
  type WordLearningRecord
} from '@/types/learning'

const DB_NAME = 'WordUniverseUserDB'
const DB_VERSION = 1
const STORE_RECORDS = 'learning_records'
const STORE_LOGS = 'review_logs'
const STORE_PREFS = 'preferences'

function openUserDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_RECORDS)) {
        db.createObjectStore(STORE_RECORDS, { keyPath: 'wordId' })
      }
      if (!db.objectStoreNames.contains(STORE_LOGS)) {
        db.createObjectStore(STORE_LOGS, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(STORE_PREFS)) {
        db.createObjectStore(STORE_PREFS, { keyPath: 'key' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function txComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

export async function loadAllLearningRecords(): Promise<Record<string, WordLearningRecord>> {
  const db = await openUserDb()
  const tx = db.transaction(STORE_RECORDS, 'readonly')
  const req = tx.objectStore(STORE_RECORDS).getAll()
  await txComplete(tx)
  db.close()

  const map: Record<string, WordLearningRecord> = {}
  for (const r of (req.result as WordLearningRecord[]) || []) {
    map[r.wordId] = r
  }
  return map
}

export async function saveLearningRecord(record: WordLearningRecord): Promise<void> {
  const db = await openUserDb()
  const tx = db.transaction(STORE_RECORDS, 'readwrite')
  tx.objectStore(STORE_RECORDS).put(record)
  await txComplete(tx)
  db.close()
}

export async function saveAllLearningRecords(records: WordLearningRecord[]): Promise<void> {
  const db = await openUserDb()
  const tx = db.transaction(STORE_RECORDS, 'readwrite')
  const store = tx.objectStore(STORE_RECORDS)
  for (const rec of records) {
    store.put(rec)
  }
  await txComplete(tx)
  db.close()
}

export async function appendReviewLog(log: ReviewSessionLog): Promise<void> {
  const db = await openUserDb()
  const tx = db.transaction(STORE_LOGS, 'readwrite')
  tx.objectStore(STORE_LOGS).put(log)
  await txComplete(tx)
  db.close()
}

export async function loadRecentReviewLogs(limit = 300): Promise<ReviewSessionLog[]> {
  const db = await openUserDb()
  const tx = db.transaction(STORE_LOGS, 'readonly')
  const req = tx.objectStore(STORE_LOGS).getAll()
  await txComplete(tx)
  db.close()
  const logs = ((req.result as ReviewSessionLog[]) || []).sort((a, b) => b.timestamp - a.timestamp)
  return logs.slice(0, limit)
}

export async function loadUserPreferences(): Promise<UserPreferences> {
  const db = await openUserDb()
  const tx = db.transaction(STORE_PREFS, 'readonly')
  const req = tx.objectStore(STORE_PREFS).get('user_prefs')
  await txComplete(tx)
  db.close()
  if (!req.result?.value) return { ...DEFAULT_USER_PREFERENCES }
  return {
    ...DEFAULT_USER_PREFERENCES,
    ...req.result.value,
    srsConfig: {
      ...DEFAULT_USER_PREFERENCES.srsConfig,
      ...(req.result.value.srsConfig || {})
    }
  }
}

export async function saveUserPreferences(prefs: UserPreferences): Promise<void> {
  const db = await openUserDb()
  const tx = db.transaction(STORE_PREFS, 'readwrite')
  tx.objectStore(STORE_PREFS).put({ key: 'user_prefs', value: prefs })
  await txComplete(tx)
  db.close()
}

export async function exportUserLearningBackup(): Promise<string> {
  const [records, logs, preferences] = await Promise.all([
    loadAllLearningRecords(),
    loadRecentReviewLogs(5000),
    loadUserPreferences()
  ])
  return JSON.stringify(
    {
      format: 'WordUniverse3D_UserLearningBackup',
      version: '1.0',
      exportedAt: new Date().toISOString(),
      preferences,
      records: Object.values(records),
      logs
    },
    null,
    2
  )
}

export async function importUserLearningBackup(jsonStr: string): Promise<number> {
  const parsed = JSON.parse(jsonStr) as {
    preferences?: UserPreferences
    records?: WordLearningRecord[]
    logs?: ReviewSessionLog[]
  }
  const records = Array.isArray(parsed.records) ? parsed.records : []
  if (records.length > 0) {
    await saveAllLearningRecords(records)
  }
  if (parsed.preferences) {
    await saveUserPreferences(parsed.preferences)
  }
  if (Array.isArray(parsed.logs)) {
    const db = await openUserDb()
    const tx = db.transaction(STORE_LOGS, 'readwrite')
    const store = tx.objectStore(STORE_LOGS)
    for (const log of parsed.logs) store.put(log)
    await txComplete(tx)
    db.close()
  }
  return records.length
}
