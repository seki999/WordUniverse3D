import {
  DEFAULT_SRS_CONFIG,
  MASTERY_DIMENSIONS,
  type DailyStudyPlan,
  type MasteryDimension,
  type MasteryLevel,
  type ReviewGrade,
  type SrsScheduleConfig,
  type WordLearningRecord
} from '@/types/learning'
import type { VocabEdge, WordNode } from '@/types/vocabulary'

const DAY_MS = 24 * 60 * 60 * 1000

export function createEmptyLearningRecord(wordId: string): WordLearningRecord {
  return {
    wordId,
    dimensions: {
      spelling: 0,
      listening: 0,
      speaking: 0,
      meaning: 0,
      collocation: 0,
      root: 0,
      context: 0
    },
    overallMastery: 0,
    level: 'unlearned',
    stepIndex: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    repetitions: 0,
    lapses: 0,
    errorCount: 0,
    correctCount: 0,
    confusedWith: [],
    lastReviewedAt: null,
    nextReviewAt: null,
    starred: false
  }
}

export function computeOverallMastery(dimensions: Record<MasteryDimension, number>): number {
  const sum = MASTERY_DIMENSIONS.reduce((acc, d) => acc + (dimensions[d] ?? 0), 0)
  return Math.round(sum / MASTERY_DIMENSIONS.length)
}

export function deriveMasteryLevel(
  overallMastery: number,
  repetitions: number,
  hasActivity = false
): MasteryLevel {
  if (!hasActivity && repetitions === 0 && overallMastery === 0) return 'unlearned'
  if (overallMastery >= 80 && repetitions >= 3) return 'mastered'
  if (overallMastery >= 45 || repetitions >= 2) return 'familiar'
  return 'learning'
}

/**
 * Applies a review result to a specific mastery dimension and updates the SRS interval.
 * Uses configurable initial intervals (default: [0, 1, 3, 7, 14, 30] days),
 * then scales dynamically via easeFactor based on performance.
 */
export function applyReviewGrade(
  existing: WordLearningRecord | undefined,
  wordId: string,
  dimension: MasteryDimension,
  grade: ReviewGrade,
  config: SrsScheduleConfig = DEFAULT_SRS_CONFIG,
  now: number = Date.now(),
  confusedWithWordId?: string
): WordLearningRecord {
  const base = existing ? { ...existing, dimensions: { ...existing.dimensions }, confusedWith: [...existing.confusedWith] } : createEmptyLearningRecord(wordId)
  const intervals = config.initialIntervals.length > 0 ? config.initialIntervals : DEFAULT_SRS_CONFIG.initialIntervals

  // Update targeted mastery dimension score
  const deltaMap: Record<ReviewGrade, number> = {
    again: -22,
    hard: 8,
    good: 22,
    easy: 34
  }
  const prevDim = base.dimensions[dimension] ?? 0
  base.dimensions[dimension] = Math.max(0, Math.min(100, prevDim + deltaMap[grade]))

  // Secondary gentle boost to meaning/context when answering correctly
  if (grade === 'good' || grade === 'easy') {
    if (dimension !== 'meaning') {
      base.dimensions.meaning = Math.min(100, base.dimensions.meaning + 6)
    }
    base.correctCount += 1
  } else if (grade === 'again') {
    base.errorCount += 1
    base.lapses += 1
    if (confusedWithWordId && confusedWithWordId !== wordId && !base.confusedWith.includes(confusedWithWordId)) {
      base.confusedWith.push(confusedWithWordId)
    }
  } else {
    base.correctCount += 1
  }

  // Dynamic SRS interval scheduling
  if (grade === 'again') {
    base.stepIndex = 0
    base.intervalDays = intervals[0] ?? 0
    base.easeFactor = Math.max(1.3, Number((base.easeFactor - 0.2).toFixed(2)))
    base.repetitions = Math.max(0, base.repetitions)
  } else if (grade === 'hard') {
    base.repetitions += 1
    const nextIdx = Math.min(base.stepIndex, intervals.length - 1)
    const rawInterval = nextIdx < intervals.length ? intervals[nextIdx] : Math.round(base.intervalDays * 1.2)
    base.intervalDays = Math.max(1, rawInterval)
    base.easeFactor = Math.max(1.3, Number((base.easeFactor - 0.12).toFixed(2)))
  } else if (grade === 'good') {
    base.repetitions += 1
    base.stepIndex += 1
    if (base.stepIndex < intervals.length) {
      base.intervalDays = intervals[base.stepIndex]
    } else {
      const prevDays = Math.max(intervals[intervals.length - 1] || 30, base.intervalDays)
      base.intervalDays = Math.round(prevDays * base.easeFactor)
    }
    base.easeFactor = Math.min(3.2, Number((base.easeFactor + 0.04).toFixed(2)))
  } else {
    // easy — skip one step forward or amplify ease factor
    base.repetitions += 1
    base.stepIndex += 2
    if (base.stepIndex < intervals.length) {
      base.intervalDays = intervals[base.stepIndex]
    } else {
      const prevDays = Math.max(intervals[intervals.length - 1] || 30, base.intervalDays)
      base.intervalDays = Math.round(prevDays * (base.easeFactor + 0.25))
    }
    base.easeFactor = Math.min(3.5, Number((base.easeFactor + 0.15).toFixed(2)))
  }

  base.lastReviewedAt = now
  base.nextReviewAt = base.intervalDays === 0 ? now + 10 * 60 * 1000 : now + base.intervalDays * DAY_MS
  base.overallMastery = computeOverallMastery(base.dimensions)
  base.level = deriveMasteryLevel(base.overallMastery, base.repetitions, true)
  return base
}

export function getDateKey(ts: number = Date.now()): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Generates daily review plan, weak vocabulary graph candidates, and confusable word list.
 */
export function buildDailyStudyPlan(
  words: WordNode[],
  edges: VocabEdge[],
  recordsMap: Record<string, WordLearningRecord>,
  config: SrsScheduleConfig = DEFAULT_SRS_CONFIG,
  now: number = Date.now()
): DailyStudyPlan {
  const dateKey = getDateKey(now)
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  const todayMs = startOfToday.getTime()

  const dueScored: Array<{ id: string; urgency: number }> = []
  const weakScored: Array<{ id: string; weakness: number }> = []
  const completedTodayIds: string[] = []
  const unlearnedCandidates: Array<{ id: string; priority: number }> = []

  for (const w of words) {
    const rec = recordsMap[w.id]
    if (!rec || rec.level === 'unlearned') {
      // V3 rule: words missing core fields (isCoreComplete === false) enter pending enrichment, not formal daily study
      if (w.isCoreComplete === false) continue
      // Prioritize words that appear in multiple textbook sources (high-frequency TOEIC/CET-4 overlap)
      const priority = (w.sources.length || 0) * 10 + (w.rootFamilies.length ? 5 : 0) + (w.topics.length ? 3 : 0)
      unlearnedCandidates.push({ id: w.id, priority })
      continue
    }

    if (rec.lastReviewedAt && rec.lastReviewedAt >= todayMs) {
      completedTodayIds.push(w.id)
    }

    if (rec.nextReviewAt !== null && rec.nextReviewAt <= now) {
      const overdueDays = (now - rec.nextReviewAt) / DAY_MS
      dueScored.push({ id: w.id, urgency: overdueDays * 10 + rec.errorCount * 5 + (100 - rec.overallMastery) })
    }

    if (rec.errorCount > 0 || rec.overallMastery < 60) {
      weakScored.push({
        id: w.id,
        weakness: rec.errorCount * 20 + rec.lapses * 15 + (100 - rec.overallMastery)
      })
    }
  }

  dueScored.sort((a, b) => b.urgency - a.urgency)
  weakScored.sort((a, b) => b.weakness - a.weakness)
  unlearnedCandidates.sort((a, b) => b.priority - a.priority)

  // Build confusable word pairs from both user mistake history and spelling/sound/grammar edges
  const confusableMap = new Map<string, { source: string; target: string; reason: string; errorScore: number }>()
  for (const rec of Object.values(recordsMap)) {
    for (const partner of rec.confusedWith) {
      const key = [rec.wordId, partner].sort().join('|')
      confusableMap.set(key, {
        source: rec.wordId,
        target: partner,
        reason: `用户错词混淆 (${rec.errorCount}次错误)`,
        errorScore: 100 + rec.errorCount * 20
      })
    }
  }

  for (const e of edges) {
    if (e.type === 'spelling_similar' || e.type === 'sound_similar' || e.type === 'homophone' || e.type === 'grammar_confusable') {
      const key = [e.source, e.target].sort().join('|')
      if (!confusableMap.has(key)) {
        const errSum = (recordsMap[e.source]?.errorCount || 0) + (recordsMap[e.target]?.errorCount || 0)
        confusableMap.set(key, {
          source: e.source,
          target: e.target,
          reason:
            e.type === 'spelling_similar'
              ? '近形拼写易混'
              : e.type === 'homophone'
                ? '同音异义易混'
                : e.type === 'sound_similar'
                  ? '相似发音易混'
                  : '语法用法易混',
          errorScore: errSum * 15 + (e.status === 'verified' ? 10 : 5)
        })
      }
      if (confusableMap.size >= 120) break
    }
  }

  const confusablePairs = [...confusableMap.values()]
    .sort((a, b) => b.errorScore - a.errorScore)
    .slice(0, 60)

  return {
    dateKey,
    dueWordIds: dueScored.slice(0, config.dailyReviewLimit).map((x) => x.id),
    newWordIds: unlearnedCandidates.slice(0, config.dailyNewLimit).map((x) => x.id),
    weakWordIds: weakScored.slice(0, 80).map((x) => x.id),
    confusablePairs,
    completedTodayIds
  }
}
