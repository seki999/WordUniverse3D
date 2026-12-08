import type { RelationType, VerificationStatus, WordSourceRef } from './vocabulary'

export type StudyCategoryId =
  | 'daily_study'          // 1. 每日学习
  | 'mistake_review'       // 2. 错词复习
  | 'synonym'              // 3. 同义词和近义词
  | 'antonym'              // 4. 反义词
  | 'root_affix'           // 5. 词根词缀
  | 'etymology'            // 6. 词源家族
  | 'spelling_confusable'  // 7. 拼写易混词
  | 'sound_confusable'     // 8. 发音易混词
  | 'homophone'            // 9. 同音异义词
  | 'derivation'           // 10. 词性派生词
  | 'polysemy'             // 11. 一词多义
  | 'collocation_phrase'   // 12. 固定搭配及短语
  | 'toeic_business'       // 13. TOEIC商务场景
  | 'grammar_confusable'   // 14. 语法易混词
  | 'free_explorer'        // 15. 全部词库和自由图谱探索

export type GroupDifficulty = 'foundation' | 'core' | 'advanced'

export interface StudyGroupRelation {
  source: string
  target: string
  type: RelationType
  pos?: string
  sourceSenseId?: string
  targetSenseId?: string
  note?: string
  status: VerificationStatus
}

export interface StudyGroup {
  groupId: string
  category: StudyCategoryId
  titleZh: string
  titleEn: string
  description: string
  wordIds: string[]
  senseIds: string[]
  relations: StudyGroupRelation[]
  verificationStatus: VerificationStatus
  difficulty: GroupDifficulty
  sourceReferences: WordSourceRef[]
  /** Optional metadata for specialized 3D rendering */
  focusMeta?: {
    rootId?: string
    rootMeaningZh?: string
    topicName?: string
    districtId?: string
    centerLabel?: string
    targetPos?: string
    wordGlosses?: Record<string, string>
    pageIndex?: number
    totalPages?: number
  }
}

export interface StudyCategoryMeta {
  id: StudyCategoryId
  order: number
  titleZh: string
  titleEn: string
  subtitle: string
  color: string
  bgSoft: string
  icon: string
  recommendedBatchSize: string
  emptyHint: string
  isExplorer?: boolean
}

export interface CategorySummary {
  meta: StudyCategoryMeta
  groupCount: number
  wordCount: number
  studiedWordCount: number
  completedGroupCount: number
  progressPercent: number
  isPendingData: boolean
}

export interface GroupProgressRecord {
  groupId: string
  category: StudyCategoryId
  studiedWordIds: string[]
  quizBestScore: number | null
  quizAttempts: number
  completed: boolean
  lastStudiedAt: number
}
