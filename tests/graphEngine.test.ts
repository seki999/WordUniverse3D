import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizeVocabularyJson } from '@/services/importer'
import { buildGraphIndex, computeSceneLayout, expandLocalGraph, filterWordIds } from '@/workers/graphLogic'
import { createDefaultVisibleRelations } from '@/constants/relations'
import { SCENE_LIST } from '@/constants/scenes'
import type { GraphFilterState } from '@/types/scene'

describe('Graph Worker Engine — 1-3 Hop Expansion & All 12 3D Scenes', () => {
  const jsonPath = path.resolve(process.cwd(), 'public/data/vocabulary_graph.json')
  const dataset = normalizeVocabularyJson(JSON.parse(fs.readFileSync(jsonPath, 'utf8')))
  const index = buildGraphIndex(dataset.words, dataset.edges, dataset.rootFamilies)

  it('expands 1 to 3 hops around a clicked word and respects relation visibility toggles', () => {
    const allVis = createDefaultVisibleRelations()
    const hop1 = expandLocalGraph(index, 'abandon', 1, allVis)
    const hop2 = expandLocalGraph(index, 'abandon', 2, allVis)
    const hop3 = expandLocalGraph(index, 'abandon', 3, allVis)

    expect(hop1.nodeIds).toContain('abandon')
    expect(hop1.nodeIds.length).toBeGreaterThan(1)
    expect(hop2.nodeIds.length).toBeGreaterThanOrEqual(hop1.nodeIds.length)
    expect(hop3.nodeIds.length).toBeGreaterThanOrEqual(hop2.nodeIds.length)

    // Hide all relations -> only center node remains
    const noneVis = createDefaultVisibleRelations()
    for (const k of Object.keys(noneVis) as Array<keyof typeof noneVis>) noneVis[k] = false
    const emptyExpand = expandLocalGraph(index, 'abandon', 2, noneVis)
    expect(emptyExpand.nodeIds).toEqual(['abandon'])
    expect(emptyExpand.edges.length).toBe(0)
  })

  it('generates valid 3D layouts for all 12 independent scenes without NaN coordinates', () => {
    expect(SCENE_LIST.length).toBe(12)
    const defaultFilter: GraphFilterState = {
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
    }
    const allIds = filterWordIds(dataset.words, {}, defaultFilter)
    expect(allIds.length).toBe(7574)

    for (const sc of SCENE_LIST) {
      const layout = computeSceneLayout(index, sc.id, allIds, {}, 'abandon')
      expect(layout.nodes.length).toBeGreaterThan(0)
      for (const n of layout.nodes.slice(0, 100)) {
        expect(Number.isFinite(n.x)).toBe(true)
        expect(Number.isFinite(n.y)).toBe(true)
        expect(Number.isFinite(n.z)).toBe(true)
      }
    }
  })

  it('filters by textbook source and topic accurately', () => {
    const filter: GraphFilterState = {
      searchQuery: '',
      sources: ['S2'],
      topics: ['chapter 06 财务'],
      posList: [],
      masteryLevels: [],
      minErrorCount: 0,
      verificationFilter: 'all',
      visibleRelations: createDefaultVisibleRelations(),
      expandDepth: 2,
      weakOnly: false
    }
    const ids = filterWordIds(dataset.words, {}, filter)
    expect(ids.length).toBeGreaterThan(50)
    expect(ids).toContain('account')
  })
})
