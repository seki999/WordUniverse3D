import type { RelationType, RootFamily, VocabEdge, WordNode } from '@/types/vocabulary'
import type { WordLearningRecord } from '@/types/learning'
import type { ExpandedSubgraph, GraphFilterState, NodePosition3D, SceneId } from '@/types/scene'
import type { SoundCluster } from './graphLogic'
import type { WorkerRequest, WorkerResponse } from './graph.worker'

class GraphWorkerClient {
  private worker: Worker | null = null
  private reqId = 0
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>()

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./graph.worker.ts', import.meta.url), { type: 'module' })
      this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
        const res = ev.data
        const entry = this.pending.get(res.id)
        if (!entry) return
        this.pending.delete(res.id)
        if (res.ok) entry.resolve(res.data)
        else entry.reject(new Error(res.error))
      }
      this.worker.onerror = (err) => {
        console.error('[GraphWorker] error:', err)
      }
    }
    return this.worker
  }

  private call<T>(type: WorkerRequest['type'], payload: unknown): Promise<T> {
    const worker = this.ensureWorker()
    const id = ++this.reqId
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
      worker.postMessage({ id, type, payload })
    })
  }

  initGraph(words: WordNode[], edges: VocabEdge[], rootFamilies: RootFamily[]) {
    return this.call<{ wordCount: number; edgeCount: number; soundClusters: SoundCluster[] }>('INIT_GRAPH', {
      words,
      edges,
      rootFamilies
    })
  }

  computeScene(
    sceneId: SceneId,
    filter: GraphFilterState,
    recordsMap: Record<string, WordLearningRecord>,
    selectedWordId?: string | null
  ) {
    return this.call<{
      filteredCount: number
      nodes: NodePosition3D[]
      sceneEdges: Array<{
        id: string
        source: string
        target: string
        type: RelationType
        status: VocabEdge['status']
      }>
    }>('COMPUTE_SCENE', { sceneId, filter, recordsMap, selectedWordId })
  }

  expandLocal(
    centerId: string,
    depth: 1 | 2 | 3,
    visibleRelations: Record<RelationType, boolean>,
    maxNodes = 160
  ) {
    return this.call<ExpandedSubgraph>('EXPAND_LOCAL', {
      centerId,
      depth,
      visibleRelations,
      maxNodes
    })
  }

  searchWords(query: string, limit = 30) {
    return this.call<string[]>('SEARCH_WORDS', { query, limit })
  }

  dispose() {
    if (this.worker) {
      this.worker.terminate()
      this.worker = null
    }
    this.pending.clear()
  }
}

export const graphWorkerClient = new GraphWorkerClient()
