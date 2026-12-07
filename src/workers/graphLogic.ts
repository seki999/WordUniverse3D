import type { RelationType, RootFamily, VocabEdge, WordNode } from '@/types/vocabulary'
import type { WordLearningRecord } from '@/types/learning'
import type { ExpandedSubgraph, GraphFilterState, NodePosition3D, SceneId } from '@/types/scene'
import { TOEIC_CITY_DISTRICTS } from '@/constants/morphology'
import { computePhoneticKey } from '@/utils/linguistics'

export interface AdjacencyEntry {
  edgeId: string
  neighbor: string
  type: RelationType
  status: VocabEdge['status']
}

export interface SoundCluster {
  key: string
  words: string[]
  status: 'auto_candidate'
}

export interface GraphIndex {
  wordMap: Map<string, WordNode>
  edgeMap: Map<string, VocabEdge>
  adjacency: Map<string, AdjacencyEntry[]>
  soundClusters: SoundCluster[]
  rootFamilies: RootFamily[]
}

const TOPIC_COLORS: Record<string, string> = {
  'chapter 01 办公室事务': '#38bdf8',
  'chapter 02 商务谈判': '#818cf8',
  'chapter 03 求职与面试': '#2dd4bf',
  'chapter 04 产品研发与生产': '#06b6d4',
  'chapter 05 市场营销': '#f472b6',
  'chapter 06 财务': '#22c55e',
  'chapter 07 金融与投资': '#10b981',
  'chapter 08 科技': '#3b82f6',
  'chapter 09 企划': '#a855f7',
  'chapter 10 运输': '#60a5fa',
  'chapter 11 旅行': '#f59e0b',
  'chapter 12 就餐': '#fb923c',
  'chapter 13 购物': '#ec4899',
  'chapter 14 认知词汇': '#eab308'
}

function deterministicHash(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) / 4294967295
}

/**
 * Builds in-memory adjacency graph and local phonetic-similarity candidate clusters.
 */
export function buildGraphIndex(
  words: WordNode[],
  edges: VocabEdge[],
  rootFamilies: RootFamily[]
): GraphIndex {
  const wordMap = new Map<string, WordNode>()
  const edgeMap = new Map<string, VocabEdge>()
  const adjacency = new Map<string, AdjacencyEntry[]>()

  for (const w of words) {
    wordMap.set(w.id, w)
    adjacency.set(w.id, [])
  }

  for (const e of edges) {
    if (!wordMap.has(e.source) || !wordMap.has(e.target)) continue
    edgeMap.set(e.id, e)
    adjacency.get(e.source)!.push({
      edgeId: e.id,
      neighbor: e.target,
      type: e.type,
      status: e.status
    })
    adjacency.get(e.target)!.push({
      edgeId: e.id,
      neighbor: e.source,
      type: e.type,
      status: e.status
    })
  }

  // Compute local phonetic clusters (explicitly marked auto_candidate)
  const phoneticBuckets = new Map<string, string[]>()
  for (const w of words) {
    if (w.word.includes(' ') || w.word.length < 3) continue
    const key = computePhoneticKey(w.word)
    if (key.length < 2) continue
    const bucket = phoneticBuckets.get(key)
    if (bucket) bucket.push(w.id)
    else phoneticBuckets.set(key, [w.id])
  }

  const soundClusters: SoundCluster[] = []
  for (const [key, list] of phoneticBuckets.entries()) {
    if (list.length >= 2 && list.length <= 16) {
      soundClusters.push({ key, words: list, status: 'auto_candidate' })
    }
  }
  soundClusters.sort((a, b) => b.words.length - a.words.length)

  return { wordMap, edgeMap, adjacency, soundClusters, rootFamilies }
}

/**
 * BFS 1-to-3 hop local graph expansion around a selected word.
 * Respects individually toggled relation visibility and caps max nodes for 60 FPS performance.
 */
export function expandLocalGraph(
  index: GraphIndex,
  centerId: string,
  depth: 1 | 2 | 3,
  visibleRelations: Record<RelationType, boolean>,
  maxNodes = 160
): ExpandedSubgraph {
  const nodeDepths: Record<string, number> = {}
  const visitedEdges = new Map<
    string,
    { id: string; source: string; target: string; type: RelationType; status: VocabEdge['status'] }
  >()

  if (!index.wordMap.has(centerId)) {
    return { centerId, depth, nodeIds: [], nodeDepths, edges: [] }
  }

  const queue: Array<{ id: string; d: number }> = [{ id: centerId, d: 0 }]
  nodeDepths[centerId] = 0

  while (queue.length > 0 && Object.keys(nodeDepths).length < maxNodes) {
    const current = queue.shift()!
    if (current.d >= depth) continue

    const neighbors = index.adjacency.get(current.id) || []
    for (const adj of neighbors) {
      if (!visibleRelations[adj.type]) continue
      const edge = index.edgeMap.get(adj.edgeId)
      if (!edge) continue

      const alreadyVisited = nodeDepths[adj.neighbor] !== undefined
      if (!alreadyVisited && Object.keys(nodeDepths).length < maxNodes) {
        nodeDepths[adj.neighbor] = current.d + 1
        queue.push({ id: adj.neighbor, d: current.d + 1 })
      }
      if (nodeDepths[adj.neighbor] !== undefined) {
        visitedEdges.set(edge.id, {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          type: edge.type,
          status: edge.status
        })
      }
    }
  }

  return {
    centerId,
    depth,
    nodeIds: Object.keys(nodeDepths),
    nodeDepths,
    edges: [...visitedEdges.values()]
  }
}

/**
 * Filters vocabulary nodes by textbook source, topic, POS, mastery level, error count, verification status, and search query.
 */
export function filterWordIds(
  words: WordNode[],
  recordsMap: Record<string, WordLearningRecord>,
  filter: GraphFilterState
): string[] {
  const q = filter.searchQuery.trim().toLowerCase()
  const hasSources = filter.sources.length > 0
  const hasTopics = filter.topics.length > 0
  const hasPos = filter.posList.length > 0
  const hasMastery = filter.masteryLevels.length > 0

  const result: string[] = []
  for (const w of words) {
    if (q) {
      const matchWord = w.word.toLowerCase().includes(q)
      const matchMeaning = w.senses.some(
        (s) => s.meaningZh.toLowerCase().includes(q) || (s.meaningEn || '').toLowerCase().includes(q)
      )
      const matchRoot = w.rootFamilies.some((r) => r.toLowerCase().includes(q))
      if (!matchWord && !matchMeaning && !matchRoot) continue
    }

    if (hasSources) {
      const match = w.sources.some((s) => filter.sources.includes(s.source))
      if (!match) continue
    }

    if (hasTopics) {
      const match = w.topics.some((t) => filter.topics.includes(t))
      if (!match) continue
    }

    if (hasPos) {
      const match = w.senses.some((s) => filter.posList.includes(s.pos))
      if (!match) continue
    }

    const rec = recordsMap[w.id]
    const level = rec?.level || 'unlearned'
    const errCount = rec?.errorCount || 0

    if (hasMastery && !filter.masteryLevels.includes(level)) continue
    if (filter.minErrorCount > 0 && errCount < filter.minErrorCount) continue
    if (filter.weakOnly && !(errCount > 0 || (rec && rec.overallMastery < 60))) continue

    if (filter.verificationFilter === 'verified_only' && w.status !== 'verified') continue
    if (filter.verificationFilter === 'unverified_only' && w.status === 'verified') continue

    result.push(w.id)
  }
  return result
}

/**
 * Computes deterministic, visually rich 3D spatial layouts for all 12 independent scenes.
 * Handles 5,000–20,000 nodes smoothly inside a Web Worker.
 */
export function computeSceneLayout(
  index: GraphIndex,
  sceneId: SceneId,
  filteredIds: string[],
  recordsMap: Record<string, WordLearningRecord>,
  selectedWordId?: string | null
): {
  nodes: NodePosition3D[]
  sceneEdges: Array<{ id: string; source: string; target: string; type: RelationType; status: VocabEdge['status'] }>
} {
  const idSet = new Set(filteredIds)
  const nodes: NodePosition3D[] = []
  const sceneEdges: Array<{
    id: string
    source: string
    target: string
    type: RelationType
    status: VocabEdge['status']
  }> = []

  const getDegree = (id: string) => index.adjacency.get(id)?.length || 0

  if (sceneId === 'word_universe') {
    // Spiral multi-galaxy layout clustered by TOEIC/CET-4 topics and textbook source rings
    const topicNames = Object.keys(TOPIC_COLORS)
    const topicIndexMap = new Map<string, number>(topicNames.map((t, i) => [t, i]))

    filteredIds.forEach((id, i) => {
      const w = index.wordMap.get(id)
      if (!w) return
      const deg = getDegree(id)
      const primaryTopic = w.topics[0]
      const h1 = deterministicHash(id + '_a')
      const h2 = deterministicHash(id + '_b')
      const h3 = deterministicHash(id + '_c')

      let x = 0
      let y = 0
      let z = 0
      let color = '#64748b'
      let clusterKey = 'core'

      if (primaryTopic && topicIndexMap.has(primaryTopic)) {
        const ti = topicIndexMap.get(primaryTopic)!
        const armAngle = (ti / topicNames.length) * Math.PI * 2
        const clusterRadius = 56
        const cx = Math.cos(armAngle) * clusterRadius
        const cz = Math.sin(armAngle) * clusterRadius
        const cy = ((ti % 3) - 1) * 14
        const localR = 5 + Math.pow(h1, 0.7) * 20
        const theta = h2 * Math.PI * 2
        const phi = (h3 - 0.5) * Math.PI * 0.75
        x = cx + Math.cos(theta) * Math.cos(phi) * localR
        y = cy + Math.sin(phi) * localR * 0.65
        z = cz + Math.sin(theta) * Math.cos(phi) * localR
        color = TOPIC_COLORS[primaryTopic] || '#38bdf8'
        clusterKey = primaryTopic
      } else {
        // Outer galactic halo spiral for general CET-4 / derived vocabulary
        const arm = i % 4
        const t = Math.pow(h1, 0.65)
        const r = 18 + t * 92
        const angle = arm * (Math.PI / 2) + r * 0.055 + (h2 - 0.5) * 0.7
        x = Math.cos(angle) * r
        z = Math.sin(angle) * r
        y = (h3 - 0.5) * (24 - t * 10)
        color = w.sources.some((s) => s.source === 'S1')
          ? '#38bdf8'
          : w.sources.some((s) => s.source === 'S3')
            ? '#c084fc'
            : w.sources.some((s) => s.source === 'S4')
              ? '#fb923c'
              : '#94a3b8'
        clusterKey = w.sources[0]?.source || 'halo'
      }

      const rec = recordsMap[id]
      if (rec?.errorCount && rec.errorCount > 0) color = '#f43f5e'
      else if (rec?.level === 'mastered') color = '#4ade80'

      nodes.push({
        id,
        x,
        y,
        z,
        size: Math.min(2.1, 0.55 + Math.log2(deg + 1) * 0.28 + (w.sources.length || 0) * 0.1),
        color,
        clusterKey,
        degree: deg
      })
    })
    return { nodes, sceneEdges }
  }

  if (sceneId === 'synonym_galaxy') {
    // Cluster connected synonym components into glowing green semantic nebulae
    const synEdges = [...index.edgeMap.values()].filter(
      (e) => (e.type === 'synonym' || e.type === 'near_synonym') && idSet.has(e.source) && idSet.has(e.target)
    )
    const synAdj = new Map<string, string[]>()
    for (const e of synEdges) {
      if (!synAdj.has(e.source)) synAdj.set(e.source, [])
      if (!synAdj.has(e.target)) synAdj.set(e.target, [])
      synAdj.get(e.source)!.push(e.target)
      synAdj.get(e.target)!.push(e.source)
    }

    const visited = new Set<string>()
    const components: string[][] = []
    for (const id of synAdj.keys()) {
      if (visited.has(id)) continue
      const comp: string[] = []
      const q = [id]
      visited.add(id)
      while (q.length) {
        const cur = q.shift()!
        comp.push(cur)
        for (const nb of synAdj.get(cur) || []) {
          if (!visited.has(nb)) {
            visited.add(nb)
            q.push(nb)
          }
        }
      }
      components.push(comp)
    }
    components.sort((a, b) => b.length - a.length)

    components.forEach((comp, ci) => {
      const goldenAngle = ci * 2.39996
      const galaxyR = 8 + Math.sqrt(ci + 1) * 6.8
      const cx = Math.cos(goldenAngle) * galaxyR
      const cz = Math.sin(goldenAngle) * galaxyR
      const cy = ((ci % 5) - 2) * 4.5
      comp.forEach((id, mi) => {
        const angle = (mi / Math.max(comp.length, 1)) * Math.PI * 2
        const localR = comp.length === 1 ? 0 : 1.6 + Math.sqrt(mi + 1) * 1.15
        nodes.push({
          id,
          x: cx + Math.cos(angle) * localR,
          y: cy + Math.sin(mi * 1.7) * 1.4,
          z: cz + Math.sin(angle) * localR,
          size: Math.min(2.0, 0.7 + (synAdj.get(id)?.length || 1) * 0.14),
          color: mi === 0 ? '#22c55e' : '#4ade80',
          clusterKey: `syn_${ci}`,
          degree: synAdj.get(id)?.length || 1
        })
      })
    })

    // Include edges for top clusters or focused word to stay silky smooth
    const capEdges = synEdges.slice(0, 1400)
    for (const e of capEdges) {
      sceneEdges.push({ id: e.id, source: e.source, target: e.target, type: e.type, status: e.status })
    }
    return { nodes, sceneEdges }
  }

  if (sceneId === 'antonym_world') {
    // Bipolar twin hemispheres: Left Ice Pole (-X) vs Right Fire Pole (+X) connected by crimson arcs
    const antEdges = [...index.edgeMap.values()].filter(
      (e) => e.type === 'antonym' && idSet.has(e.source) && idSet.has(e.target)
    )
    const poleSide = new Map<string, -1 | 1>()
    for (const e of antEdges) {
      if (!poleSide.has(e.source) && !poleSide.has(e.target)) {
        poleSide.set(e.source, -1)
        poleSide.set(e.target, 1)
      } else if (poleSide.has(e.source) && !poleSide.has(e.target)) {
        poleSide.set(e.target, poleSide.get(e.source) === -1 ? 1 : -1)
      } else if (!poleSide.has(e.source) && poleSide.has(e.target)) {
        poleSide.set(e.source, poleSide.get(e.target) === -1 ? 1 : -1)
      }
    }

    let leftIdx = 0
    let rightIdx = 0
    for (const [id, side] of poleSide.entries()) {
      const idx = side === -1 ? leftIdx++ : rightIdx++
      const golden = idx * 2.39996
      const ringR = 5 + Math.sqrt(idx + 1) * 2.1
      const y = (deterministicHash(id) - 0.5) * 34
      nodes.push({
        id,
        x: side * (26 + Math.cos(golden) * ringR * 0.55),
        y,
        z: Math.sin(golden) * ringR,
        size: 0.9 + Math.min(1.0, getDegree(id) * 0.08),
        color: side === -1 ? '#38bdf8' : '#ef4444',
        clusterKey: side === -1 ? 'pole_alpha' : 'pole_omega',
        degree: getDegree(id)
      })
    }

    for (const e of antEdges.slice(0, 700)) {
      sceneEdges.push({ id: e.id, source: e.source, target: e.target, type: e.type, status: e.status })
    }
    return { nodes, sceneEdges }
  }

  if (sceneId === 'root_forest') {
    // 3D Forest groves: each root family is a tree trunk with member words as glowing canopy fruits
    const families = index.rootFamilies
    const cols = Math.ceil(Math.sqrt(Math.max(families.length, 1)))
    const spacing = 26

    families.forEach((rf, fi) => {
      const row = Math.floor(fi / cols)
      const col = fi % cols
      const tx = (col - (cols - 1) / 2) * spacing
      const tz = (row - (Math.ceil(families.length / cols) - 1) / 2) * spacing
      const members = rf.members.filter((m) => idSet.has(m))
      members.forEach((m, mi) => {
        const angle = (mi / Math.max(members.length, 1)) * Math.PI * 2
        const canopyR = 4.2 + (mi % 2) * 2.8
        const y = 9.5 + Math.sin(mi * 1.4) * 2.4 + (mi % 3) * 1.2
        nodes.push({
          id: m,
          x: tx + Math.cos(angle) * canopyR,
          y,
          z: tz + Math.sin(angle) * canopyR,
          size: 1.15,
          color: '#f97316',
          clusterKey: rf.id,
          degree: getDegree(m)
        })
        if (mi > 0) {
          sceneEdges.push({
            id: `rf_${rf.id}_${mi}`,
            source: members[0],
            target: m,
            type: 'same_root',
            status: rf.status
          })
        }
      })
    })
    return { nodes, sceneEdges }
  }

  if (sceneId === 'affix_factory') {
    // 3D Workshop conveyor lines grouped by prefixes (left), roots (center), suffixes (right)
    const sample = filteredIds.filter((id) => {
      const w = index.wordMap.get(id)
      return w && ((w.prefixes?.length || 0) > 0 || (w.suffixes?.length || 0) > 0 || w.rootFamilies.length > 0)
    }).slice(0, 900)

    sample.forEach((id, i) => {
      const w = index.wordMap.get(id)!
      const hasPre = (w.prefixes?.length || 0) > 0
      const hasSuf = (w.suffixes?.length || 0) > 0
      const lane = hasPre && hasSuf ? 0 : hasPre ? -1 : 1
      const row = Math.floor(i / 24)
      const col = i % 24
      nodes.push({
        id,
        x: lane * 26 + ((col % 8) - 3.5) * 2.4,
        y: (hasPre && hasSuf ? 5 : 2) + (row % 5) * 2.4,
        z: (row - 16) * 2.5,
        size: 0.95,
        color: lane === -1 ? '#38bdf8' : lane === 0 ? '#f97316' : '#06b6d4',
        clusterKey: lane === -1 ? 'prefix' : lane === 0 ? 'compound' : 'suffix',
        degree: getDegree(id)
      })
    })
    return { nodes, sceneEdges }
  }

  if (sceneId === 'etymology_museum') {
    // Gallery corridor of root-family exhibits along a temporal promenade
    const families = index.rootFamilies
    families.forEach((rf, fi) => {
      const side = fi % 2 === 0 ? -1 : 1
      const hallZ = (Math.floor(fi / 2) - families.length / 4) * 18
      const members = rf.members.filter((m) => idSet.has(m))
      members.forEach((m, mi) => {
        nodes.push({
          id: m,
          x: side * (12 + mi * 2.8),
          y: 3.5 + (mi % 3) * 2.2,
          z: hallZ + ((mi % 2) - 0.5) * 3.5,
          size: 1.1,
          color: '#d97706',
          clusterKey: rf.id,
          degree: getDegree(m)
        })
        if (mi > 0) {
          sceneEdges.push({
            id: `ety_${rf.id}_${mi}`,
            source: members[mi - 1],
            target: m,
            type: 'same_etymology',
            status: rf.status
          })
        }
      })
    })
    return { nodes, sceneEdges }
  }

  if (sceneId === 'spelling_maze') {
    // 3D orthogonal neon maze of near-spelling word pairs (spelling_candidate edges)
    const spellEdges = [...index.edgeMap.values()].filter(
      (e) => e.type === 'spelling_similar' && idSet.has(e.source) && idSet.has(e.target)
    )
    const placed = new Set<string>()
    const gridCols = 22
    let cellIdx = 0

    for (const e of spellEdges.slice(0, 650)) {
      if (!placed.has(e.source) && !placed.has(e.target)) {
        const gx = (cellIdx % gridCols - gridCols / 2) * 5.2
        const gz = (Math.floor(cellIdx / gridCols) - 12) * 5.2
        const y = ((cellIdx % 3) - 1) * 2.6
        nodes.push({
          id: e.source,
          x: gx - 1.15,
          y,
          z: gz,
          size: 0.95,
          color: '#a855f7',
          clusterKey: `pair_${cellIdx}`,
          degree: getDegree(e.source)
        })
        nodes.push({
          id: e.target,
          x: gx + 1.15,
          y,
          z: gz + 0.9,
          size: 0.95,
          color: '#d8b4fe',
          clusterKey: `pair_${cellIdx}`,
          degree: getDegree(e.target)
        })
        placed.add(e.source)
        placed.add(e.target)
        cellIdx++
      }
      if (placed.has(e.source) && placed.has(e.target)) {
        sceneEdges.push({ id: e.id, source: e.source, target: e.target, type: e.type, status: e.status })
      }
    }
    return { nodes, sceneEdges }
  }

  if (sceneId === 'sound_lab') {
    // Concentric acoustic wave rings grouping words with matching phonetic keys (auto_candidate)
    const topClusters = index.soundClusters.slice(0, 90)
    topClusters.forEach((cluster, ci) => {
      const validWords = cluster.words.filter((w) => idSet.has(w))
      if (validWords.length < 2) return
      const ring = Math.floor(ci / 12) + 1
      const angleBase = ((ci % 12) / 12) * Math.PI * 2
      const ringR = ring * 11
      const cx = Math.cos(angleBase) * ringR
      const cz = Math.sin(angleBase) * ringR
      validWords.forEach((id, wi) => {
        const subAngle = (wi / validWords.length) * Math.PI * 2
        const amp = 1.6 + Math.sin(ring + wi) * 0.8
        nodes.push({
          id,
          x: cx + Math.cos(subAngle) * amp,
          y: Math.sin(angleBase * 2 + wi) * 4.5,
          z: cz + Math.sin(subAngle) * amp,
          size: 0.95,
          color: wi === 0 ? '#3b82f6' : '#60a5fa',
          clusterKey: cluster.key,
          degree: validWords.length - 1
        })
        if (wi > 0) {
          sceneEdges.push({
            id: `snd_${cluster.key}_${wi}`,
            source: validWords[0],
            target: id,
            type: 'sound_similar',
            status: 'auto_candidate'
          })
        }
      })
    })
    return { nodes, sceneEdges }
  }

  if (sceneId === 'word_evolution') {
    // 3D double-helix of morphological derivation chains (derivation edges)
    const derivEdges = [...index.edgeMap.values()].filter(
      (e) => e.type === 'derivation' && idSet.has(e.source) && idSet.has(e.target)
    )
    const families = new Map<string, Set<string>>()
    for (const e of derivEdges) {
      if (!families.has(e.source)) families.set(e.source, new Set([e.source]))
      families.get(e.source)!.add(e.target)
    }

    const sortedFamilies = [...families.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 260)
    const placed = new Set<string>()
    sortedFamilies.forEach(([_base, membersSet], fi) => {
      const members = [...membersSet].filter((id) => !placed.has(id))
      if (members.length === 0) return
      const t = fi * 0.32
      const helixR = 16 + (fi % 3) * 10
      const baseY = (fi - sortedFamilies.length / 2) * 0.45
      const cx = Math.cos(t) * helixR
      const cz = Math.sin(t) * helixR
      members.forEach((id, mi) => {
        placed.add(id)
        const branchAngle = t + mi * 0.9
        const branchR = mi === 0 ? 0 : 2.2 + mi * 1.15
        nodes.push({
          id,
          x: cx + Math.cos(branchAngle) * branchR,
          y: baseY + mi * 0.7,
          z: cz + Math.sin(branchAngle) * branchR,
          size: mi === 0 ? 1.3 : 0.85,
          color: mi === 0 ? '#06b6d4' : '#67e8f9',
          clusterKey: `evo_${fi}`,
          degree: getDegree(id)
        })
      })
    })

    for (const e of derivEdges) {
      if (placed.has(e.source) && placed.has(e.target)) {
        sceneEdges.push({ id: e.id, source: e.source, target: e.target, type: e.type, status: e.status })
      }
    }
    return { nodes, sceneEdges }
  }

  if (sceneId === 'polysemy_portal') {
    // High-connectivity / multi-source / multi-sense hub words arranged as glowing portals
    const scored = filteredIds
      .map((id) => {
        const w = index.wordMap.get(id)!
        const score = (w.senses.length || 0) * 10 + (w.sources.length || 0) * 4 + getDegree(id) * 2
        return { id, score }
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 140)

    const focusId = selectedWordId && idSet.has(selectedWordId) ? selectedWordId : scored[0]?.id
    if (focusId) {
      nodes.push({
        id: focusId,
        x: 0,
        y: 2,
        z: 0,
        size: 2.0,
        color: '#ec4899',
        clusterKey: 'portal_center',
        degree: getDegree(focusId)
      })
      const neighbors = (index.adjacency.get(focusId) || []).slice(0, 24)
      const placed = new Set<string>([focusId])
      neighbors.forEach((nb, i) => {
        if (placed.has(nb.neighbor) || !idSet.has(nb.neighbor)) return
        placed.add(nb.neighbor)
        const angle = (i / Math.max(neighbors.length, 1)) * Math.PI * 2
        const portalR = 14 + (i % 2) * 5
        nodes.push({
          id: nb.neighbor,
          x: Math.cos(angle) * portalR,
          y: 2 + Math.sin(i * 1.3) * 5,
          z: Math.sin(angle) * portalR,
          size: 1.25,
          color: '#f472b6',
          clusterKey: nb.type,
          degree: getDegree(nb.neighbor)
        })
        sceneEdges.push({
          id: nb.edgeId,
          source: focusId,
          target: nb.neighbor,
          type: nb.type,
          status: nb.status
        })
      })

      // Outer ring of other polysemous hub candidates for quick portal switching
      let ringIdx = 0
      for (const item of scored) {
        if (placed.has(item.id)) continue
        placed.add(item.id)
        const angle = (ringIdx / 120) * Math.PI * 2
        const r = 32 + (ringIdx % 3) * 6
        nodes.push({
          id: item.id,
          x: Math.cos(angle) * r,
          y: ((ringIdx % 5) - 2) * 3.5,
          z: Math.sin(angle) * r,
          size: 0.9,
          color: '#a855f7',
          clusterKey: 'portal_ring',
          degree: getDegree(item.id)
        })
        ringIdx++
      }
    }
    return { nodes, sceneEdges }
  }

  if (sceneId === 'toeic_city') {
    // Place real TOEIC topic words floating around their architectural district buildings
    const districtTopicMap = new Map<string, (typeof TOEIC_CITY_DISTRICTS)[number]>()
    for (const d of TOEIC_CITY_DISTRICTS) {
      for (const t of d.topics) districtTopicMap.set(t, d)
    }

    const perDistrictCount = new Map<string, number>()
    for (const id of filteredIds) {
      const w = index.wordMap.get(id)
      if (!w || w.topics.length === 0) continue
      const district = districtTopicMap.get(w.topics[0])
      if (!district) continue
      const count = perDistrictCount.get(district.id) || 0
      if (count >= 260) continue
      perDistrictCount.set(district.id, count + 1)

      const layer = Math.floor(count / 18)
      const angle = ((count % 18) / 18) * Math.PI * 2 + layer * 0.3
      const radius = Math.max(district.size[0], district.size[2]) * 0.65 + 2.5 + (layer % 3) * 2.2
      nodes.push({
        id,
        x: district.position[0] + Math.cos(angle) * radius,
        y: 2 + layer * 1.85,
        z: district.position[2] + Math.sin(angle) * radius,
        size: 0.78 + (w.sources.length >= 3 ? 0.35 : 0),
        color: district.color,
        clusterKey: district.id,
        degree: getDegree(id)
      })
    }
    return { nodes, sceneEdges }
  }

  // monster_arena — Orbiting arena ring of weak / error / high-priority battle words
  const battleWords = filteredIds
    .map((id) => {
      const rec = recordsMap[id]
      const threat =
        (rec?.errorCount || 0) * 30 +
        (rec?.lapses || 0) * 20 +
        (rec && rec.overallMastery < 60 ? 50 - rec.overallMastery * 0.5 : 0) +
        (index.wordMap.get(id)?.sources.length || 0) * 3
      return { id, threat }
    })
    .sort((a, b) => b.threat - a.threat)
    .slice(0, 60)

  battleWords.forEach((item, i) => {
    const angle = (i / Math.max(battleWords.length, 1)) * Math.PI * 2
    const r = 16 + (i % 2) * 4.5
    const rec = recordsMap[item.id]
    nodes.push({
      id: item.id,
      x: Math.cos(angle) * r,
      y: 2.5 + Math.sin(i * 1.2) * 3,
      z: Math.sin(angle) * r,
      size: rec?.errorCount ? 1.3 : 0.95,
      color: rec?.errorCount ? '#f43f5e' : '#fb923c',
      clusterKey: 'arena_ring',
      degree: getDegree(item.id)
    })
  })

  return { nodes, sceneEdges }
}
