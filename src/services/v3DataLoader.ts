import type {
  EnrichedWordDetail,
  VerificationStatus,
  WordSense,
  WordSourceRef
} from '@/types/vocabulary'
import type { StudyCategoryId, StudyGroup } from '@/types/studyGroup'
import { loadCachedV3Module, saveCachedV3Module } from '@/db/vocabDb'

export interface V3Manifest {
  datasetVersion: string
  schemaVersion: string
  generatedAt: string
  totalWords: number
  formalStudyReadyWords: number
  pendingEnrichmentWords: number
  sources: Record<string, { file: string; pages?: number; count?: number }>
  rootFamilies: Array<{ id: string; meaning_zh: string; members: string[]; status: VerificationStatus }>
  files: Record<string, { bytes: number }>
  qualitySummary: Record<string, { count: number; percent: number; missing?: number; notApplicable?: number }>
  learningGroupCounts: Record<string, number>
}

export interface V3CoreWord {
  id: string
  word: string
  sources: WordSourceRef[]
  topics: string[]
  rootFamilies: string[]
  posList: string[]
  primaryZh: string
  ipaUK: string
  ipaUS: string
  tags: string[]
  isCoreComplete: boolean
  fieldSources: Record<string, string>
  status: VerificationStatus
}

export type V3ModuleName =
  | 'words-core.json'
  | 'pronunciations.json'
  | 'definitions.json'
  | 'synonyms.json'
  | 'antonyms.json'
  | 'roots.json'
  | 'etymology.json'
  | 'derivatives.json'
  | 'spelling-confusion.json'
  | 'phonetic-confusion.json'
  | 'collocations.json'
  | 'examples.json'
  | 'contexts.json'
  | 'learning-groups.json'
  | 'quality-report.json'

class V3DataLoader {
  private manifest: V3Manifest | null = null
  private memCache = new Map<string, unknown>()
  private inflight = new Map<string, Promise<unknown>>()

  private baseUrl(): string {
    return `${import.meta.env.BASE_URL}data/v3/`
  }

  async fetchManifest(): Promise<V3Manifest> {
    if (this.manifest) return this.manifest
    // Cache-bust manifest lightly with no-cache so browser always detects new datasetVersion
    const resp = await fetch(`${this.baseUrl()}manifest.json`, { cache: 'no-cache' })
    if (!resp.ok) {
      throw new Error(`无法加载 V3 词库清单 manifest.json (HTTP ${resp.status})`)
    }
    const m = (await resp.json()) as V3Manifest
    this.manifest = m
    return m
  }

  getLoadedVersion(): string {
    return this.manifest?.datasetVersion || '3.0.0'
  }

  async loadModule<T>(moduleName: V3ModuleName): Promise<T> {
    if (this.memCache.has(moduleName)) {
      return this.memCache.get(moduleName) as T
    }
    if (this.inflight.has(moduleName)) {
      return this.inflight.get(moduleName) as Promise<T>
    }

    const task = (async () => {
      const manifest = await this.fetchManifest()
      const version = manifest.datasetVersion

      // 1. Check version-matched IndexedDB module cache
      try {
        const cached = await loadCachedV3Module<T>(moduleName, version)
        if (cached) {
          this.memCache.set(moduleName, cached)
          return cached
        }
      } catch {
        // fallback to network fetch if IDB unavailable
      }

      // 2. Fetch split JSON module on demand
      const resp = await fetch(`${this.baseUrl()}${moduleName}?v=${encodeURIComponent(version)}`)
      if (!resp.ok) {
        throw new Error(`加载词库模块 ${moduleName} 失败 (HTTP ${resp.status})`)
      }
      const data = (await resp.json()) as T
      this.memCache.set(moduleName, data)
      try {
        await saveCachedV3Module(moduleName, version, data)
      } catch {
        // non-fatal
      }
      return data
    })()

    this.inflight.set(moduleName, task)
    try {
      return await task
    } finally {
      this.inflight.delete(moduleName)
    }
  }

  async loadLearningGroups(): Promise<Partial<Record<StudyCategoryId, StudyGroup[]>>> {
    return this.loadModule<Partial<Record<StudyCategoryId, StudyGroup[]>>>('learning-groups.json')
  }

  async loadDefinitions(): Promise<Record<string, { senses: WordSense[]; exchange: Record<string, string> }>> {
    return this.loadModule('definitions.json')
  }

  /**
   * Lazily loads all detail modules needed to render rich 2D study cards & audio playback.
   * Each module is fetched once and cached in memory + IndexedDB.
   */
  async ensureDetailModulesLoaded(): Promise<void> {
    await Promise.all([
      this.loadModule('pronunciations.json'),
      this.loadModule('definitions.json'),
      this.loadModule('collocations.json'),
      this.loadModule('examples.json'),
      this.loadModule('contexts.json'),
      this.loadModule('synonyms.json'),
      this.loadModule('antonyms.json'),
      this.loadModule('roots.json'),
      this.loadModule('etymology.json'),
      this.loadModule('derivatives.json'),
      this.loadModule('spelling-confusion.json'),
      this.loadModule('phonetic-confusion.json')
    ])
  }

  getCachedWordDetail(wordId: string): EnrichedWordDetail | null {
    const prons = this.memCache.get('pronunciations.json') as Record<string, EnrichedWordDetail['pronunciation']> | undefined
    const defs = this.memCache.get('definitions.json') as Record<string, { senses: WordSense[]; exchange: Record<string, string> }> | undefined
    const colls = this.memCache.get('collocations.json') as Record<string, EnrichedWordDetail['collocations']> | undefined
    const exs = this.memCache.get('examples.json') as Record<string, EnrichedWordDetail['examples']> | undefined
    const ctxs = this.memCache.get('contexts.json') as Record<string, EnrichedWordDetail['contexts']> | undefined
    const syns = this.memCache.get('synonyms.json') as Record<string, { synonyms: EnrichedWordDetail['synonyms']; nearSynonyms: EnrichedWordDetail['nearSynonyms']; status: VerificationStatus }> | undefined
    const ants = this.memCache.get('antonyms.json') as Record<string, { antonyms: EnrichedWordDetail['antonyms']; status: VerificationStatus }> | undefined
    const roots = this.memCache.get('roots.json') as Record<string, EnrichedWordDetail['roots']> | undefined
    const etys = this.memCache.get('etymology.json') as Record<string, EnrichedWordDetail['etymology']> | undefined
    const drvs = this.memCache.get('derivatives.json') as Record<string, EnrichedWordDetail['derivatives']> | undefined
    const spells = this.memCache.get('spelling-confusion.json') as Record<string, EnrichedWordDetail['spellingConfusables']> | undefined
    const phons = this.memCache.get('phonetic-confusion.json') as Record<string, { homophones: EnrichedWordDetail['homophones']; soundConfusables: EnrichedWordDetail['soundConfusables'] }> | undefined

    if (!prons && !defs && !exs) return null

    const synRec = syns?.[wordId]
    const antRec = ants?.[wordId]
    const phonRec = phons?.[wordId]

    return {
      wordId,
      pronunciation: prons?.[wordId] || {
        ipaUK: '',
        ipaUKSource: 'missing',
        ipaUS: '',
        ipaUSSource: 'missing',
        arpabetUS: ''
      },
      exchange: defs?.[wordId]?.exchange || {},
      synonyms: synRec?.synonyms || [],
      nearSynonyms: synRec?.nearSynonyms || [],
      synonymStatus: synRec?.status || 'unverified',
      antonyms: antRec?.antonyms || [],
      antonymStatus: antRec?.status || 'not_applicable',
      roots: roots?.[wordId] || {
        roots: [],
        prefixes: [],
        suffixes: [],
        sameRootWords: [],
        rootNotes: [],
        status: 'not_applicable'
      },
      etymology: etys?.[wordId] || {
        originLanguage: '',
        originLanguageZh: '',
        stages: [],
        evolutionZh: '',
        source: '',
        status: 'unverified'
      },
      derivatives: drvs?.[wordId] || [],
      spellingConfusables: spells?.[wordId] || [],
      homophones: phonRec?.homophones || [],
      soundConfusables: phonRec?.soundConfusables || [],
      collocations: colls?.[wordId] || [],
      examples: exs?.[wordId] || [],
      contexts: ctxs?.[wordId] || {
        scenarios: [],
        businessUsage: '',
        grammarNotes: '',
        mnemonics: [],
        discrimination: []
      }
    }
  }

  clearMemoryCache() {
    this.memCache.clear()
    this.manifest = null
  }
}

export const v3DataLoader = new V3DataLoader()
