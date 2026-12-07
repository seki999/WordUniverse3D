import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizeVocabularyJson } from '@/services/importer'
import { buildDailyStudyPlan } from '@/services/srsEngine'
import { buildStudyGroupIndex, hasSpellingDiscriminationValue } from '@/services/studyGroups'
import { STUDY_CATEGORIES } from '@/constants/categories'

describe('V2 Structured Study Groups — Bounds & Data Honesty', () => {
  const jsonPath = path.resolve(process.cwd(), 'public/data/vocabulary_graph.json')
  const dataset = normalizeVocabularyJson(JSON.parse(fs.readFileSync(jsonPath, 'utf8')))
  const dailyPlan = buildDailyStudyPlan(dataset.words, dataset.edges, {})
  const groups = buildStudyGroupIndex({
    words: dataset.words,
    edges: dataset.edges,
    rootFamilies: dataset.rootFamilies,
    recordsMap: {},
    dailyPlan
  })

  it('defines exactly 15 learning home categories', () => {
    expect(STUDY_CATEGORIES.length).toBe(15)
  })

  it('bounds every 3D study group size cleanly to prevent visual clutter', () => {
    // Synonyms: 3-8 words per group (never giant connected components)
    expect(groups.synonym.length).toBeGreaterThan(50)
    for (const g of groups.synonym) {
      expect(g.wordIds.length).toBeGreaterThanOrEqual(3)
      expect(g.wordIds.length).toBeLessThanOrEqual(8)
    }

    // Antonyms: strictly 2 words per group
    expect(groups.antonym.length).toBeGreaterThan(100)
    for (const g of groups.antonym) {
      expect(g.wordIds.length).toBe(2)
    }

    // Root & Affix / Etymology: <= 12 words per group
    expect(groups.root_affix.length).toBe(11)
    expect(groups.etymology.length).toBe(11)
    for (const g of [...groups.root_affix, ...groups.etymology]) {
      expect(g.wordIds.length).toBeGreaterThanOrEqual(2)
      expect(g.wordIds.length).toBeLessThanOrEqual(12)
      expect(g.verificationStatus).toBe('editorial_seed_not_source_verified')
    }

    // Spelling confusables: 2-4 words per group
    expect(groups.spelling_confusable.length).toBeGreaterThan(100)
    for (const g of groups.spelling_confusable) {
      expect(g.wordIds.length).toBeGreaterThanOrEqual(2)
      expect(g.wordIds.length).toBeLessThanOrEqual(4)
    }

    // Derivations: 3-8 words per group
    expect(groups.derivation.length).toBeGreaterThan(100)
    for (const g of groups.derivation) {
      expect(g.wordIds.length).toBeGreaterThanOrEqual(3)
      expect(g.wordIds.length).toBeLessThanOrEqual(8)
    }

    // TOEIC Business scenes: <= 15 words per group (auto-paginated)
    expect(groups.toeic_business.length).toBeGreaterThan(100)
    for (const g of groups.toeic_business) {
      expect(g.wordIds.length).toBeGreaterThanOrEqual(1)
      expect(g.wordIds.length).toBeLessThanOrEqual(15)
    }

    // Real multi-word collocations & phrases
    expect(groups.collocation_phrase.length).toBeGreaterThan(15)
  })

  it('never fabricates groups for categories lacking reliable source data', () => {
    expect(groups.sound_confusable.length).toBe(0)
    expect(groups.homophone.length).toBe(0)
    expect(groups.polysemy.length).toBe(0)
    expect(groups.grammar_confusable.length).toBe(0)
    expect(groups.mistake_review.length).toBe(0)
  })

  it('filters trivial plural/tense inflections from spelling confusable candidates', () => {
    expect(hasSpellingDiscriminationValue('book', 'books')).toBe(false)
    expect(hasSpellingDiscriminationValue('walk', 'walked')).toBe(false)
    expect(hasSpellingDiscriminationValue('accept', 'except')).toBe(true)
    expect(hasSpellingDiscriminationValue('adapt', 'adopt')).toBe(true)
    expect(hasSpellingDiscriminationValue('tone', 'tonne')).toBe(true)
  })
})
