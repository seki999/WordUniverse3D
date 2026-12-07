import type { RelationType, VerificationStatus } from './vocabulary'
import type { MasteryLevel } from './learning'

export type SceneId =
  | 'word_universe'
  | 'synonym_galaxy'
  | 'antonym_world'
  | 'root_forest'
  | 'affix_factory'
  | 'etymology_museum'
  | 'spelling_maze'
  | 'sound_lab'
  | 'word_evolution'
  | 'polysemy_portal'
  | 'toeic_city'
  | 'monster_arena'

export interface SceneMeta {
  id: SceneId
  nameZh: string
  nameEn: string
  shortDesc: string
  accentColor: string
  primaryRelations: RelationType[]
}

export interface GraphFilterState {
  searchQuery: string
  sources: string[]
  topics: string[]
  posList: string[]
  masteryLevels: MasteryLevel[]
  minErrorCount: number
  verificationFilter: 'all' | 'verified_only' | 'unverified_only'
  visibleRelations: Record<RelationType, boolean>
  expandDepth: 1 | 2 | 3
  weakOnly: boolean
}

export interface NodePosition3D {
  id: string
  x: number
  y: number
  z: number
  size: number
  color: string
  clusterKey: string
  degree: number
}

export interface ExpandedSubgraph {
  centerId: string
  depth: 1 | 2 | 3
  nodeIds: string[]
  nodeDepths: Record<string, number>
  edges: Array<{
    id: string
    source: string
    target: string
    type: RelationType
    status: VerificationStatus
  }>
}
