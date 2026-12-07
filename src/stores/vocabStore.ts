import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type {
  RelationType,
  RootFamily,
  SourceGroup,
  SourceInfo,
  VocabEdge,
  VocabularyDataset,
  WordNode
} from '@/types/vocabulary'
import type { ExpandedSubgraph, GraphFilterState, NodePosition3D, SceneId } from '@/types/scene'
import type { SoundCluster } from '@/workers/graphLogic'
import { createDefaultVisibleRelations } from '@/constants/relations'
import {
  clearVocabularyDb,
  deleteVocabEdge,
  deleteWordNode,
  loadVocabularyDataset,
  putVocabEdge,
  putWordNode,
  saveVocabularyDataset
} from '@/db/vocabDb'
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

  const schemaVersion = ref('1.0')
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

  // Active scene & selection state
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

  async function loadInitialDataset(forceReset = false) {
    isLoading.value = true
    loadError.value = null
    try {
      if (!forceReset) {
        loadStatusText.value = '正在检查本地 IndexedDB 词库...'
        const cached = await loadVocabularyDataset()
        if (cached && cached.words.length > 0) {
          applyDatasetToState(cached)
          loadStatusText.value = `正在通过 Web Worker 构建 ${cached.words.length} 词图谱索引...`
          await syncWorkerIndex()
          await refreshSceneLayout()
          isLoading.value = false
          return
        }
      }

      loadStatusText.value = '正在导入初始词库 vocabulary_graph.json (7,574词)...'
      const resp = await fetch(`${import.meta.env.BASE_URL}data/vocabulary_graph.json`)
      if (!resp.ok) {
        throw new Error(`无法加载 vocabulary_graph.json (HTTP ${resp.status})`)
      }
      const rawJson = await resp.json()
      loadStatusText.value = '正在规范化 20 类词汇关系与教材页码...'
      const normalized = normalizeVocabularyJson(rawJson)
      applyDatasetToState(normalized)

      loadStatusText.value = '正在持久化词库到独立 IndexedDB 数据库...'
      await saveVocabularyDataset(normalized)

      loadStatusText.value = '正在通过 Web Worker 计算 3D 宇宙空间布局...'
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
