import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { clearVocabularyDb, loadVocabularyDataset, saveVocabularyDataset } from '@/db/vocabDb'
import { loadAllGroupProgress, loadAllLearningRecords, saveGroupProgress, saveLearningRecord } from '@/db/userDb'
import { applyReviewGrade } from '@/services/srsEngine'
import { normalizeVocabularyJson } from '@/services/importer'

describe('IndexedDB Separation: Vocabulary DB vs User Learning DB', () => {
  it('clears and reloads Vocabulary DB without affecting User Learning Records or Group Progress', async () => {
    const ds = normalizeVocabularyJson({
      words: [{ id: 'acquire', word: 'acquire', sources: [{ source: 'S1', page: 521 }], topics: [] }],
      edges: []
    })
    await saveVocabularyDataset(ds)

    const rec = applyReviewGrade(undefined, 'acquire', 'meaning', 'good')
    await saveLearningRecord(rec)
    await saveGroupProgress({
      groupId: 'root_spect_1',
      category: 'root_affix',
      studiedWordIds: ['inspect', 'respect'],
      quizBestScore: 85,
      quizAttempts: 1,
      completed: true,
      lastStudiedAt: Date.now()
    })

    // Clearing the vocabulary DB must NOT delete user learning records or group progress
    await clearVocabularyDb()
    const loadedVocab = await loadVocabularyDataset()
    expect(loadedVocab).toBeNull()

    const loadedRecords = await loadAllLearningRecords()
    expect(loadedRecords['acquire']).toBeDefined()
    expect(loadedRecords['acquire'].repetitions).toBe(1)

    const loadedGroups = await loadAllGroupProgress()
    expect(loadedGroups['root_spect_1']?.completed).toBe(true)
    expect(loadedGroups['root_spect_1']?.quizBestScore).toBe(85)
  })
})
