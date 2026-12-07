import type { RelationType, VerificationStatus } from '@/types/vocabulary'

export interface RelationMeta {
  type: RelationType
  labelZh: string
  labelEn: string
  color: string
  group: 'semantic' | 'morphology' | 'form_sound' | 'usage_context'
  requiresSenseBinding: boolean
  description: string
}

/**
 * Exact 20 vocabulary relation & category types required by the specification.
 * Primary color mapping:
 * - Green (#22c55e): synonym & near_synonym
 * - Red (#ef4444): antonym
 * - Orange (#f97316): same_root
 * - Purple (#a855f7): spelling_similar
 * - Blue (#3b82f6): sound_similar & homophone
 * - Yellow (#eab308): topic_related
 * - Cyan (#06b6d4): derivation
 */
export const RELATION_LIST: RelationMeta[] = [
  {
    type: 'synonym',
    labelZh: '同义词',
    labelEn: 'Synonym',
    color: '#22c55e',
    group: 'semantic',
    requiresSenseBinding: true,
    description: '在特定词性与义项下意义相同或高度可互换的词'
  },
  {
    type: 'near_synonym',
    labelZh: '近义词',
    labelEn: 'Near-Synonym',
    color: '#4ade80',
    group: 'semantic',
    requiresSenseBinding: true,
    description: '核心语义相近但在语域、搭配或侧重上存在细微差别的词'
  },
  {
    type: 'antonym',
    labelZh: '反义词',
    labelEn: 'Antonym',
    color: '#ef4444',
    group: 'semantic',
    requiresSenseBinding: true,
    description: '在特定词性与义项下构成语义对立的词'
  },
  {
    type: 'same_root',
    labelZh: '同词根',
    labelEn: 'Same Root',
    color: '#f97316',
    group: 'morphology',
    requiresSenseBinding: false,
    description: '共享核心词根家族的词汇'
  },
  {
    type: 'same_prefix',
    labelZh: '同前缀',
    labelEn: 'Same Prefix',
    color: '#fb923c',
    group: 'morphology',
    requiresSenseBinding: false,
    description: '共享相同构词前缀的词汇'
  },
  {
    type: 'same_suffix',
    labelZh: '同后缀',
    labelEn: 'Same Suffix',
    color: '#fdba74',
    group: 'morphology',
    requiresSenseBinding: false,
    description: '共享相同构词后缀（词性/语义标记）的词汇'
  },
  {
    type: 'same_etymology',
    labelZh: '同词源',
    labelEn: 'Same Etymology',
    color: '#d97706',
    group: 'morphology',
    requiresSenseBinding: false,
    description: '具有共同历史词源演变的同源词（与人为联想记忆严格区分）'
  },
  {
    type: 'derivation',
    labelZh: '派生词',
    labelEn: 'Derivation',
    color: '#06b6d4',
    group: 'morphology',
    requiresSenseBinding: false,
    description: '由基础词通过加词缀或词形转换派生出的不同词性词汇'
  },
  {
    type: 'spelling_similar',
    labelZh: '拼写相似词',
    labelEn: 'Spelling Similar',
    color: '#a855f7',
    group: 'form_sound',
    requiresSenseBinding: false,
    description: '拼写外形高度接近、容易视觉混淆的近形词'
  },
  {
    type: 'sound_similar',
    labelZh: '发音相似词',
    labelEn: 'Sound Similar',
    color: '#3b82f6',
    group: 'form_sound',
    requiresSenseBinding: false,
    description: '读音接近、听力中容易混淆的词汇'
  },
  {
    type: 'homophone',
    labelZh: '同音异义词',
    labelEn: 'Homophone',
    color: '#60a5fa',
    group: 'form_sound',
    requiresSenseBinding: false,
    description: '发音完全相同但拼写和词义不同的词汇'
  },
  {
    type: 'polysemy',
    labelZh: '一词多义',
    labelEn: 'Polysemy',
    color: '#ec4899',
    group: 'semantic',
    requiresSenseBinding: false,
    description: '同一单词在不同语境下衍生出多个相关义项'
  },
  {
    type: 'collocation',
    labelZh: '固定搭配',
    labelEn: 'Collocation',
    color: '#14b8a6',
    group: 'usage_context',
    requiresSenseBinding: false,
    description: '高频共现的惯用搭配组合'
  },
  {
    type: 'phrasal_verb',
    labelZh: '短语动词',
    labelEn: 'Phrasal Verb',
    color: '#2dd4bf',
    group: 'usage_context',
    requiresSenseBinding: false,
    description: '动词与介词或副词构成的固定短语动词'
  },
  {
    type: 'uk_us_variant',
    labelZh: '英美差异',
    labelEn: 'UK / US Variant',
    color: '#818cf8',
    group: 'form_sound',
    requiresSenseBinding: false,
    description: '英式英语与美式英语在拼写或用词上的对应差异'
  },
  {
    type: 'topic_related',
    labelZh: '主题相关词',
    labelEn: 'Topic Related',
    color: '#eab308',
    group: 'usage_context',
    requiresSenseBinding: false,
    description: '属于同一 TOEIC/CET-4 场景或章节主题的词汇'
  },
  {
    type: 'hyponym_hypernym',
    labelZh: '上下位词',
    labelEn: 'Hyponym / Hypernym',
    color: '#84cc16',
    group: 'semantic',
    requiresSenseBinding: false,
    description: '概念包含关系（上位属类与下位子类）'
  },
  {
    type: 'degree_scale',
    labelZh: '程度变化词',
    labelEn: 'Degree Scale',
    color: '#f43f5e',
    group: 'semantic',
    requiresSenseBinding: false,
    description: '同一语义维度上不同强弱程度的梯度词'
  },
  {
    type: 'register_pair',
    labelZh: '正式与非正式用语',
    labelEn: 'Formal / Informal Pair',
    color: '#c084fc',
    group: 'usage_context',
    requiresSenseBinding: false,
    description: '在商务正式场合与日常口语中对应的表达'
  },
  {
    type: 'grammar_confusable',
    labelZh: '语法易混词',
    labelEn: 'Grammar Confusable',
    color: '#f59e0b',
    group: 'usage_context',
    requiresSenseBinding: false,
    description: '在句法搭配、及物性或词性用法上容易混用的词'
  }
]

export const RELATION_MAP: Record<RelationType, RelationMeta> = RELATION_LIST.reduce(
  (acc, item) => {
    acc[item.type] = item
    return acc
  },
  {} as Record<RelationType, RelationMeta>
)

export function createDefaultVisibleRelations(): Record<RelationType, boolean> {
  const result = {} as Record<RelationType, boolean>
  for (const r of RELATION_LIST) {
    result[r.type] = true
  }
  return result
}

export function mapRawEdgeType(rawType: string): RelationType {
  const normalized = rawType.trim().toLowerCase()
  const directMap: Record<string, RelationType> = {
    source_synonym: 'synonym',
    synonym: 'synonym',
    near_synonym: 'near_synonym',
    source_antonym: 'antonym',
    antonym: 'antonym',
    same_root: 'same_root',
    root: 'same_root',
    same_prefix: 'same_prefix',
    same_suffix: 'same_suffix',
    same_etymology: 'same_etymology',
    etymology: 'same_etymology',
    derivation: 'derivation',
    derivative: 'derivation',
    spelling_candidate: 'spelling_similar',
    spelling_similar: 'spelling_similar',
    sound_similar: 'sound_similar',
    homophone: 'homophone',
    polysemy: 'polysemy',
    collocation: 'collocation',
    phrasal_verb: 'phrasal_verb',
    uk_us_variant: 'uk_us_variant',
    topic_related: 'topic_related',
    hyponym_hypernym: 'hyponym_hypernym',
    degree_scale: 'degree_scale',
    register_pair: 'register_pair',
    grammar_confusable: 'grammar_confusable'
  }
  return directMap[normalized] || 'topic_related'
}

export interface VerificationMeta {
  labelZh: string
  badgeClass: string
  isVerified: boolean
  hint: string
}

export const VERIFICATION_META: Record<VerificationStatus, VerificationMeta> = {
  verified: {
    labelZh: '已人工确认',
    badgeClass: 'badge-verified',
    isVerified: true,
    hint: '该词条或关系已经过人工校对确认'
  },
  dictionary_verified: {
    labelZh: '权威词典来源',
    badgeClass: 'badge-verified',
    isVerified: true,
    hint: '匹配自开放权威词典 (OEWN / ipa-dict / ECDICT / CMUdict / Wiktionary)'
  },
  textbook_sourced: {
    labelZh: '原版教材提取',
    badgeClass: 'badge-verified',
    isVerified: true,
    hint: '直接提取自 TOEIC / CET-4 原始 PDF 教材并保留页码'
  },
  not_applicable: {
    labelZh: '不适用',
    badgeClass: 'badge-unverified',
    isVerified: true,
    hint: '语言学上该单词不适用此属性（与数据缺失严格区分）'
  },
  needs_review: {
    labelZh: '待校对 (未验证)',
    badgeClass: 'badge-warn',
    isVerified: false,
    hint: '来自初始词库抽取，尚未经过人工最终核验'
  },
  needs_sense_review: {
    labelZh: '待义项确认 (未验证)',
    badgeClass: 'badge-warn',
    isVerified: false,
    hint: '同/反义词关系尚未绑定具体词性与义项，需人工确认'
  },
  needs_meaning_review: {
    labelZh: '待词义辨析 (未验证)',
    badgeClass: 'badge-warn',
    isVerified: false,
    hint: '近形词候选对，需校对具体词义差异'
  },
  editorial_seed_not_source_verified: {
    labelZh: '编辑种子 (未经原书核验)',
    badgeClass: 'badge-seed',
    isVerified: false,
    hint: '词根/词源教学种子数据，未经教材原文逐页核验'
  },
  auto_candidate: {
    labelZh: '算法候选 (未验证)',
    badgeClass: 'badge-auto',
    isVerified: false,
    hint: '由本地算法实时计算生成的相似候选，非权威词典结论'
  },
  unverified: {
    labelZh: '未验证',
    badgeClass: 'badge-unverified',
    isVerified: false,
    hint: '尚未校对确认的数据'
  }
}
