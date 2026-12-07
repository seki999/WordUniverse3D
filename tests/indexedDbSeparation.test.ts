import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { clearVocabularyDb, loadVocabularyDataset, saveVocabularyDataset } from '@/db/vocabDb'
import { loadAllLearningRecords, saveLearningRecord } from '@/db/userDb'
import { applyReviewGrade } from '@/services/srsEngine'
import { normalizeVocabularyJson } from '@/services/importer'

describe('IndexedDB Separation: Vocabulary DB vs User Learning DB', () => {
  it('clears and reloads Vocabulary DB without affecting User Learning Records', async () => {
    const ds = normalizeVocabularyJson({
      words: [{ id: 'acquire', word: 'acquire', sources: [{ source: 'S1', page: 521 }], topics: [] }],
      edges: []
    })
    await saveVocabularyDataset(ds)

    const rec = applyReviewGrade(undefined, 'acquire', 'meaning', 'good')
    await saveLearningRecord(rec)

    // Clearing the vocabulary DB must NOT delete user learning records
    await clearVocabularyDb()
    const loadedVocab = await loadVocabularyDataset()
    expect(loadedVocab).toBeNull()

    const loadedRecords = await loadAllLearningRecords()
    expect(loadedRecords['acquire']).toBeDefined()
    expect(loadedRecords['acquire'].repetitions).toBe(1)
  })
})
