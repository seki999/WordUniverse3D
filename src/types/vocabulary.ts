/**
 * WordUniverse 3D — Core Vocabulary Knowledge Graph Data Schema
 *
 * Design principles:
 * 1. Supports all 20 required vocabulary relation & category types.
 * 2. Synonyms & antonyms can (and must, to be verified) bind to specific POS & sense IDs.
 * 3. Historical etymology and human mnemonic associations are stored in completely separate fields.
 * 4. Every unverified record/edge carries an explicit VerificationStatus — never masquerading as verified.
 * 5. Vocabulary DB is strictly separated from User Learning Records (see learning.ts).
 */

export type VerificationStatus =
  | 'verified'
  | 'dictionary_verified'
  | 'textbook_sourced'
  | 'needs_review'
  | 'needs_sense_review'
  | 'needs_meaning_review'
  | 'editorial_seed_not_source_verified'
  | 'auto_candidate'
  | 'not_applicable'
  | 'unverified'

export type RelationType =
  | 'synonym'              // 1. 同义词
  | 'near_synonym'         // 2. 近义词
  | 'antonym'              // 3. 反义词
  | 'same_root'            // 4. 同词根
  | 'same_prefix'          // 5. 同前缀
  | 'same_suffix'          // 6. 同后缀
  | 'same_etymology'       // 7. 同词源
  | 'derivation'           // 8. 派生词
  | 'spelling_similar'     // 9. 拼写相似词
  | 'sound_similar'        // 10. 发音相似词
  | 'homophone'            // 11. 同音异义词
  | 'polysemy'             // 12. 一词多义
  | 'collocation'          // 13. 固定搭配
  | 'phrasal_verb'         // 14. 短语动词
  | 'uk_us_variant'        // 15. 英美差异
  | 'topic_related'        // 16. 主题相关词
  | 'hyponym_hypernym'     // 17. 上下位词
  | 'degree_scale'         // 18. 程度变化词
  | 'register_pair'        // 19. 正式与非正式用语
  | 'grammar_confusable'   // 20. 语法易混词

export type PartOfSpeech =
  | 'n.'
  | 'v.'
  | 'vt.'
  | 'vi.'
  | 'adj.'
  | 'adv.'
  | 'prep.'
  | 'conj.'
  | 'pron.'
  | 'int.'
  | 'phr.'
  | 'other'

export interface SourceInfo {
  id: string
  file: string
  pages?: number
  count?: number
  label?: string
}

export interface WordSourceRef {
  source: string
  page?: number
  unit?: string
  note?: string
}

export interface WordSense {
  id: string
  pos: PartOfSpeech | string
  meaningZh: string
  meaningEn?: string
  domain?: string
  register?: 'formal' | 'neutral' | 'informal' | 'slang'
  exampleEn?: string
  exampleZh?: string
  collocations?: string[]
  status: VerificationStatus
}

export interface EtymologyStage {
  era: string
  language: string
  form: string
  gloss: string
}

/**
 * Strictly historical etymology (separate from mnemonic memory tricks).
 */
export interface HistoricalEtymology {
  originLanguage?: string
  protoForm?: string
  literalMeaning?: string
  summary?: string
  stages?: EtymologyStage[]
  status: VerificationStatus
}

/**
 * Strictly human mnemonic / association memory aids (never confused with historical etymology).
 */
export interface MnemonicNote {
  id: string
  type: 'association' | 'homophonic' | 'visual' | 'story' | 'other'
  content: string
  author?: string
  status: VerificationStatus
}

export interface WordNode {
  id: string
  word: string
  phoneticUK?: string
  phoneticUS?: string
  sources: WordSourceRef[]
  topics: string[]
  categories: RelationType[]
  rootFamilies: string[]
  prefixes?: string[]
  suffixes?: string[]
  senses: WordSense[]
  etymology?: HistoricalEtymology
  mnemonics: MnemonicNote[]
  ukUsVariant?: { uk: string; us: string; status: VerificationStatus }
  frequencyRank?: number
  isCoreComplete?: boolean
  fieldSources?: Record<string, string>
  status: VerificationStatus
  updatedAt?: number
}

export interface V3CollocationItem {
  en: string
  zh: string
  source: string
  status: VerificationStatus
}

export interface V3ExampleItem {
  senseId: string
  scenario: string
  en: string
  zh: string
  source: string
  status: VerificationStatus
}

export interface V3SynonymItem {
  word: string
  kind: 'synonym' | 'near_synonym'
  inCorpus: boolean
  pos: string
  senseId?: string
  distinction: string
  source: string
  status: VerificationStatus
}

export interface V3AntonymItem {
  word: string
  inCorpus: boolean
  pos: string
  senseId?: string
  gloss?: string
  source: string
  status: VerificationStatus
}

export interface V3DerivativeItem {
  word: string
  inCorpus: boolean
  fromPos: string
  toPos: string
  source: string
  status: VerificationStatus
}

export interface EnrichedWordDetail {
  wordId: string
  pronunciation: {
    ipaUK: string
    ipaUKSource: string
    ipaUS: string
    ipaUSSource: string
    arpabetUS: string
  }
  exchange: Record<string, string>
  synonyms: V3SynonymItem[]
  nearSynonyms: V3SynonymItem[]
  synonymStatus: VerificationStatus
  antonyms: V3AntonymItem[]
  antonymStatus: VerificationStatus
  roots: {
    roots: string[]
    prefixes: string[]
    suffixes: string[]
    sameRootWords: string[]
    rootNotes: string[]
    status: VerificationStatus
  }
  etymology: {
    originLanguage: string
    originLanguageZh: string
    stages: Array<{ relation: string; relationZh: string; language: string; languageZh: string; form: string }>
    evolutionZh: string
    source: string
    status: VerificationStatus
  }
  derivatives: V3DerivativeItem[]
  spellingConfusables: Array<{ word: string; source: string; status: VerificationStatus }>
  homophones: Array<{ word: string; phonemes: string; ipaUS: string; note: string; status: VerificationStatus }>
  soundConfusables: Array<{ word: string; phonemeDiff: string; ipaUS: string; note: string; status: VerificationStatus }>
  collocations: V3CollocationItem[]
  examples: V3ExampleItem[]
  contexts: {
    scenarios: string[]
    businessUsage: string
    grammarNotes: string
    mnemonics: Array<{ id: string; type: string; content: string; source: string; status: VerificationStatus }>
    discrimination: string[]
  }
}

export interface VocabEdge {
  id: string
  source: string
  target: string
  type: RelationType
  /** Raw source type from imported JSON (e.g., source_synonym, spelling_candidate) */
  rawType?: string
  /** Required for verified synonym / antonym relations */
  pos?: PartOfSpeech | string
  sourceSenseId?: string
  targetSenseId?: string
  evidence?: string
  page?: number
  note?: string
  weight?: number
  status: VerificationStatus
  updatedAt?: number
}

export interface RootFamily {
  id: string
  meaningZh: string
  meaningEn?: string
  originLanguage?: string
  members: string[]
  status: VerificationStatus
}

export interface SourceGroup {
  id: string
  source: string
  label: string
  members: string[]
}

export interface VocabularyDataset {
  schemaVersion: string
  sources: Record<string, SourceInfo>
  words: WordNode[]
  edges: VocabEdge[]
  rootFamilies: RootFamily[]
  sourceGroups: SourceGroup[]
}

/** Raw schema of vocabulary_graph.json v1.0 */
export interface RawVocabularyGraphV1 {
  schema_version?: string
  sources?: Record<string, { file: string; pages?: number; count?: number }>
  words: Array<{
    id: string
    word: string
    sources?: Array<{ source: string; page?: number }>
    topics?: string[]
    root_families?: string[]
    senses?: WordSense[]
    etymology?: HistoricalEtymology
    mnemonics?: MnemonicNote[]
    status?: VerificationStatus
  }>
  edges?: Array<{
    id?: string
    source: string
    target: string
    type: string
    pos?: string
    sourceSenseId?: string
    targetSenseId?: string
    evidence?: string
    page?: number
    note?: string
    status?: VerificationStatus
  }>
  root_families?: Array<{
    id: string
    meaning_zh: string
    meaning_en?: string
    members: string[]
    status?: VerificationStatus
  }>
  source_groups?: Array<{
    source: string
    label: string
    members: string[]
  }>
}
