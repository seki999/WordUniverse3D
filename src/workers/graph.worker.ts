/// <reference lib="webworker" />
import type { RelationType, RootFamily, VocabEdge, WordNode } from '@/types/vocabulary'
import type { WordLearningRecord } from '@/types/learning'
import type { GraphFilterState, SceneId } from '@/types/scene'
import {
  buildGraphIndex,
  computeSceneLayout,
  expandLocalGraph,
  filterWordIds,
  type GraphIndex
} from './graphLogic'

export type WorkerRequest =
  | { id: number; type: 'INIT_GRAPH'; payload: { words: WordNode[]; edges: VocabEdge[]; rootFamilies: RootFamily[] } }
  | {
      id: number
      type: 'COMPUTE_SCENE'
      payload: {
        sceneId: SceneId
        filter: GraphFilterState
        recordsMap: Record<string, WordLearningRecord>
        selectedWordId?: string | null
      }
    }
  | {
      id: number
      type: 'EXPAND_LOCAL'
      payload: {
        centerId: string
        depth: 1 | 2 | 3
        visibleRelations: Record<RelationType, boolean>
        maxNodes?: number
      }
    }
  | {
      id: number
      type: 'SEARCH_WORDS'
      payload: { query: string; limit?: number }
    }

export type WorkerResponse =
  | { id: number; ok: true; data: unknown }
  | { id: number; ok: false; error: string }

let index: GraphIndex | null = null
let allWords: WordNode[] = []

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data
  try {
    if (msg.type === 'INIT_GRAPH') {
      allWords = msg.payload.words
      index = buildGraphIndex(msg.payload.words, msg.payload.edges, msg.payload.rootFamilies)
      const res: WorkerResponse = {
        id: msg.id,
        ok: true,
        data: {
          wordCount: index.wordMap.size,
          edgeCount: index.edgeMap.size,
          soundClusters: index.soundClusters.slice(0, 80)
        }
      }
      self.postMessage(res)
      return
    }

    if (!index) {
      self.postMessage({ id: msg.id, ok: false, error: 'Graph index not initialized' } satisfies WorkerResponse)
      return
    }

    if (msg.type === 'COMPUTE_SCENE') {
      const { sceneId, filter, recordsMap, selectedWordId } = msg.payload
      const filteredIds = filterWordIds(allWords, recordsMap, filter)
      const layout = computeSceneLayout(index, sceneId, filteredIds, recordsMap, selectedWordId)
      const res: WorkerResponse = {
        id: msg.id,
        ok: true,
        data: {
          filteredCount: filteredIds.length,
          nodes: layout.nodes,
          sceneEdges: layout.sceneEdges
        }
      }
      self.postMessage(res)
      return
    }

    if (msg.type === 'EXPAND_LOCAL') {
      const { centerId, depth, visibleRelations, maxNodes } = msg.payload
      const expanded = expandLocalGraph(index, centerId, depth, visibleRelations, maxNodes)
      self.postMessage({ id: msg.id, ok: true, data: expanded } satisfies WorkerResponse)
      return
    }

    if (msg.type === 'SEARCH_WORDS') {
      const q = msg.payload.query.trim().toLowerCase()
      const limit = msg.payload.limit ?? 30
      if (!q) {
        self.postMessage({ id: msg.id, ok: true, data: [] } satisfies WorkerResponse)
        return
      }
      const exact: string[] = []
      const starts: string[] = []
      const contains: string[] = []
      for (const w of allWords) {
        const wl = w.word.toLowerCase()
        if (wl === q) exact.push(w.id)
        else if (wl.startsWith(q)) starts.push(w.id)
        else if (
          wl.includes(q) ||
          w.senses.some((s) => s.meaningZh.toLowerCase().includes(q)) ||
          w.rootFamilies.some((r) => r.toLowerCase().includes(q))
        ) {
          contains.push(w.id)
        }
        if (exact.length + starts.length + contains.length >= limit * 3) break
      }
      const results = [...exact, ...starts, ...contains].slice(0, limit)
      self.postMessage({ id: msg.id, ok: true, data: results } satisfies WorkerResponse)
      return
    }
  } catch (err) {
    self.postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err)
    } satisfies WorkerResponse)
  }
}
