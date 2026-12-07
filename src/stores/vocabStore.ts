import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type {
  EnrichedWordDetail,
  RelationType,
  RootFamily,
  SourceGroup,
  SourceInfo,
  VocabEdge,
  VocabularyDataset,
  WordNode,
  WordSense
} from '@/types/vocabulary'
import type { ExpandedSubgraph, GraphFilterState, NodePosition3D, SceneId } from '@/types/scene'
import type { CategorySummary, StudyCategoryId, StudyGroup } from '@/types/studyGroup'
import type { SoundCluster } from '@/workers/graphLogic'
import { createDefaultVisibleRelations } from '@/constants/relations'
import { STUDY_CATEGORIES } from '@/constants/categories'
import { buildStudyGroupIndex } from '@/services/studyGroups'
import { buildDailyStudyPlan } from '@/services/srsEngine'
import type { DailyStudyPlan } from '@/types/learning'
import {
  clearVocabularyDb,
  deleteVocabEdge,
  deleteWordNode,
  loadUserWordEdits,
  loadVocabularyDataset,
  putVocabEdge,
  putWordNode,
  saveVocabularyDataset
} from '@/db/vocabDb'
import { v3DataLoader, type V3CoreWord, type V3Manifest } from '@/services/v3DataLoader'
import {
  mergeDatasets,
  normalizeVocabularyJson,
  type ImportMergeReport
} from '@/services/importer'
import { graphWorkerClient } from '@/workers/graphClient'
import { useLearningStore } from './learningStore'

export const useVocabStore = defineStore('vocab', () => {
  const isLoading = ref(true)
  const loadStatusText = ref('正在初始化词汇宇宙...')
  const loadError = ref<string | null>(null)

  const schemaVersion = ref('3.0')
  const datasetVersion = ref('3.0.0')
  const v3Manifest = shallowRef<V3Manifest | null>(null)
  const v3PrebuiltGroups = shallowRef<Partial<Record<StudyCategoryId, StudyGroup[]>> | null>(null)
  const v3DetailsLoaded = ref(false)
  const v3DetailsLoading = ref(false)
  const autoUpgradedNotice = ref<string | null>(null)
  const sources = ref<Record<string, SourceInfo>>({})
  const words = shallowRef<WordNode[]>([])
  const edges = shallowRef<VocabEdge[]>([])
  const rootFamilies = shallowRef<RootFamily[]>([])
  const sourceGroups = shallowRef<SourceGroup[]>([])
  const soundClusters = shallowRef<SoundCluster[]>([])

  // Fast O(1) lookup maps
  const wordMap = computed(() => {
    const m = new Map<string, WordNode>()
    for (const w of words.value) m.set(w.id, w)
    return m
  })

  const allTopics = computed(() => {
    const s = new Set<string>()
    for (const w of words.value) {
      for (const t of w.topics) s.add(t)
    }
    return [...s].sort()
  })

  const allPosList = computed(() => {
    const s = new Set<string>()
    for (const w of words.value) {
      for (const sense of w.senses) {
        if (sense.pos) s.add(sense.pos)
      }
    }
    return [...s].sort()
  })

  // V2 3-Level Learning Navigation + Advanced Free Explorer
  const viewLevel = ref<'home' | 'category' | 'group' | 'explorer'>('home')
  const activeCategoryId = ref<StudyCategoryId>('daily_study')
  const activeGroupId = ref<string | null>(null)

  const dailyPlan = computed<DailyStudyPlan>(() => {
    const learningStore = useLearningStore()
    return buildDailyStudyPlan(
      words.value,
      edges.value,
      learningStore.records,
      learningStore.preferences.srsConfig
    )
  })

  const studyGroupsByCategory = computed<Record<StudyCategoryId, StudyGroup[]>>(() => {
    const learningStore = useLearningStore()
    const dynamic = buildStudyGroupIndex({
      words: words.value,
      edges: edges.value,
      rootFamilies: rootFamilies.value,
      recordsMap: learningStore.records,
      dailyPlan: dailyPlan.value
    })
    if (!v3PrebuiltGroups.value) return dynamic
    return {
      ...dynamic,
      ...v3PrebuiltGroups.value,
      daily_study: dynamic.daily_study,
      mistake_review: dynamic.mistake_review,
      free_explorer: []
    }
  })

  const categorySummaries = computed<CategorySummary[]>(() => {
    const learningStore = useLearningStore()
    return STUDY_CATEGORIES.map((meta) => {
      if (meta.isExplorer) {
        const studied = Object.values(learningStore.records).filter((r) => r.level !== 'unlearned').length
        return {
          meta,
          groupCount: 12,
          wordCount: words.value.length,
          studiedWordCount: studied,
          completedGroupCount: 0,
          progressPercent: words.value.length ? Math.round((studied / words.value.length) * 100) : 0,
          isPendingData: false
        }
      }
      const groups = studyGroupsByCategory.value[meta.id] || []
      const uniqueWords = new Set<string>()
      let completedGroups = 0
      for (const g of groups) {
        for (const wid of g.wordIds) uniqueWords.add(wid)
        if (learningStore.groupProgress[g.groupId]?.completed) completedGroups++
      }
      let studiedCount = 0
      for (const wid of uniqueWords) {
        const rec = learningStore.records[wid]
        if (rec && rec.level !== 'unlearned') studiedCount++
      }
      const totalWords = uniqueWords.size
      const progressPercent =
        groups.length > 0
          ? Math.round(
              Math.max(
                totalWords ? (studiedCount / totalWords) * 100 : 0,
                (completedGroups / groups.length) * 100
              )
            )
          : 0

      return {
        meta,
        groupCount: groups.length,
        wordCount: totalWords,
        studiedWordCount: studiedCount,
        completedGroupCount: completedGroups,
        progressPercent,
        isPendingData: groups.length === 0
      }
    })
  })

  const activeCategoryGroups = computed<StudyGroup[]>(() => {
    return studyGroupsByCategory.value[activeCategoryId.value] || []
  })

  const activeGroupIndex = computed(() => {
    if (!activeGroupId.value) return -1
    return activeCategoryGroups.value.findIndex((g) => g.groupId === activeGroupId.value)
  })

  const activeGroup = computed<StudyGroup | null>(() => {
    if (activeGroupIndex.value < 0) return null
    return activeCategoryGroups.value[activeGroupIndex.value] || null
  })

  const prevGroup = computed<StudyGroup | null>(() => {
    if (activeGroupIndex.value <= 0) return null
    return activeCategoryGroups.value[activeGroupIndex.value - 1] || null
  })

  const nextGroup = computed<StudyGroup | null>(() => {
    if (activeGroupIndex.value < 0 || activeGroupIndex.value >= activeCategoryGroups.value.length - 1) return null
    return activeCategoryGroups.value[activeGroupIndex.value + 1] || null
  })

  function goHome() {
    viewLevel.value = 'home'
    activeGroupId.value = null
  }

  function openCategory(categoryId: StudyCategoryId) {
    if (categoryId === 'free_explorer') {
      openFreeExplorer()
      return
    }
    activeCategoryId.value = categoryId
    activeGroupId.value = null
    viewLevel.value = 'category'
  }

  function openGroup(categoryId: StudyCategoryId, groupId: string) {
    activeCategoryId.value = categoryId
    activeGroupId.value = groupId
    viewLevel.value = 'group'
    const grp = (studyGroupsByCategory.value[categoryId] || []).find((g) => g.groupId === groupId)
    if (grp?.wordIds[0]) {
      selectedWordId.value = grp.wordIds[0]
    }
  }

  async function openFreeExplorer(sceneId?: SceneId) {
    viewLevel.value = 'explorer'
    if (sceneId) {
      await switchScene(sceneId)
    } else if (sceneNodes.value.length === 0) {
      await refreshSceneLayout()
    }
  }

  // Active scene & selection state (Free Explorer)
  const activeScene = ref<SceneId>('word_universe')
  const selectedWordId = ref<string | null>(null)
  const hoveredWordId = ref<string | null>(null)
  const expandedSubgraph = shallowRef<ExpandedSubgraph | null>(null)

  // Current 3D layout returned by Web Worker
  const sceneNodes = shallowRef<NodePosition3D[]>([])
  const sceneEdges = shallowRef<
    Array<{ id: string; source: string; target: string; type: RelationType; status: VocabEdge['status'] }>
  >([])
  const filteredCount = ref(0)

  const filter = ref<GraphFilterState>({
    searchQuery: '',
    sources: [],
    topics: [],
    posList: [],
    masteryLevels: [],
    minErrorCount: 0,
    verificationFilter: 'all',
    visibleRelations: createDefaultVisibleRelations(),
    expandDepth: 2,
    weakOnly: false
  })

  const selectedWord = computed<WordNode | null>(() => {
    if (!selectedWordId.value) return null
    return wordMap.value.get(selectedWordId.value) || null
  })

  const selectedWordEdges = computed<VocabEdge[]>(() => {
    if (!selectedWordId.value) return []
    const id = selectedWordId.value
    return edges.value.filter((e) => e.source === id || e.target === id)
  })

  const stats = computed(() => {
    let verifiedWords = 0
    let verifiedEdges = 0
    const relCounts: Partial<Record<RelationType, number>> = {}
    for (const w of words.value) {
      if (w.status === 'verified') verifiedWords++
    }
    for (const e of edges.value) {
      if (e.status === 'verified') verifiedEdges++
      relCounts[e.type] = (relCounts[e.type] || 0) + 1
    }
    return {
      wordCount: words.value.length,
      edgeCount: edges.value.length,
      rootFamilyCount: rootFamilies.value.length,
      sourceGroupCount: sourceGroups.value.length,
      verifiedWords,
      verifiedEdges,
      relCounts
    }
  })

  async function syncWorkerIndex() {
    const res = await graphWorkerClient.initGraph(
      JSON.parse(JSON.stringify(words.value)),
      JSON.parse(JSON.stringify(edges.value)),
      JSON.parse(JSON.stringify(rootFamilies.value))
    )
    soundClusters.value = res.soundClusters
  }

  async function refreshSceneLayout() {
    const learningStore = useLearningStore()
    const plainFilter: GraphFilterState = JSON.parse(JSON.stringify(filter.value))
    const plainRecords = JSON.parse(JSON.stringify(learningStore.records))
    const res = await graphWorkerClient.computeScene(
      activeScene.value,
      plainFilter,
      plainRecords,
      selectedWordId.value
    )
    filteredCount.value = res.filteredCount
    sceneNodes.value = res.nodes
    sceneEdges.value = res.sceneEdges
  }

  async function selectWord(wordId: string | null) {
    selectedWordId.value = wordId
    if (!wordId) {
      expandedSubgraph.value = null
      return
    }
    const vis = JSON.parse(JSON.stringify(filter.value.visibleRelations))
    expandedSubgraph.value = await graphWorkerClient.expandLocal(
      wordId,
      filter.value.expandDepth,
      vis,
      160
    )
    if (activeScene.value === 'polysemy_portal') {
      await refreshSceneLayout()
    }
  }

  async function setExpandDepth(depth: 1 | 2 | 3) {
    filter.value.expandDepth = depth
    if (selectedWordId.value) {
      await selectWord(selectedWordId.value)
    }
  }

  async function toggleRelationVisibility(type: RelationType) {
    filter.value.visibleRelations[type] = !filter.value.visibleRelations[type]
    if (selectedWordId.value) {
      await selectWord(selectedWordId.value)
    }
  }

  async function setAllRelationsVisibility(visible: boolean) {
    for (const key of Object.keys(filter.value.visibleRelations) as RelationType[]) {
      filter.value.visibleRelations[key] = visible
    }
    if (selectedWordId.value) {
      await selectWord(selectedWordId.value)
    }
  }

  async function switchScene(sceneId: SceneId) {
    activeScene.value = sceneId
    await refreshSceneLayout()
    if (selectedWordId.value) {
      const vis = JSON.parse(JSON.stringify(filter.value.visibleRelations))
      expandedSubgraph.value = await graphWorkerClient.expandLocal(
        selectedWordId.value,
        filter.value.expandDepth,
        vis,
        160
      )
    }
  }

  function applyDatasetToState(dataset: VocabularyDataset) {
    schemaVersion.value = dataset.schemaVersion
    sources.value = dataset.sources
    words.value = dataset.words
    edges.value = dataset.edges
    rootFamilies.value = dataset.rootFamilies
    sourceGroups.value = dataset.sourceGroups
  }

  function getCurrentDataset(): VocabularyDataset {
    return {
      schemaVersion: schemaVersion.value,
      sources: sources.value,
      words: words.value,
      edges: edges.value,
      rootFamilies: rootFamilies.value,
      sourceGroups: sourceGroups.value
    }
  }

  async function ensureV3DetailsLoaded() {
    if (v3DetailsLoaded.value || v3DetailsLoading.value) return
    v3DetailsLoading.value = true
    try {
      await v3DataLoader.ensureDetailModulesLoaded()
      v3DetailsLoaded.value = true
    } catch (err) {
      console.warn('[V3Loader] Failed to load some detail modules:', err)
    } finally {
      v3DetailsLoading.value = false
    }
  }

  function getWordDetail(wordId: string): EnrichedWordDetail | null {
    // Touch reactive flag so Vue components re-evaluate once lazy detail modules arrive
    if (!v3DetailsLoaded.value) return null
    return v3DataLoader.getCachedWordDetail(wordId)
  }

  async function loadInitialDataset(forceReset = false) {
    isLoading.value = true
    loadError.value = null
    autoUpgradedNotice.value = null
    try {
      // 1. Always check V3 manifest version first so stale V1/V2 IndexedDB caches auto-upgrade!
      loadStatusText.value = '正在检查 V3 词库版本清单...'
      let manifest: V3Manifest | null = null
      try {
        manifest = await v3DataLoader.fetchManifest()
        v3Manifest.value = manifest
        datasetVersion.value = manifest.datasetVersion
      } catch (e) {
        console.warn('[V3] Manifest unavailable, falling back to legacy bundle:', e)
      }

      const targetVersion = manifest?.datasetVersion || '1.0.0'

      if (!forceReset) {
        loadStatusText.value = '正在检查本地 IndexedDB 词库版本...'
        const cached = await loadVocabularyDataset()
        if (cached && cached.words.length > 0 && cached.datasetVersion === targetVersion) {
          applyDatasetToState(cached)
          if (manifest) {
            loadStatusText.value = '正在加载 V3 分组目录...'
            v3PrebuiltGroups.value = await v3DataLoader.loadLearningGroups()
          }
          loadStatusText.value = `正在构建 ${cached.words.length.toLocaleString()} 词图谱索引...`
          await syncWorkerIndex()
          await refreshSceneLayout()
          isLoading.value = false
          return
        } else if (cached && cached.words.length > 0 && cached.datasetVersion !== targetVersion) {
          autoUpgradedNotice.value = `已自动将本地词库从 v${cached.datasetVersion || '1.0'} 无损升级至 v${targetVersion}（完整保留你的学习进度与个人校对）`
        }
      }

      // 2. Load raw graph structure (for all 7,574 IDs, edges, source groups) + merge V3 enriched core & definitions!
      loadStatusText.value = '正在加载 V3 全量补全词库（音标、双语释义、分组目录）...'
      const [rawResp, coreWords, definitionsMap, prebuiltGroups, userEdits] = await Promise.all([
        fetch(`${import.meta.env.BASE_URL}data/vocabulary_graph.json`),
        manifest ? v3DataLoader.loadModule<V3CoreWord[]>('words-core.json') : Promise.resolve(null),
        manifest ? v3DataLoader.loadDefinitions() : Promise.resolve(null),
        manifest ? v3DataLoader.loadLearningGroups() : Promise.resolve(null),
        loadUserWordEdits().catch(() => ({} as Record<string, WordNode>))
      ])
      if (!rawResp.ok) {
        throw new Error(`无法加载 vocabulary_graph.json (HTTP ${rawResp.status})`)
      }
      const rawJson = await rawResp.json()
      const normalized = normalizeVocabularyJson(rawJson)

      // Overlay V3 enriched phonetics, senses, core completeness & provenance onto every word node!
      if (coreWords && definitionsMap) {
        const coreById = new Map<string, V3CoreWord>(coreWords.map((cw) => [cw.id, cw]))
        for (const w of normalized.words) {
          const cw = coreById.get(w.id)
          const defRec = definitionsMap[w.id]
          if (cw) {
            if (cw.ipaUK) w.phoneticUK = cw.ipaUK
            if (cw.ipaUS) w.phoneticUS = cw.ipaUS
            w.isCoreComplete = cw.isCoreComplete
            w.fieldSources = cw.fieldSources
            w.status = cw.status
          }
          if (defRec?.senses?.length) {
            w.senses = defRec.senses.map((s: WordSense) => ({
              id: s.id,
              pos: s.pos,
              meaningZh: s.meaningZh,
              meaningEn: s.meaningEn,
              status: s.status || 'dictionary_verified'
            }))
          }
          // Re-apply any personal proofreading edits made previously by the user!
          const userEdit = userEdits[w.id]
          if (userEdit) {
            if (userEdit.phoneticUK) w.phoneticUK = userEdit.phoneticUK
            if (userEdit.phoneticUS) w.phoneticUS = userEdit.phoneticUS
            if (userEdit.etymology) w.etymology = userEdit.etymology
            if (userEdit.mnemonics?.length) w.mnemonics = userEdit.mnemonics
            if (userEdit.senses?.length) {
              const seen = new Set(w.senses.map((s) => `${s.pos}|${s.meaningZh}`))
              for (const us of userEdit.senses) {
                if (!seen.has(`${us.pos}|${us.meaningZh}`)) w.senses.unshift(us)
              }
            }
            if (userEdit.status === 'verified') w.status = 'verified'
          }
        }
      }

      if (prebuiltGroups) {
        v3PrebuiltGroups.value = prebuiltGroups
      }

      normalized.schemaVersion = manifest ? '3.0' : normalized.schemaVersion
      applyDatasetToState(normalized)

      loadStatusText.value = `正在持久化 V${targetVersion} 词库到独立 IndexedDB...`
      await saveVocabularyDataset(normalized, targetVersion)

      loadStatusText.value = '正在通过 Web Worker 构建图谱索引...'
      await syncWorkerIndex()
      await refreshSceneLayout()
    } catch (err) {
      loadError.value = err instanceof Error ? err.message : String(err)
    } finally {
      isLoading.value = false
    }
  }

  async function importAndMergeDataset(incoming: VocabularyDataset): Promise<ImportMergeReport> {
    const { dataset, report } = mergeDatasets(getCurrentDataset(), incoming)
    applyDatasetToState(dataset)
    await saveVocabularyDataset(dataset)
    await syncWorkerIndex()
    await refreshSceneLayout()
    return report
  }

  async function resetToBundledDataset() {
    await clearVocabularyDb()
    v3DataLoader.clearMemoryCache()
    v3DetailsLoaded.value = false
    selectedWordId.value = null
    expandedSubgraph.value = null
    await loadInitialDataset(true)
  }

  // Proofreading CRUD
  async function saveWordEdit(updated: WordNode) {
    const copy: WordNode = JSON.parse(JSON.stringify({ ...updated, updatedAt: Date.now() }))
    await putWordNode(copy)
    const idx = words.value.findIndex((w) => w.id === copy.id)
    if (idx >= 0) {
      const next = [...words.value]
      next[idx] = copy
      words.value = next
    } else {
      words.value = [...words.value, copy]
    }
    await syncWorkerIndex()
    await refreshSceneLayout()
  }

  async function removeWord(wordId: string) {
    await deleteWordNode(wordId)
    words.value = words.value.filter((w) => w.id !== wordId)
    const removedEdges = edges.value.filter((e) => e.source === wordId || e.target === wordId)
    for (const e of removedEdges) {
      await deleteVocabEdge(e.id)
    }
    edges.value = edges.value.filter((e) => e.source !== wordId && e.target !== wordId)
    if (selectedWordId.value === wordId) {
      selectedWordId.value = null
      expandedSubgraph.value = null
    }
    await syncWorkerIndex()
    await refreshSceneLayout()
  }

  async function saveEdgeEdit(edge: VocabEdge) {
    const copy: VocabEdge = JSON.parse(JSON.stringify({ ...edge, updatedAt: Date.now() }))
    await putVocabEdge(copy)
    const idx = edges.value.findIndex((e) => e.id === copy.id)
    if (idx >= 0) {
      const next = [...edges.value]
      next[idx] = copy
      edges.value = next
    } else {
      edges.value = [...edges.value, copy]
    }
    await syncWorkerIndex()
    if (selectedWordId.value) {
      await selectWord(selectedWordId.value)
    }
    await refreshSceneLayout()
  }

  async function removeEdge(edgeId: string) {
    await deleteVocabEdge(edgeId)
    edges.value = edges.value.filter((e) => e.id !== edgeId)
    await syncWorkerIndex()
    if (selectedWordId.value) {
      await selectWord(selectedWordId.value)
    }
    await refreshSceneLayout()
  }

  async function searchWords(query: string, limit = 30): Promise<WordNode[]> {
    const ids = await graphWorkerClient.searchWords(query, limit)
    return ids.map((id) => wordMap.value.get(id)).filter((w): w is WordNode => Boolean(w))
  }

  function resetFilters() {
    filter.value = {
      searchQuery: '',
      sources: [],
      topics: [],
      posList: [],
      masteryLevels: [],
      minErrorCount: 0,
      verificationFilter: 'all',
      visibleRelations: createDefaultVisibleRelations(),
      expandDepth: filter.value.expandDepth,
      weakOnly: false
    }
  }

  return {
    isLoading,
    loadStatusText,
    loadError,
    schemaVersion,
    datasetVersion,
    v3Manifest,
    v3DetailsLoaded,
    v3DetailsLoading,
    autoUpgradedNotice,
    ensureV3DetailsLoaded,
    getWordDetail,
    sources,
    words,
    edges,
    rootFamilies,
    sourceGroups,
    soundClusters,
    wordMap,
    allTopics,
    allPosList,
    activeScene,
    viewLevel,
    activeCategoryId,
    activeGroupId,
    dailyPlan,
    studyGroupsByCategory,
    categorySummaries,
    activeCategoryGroups,
    activeGroup,
    activeGroupIndex,
    prevGroup,
    nextGroup,
    goHome,
    openCategory,
    openGroup,
    openFreeExplorer,
    selectedWordId,
    hoveredWordId,
    selectedWord,
    selectedWordEdges,
    expandedSubgraph,
    sceneNodes,
    sceneEdges,
    filteredCount,
    filter,
    stats,
    loadInitialDataset,
    importAndMergeDataset,
    resetToBundledDataset,
    getCurrentDataset,
    refreshSceneLayout,
    selectWord,
    setExpandDepth,
    toggleRelationVisibility,
    setAllRelationsVisibility,
    switchScene,
    saveWordEdit,
    removeWord,
    saveEdgeEdit,
    removeEdge,
    searchWords,
    resetFilters
  }
})
