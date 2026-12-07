import type { VocabularyDataset, VocabEdge, WordNode } from '@/types/vocabulary'

const DB_NAME = 'WordUniverseVocabDB'
const DB_VERSION = 2
const STORE_META = 'meta'
const STORE_WORDS = 'words'
const STORE_EDGES = 'edges'
const STORE_V3_MODULES = 'v3_modules'
const STORE_USER_EDITS = 'user_word_edits'

function openVocabDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' })
      }
      if (!db.objectStoreNames.contains(STORE_WORDS)) {
        db.createObjectStore(STORE_WORDS, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(STORE_EDGES)) {
        db.createObjectStore(STORE_EDGES, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(STORE_V3_MODULES)) {
        db.createObjectStore(STORE_V3_MODULES, { keyPath: 'moduleName' })
      }
      if (!db.objectStoreNames.contains(STORE_USER_EDITS)) {
        db.createObjectStore(STORE_USER_EDITS, { keyPath: 'id' })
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

export async function saveVocabularyDataset(
  dataset: VocabularyDataset,
  datasetVersion = '3.0.0'
): Promise<void> {
  const db = await openVocabDb()
  const tx = db.transaction([STORE_META, STORE_WORDS, STORE_EDGES], 'readwrite')
  const metaStore = tx.objectStore(STORE_META)
  const wordsStore = tx.objectStore(STORE_WORDS)
  const edgesStore = tx.objectStore(STORE_EDGES)

  wordsStore.clear()
  edgesStore.clear()

  metaStore.put({
    key: 'dataset_meta',
    datasetVersion,
    schemaVersion: dataset.schemaVersion,
    sources: dataset.sources,
    rootFamilies: dataset.rootFamilies,
    sourceGroups: dataset.sourceGroups,
    savedAt: Date.now()
  })

  for (const w of dataset.words) {
    wordsStore.put(w)
  }
  for (const e of dataset.edges) {
    edgesStore.put(e)
  }

  await txComplete(tx)
  db.close()
}

export async function loadVocabularyDataset(): Promise<
  (VocabularyDataset & { datasetVersion?: string }) | null
> {
  const db = await openVocabDb()
  const tx = db.transaction([STORE_META, STORE_WORDS, STORE_EDGES], 'readonly')

  const metaReq = tx.objectStore(STORE_META).get('dataset_meta')
  const wordsReq = tx.objectStore(STORE_WORDS).getAll()
  const edgesReq = tx.objectStore(STORE_EDGES).getAll()

  await txComplete(tx)
  db.close()

  const meta = metaReq.result
  if (!meta) return null

  return {
    datasetVersion: meta.datasetVersion || '1.0.0',
    schemaVersion: meta.schemaVersion || '1.0',
    sources: meta.sources || {},
    rootFamilies: meta.rootFamilies || [],
    sourceGroups: meta.sourceGroups || [],
    words: (wordsReq.result as WordNode[]) || [],
    edges: (edgesReq.result as VocabEdge[]) || []
  }
}

export async function loadCachedV3Module<T>(
  moduleName: string,
  expectedVersion: string
): Promise<T | null> {
  const db = await openVocabDb()
  const tx = db.transaction(STORE_V3_MODULES, 'readonly')
  const req = tx.objectStore(STORE_V3_MODULES).get(moduleName)
  await txComplete(tx)
  db.close()
  if (!req.result || req.result.datasetVersion !== expectedVersion) return null
  return req.result.payload as T
}

export async function saveCachedV3Module(
  moduleName: string,
  datasetVersion: string,
  payload: unknown
): Promise<void> {
  const db = await openVocabDb()
  const tx = db.transaction(STORE_V3_MODULES, 'readwrite')
  tx.objectStore(STORE_V3_MODULES).put({
    moduleName,
    datasetVersion,
    payload,
    savedAt: Date.now()
  })
  await txComplete(tx)
  db.close()
}

export async function clearV3ModulesCache(): Promise<void> {
  const db = await openVocabDb()
  const tx = db.transaction(STORE_V3_MODULES, 'readwrite')
  tx.objectStore(STORE_V3_MODULES).clear()
  await txComplete(tx)
  db.close()
}

export async function loadUserWordEdits(): Promise<Record<string, WordNode>> {
  const db = await openVocabDb()
  const tx = db.transaction(STORE_USER_EDITS, 'readonly')
  const req = tx.objectStore(STORE_USER_EDITS).getAll()
  await txComplete(tx)
  db.close()
  const map: Record<string, WordNode> = {}
  for (const w of (req.result as WordNode[]) || []) {
    map[w.id] = w
  }
  return map
}

export async function putWordNode(word: WordNode, isUserEdit = true): Promise<void> {
  const db = await openVocabDb()
  const tx = db.transaction([STORE_WORDS, STORE_USER_EDITS], 'readwrite')
  tx.objectStore(STORE_WORDS).put(word)
  if (isUserEdit) {
    tx.objectStore(STORE_USER_EDITS).put(word)
  }
  await txComplete(tx)
  db.close()
}

export async function deleteWordNode(wordId: string): Promise<void> {
  const db = await openVocabDb()
  const tx = db.transaction([STORE_WORDS, STORE_USER_EDITS], 'readwrite')
  tx.objectStore(STORE_WORDS).delete(wordId)
  tx.objectStore(STORE_USER_EDITS).delete(wordId)
  await txComplete(tx)
  db.close()
}

export async function putVocabEdge(edge: VocabEdge): Promise<void> {
  const db = await openVocabDb()
  const tx = db.transaction(STORE_EDGES, 'readwrite')
  tx.objectStore(STORE_EDGES).put(edge)
  await txComplete(tx)
  db.close()
}

export async function deleteVocabEdge(edgeId: string): Promise<void> {
  const db = await openVocabDb()
  const tx = db.transaction(STORE_EDGES, 'readwrite')
  tx.objectStore(STORE_EDGES).delete(edgeId)
  await txComplete(tx)
  db.close()
}

export async function clearVocabularyDb(): Promise<void> {
  const db = await openVocabDb()
  const tx = db.transaction([STORE_META, STORE_WORDS, STORE_EDGES, STORE_V3_MODULES], 'readwrite')
  tx.objectStore(STORE_META).clear()
  tx.objectStore(STORE_WORDS).clear()
  tx.objectStore(STORE_EDGES).clear()
  tx.objectStore(STORE_V3_MODULES).clear()
  await txComplete(tx)
  db.close()
}
