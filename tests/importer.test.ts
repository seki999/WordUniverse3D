import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  exportDatasetToCsv,
  exportDatasetToExcelBlob,
  mergeDatasets,
  normalizeVocabularyJson,
  parseCsvString,
  parseExcelArrayBuffer
} from '@/services/importer'
import { RELATION_LIST } from '@/constants/relations'

describe('Vocabulary Importer & Real Dataset Integrity', () => {
  it('supports all 20 required vocabulary relation & category types', () => {
    expect(RELATION_LIST.length).toBe(20)
    const types = new Set(RELATION_LIST.map((r) => r.type))
    expect(types.has('synonym')).toBe(true)
    expect(types.has('near_synonym')).toBe(true)
    expect(types.has('antonym')).toBe(true)
    expect(types.has('same_root')).toBe(true)
    expect(types.has('same_prefix')).toBe(true)
    expect(types.has('same_suffix')).toBe(true)
    expect(types.has('same_etymology')).toBe(true)
    expect(types.has('derivation')).toBe(true)
    expect(types.has('spelling_similar')).toBe(true)
    expect(types.has('sound_similar')).toBe(true)
    expect(types.has('homophone')).toBe(true)
    expect(types.has('polysemy')).toBe(true)
    expect(types.has('collocation')).toBe(true)
    expect(types.has('phrasal_verb')).toBe(true)
    expect(types.has('uk_us_variant')).toBe(true)
    expect(types.has('topic_related')).toBe(true)
    expect(types.has('hyponym_hypernym')).toBe(true)
    expect(types.has('degree_scale')).toBe(true)
    expect(types.has('register_pair')).toBe(true)
    expect(types.has('grammar_confusable')).toBe(true)
  })

  it('imports the full bundled vocabulary_graph.json (7,574 words) without dropping sources, pages, or unverified flags', () => {
    const jsonPath = path.resolve(process.cwd(), 'public/data/vocabulary_graph.json')
    const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
    const dataset = normalizeVocabularyJson(raw)

    expect(dataset.words.length).toBe(7574)
    // Symmetric reverse-duplicate edges are deduplicated while adding root-family links
    expect(dataset.edges.length).toBeGreaterThan(6000)
    expect(dataset.rootFamilies.length).toBe(11)
    expect(dataset.sourceGroups.length).toBe(134)

    const abandon = dataset.words.find((w) => w.id === 'abandon')
    expect(abandon).toBeDefined()
    expect(abandon?.sources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: 'S1', page: 695 }),
        expect.objectContaining({ source: 'S2', page: 390 }),
        expect.objectContaining({ source: 'S3', page: 14 }),
        expect.objectContaining({ source: 'S4', page: 14 })
      ])
    )

    // Unverified edges must NEVER be upgraded to 'verified' on import
    const verifiedEdges = dataset.edges.filter((e) => e.status === 'verified')
    expect(verifiedEdges.length).toBe(0)

    // Root families preserve editorial_seed_not_source_verified status
    for (const rf of dataset.rootFamilies) {
      expect(rf.status).toBe('editorial_seed_not_source_verified')
    }
  })

  it('merges duplicate words across imports while preserving ALL distinct senses and textbook pages', () => {
    const base = normalizeVocabularyJson({
      words: [
        {
          id: 'address',
          word: 'address',
          sources: [{ source: 'S1', page: 393 }],
          topics: ['chapter 09 企划'],
          senses: [
            { id: 's1', pos: 'n.', meaningZh: '地址', status: 'verified' }
          ]
        }
      ],
      edges: []
    })

    const incomingCsv = [
      'word,pos,meaning_zh,source,page,topics,etymology,mnemonic,status',
      'address,v.,演讲；处理,S2,321,chapter 01 办公室事务,Old French adresser,向着(ad)目标直说(dress),needs_review',
      'address,n.,地址,S4,23,chapter 09 企划,,,verified'
    ].join('\n')

    const incoming = parseCsvString(incomingCsv)
    const { dataset, report } = mergeDatasets(base, incoming)

    expect(report.mergedDuplicates).toBe(1)
    expect(report.addedWords).toBe(0)
    const mergedWord = dataset.words.find((w) => w.id === 'address')!
    // Distinct senses (n. 地址 and v. 演讲；处理) are BOTH preserved!
    expect(mergedWord.senses.length).toBe(2)
    expect(mergedWord.senses.map((s) => s.pos)).toEqual(expect.arrayContaining(['n.', 'v.']))
    // All 3 textbook source pages preserved
    expect(mergedWord.sources.length).toBe(3)
    // Etymology and mnemonic stored separately
    expect(mergedWord.etymology?.summary).toContain('Old French')
    expect(mergedWord.mnemonics.length).toBe(1)
  })

  it('round-trips CSV and Excel (.xlsx) export and import cleanly', async () => {
    const sample = normalizeVocabularyJson({
      words: [
        {
          id: 'conduct',
          word: 'conduct',
          sources: [{ source: 'S2', page: 44 }],
          topics: ['chapter 01 办公室事务'],
          root_families: ['duct'],
          senses: [
            { id: 'c1', pos: 'v.', meaningZh: '实施；指挥', status: 'verified' },
            { id: 'c2', pos: 'n.', meaningZh: '行为；举止', status: 'verified' }
          ]
        }
      ],
      edges: []
    })

    const csv = exportDatasetToCsv(sample)
    const fromCsv = parseCsvString(csv)
    expect(fromCsv.words.length).toBe(1)
    expect(fromCsv.words[0].senses.length).toBe(2)

    const xlsxBlob = exportDatasetToExcelBlob(sample)
    const buf = await xlsxBlob.arrayBuffer()
    const fromXlsx = parseExcelArrayBuffer(buf)
    expect(fromXlsx.words.length).toBe(1)
    expect(fromXlsx.words[0].senses.length).toBe(2)
  })
})
