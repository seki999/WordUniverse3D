import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  DEFAULT_USER_PREFERENCES,
  type DailyStudyPlan,
  type MasteryDimension,
  type ReviewGrade,
  type ReviewSessionLog,
  type SrsScheduleConfig,
  type UserPreferences,
  type WordLearningRecord
} from '@/types/learning'
import {
  appendReviewLog,
  exportUserLearningBackup,
  importUserLearningBackup,
  loadAllLearningRecords,
  loadRecentReviewLogs,
  loadUserPreferences,
  saveLearningRecord,
  saveUserPreferences
} from '@/db/userDb'
import { applyReviewGrade, buildDailyStudyPlan, createEmptyLearningRecord } from '@/services/srsEngine'
import { useVocabStore } from './vocabStore'

export const useLearningStore = defineStore('learning', () => {
  const records = ref<Record<string, WordLearningRecord>>({})
  const logs = ref<ReviewSessionLog[]>([])
  const preferences = ref<UserPreferences>({ ...DEFAULT_USER_PREFERENCES })
  const isLoaded = ref(false)

  const dailyPlan = computed<DailyStudyPlan>(() => {
    const vocabStore = useVocabStore()
    return buildDailyStudyPlan(
      vocabStore.words,
      vocabStore.edges,
      records.value,
      preferences.value.srsConfig
    )
  })

  const summaryStats = computed(() => {
    const list = Object.values(records.value)
    let learning = 0
    let familiar = 0
    let mastered = 0
    let totalErrors = 0
    let totalReviews = 0
    for (const r of list) {
      if (r.level === 'learning') learning++
      else if (r.level === 'familiar') familiar++
      else if (r.level === 'mastered') mastered++
      totalErrors += r.errorCount
      totalReviews += r.correctCount + r.errorCount
    }
    return {
      studiedCount: list.length,
      learning,
      familiar,
      mastered,
      totalErrors,
      totalReviews,
      dueTodayCount: dailyPlan.value.dueWordIds.length,
      completedTodayCount: dailyPlan.value.completedTodayIds.length
    }
  })

  async function init() {
    const [loadedRecords, loadedLogs, loadedPrefs] = await Promise.all([
      loadAllLearningRecords(),
      loadRecentReviewLogs(200),
      loadUserPreferences()
    ])
    records.value = loadedRecords
    logs.value = loadedLogs
    preferences.value = loadedPrefs
    isLoaded.value = true
  }

  function getRecord(wordId: string): WordLearningRecord {
    return records.value[wordId] || createEmptyLearningRecord(wordId)
  }

  async function recordReview(params: {
    wordId: string
    dimension: MasteryDimension
    grade: ReviewGrade
    sceneId: string
    responseMs?: number
    confusedWithWordId?: string
  }) {
    const updated = applyReviewGrade(
      records.value[params.wordId],
      params.wordId,
      params.dimension,
      params.grade,
      preferences.value.srsConfig,
      Date.now(),
      params.confusedWithWordId
    )
    records.value = { ...records.value, [params.wordId]: updated }
    await saveLearningRecord(JSON.parse(JSON.stringify(updated)))

    const log: ReviewSessionLog = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      wordId: params.wordId,
      dimension: params.dimension,
      grade: params.grade,
      sceneId: params.sceneId,
      responseMs: params.responseMs ?? 0,
      confusedWithWordId: params.confusedWithWordId
    }
    logs.value = [log, ...logs.value.slice(0, 199)]
    await appendReviewLog(log)
    return updated
  }

  async function toggleStarred(wordId: string) {
    const current = getRecord(wordId)
    const updated: WordLearningRecord = { ...current, starred: !current.starred }
    records.value = { ...records.value, [wordId]: updated }
    await saveLearningRecord(JSON.parse(JSON.stringify(updated)))
  }

  async function updatePreferences(partial: Partial<UserPreferences>) {
    preferences.value = {
      ...preferences.value,
      ...partial,
      srsConfig: partial.srsConfig
        ? { ...preferences.value.srsConfig, ...partial.srsConfig }
        : preferences.value.srsConfig
    }
    await saveUserPreferences(JSON.parse(JSON.stringify(preferences.value)))
  }

  async function updateSrsConfig(config: Partial<SrsScheduleConfig>) {
    await updatePreferences({
      srsConfig: { ...preferences.value.srsConfig, ...config }
    })
  }

  async function exportLearningData(): Promise<string> {
    return exportUserLearningBackup()
  }

  async function importLearningData(jsonStr: string): Promise<number> {
    const count = await importUserLearningBackup(jsonStr)
    await init()
    return count
  }

  return {
    records,
    logs,
    preferences,
    isLoaded,
    dailyPlan,
    summaryStats,
    init,
    getRecord,
    recordReview,
    toggleStarred,
    updatePreferences,
    updateSrsConfig,
    exportLearningData,
    importLearningData
  }
})
