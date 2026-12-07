/**
 * WordUniverse 3D — User Learning & Spaced Repetition Schema
 * Stored strictly separately from the Vocabulary Database in IndexedDB.
 */

export type MasteryDimension =
  | 'spelling'
  | 'listening'
  | 'speaking'
  | 'meaning'
  | 'collocation'
  | 'root'
  | 'context'

export const MASTERY_DIMENSIONS: MasteryDimension[] = [
  'spelling',
  'listening',
  'speaking',
  'meaning',
  'collocation',
  'root',
  'context'
]

export const MASTERY_DIMENSION_LABELS: Record<MasteryDimension, string> = {
  spelling: '拼写',
  listening: '听力',
  speaking: '口语',
  meaning: '词义',
  collocation: '搭配',
  root: '词根',
  context: '语境'
}

export type MasteryLevel = 'unlearned' | 'learning' | 'familiar' | 'mastered'

export type ReviewGrade = 'again' | 'hard' | 'good' | 'easy'

export interface SrsScheduleConfig {
  /** Initial spaced-repetition interval sequence in days: default [0, 1, 3, 7, 14, 30] */
  initialIntervals: number[]
  dailyNewLimit: number
  dailyReviewLimit: number
}

export const DEFAULT_SRS_CONFIG: SrsScheduleConfig = {
  initialIntervals: [0, 1, 3, 7, 14, 30],
  dailyNewLimit: 25,
  dailyReviewLimit: 80
}

export interface WordLearningRecord {
  wordId: string
  /** 0-100 score for each of the 7 mastery dimensions */
  dimensions: Record<MasteryDimension, number>
  /** Overall mastery 0-100 */
  overallMastery: number
  level: MasteryLevel
  /** SRS state */
  stepIndex: number
  intervalDays: number
  easeFactor: number
  repetitions: number
  lapses: number
  errorCount: number
  correctCount: number
  /** Confusable partner word IDs encountered in mistakes */
  confusedWith: string[]
  lastReviewedAt: number | null
  nextReviewAt: number | null
  starred: boolean
  personalNote?: string
}

export interface ReviewSessionLog {
  id: string
  timestamp: number
  wordId: string
  dimension: MasteryDimension
  grade: ReviewGrade
  sceneId: string
  responseMs: number
  confusedWithWordId?: string
}

export interface DailyStudyPlan {
  dateKey: string
  dueWordIds: string[]
  newWordIds: string[]
  weakWordIds: string[]
  confusablePairs: Array<{ source: string; target: string; reason: string; errorScore: number }>
  completedTodayIds: string[]
}

export interface UserPreferences {
  lowPerformanceMode: boolean
  srsConfig: SrsScheduleConfig
  speechVoiceName: string
  speechAccent: 'en-US' | 'en-GB' | 'all'
  speechRate: number
  speechRepeatCount: number
  subtitleMode: 'bilingual' | 'en' | 'zh' | 'none'
  expandDepth: 1 | 2 | 3
  learningViewMode: '3d' | 'text'
  autoAdvanceAfterSpeech: 'quiz' | 'next_group' | 'off'
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  lowPerformanceMode: false,
  srsConfig: { ...DEFAULT_SRS_CONFIG },
  speechVoiceName: '',
  speechAccent: 'en-US',
  speechRate: 1.0,
  speechRepeatCount: 1,
  subtitleMode: 'bilingual',
  expandDepth: 2,
  learningViewMode: '3d',
  autoAdvanceAfterSpeech: 'quiz'
}
