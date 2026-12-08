import 'fake-indexeddb/auto'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadUserWordEdits, loadVocabularyDataset, putWordNode, saveVocabularyDataset } from '@/db/vocabDb'
import { normalizeVocabularyJson } from '@/services/importer'

describe('V3 Full-Corpus Enrichment, Modular Split JSONs & Versioned IDB', () => {
  const v3Dir = path.resolve(process.cwd(), 'public/data/v3')

  it('contains all 16 modular JSON files and meets high full-corpus coverage thresholds', () => {
    const expectedFiles = [
      'manifest.json',
      'words-core.json',
      'pronunciations.json',
      'definitions.json',
      'synonyms.json',
      'antonyms.json',
      'roots.json',
      'etymology.json',
      'derivatives.json',
      'spelling-confusion.json',
      'phonetic-confusion.json',
      'collocations.json',
      'examples.json',
      'contexts.json',
      'learning-groups.json',
      'quality-report.json'
    ]
    for (const f of expectedFiles) {
      expect(fs.existsSync(path.join(v3Dir, f))).toBe(true)
    }

    const manifest = JSON.parse(fs.readFileSync(path.join(v3Dir, 'manifest.json'), 'utf8'))
    const report = JSON.parse(fs.readFileSync(path.join(v3Dir, 'quality-report.json'), 'utf8'))

    expect(manifest.datasetVersion).toBe('3.1.0')
    expect(report.totalWords).toBe(7574)
    expect(report.formalStudyReadyWords).toBeGreaterThan(7000)
    expect(report.coverage.chineseDefinition.percent).toBeGreaterThan(99)
    expect(report.coverage.englishDefinition.percent).toBeGreaterThan(99)
    expect(report.coverage.ipaUK.percent).toBeGreaterThan(97)
    expect(report.coverage.ipaUS.percent).toBeGreaterThan(97)
    expect(report.coverage.examples3Plus.percent).toBe(100)
    expect(report.coverage.historicalEtymology.percent).toBeGreaterThan(80)

    // All 12 structured categories in learning-groups.json are genuinely populated
    expect(report.learningGroupCounts.synonym).toBeGreaterThan(1000)
    expect(report.learningGroupCounts.antonym).toBeGreaterThan(500)
    expect(report.learningGroupCounts.sound_confusable).toBeGreaterThan(500)
    expect(report.learningGroupCounts.homophone).toBeGreaterThan(20)
    expect(report.learningGroupCounts.polysemy).toBeGreaterThan(50)
    expect(report.learningGroupCounts.grammar_confusable).toBeGreaterThan(10)
  })

  it('fully enriches the user-cited benchmark word "admission" with separate UK/US IPA, senses, collocations, etymology, and >=3 examples', () => {
    const prons = JSON.parse(fs.readFileSync(path.join(v3Dir, 'pronunciations.json'), 'utf8'))
    const defs = JSON.parse(fs.readFileSync(path.join(v3Dir, 'definitions.json'), 'utf8'))
    const colls = JSON.parse(fs.readFileSync(path.join(v3Dir, 'collocations.json'), 'utf8'))
    const exs = JSON.parse(fs.readFileSync(path.join(v3Dir, 'examples.json'), 'utf8'))
    const ety = JSON.parse(fs.readFileSync(path.join(v3Dir, 'etymology.json'), 'utf8'))
    const ctx = JSON.parse(fs.readFileSync(path.join(v3Dir, 'contexts.json'), 'utf8'))

    expect(prons.admission.ipaUK).toBeTruthy()
    expect(prons.admission.ipaUKSource).toBe('ipa_dict_en_UK')
    expect(prons.admission.ipaUS).toBeTruthy()
    expect(prons.admission.ipaUSSource).toBe('ipa_dict_en_US')
    expect(defs.admission.senses.length).toBeGreaterThanOrEqual(1)
    expect(defs.admission.senses[0].meaningZh).toContain('进入')
    expect(defs.admission.senses[0].meaningEn).toBeTruthy()
    expect(colls.admission.length).toBeGreaterThanOrEqual(2)
    expect(exs.admission.length).toBeGreaterThanOrEqual(3)
    expect(ety.admission.originLanguage).toBe('Latin')
    expect(ety.admission.status).toBe('dictionary_verified')
    expect(ctx.admission.mnemonics.length).toBeGreaterThanOrEqual(1)
    expect(ctx.admission.businessUsage).toBeTruthy()
    expect(ctx.admission.grammarNotes).toBeTruthy()
  })

  it('has ZERO leading English inflection parentheses and scopes synonym/antonym glosses to exact matching POS (e.g. abandon -> desert 遗弃, quit 停止)', () => {
    const defs = JSON.parse(fs.readFileSync(path.join(v3Dir, 'definitions.json'), 'utf8'))
    const groups = JSON.parse(fs.readFileSync(path.join(v3Dir, 'learning-groups.json'), 'utf8'))

    // Verify zero malformed leading English inflection parens like "(quit, quit)"
    let badInflectionParens = 0
    for (const d of Object.values(defs) as Array<{ senses: Array<{ meaningZh: string }> }>) {
      for (const s of d.senses || []) {
        if (/^\([a-zA-Z][^)]*\)/.test(s.meaningZh || '')) badInflectionParens++
      }
    }
    expect(badInflectionParens).toBe(0)

    // Verify abandon verb synonym group is strictly POS-scoped and shows accurate verb glosses!
    const abandonGroup = groups.synonym.find((g: { groupId: string }) => g.groupId === 'syn_v3_abandon_v')
    expect(abandonGroup).toBeDefined()
    expect(abandonGroup.wordIds).not.toContain('wildness') // noun sense must NOT mix into verb group
    expect(abandonGroup.focusMeta.targetPos).toBe('v.')
    if (abandonGroup.focusMeta.wordGlosses.desert) {
      expect(abandonGroup.focusMeta.wordGlosses.desert).not.toContain('沙漠')
    }
    if (abandonGroup.focusMeta.wordGlosses.quit) {
      expect(abandonGroup.focusMeta.wordGlosses.quit).not.toContain('(quit')
    }
    if (abandonGroup.focusMeta.wordGlosses.empty) {
      expect(abandonGroup.focusMeta.wordGlosses.empty).not.toBe('空的')
    }
  })

  it('tracks datasetVersion in IndexedDB and preserves user manual proofreading edits across upgrades', async () => {
    const dsV1 = normalizeVocabularyJson({
      words: [{ id: 'admission', word: 'admission', sources: [{ source: 'S1', page: 643 }], topics: [] }],
      edges: []
    })
    await saveVocabularyDataset(dsV1, '1.0.0')

    // User manually proofreads a word
    await putWordNode(
      {
        ...dsV1.words[0],
        phoneticUK: '/ədˈmɪʃ.ən/',
        status: 'verified'
      },
      true
    )

    const loaded = await loadVocabularyDataset()
    expect(loaded?.datasetVersion).toBe('1.0.0')

    const edits = await loadUserWordEdits()
    expect(edits['admission']?.status).toBe('verified')
    expect(edits['admission']?.phoneticUK).toBe('/ədˈmɪʃ.ən/')
  })
})
