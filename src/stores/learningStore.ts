import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  DEFAULT_USER_PREFERENCES,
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
  loadAllGroupProgress,
  loadAllLearningRecords,
  loadRecentReviewLogs,
  loadUserPreferences,
  saveGroupProgress,
  saveLearningRecord,
  saveUserPreferences
} from '@/db/userDb'
import { applyReviewGrade, createEmptyLearningRecord } from '@/services/srsEngine'
import type { GroupProgressRecord, StudyCategoryId } from '@/types/studyGroup'

export const useLearningStore = defineStore('learning', () => {
  const records = ref<Record<string, WordLearningRecord>>({})
  const groupProgress = ref<Record<string, GroupProgressRecord>>({})
  const logs = ref<ReviewSessionLog[]>([])
  const preferences = ref<UserPreferences>({ ...DEFAULT_USER_PREFERENCES })
  const isLoaded = ref(false)

  const summaryStats = computed(() => {
    const now = Date.now()
    const startOfToday = new Date(now)
    startOfToday.setHours(0, 0, 0, 0)
    const todayMs = startOfToday.getTime()

    const list = Object.values(records.value)
    let learning = 0
    let familiar = 0
    let mastered = 0
    let totalErrors = 0
    let totalReviews = 0
    let dueTodayCount = 0
    let completedTodayCount = 0
    for (const r of list) {
      if (r.level === 'learning') learning++
      else if (r.level === 'familiar') familiar++
      else if (r.level === 'mastered') mastered++
      totalErrors += r.errorCount
      totalReviews += r.correctCount + r.errorCount
      if (r.nextReviewAt !== null && r.nextReviewAt <= now && r.level !== 'unlearned') dueTodayCount++
      if (r.lastReviewedAt !== null && r.lastReviewedAt >= todayMs) completedTodayCount++
    }
    return {
      studiedCount: list.length,
      learning,
      familiar,
      mastered,
      totalErrors,
      totalReviews,
      dueTodayCount,
      completedTodayCount
    }
  })

  async function init() {
    const [loadedRecords, loadedLogs, loadedPrefs, loadedGroupProgress] = await Promise.all([
      loadAllLearningRecords(),
      loadRecentReviewLogs(200),
      loadUserPreferences(),
      loadAllGroupProgress()
    ])
    records.value = loadedRecords
    logs.value = loadedLogs
    preferences.value = loadedPrefs
    groupProgress.value = loadedGroupProgress
    isLoaded.value = true
  }

  function getGroupProgress(groupId: string): GroupProgressRecord | null {
    return groupProgress.value[groupId] || null
  }

  async function markGroupWordStudied(groupId: string, category: StudyCategoryId, wordId: string, totalWords: number) {
    const existing = groupProgress.value[groupId]
    const studied = new Set<string>(existing?.studiedWordIds || [])
    studied.add(wordId)
    const updated: GroupProgressRecord = {
      groupId,
      category,
      studiedWordIds: [...studied],
      quizBestScore: existing?.quizBestScore ?? null,
      quizAttempts: existing?.quizAttempts ?? 0,
      completed: existing?.completed || studied.size >= totalWords,
      lastStudiedAt: Date.now()
    }
    groupProgress.value = { ...groupProgress.value, [groupId]: updated }
    await saveGroupProgress(JSON.parse(JSON.stringify(updated)))
    return updated
  }

  async function recordGroupQuizResult(
    groupId: string,
    category: StudyCategoryId,
    wordIds: string[],
    scorePercent: number
  ) {
    const existing = groupProgress.value[groupId]
    const studied = new Set<string>([...(existing?.studiedWordIds || []), ...wordIds])
    const best = existing?.quizBestScore !== null && existing?.quizBestScore !== undefined
      ? Math.max(existing.quizBestScore, scorePercent)
      : scorePercent
    const updated: GroupProgressRecord = {
      groupId,
      category,
      studiedWordIds: [...studied],
      quizBestScore: best,
      quizAttempts: (existing?.quizAttempts || 0) + 1,
      completed: existing?.completed || scorePercent >= 60,
      lastStudiedAt: Date.now()
    }
    groupProgress.value = { ...groupProgress.value, [groupId]: updated }
    await saveGroupProgress(JSON.parse(JSON.stringify(updated)))
    return updated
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
    groupProgress,
    logs,
    preferences,
    isLoaded,
    summaryStats,
    init,
    getRecord,
    getGroupProgress,
    markGroupWordStudied,
    recordGroupQuizResult,
    recordReview,
    toggleStarred,
    updatePreferences,
    updateSrsConfig,
    exportLearningData,
    importLearningData
  }
})
