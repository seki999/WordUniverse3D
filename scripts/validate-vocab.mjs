#!/usr/bin/env node
/**
 * WordUniverse 3D — CLI Vocabulary Dataset Validator & Converter
 * Usage:
 *   node scripts/validate-vocab.mjs public/data/vocabulary_graph.json
 *   node scripts/validate-vocab.mjs input.json --export-csv out.csv
 */
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const inputPath = args[0] || 'public/data/vocabulary_graph.json'

if (!fs.existsSync(inputPath)) {
  console.error(`[ERROR] Input file not found: ${inputPath}`)
  process.exit(1)
}

const raw = JSON.parse(fs.readFileSync(inputPath, 'utf8'))
const words = Array.isArray(raw.words) ? raw.words : []
const edges = Array.isArray(raw.edges) ? raw.edges : []
const rootFamilies = Array.isArray(raw.root_families || raw.rootFamilies)
  ? raw.root_families || raw.rootFamilies
  : []
const sourceGroups = Array.isArray(raw.source_groups || raw.sourceGroups)
  ? raw.source_groups || raw.sourceGroups
  : []

const wordSet = new Set()
let duplicateWordCount = 0
for (const w of words) {
  const id = String(w.id || w.word || '').trim().toLowerCase()
  if (wordSet.has(id)) duplicateWordCount++
  wordSet.add(id)
}

let danglingEdges = 0
const edgeTypeCounts = {}
const edgeStatusCounts = {}
for (const e of edges) {
  const s = String(e.source || '').trim().toLowerCase()
  const t = String(e.target || '').trim().toLowerCase()
  if (!wordSet.has(s) || !wordSet.has(t)) danglingEdges++
  edgeTypeCounts[e.type] = (edgeTypeCounts[e.type] || 0) + 1
  const st = e.status || 'unverified'
  edgeStatusCounts[st] = (edgeStatusCounts[st] || 0) + 1
}

console.log('=== WordUniverse 3D Vocabulary Validation Report ===')
console.log('File:', path.resolve(inputPath))
console.log('Schema Version:', raw.schema_version || raw.schemaVersion || 'unknown')
console.log('Total Words:', words.length, '| Unique IDs:', wordSet.size, '| Duplicate IDs:', duplicateWordCount)
console.log('Total Edges:', edges.length, '| Dangling Edges:', danglingEdges)
console.log('Root Families:', rootFamilies.length, '| Source Groups:', sourceGroups.length)
console.log('Edge Types:', edgeTypeCounts)
console.log('Edge Verification Statuses:', edgeStatusCounts)

if (words.length === 0) {
  console.error('[FAIL] Dataset contains 0 words.')
  process.exit(1)
}
if (danglingEdges > 0) {
  console.warn(`[WARN] Found ${danglingEdges} edges referencing missing word IDs.`)
}

const exportIdx = args.indexOf('--export-csv')
if (exportIdx >= 0 && args[exportIdx + 1]) {
  const outPath = args[exportIdx + 1]
  const header = 'word,source,page,topics,root_families,status'
  const lines = words.map((w) => {
    const src = w.sources?.[0]?.source || ''
    const page = w.sources?.[0]?.page ?? ''
    const topics = (w.topics || []).join('; ')
    const roots = (w.root_families || w.rootFamilies || []).join('; ')
    const status = w.status || 'needs_review'
    return [w.word, src, page, topics, roots, status]
      .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
      .join(',')
  })
  fs.writeFileSync(outPath, [header, ...lines].join('\n'), 'utf8')
  console.log(`Exported CSV to: ${path.resolve(outPath)}`)
}
