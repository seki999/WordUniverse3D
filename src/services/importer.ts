import * as XLSX from 'xlsx'
import type {
  RawVocabularyGraphV1,
  RelationType,
  RootFamily,
  SourceGroup,
  SourceInfo,
  VerificationStatus,
  VocabEdge,
  VocabularyDataset,
  WordNode,
  WordSense,
  WordSourceRef
} from '@/types/vocabulary'
import { mapRawEdgeType } from '@/constants/relations'
import { analyzeAffixes } from '@/utils/linguistics'

export interface ImportMergeReport {
  addedWords: number
  mergedDuplicates: number
  preservedDistinctSenses: number
  addedEdges: number
  skippedDuplicateEdges: number
  duplicateWordIds: string[]
}

export function normalizeWordId(word: string): string {
  return word.trim().toLowerCase().replace(/\s+/g, ' ')
}

function makeEdgeId(source: string, target: string, type: RelationType, pos?: string, senseId?: string): string {
  const pair =
    type === 'derivation' || type === 'hyponym_hypernym' || type === 'degree_scale'
      ? `${source}->${target}`
      : [source, target].sort().join('<->')
  return `${type}:${pair}${pos ? `:${pos}` : ''}${senseId ? `:${senseId}` : ''}`
}

/**
 * Merges two WordSense arrays WITHOUT deleting distinct senses.
 * Senses are considered duplicates only if (pos, meaningZh, meaningEn) all match.
 */
export function mergeSensesPreservingDistinct(existing: WordSense[], incoming: WordSense[]): {
  merged: WordSense[]
  preservedCount: number
} {
  const result: WordSense[] = [...existing]
  const seen = new Set(
    existing.map((s) => `${s.pos.trim().toLowerCase()}|${s.meaningZh.trim()}|${(s.meaningEn || '').trim().toLowerCase()}`)
  )
  let added = 0
  for (const sense of incoming) {
    const key = `${sense.pos.trim().toLowerCase()}|${sense.meaningZh.trim()}|${(sense.meaningEn || '').trim().toLowerCase()}`
    if (!seen.has(key)) {
      seen.add(key)
      result.push({ ...sense, id: sense.id || `sense_${Date.now()}_${result.length}` })
      added++
    }
  }
  return { merged: result, preservedCount: existing.length + added }
}

export function mergeSources(existing: WordSourceRef[], incoming: WordSourceRef[]): WordSourceRef[] {
  const map = new Map<string, WordSourceRef>()
  for (const s of [...existing, ...incoming]) {
    if (!s.source) continue
    const key = `${s.source}:${s.page ?? ''}`
    if (!map.has(key)) map.set(key, { ...s })
  }
  return [...map.values()]
}

/**
 * Converts vocabulary_graph.json v1.0 (or native WordUniverse JSON) into a normalized VocabularyDataset.
 * Strictly preserves all verification statuses, textbook sources & page numbers, root families, and source groups.
 */
export function normalizeVocabularyJson(rawInput: unknown): VocabularyDataset {
  const raw = rawInput as RawVocabularyGraphV1 & Partial<VocabularyDataset>

  // Build sources map
  const sources: Record<string, SourceInfo> = {}
  if (raw.sources) {
    for (const [id, info] of Object.entries(raw.sources)) {
      sources[id] = {
        id,
        file: info.file || id,
        pages: info.pages,
        count: info.count,
        label: (info as SourceInfo).label || id
      }
    }
  }

  // Normalize words & detect duplicates without dropping distinct senses
  const wordMap = new Map<string, WordNode>()
  const rawWords = Array.isArray(raw.words) ? raw.words : []
  for (const w of rawWords) {
    const wordText = (w.word || w.id || '').trim()
    if (!wordText) continue
    const id = normalizeWordId(w.id || wordText)
    const rootFams = (w as WordNode).rootFamilies || (w as { root_families?: string[] }).root_families || []
    const incomingSenses: WordSense[] = Array.isArray(w.senses) ? w.senses : []
    const categories = new Set<RelationType>((w as WordNode).categories || [])
    if (wordText.includes(' ')) {
      categories.add('phrasal_verb')
      categories.add('collocation')
    }
    if (rootFams.length > 0) categories.add('same_root')
    if (w.topics && w.topics.length > 0) categories.add('topic_related')

    const affixes = analyzeAffixes(wordText)
    const existing = wordMap.get(id)
    if (existing) {
      existing.sources = mergeSources(existing.sources, w.sources || [])
      existing.topics = [...new Set([...existing.topics, ...(w.topics || [])])]
      existing.rootFamilies = [...new Set([...existing.rootFamilies, ...rootFams])]
      existing.categories = [...new Set([...existing.categories, ...categories])]
      existing.senses = mergeSensesPreservingDistinct(existing.senses, incomingSenses).merged
      if (!existing.etymology && w.etymology) existing.etymology = w.etymology
      if (w.mnemonics?.length) {
        const mnIds = new Set(existing.mnemonics.map((m) => m.id))
        for (const m of w.mnemonics) {
          if (!mnIds.has(m.id)) existing.mnemonics.push(m)
        }
      }
    } else {
      wordMap.set(id, {
        id,
        word: wordText,
        phoneticUK: (w as WordNode).phoneticUK,
        phoneticUS: (w as WordNode).phoneticUS,
        sources: mergeSources([], w.sources || []),
        topics: [...new Set(w.topics || [])],
        categories: [...categories],
        rootFamilies: [...new Set(rootFams)],
        prefixes: (w as WordNode).prefixes || (affixes.prefix ? [affixes.prefix] : []),
        suffixes: (w as WordNode).suffixes || (affixes.suffix ? [affixes.suffix] : []),
        senses: incomingSenses,
        etymology: w.etymology,
        mnemonics: Array.isArray(w.mnemonics) ? w.mnemonics : [],
        ukUsVariant: (w as WordNode).ukUsVariant,
        status: w.status || (w.sources?.length ? 'needs_review' : 'unverified')
      })
    }
  }

  // Normalize root families
  const rawRoots = (raw.rootFamilies || raw.root_families || []) as Array<{
    id: string
    meaningZh?: string
    meaning_zh?: string
    meaningEn?: string
    meaning_en?: string
    originLanguage?: string
    members: string[]
    status?: VerificationStatus
  }>
  const rootFamilies: RootFamily[] = rawRoots.map((r) => ({
    id: r.id,
    meaningZh: r.meaningZh || r.meaning_zh || '',
    meaningEn: r.meaningEn || r.meaning_en,
    originLanguage: r.originLanguage,
    members: r.members.map(normalizeWordId),
    status: r.status || 'editorial_seed_not_source_verified'
  }))

  // Normalize edges & also synthesize same_root edges from root_families (preserving their exact status!)
  const edgeMap = new Map<string, VocabEdge>()
  const rawEdges = Array.isArray(raw.edges) ? raw.edges : []
  for (const e of rawEdges) {
    const src = normalizeWordId(e.source)
    const tgt = normalizeWordId(e.target)
    if (!src || !tgt || src === tgt) continue
    if (!wordMap.has(src) || !wordMap.has(tgt)) continue
    const relType = mapRawEdgeType(e.type)
    const edgeId = e.id || makeEdgeId(src, tgt, relType, e.pos, e.sourceSenseId)
    if (!edgeMap.has(edgeId)) {
      edgeMap.set(edgeId, {
        id: edgeId,
        source: src,
        target: tgt,
        type: relType,
        rawType: e.type,
        pos: e.pos,
        sourceSenseId: e.sourceSenseId,
        targetSenseId: e.targetSenseId,
        evidence: e.evidence,
        page: e.page,
        note: e.note,
        status: e.status || (relType === 'synonym' || relType === 'antonym' ? 'needs_sense_review' : 'needs_review')
      })
      // Tag node categories
      const srcNode = wordMap.get(src)!
      const tgtNode = wordMap.get(tgt)!
      if (!srcNode.categories.includes(relType)) srcNode.categories.push(relType)
      if (!tgtNode.categories.includes(relType)) tgtNode.categories.push(relType)
    }
  }

  // Generate hub-star edges for root families so Root Forest and Knowledge Graph connect members cleanly
  for (const rf of rootFamilies) {
    const validMembers = rf.members.filter((m) => wordMap.has(m))
    for (const m of validMembers) {
      const node = wordMap.get(m)!
      if (!node.rootFamilies.includes(rf.id)) node.rootFamilies.push(rf.id)
      if (!node.categories.includes('same_root')) node.categories.push('same_root')
    }
    if (validMembers.length >= 2) {
      // Connect members in a lightweight ring + hub pattern to avoid O(n^2) clutter
      const hub = validMembers[0]
      for (let i = 1; i < validMembers.length; i++) {
        const tgt = validMembers[i]
        const edgeId = makeEdgeId(hub, tgt, 'same_root')
        if (!edgeMap.has(edgeId)) {
          edgeMap.set(edgeId, {
            id: edgeId,
            source: hub,
            target: tgt,
            type: 'same_root',
            rawType: `root_family:${rf.id}`,
            note: `词根 ${rf.id} (${rf.meaningZh})`,
            status: rf.status
          })
        }
      }
    }
  }

  // Normalize source groups
  const rawGroups = (raw.sourceGroups || raw.source_groups || []) as Array<{
    id?: string
    source: string
    label: string
    members: string[]
  }>
  const sourceGroups: SourceGroup[] = rawGroups.map((g, idx) => ({
    id: g.id || `${g.source}_${idx + 1}`,
    source: g.source,
    label: g.label,
    members: g.members.map(normalizeWordId).filter((m) => wordMap.has(m))
  }))

  return {
    schemaVersion: raw.schemaVersion || raw.schema_version || '1.0',
    sources,
    words: [...wordMap.values()],
    edges: [...edgeMap.values()],
    rootFamilies,
    sourceGroups
  }
}

/**
 * Merges an incoming VocabularyDataset into an existing dataset.
 * Identifies duplicates automatically while strictly preserving distinct senses!
 */
export function mergeDatasets(
  base: VocabularyDataset,
  incoming: VocabularyDataset
): { dataset: VocabularyDataset; report: ImportMergeReport } {
  const report: ImportMergeReport = {
    addedWords: 0,
    mergedDuplicates: 0,
    preservedDistinctSenses: 0,
    addedEdges: 0,
    skippedDuplicateEdges: 0,
    duplicateWordIds: []
  }

  const wordMap = new Map<string, WordNode>()
  for (const w of base.words) {
    wordMap.set(w.id, {
      ...w,
      sources: [...w.sources],
      topics: [...w.topics],
      categories: [...w.categories],
      rootFamilies: [...w.rootFamilies],
      senses: [...w.senses],
      mnemonics: [...w.mnemonics]
    })
  }

  for (const w of incoming.words) {
    const existing = wordMap.get(w.id)
    if (existing) {
      report.mergedDuplicates++
      report.duplicateWordIds.push(w.id)
      existing.sources = mergeSources(existing.sources, w.sources)
      existing.topics = [...new Set([...existing.topics, ...w.topics])]
      existing.categories = [...new Set([...existing.categories, ...w.categories])]
      existing.rootFamilies = [...new Set([...existing.rootFamilies, ...w.rootFamilies])]
      const senseMerge = mergeSensesPreservingDistinct(existing.senses, w.senses)
      existing.senses = senseMerge.merged
      report.preservedDistinctSenses += senseMerge.preservedCount
      if (!existing.phoneticUK && w.phoneticUK) existing.phoneticUK = w.phoneticUK
      if (!existing.phoneticUS && w.phoneticUS) existing.phoneticUS = w.phoneticUS
      if (!existing.etymology && w.etymology) existing.etymology = w.etymology
      if (w.mnemonics.length) {
        const ids = new Set(existing.mnemonics.map((m) => m.id))
        for (const m of w.mnemonics) {
          if (!ids.has(m.id)) existing.mnemonics.push(m)
        }
      }
      existing.updatedAt = Date.now()
    } else {
      wordMap.set(w.id, { ...w, updatedAt: Date.now() })
      report.addedWords++
      report.preservedDistinctSenses += w.senses.length
    }
  }

  const edgeMap = new Map<string, VocabEdge>()
  for (const e of base.edges) edgeMap.set(e.id, e)
  for (const e of incoming.edges) {
    if (!wordMap.has(e.source) || !wordMap.has(e.target)) continue
    if (edgeMap.has(e.id)) {
      report.skippedDuplicateEdges++
    } else {
      edgeMap.set(e.id, e)
      report.addedEdges++
    }
  }

  const rootMap = new Map<string, RootFamily>()
  for (const r of base.rootFamilies) rootMap.set(r.id, { ...r, members: [...r.members] })
  for (const r of incoming.rootFamilies) {
    const ex = rootMap.get(r.id)
    if (ex) {
      ex.members = [...new Set([...ex.members, ...r.members])]
      if (!ex.meaningZh && r.meaningZh) ex.meaningZh = r.meaningZh
    } else {
      rootMap.set(r.id, r)
    }
  }

  const sources: Record<string, SourceInfo> = { ...base.sources, ...incoming.sources }
  const groupMap = new Map<string, SourceGroup>()
  for (const g of [...base.sourceGroups, ...incoming.sourceGroups]) groupMap.set(g.id, g)

  return {
    dataset: {
      schemaVersion: base.schemaVersion || '1.0',
      sources,
      words: [...wordMap.values()],
      edges: [...edgeMap.values()],
      rootFamilies: [...rootMap.values()],
      sourceGroups: [...groupMap.values()]
    },
    report
  }
}

/**
 * Parses rows from CSV or Excel sheets into a normalized VocabularyDataset.
 * Supported columns: word, pos, meaning_zh, meaning_en, example_en, example_zh,
 * source, page, topics, root_families, relation_type, relation_target, etymology, mnemonic, status
 */
export function parseTabularRowsToDataset(rows: Array<Record<string, unknown>>, sourceFallback = 'CUSTOM'): VocabularyDataset {
  const wordsMap = new Map<string, WordNode>()
  const edges: VocabEdge[] = []
  const sources: Record<string, SourceInfo> = {}

  const getField = (row: Record<string, unknown>, keys: string[]): string => {
    for (const k of keys) {
      for (const rk of Object.keys(row)) {
        if (rk.trim().toLowerCase() === k.toLowerCase()) {
          const val = row[rk]
          if (val !== undefined && val !== null && String(val).trim() !== '') {
            return String(val).trim()
          }
        }
      }
    }
    return ''
  }

  rows.forEach((row, idx) => {
    const wordText = getField(row, ['word', '单词', 'headword', 'term'])
    if (!wordText) return
    const id = normalizeWordId(wordText)
    const sourceCode = getField(row, ['source', '教材', 'book']) || sourceFallback
    const pageRaw = getField(row, ['page', '页码'])
    const pageNum = pageRaw ? Number(pageRaw) : undefined
    const pos = getField(row, ['pos', '词性']) || 'n.'
    const meaningZh = getField(row, ['meaning_zh', 'meaning', '释义', '中文释义'])
    const meaningEn = getField(row, ['meaning_en', '英文释义'])
    const exampleEn = getField(row, ['example_en', '例句', 'example'])
    const exampleZh = getField(row, ['example_zh', '例句翻译'])
    const topicsRaw = getField(row, ['topics', 'topic', '主题'])
    const rootsRaw = getField(row, ['root_families', 'root', '词根'])
    const etyRaw = getField(row, ['etymology', '词源'])
    const mnemonicRaw = getField(row, ['mnemonic', '联想记忆'])
    const statusRaw = (getField(row, ['status', '状态']) || 'unverified') as VerificationStatus

    if (sourceCode && !sources[sourceCode]) {
      sources[sourceCode] = { id: sourceCode, file: `${sourceCode} (Imported)` }
    }

    const topics = topicsRaw ? topicsRaw.split(/[;,|、]/).map((s) => s.trim()).filter(Boolean) : []
    const rootFamilies = rootsRaw ? rootsRaw.split(/[;,|、]/).map((s) => s.trim()).filter(Boolean) : []
    const incomingSenses: WordSense[] = meaningZh || meaningEn
      ? [
          {
            id: `imp_${id}_${idx}`,
            pos,
            meaningZh,
            meaningEn: meaningEn || undefined,
            exampleEn: exampleEn || undefined,
            exampleZh: exampleZh || undefined,
            status: statusRaw
          }
        ]
      : []

    const sourceRefs: WordSourceRef[] = sourceCode
      ? [{ source: sourceCode, page: Number.isFinite(pageNum) ? pageNum : undefined }]
      : []

    const existing = wordsMap.get(id)
    if (existing) {
      existing.sources = mergeSources(existing.sources, sourceRefs)
      existing.topics = [...new Set([...existing.topics, ...topics])]
      existing.rootFamilies = [...new Set([...existing.rootFamilies, ...rootFamilies])]
      existing.senses = mergeSensesPreservingDistinct(existing.senses, incomingSenses).merged
      if (mnemonicRaw) {
        existing.mnemonics.push({
          id: `mn_${idx}`,
          type: 'association',
          content: mnemonicRaw,
          status: 'unverified'
        })
      }
    } else {
      const affixes = analyzeAffixes(wordText)
      wordsMap.set(id, {
        id,
        word: wordText,
        sources: sourceRefs,
        topics,
        categories: topics.length ? ['topic_related'] : [],
        rootFamilies,
        prefixes: affixes.prefix ? [affixes.prefix] : [],
        suffixes: affixes.suffix ? [affixes.suffix] : [],
        senses: incomingSenses,
        etymology: etyRaw ? { summary: etyRaw, status: statusRaw } : undefined,
        mnemonics: mnemonicRaw
          ? [{ id: `mn_${idx}`, type: 'association', content: mnemonicRaw, status: 'unverified' }]
          : [],
        status: statusRaw
      })
    }

    // Optional relation column
    const relTypeRaw = getField(row, ['relation_type', 'relation', '关系'])
    const relTargetRaw = getField(row, ['relation_target', 'target', '关联词'])
    if (relTypeRaw && relTargetRaw) {
      const relType = mapRawEdgeType(relTypeRaw)
      const targets = relTargetRaw.split(/[;,|]/).map((s) => s.trim()).filter(Boolean)
      for (const tgtWord of targets) {
        const tgtId = normalizeWordId(tgtWord)
        if (!wordsMap.has(tgtId)) {
          wordsMap.set(tgtId, {
            id: tgtId,
            word: tgtWord,
            sources: [],
            topics: [],
            categories: [relType],
            rootFamilies: [],
            senses: [],
            mnemonics: [],
            status: 'unverified'
          })
        }
        edges.push({
          id: makeEdgeId(id, tgtId, relType, pos),
          source: id,
          target: tgtId,
          type: relType,
          pos: relType === 'synonym' || relType === 'antonym' ? pos : undefined,
          evidence: sourceCode,
          page: Number.isFinite(pageNum) ? pageNum : undefined,
          status: statusRaw === 'verified' ? 'verified' : 'needs_review'
        })
      }
    }
  })

  return {
    schemaVersion: '1.0',
    sources,
    words: [...wordsMap.values()],
    edges,
    rootFamilies: [],
    sourceGroups: []
  }
}

export function parseCsvString(csvText: string): VocabularyDataset {
  const workbook = XLSX.read(csvText, { type: 'string' })
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' })
  return parseTabularRowsToDataset(rows, 'CSV_IMPORT')
}

export function parseExcelArrayBuffer(buffer: ArrayBuffer): VocabularyDataset {
  const workbook = XLSX.read(buffer, { type: 'array' })
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' })
  return parseTabularRowsToDataset(rows, 'EXCEL_IMPORT')
}

export function exportDatasetToJson(dataset: VocabularyDataset): string {
  return JSON.stringify(dataset, null, 2)
}

export function exportDatasetToTabularRows(dataset: VocabularyDataset): Array<Record<string, string | number>> {
  const rows: Array<Record<string, string | number>> = []
  for (const w of dataset.words) {
    const primarySource = w.sources[0]
    const allSources = w.sources.map((s) => (s.page ? `${s.source}:p${s.page}` : s.source)).join('; ')
    if (w.senses.length === 0) {
      rows.push({
        word: w.word,
        pos: '',
        meaning_zh: '',
        meaning_en: '',
        source: primarySource?.source || '',
        page: primarySource?.page ?? '',
        all_sources: allSources,
        topics: w.topics.join('; '),
        root_families: w.rootFamilies.join('; '),
        etymology: w.etymology?.summary || w.etymology?.protoForm || '',
        mnemonic: w.mnemonics.map((m) => m.content).join(' | '),
        status: w.status
      })
    } else {
      for (const s of w.senses) {
        rows.push({
          word: w.word,
          pos: s.pos,
          meaning_zh: s.meaningZh,
          meaning_en: s.meaningEn || '',
          source: primarySource?.source || '',
          page: primarySource?.page ?? '',
          all_sources: allSources,
          topics: w.topics.join('; '),
          root_families: w.rootFamilies.join('; '),
          etymology: w.etymology?.summary || w.etymology?.protoForm || '',
          mnemonic: w.mnemonics.map((m) => m.content).join(' | '),
          status: s.status || w.status
        })
      }
    }
  }
  return rows
}

export function exportDatasetToCsv(dataset: VocabularyDataset): string {
  const rows = exportDatasetToTabularRows(dataset)
  const sheet = XLSX.utils.json_to_sheet(rows)
  return XLSX.utils.sheet_to_csv(sheet)
}

export function exportDatasetToExcelBlob(dataset: VocabularyDataset): Blob {
  const wb = XLSX.utils.book_new()
  const wordSheet = XLSX.utils.json_to_sheet(exportDatasetToTabularRows(dataset))
  XLSX.utils.book_append_sheet(wb, wordSheet, 'Words')

  const edgeRows = dataset.edges.map((e) => ({
    source: e.source,
    target: e.target,
    type: e.type,
    pos: e.pos || '',
    source_sense_id: e.sourceSenseId || '',
    target_sense_id: e.targetSenseId || '',
    evidence: e.evidence || '',
    page: e.page ?? '',
    note: e.note || '',
    status: e.status
  }))
  const edgeSheet = XLSX.utils.json_to_sheet(edgeRows)
  XLSX.utils.book_append_sheet(wb, edgeSheet, 'Relations')

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  })
}
