import type { StudyCategoryId, StudyCategoryMeta } from '@/types/studyGroup'

/**
 * Exact 15 Home Categories required for WordUniverse3D V2.
 */
export const STUDY_CATEGORIES: StudyCategoryMeta[] = [
  {
    id: 'daily_study',
    order: 1,
    titleZh: '每日学习',
    titleEn: 'Daily Study Plan',
    subtitle: '系统按遗忘曲线自动安排今日到期复习词与高频新词',
    color: '#0284c7',
    bgSoft: '#e0f2fe',
    icon: '☀️',
    recommendedBatchSize: '8–10 词/组',
    emptyHint: '今日计划已全部完成'
  },
  {
    id: 'mistake_review',
    order: 2,
    titleZh: '错词复习',
    titleEn: 'Mistake Review',
    subtitle: '集中攻克答题出错、掌握度偏低的高频易忘词',
    color: '#e11d48',
    bgSoft: '#ffe4e6',
    icon: '🎯',
    recommendedBatchSize: '6–8 词/组',
    emptyHint: '暂无错词记录，完成测验后将自动收集错题'
  },
  {
    id: 'synonym',
    order: 3,
    titleZh: '同义词和近义词',
    titleEn: 'Synonyms & Near-Synonyms',
    subtitle: '按核心义项与中心词分组对比，避免巨型图谱混杂',
    color: '#16a34a',
    bgSoft: '#dcfce7',
    icon: '🌿',
    recommendedBatchSize: '3–8 词/组',
    emptyHint: '待补充同义词数据'
  },
  {
    id: 'antonym',
    order: 4,
    titleZh: '反义词',
    titleEn: 'Antonyms',
    subtitle: '按具体义项两两成对，左右立体对照记忆相反语义',
    color: '#dc2626',
    bgSoft: '#fee2e2',
    icon: '⚖️',
    recommendedBatchSize: '2 词/组',
    emptyHint: '待补充反义词数据'
  },
  {
    id: 'root_affix',
    order: 5,
    titleZh: '词根词缀',
    titleEn: 'Roots & Affixes',
    subtitle: '一棵 3D 词根树对应一个家族：树干词根、树枝词缀、果实单词',
    color: '#ea580c',
    bgSoft: '#ffedd5',
    icon: '🌳',
    recommendedBatchSize: '5–12 词/组',
    emptyHint: '待补充词根词缀数据'
  },
  {
    id: 'etymology',
    order: 6,
    titleZh: '词源家族',
    titleEn: 'Etymology Families',
    subtitle: '沿历史时间线追踪词源演变，与人为联想记忆严格分栏',
    color: '#b45309',
    bgSoft: '#fef3c7',
    icon: '🏛️',
    recommendedBatchSize: '5–12 词/组',
    emptyHint: '待补充历史词源数据'
  },
  {
    id: 'spelling_confusable',
    order: 7,
    titleZh: '拼写易混词',
    titleEn: 'Spelling Confusables',
    subtitle: '筛选具有真实辨析价值的近形词对，并排高亮差异字母',
    color: '#9333ea',
    bgSoft: '#f3e8ff',
    icon: '🧩',
    recommendedBatchSize: '2–4 词/组',
    emptyHint: '待补充拼写易混词数据'
  },
  {
    id: 'sound_confusable',
    order: 8,
    titleZh: '发音易混词',
    titleEn: 'Sound Confusables',
    subtitle: '基于可靠 IPA 音标或已核验发音关系辨析听觉易混词',
    color: '#2563eb',
    bgSoft: '#dbeafe',
    icon: '🎧',
    recommendedBatchSize: '2–4 词/组',
    emptyHint: '待补充：初始词库缺少可靠 IPA 音标数据，不按拼写强行猜测；可在校对/导入中补充'
  },
  {
    id: 'homophone',
    order: 9,
    titleZh: '同音异义词',
    titleEn: 'Homophones',
    subtitle: '发音相同但拼写与词义截然不同的成对辨析',
    color: '#0284c7',
    bgSoft: '#e0f2fe',
    icon: '🔔',
    recommendedBatchSize: '2–3 词/组',
    emptyHint: '待补充：当前词库暂无已录入的同音异义关系，可在数据校对台添加'
  },
  {
    id: 'derivation',
    order: 10,
    titleZh: '词性派生词',
    titleEn: 'Word Derivations',
    subtitle: '树状展示同一词干在不同词性（动/名/形/副）间的派生演变',
    color: '#0891b2',
    bgSoft: '#cffafe',
    icon: '🧬',
    recommendedBatchSize: '3–8 词/组',
    emptyHint: '待补充派生词数据'
  },
  {
    id: 'polysemy',
    order: 11,
    titleZh: '一词多义',
    titleEn: 'Polysemy',
    subtitle: '用不同语境场景区分同一单词的多个核心义项',
    color: '#db2777',
    bgSoft: '#fce7f3',
    icon: '🚪',
    recommendedBatchSize: '1 词多义项',
    emptyHint: '待补充：初始词库尚未包含多义项释义字段，在校对台为单词补充 ≥2 个义项后自动出现'
  },
  {
    id: 'collocation_phrase',
    order: 12,
    titleZh: '固定搭配及短语',
    titleEn: 'Collocations & Phrases',
    subtitle: '高频 TOEIC / CET-4 固定短语、短语动词与商务习语',
    color: '#0d9488',
    bgSoft: '#ccfbf1',
    icon: '🔗',
    recommendedBatchSize: '6–10 词/组',
    emptyHint: '待补充固定搭配与短语数据'
  },
  {
    id: 'toeic_business',
    order: 13,
    titleZh: 'TOEIC商务场景',
    titleEn: 'TOEIC Business Scenes',
    subtitle: '办公室、机场、酒店、工厂、金融、商场等真实职场分章词汇',
    color: '#ca8a04',
    bgSoft: '#fef9c3',
    icon: '🏙️',
    recommendedBatchSize: '10–15 词/组',
    emptyHint: '待补充 TOEIC 主题章节数据'
  },
  {
    id: 'grammar_confusable',
    order: 14,
    titleZh: '语法易混词',
    titleEn: 'Grammar Confusables',
    subtitle: '及物性、介词搭配与句法结构易混淆词汇对比',
    color: '#d97706',
    bgSoft: '#fef3c7',
    icon: '📐',
    recommendedBatchSize: '2–4 词/组',
    emptyHint: '待补充：当前词库暂无已录入的语法易混关系，可在数据校对台添加'
  },
  {
    id: 'free_explorer',
    order: 15,
    titleZh: '全部词库和自由图谱探索',
    titleEn: 'Full Lexicon & 3D Graph Explorer',
    subtitle: '高级自由探索模式：全景 7,574+ 词知识图谱、20 类关系筛选与 12 个 3D 场景',
    color: '#4f46e5',
    bgSoft: '#e0e7ff',
    icon: '🌌',
    recommendedBatchSize: '自由探索',
    emptyHint: '',
    isExplorer: true
  }
]

export const STUDY_CATEGORY_MAP: Record<StudyCategoryId, StudyCategoryMeta> = STUDY_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<StudyCategoryId, StudyCategoryMeta>
)
