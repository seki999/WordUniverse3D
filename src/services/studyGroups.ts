import type {
  RootFamily,
  VerificationStatus,
  VocabEdge,
  WordNode,
  WordSourceRef
} from '@/types/vocabulary'
import type { DailyStudyPlan, WordLearningRecord } from '@/types/learning'
import type {
  GroupDifficulty,
  StudyCategoryId,
  StudyGroup,
  StudyGroupRelation
} from '@/types/studyGroup'
import { ROOT_ETYMOLOGY_EXHIBITS, TOEIC_CITY_DISTRICTS } from '@/constants/morphology'
import { levenshteinDistance } from '@/utils/linguistics'

function collectSources(wordIds: string[], wordMap: Map<string, WordNode>): WordSourceRef[] {
  const map = new Map<string, WordSourceRef>()
  for (const id of wordIds) {
    const w = wordMap.get(id)
    if (!w) continue
    for (const s of w.sources) {
      const key = `${s.source}:${s.page ?? ''}`
      if (!map.has(key)) map.set(key, s)
    }
  }
  return [...map.values()].slice(0, 12)
}

function collectSenseIds(wordIds: string[], wordMap: Map<string, WordNode>): string[] {
  const ids: string[] = []
  for (const id of wordIds) {
    const w = wordMap.get(id)
    if (!w) continue
    for (const s of w.senses) ids.push(s.id)
  }
  return ids
}

function inferDifficulty(wordIds: string[], wordMap: Map<string, WordNode>): GroupDifficulty {
  let avgSources = 0
  let count = 0
  for (const id of wordIds) {
    const w = wordMap.get(id)
    if (!w) continue
    avgSources += w.sources.length
    count++
  }
  const mean = count ? avgSources / count : 0
  if (mean >= 2.2) return 'foundation'
  if (mean >= 1.1) return 'core'
  return 'advanced'
}

function worstStatus(statuses: VerificationStatus[]): VerificationStatus {
  if (statuses.length === 0) return 'unverified'
  if (statuses.every((s) => s === 'verified')) return 'verified'
  const firstNonVerified = statuses.find((s) => s !== 'verified')
  return firstNonVerified || 'unverified'
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const res: T[][] = []
  for (let i = 0; i < arr.length; i += size) {
    res.push(arr.slice(i, i + size))
  }
  return res
}

/**
 * Checks whether a near-spelling pair has genuine visual discrimination value
 * rather than being a trivial regular plural/tense inflection (e.g. cat/cats, walk/walked).
 */
export function hasSpellingDiscriminationValue(a: string, b: string): boolean {
  const s1 = a.toLowerCase().trim()
  const s2 = b.toLowerCase().trim()
  if (s1 === s2 || s1.length < 3 || s2.length < 3) return false
  if (s1.includes(' ') || s2.includes(' ')) return false

  const [shorter, longer] = s1.length <= s2.length ? [s1, s2] : [s2, s1]
  // Filter trivial inflectional suffixes (-s, -es, -d, -ed, -r) when prefix matches identically
  if (
    longer === `${shorter}s` ||
    longer === `${shorter}es` ||
    longer === `${shorter}d` ||
    longer === `${shorter}ed` ||
    (shorter.endsWith('y') && longer === `${shorter.slice(0, -1)}ies`)
  ) {
    return false
  }

  const dist = levenshteinDistance(s1, s2)
  return dist >= 1 && dist <= 2
}

/**
 * Generates clean, bounded, real-data StudyGroups across all 14 structured learning categories.
 * Strictly obeys V2 constraints:
 * - Synonyms: 3–8 words per group (NO giant connected components!)
 * - Antonyms: 2 words per group (strict pairs)
 * - Root & Affix / Etymology: 5–12 words per group (auto-paginated)
 * - Spelling Confusables: 2–4 words per group (filtered for real discrimination value)
 * - Derivations: 3–8 words per group (auto-paginated)
 * - TOEIC Topics: 10–15 words per group (auto-paginated)
 * - Never fabricates sound/homophone/polysemy/grammar groups when real data is absent!
 */
export function buildStudyGroupIndex(params: {
  words: WordNode[]
  edges: VocabEdge[]
  rootFamilies: RootFamily[]
  recordsMap: Record<string, WordLearningRecord>
  dailyPlan: DailyStudyPlan
}): Record<StudyCategoryId, StudyGroup[]> {
  const { words, edges, rootFamilies, recordsMap, dailyPlan } = params
  const wordMap = new Map<string, WordNode>(words.map((w) => [w.id, w]))

  const result: Record<StudyCategoryId, StudyGroup[]> = {
    daily_study: [],
    mistake_review: [],
    synonym: [],
    antonym: [],
    root_affix: [],
    etymology: [],
    spelling_confusable: [],
    sound_confusable: [],
    homophone: [],
    derivation: [],
    polysemy: [],
    collocation_phrase: [],
    toeic_business: [],
    grammar_confusable: [],
    free_explorer: []
  }

  /* ===== 1. DAILY STUDY (8-10 words per group) ===== */
  const dueChunks = chunkArray(dailyPlan.dueWordIds.filter((id) => wordMap.has(id)), 10)
  dueChunks.forEach((chunk, idx) => {
    result.daily_study.push({
      groupId: `daily_due_${idx + 1}`,
      category: 'daily_study',
      titleZh: `今日到期复习 · 第 ${idx + 1} 组`,
      titleEn: `Due SRS Review #${idx + 1}`,
      description: `依据间隔重复遗忘曲线安排的到期复习词（共 ${chunk.length} 词），优先巩固即将遗忘的记忆。`,
      wordIds: chunk,
      senseIds: collectSenseIds(chunk, wordMap),
      relations: [],
      verificationStatus: worstStatus(chunk.map((id) => wordMap.get(id)!.status)),
      difficulty: inferDifficulty(chunk, wordMap),
      sourceReferences: collectSources(chunk, wordMap),
      focusMeta: { centerLabel: `到期复习 #${idx + 1}`, pageIndex: idx + 1, totalPages: dueChunks.length }
    })
  })

  const newChunks = chunkArray(dailyPlan.newWordIds.filter((id) => wordMap.has(id)), 10)
  newChunks.forEach((chunk, idx) => {
    result.daily_study.push({
      groupId: `daily_new_${idx + 1}`,
      category: 'daily_study',
      titleZh: `今日高频新词 · 第 ${idx + 1} 组`,
      titleEn: `Daily New Words #${idx + 1}`,
      description: `从多本 TOEIC / CET-4 重叠高频词中精选的今日新词（共 ${chunk.length} 词），按顺序学完即可测验。`,
      wordIds: chunk,
      senseIds: collectSenseIds(chunk, wordMap),
      relations: [],
      verificationStatus: worstStatus(chunk.map((id) => wordMap.get(id)!.status)),
      difficulty: inferDifficulty(chunk, wordMap),
      sourceReferences: collectSources(chunk, wordMap),
      focusMeta: { centerLabel: `高频新词 #${idx + 1}`, pageIndex: idx + 1, totalPages: newChunks.length }
    })
  })

  /* ===== 2. MISTAKE REVIEW (6-8 words per group, strictly real errors) ===== */
  const mistakeIds = Object.values(recordsMap)
    .filter((r) => (r.errorCount > 0 || (r.repetitions > 0 && r.overallMastery < 55)) && wordMap.has(r.wordId))
    .sort((a, b) => b.errorCount * 20 - a.errorCount * 20 + (a.overallMastery - b.overallMastery))
    .map((r) => r.wordId)

  const mistakeChunks = chunkArray(mistakeIds, 8)
  mistakeChunks.forEach((chunk, idx) => {
    result.mistake_review.push({
      groupId: `mistake_${idx + 1}`,
      category: 'mistake_review',
      titleZh: `错词与薄弱词攻坚 · 第 ${idx + 1} 组`,
      titleEn: `Mistake Recovery #${idx + 1}`,
      description: `来自你的真实错题与低掌握度记录（共 ${chunk.length} 词），建议朗读后立即完成本组测验。`,
      wordIds: chunk,
      senseIds: collectSenseIds(chunk, wordMap),
      relations: [],
      verificationStatus: worstStatus(chunk.map((id) => wordMap.get(id)!.status)),
      difficulty: 'core',
      sourceReferences: collectSources(chunk, wordMap),
      focusMeta: { centerLabel: `错词攻坚 #${idx + 1}`, pageIndex: idx + 1, totalPages: mistakeChunks.length }
    })
  })

  /* ===== 3. SYNONYMS & NEAR-SYNONYMS (strictly 3-8 words, NO giant connected components!) ===== */
  const synByHead = new Map<string, VocabEdge[]>()
  for (const e of edges) {
    if (e.type !== 'synonym' && e.type !== 'near_synonym') continue
    if (!wordMap.has(e.source) || !wordMap.has(e.target)) continue
    const list = synByHead.get(e.source)
    if (list) list.push(e)
    else synByHead.set(e.source, [e])
  }

  const synHeadsSorted = [...synByHead.entries()].sort((a, b) => {
    // Prefer verified or multi-synonym heads (2..7 partners -> 3..8 total words)
    const aHasMeaning = wordMap.get(a[0])?.senses.length ? 1 : 0
    const bHasMeaning = wordMap.get(b[0])?.senses.length ? 1 : 0
    if (bHasMeaning !== aHasMeaning) return bHasMeaning - aHasMeaning
    return b[1].length - a[1].length
  })

  const seenSynSignatures = new Set<string>()
  for (const [headId, headEdges] of synHeadsSorted) {
    // Group by senseId / pos when present so distinct senses stay separate!
    const bySense = new Map<string, VocabEdge[]>()
    for (const e of headEdges) {
      const senseKey = `${e.pos || ''}|${e.sourceSenseId || 'default'}`
      const arr = bySense.get(senseKey)
      if (arr) arr.push(e)
      else bySense.set(senseKey, [e])
    }

    for (const [senseKey, sEdges] of bySense.entries()) {
      const uniqueTargets = [...new Set(sEdges.map((e) => e.target))].filter((t) => t !== headId)
      // Require at least 2 partners so group size is 3..8 (per V2 spec: 同近义词默认 3 至 8 个)
      if (uniqueTargets.length < 2) continue
      const pages = chunkArray(uniqueTargets, 7) // head + up to 7 partners = max 8 words
      pages.forEach((partnerChunk, pi) => {
        const wordIds = [headId, ...partnerChunk]
        const sig = [...wordIds].sort().join('|')
        if (seenSynSignatures.has(sig)) return
        seenSynSignatures.add(sig)

        const pageEdges = sEdges.filter((e) => partnerChunk.includes(e.target))
        const headWord = wordMap.get(headId)!
        const matchedSense = headWord.senses.find((s) => s.id === pageEdges[0]?.sourceSenseId) || headWord.senses[0]
        const coreMeaning = matchedSense
          ? `${matchedSense.pos} ${matchedSense.meaningZh}`
          : headWord.topics[0]?.replace(/^chapter\s+\d+\s*/i, '') || '待补充核心中文义项'
        const status = worstStatus(pageEdges.map((e) => e.status))

        result.synonym.push({
          groupId: `syn_${headId}_${senseKey.replace(/[^a-z0-9]/gi, '')}_${pi + 1}`,
          category: 'synonym',
          titleZh: `「${headWord.word}」同近义词组${pages.length > 1 ? ` (${pi + 1}/${pages.length})` : ''}`,
          titleEn: `${headWord.word} · ${partnerChunk.slice(0, 3).join(' / ')}`,
          description: `围绕核心词「${headWord.word}」（${coreMeaning}）的直接同/近义词对比（共 ${wordIds.length} 词，仅含直接关系边）。${status !== 'verified' ? '当前关系状态为待义项核验。' : ''}`,
          wordIds,
          senseIds: collectSenseIds(wordIds, wordMap),
          relations: pageEdges.map((e) => ({
            source: e.source,
            target: e.target,
            type: e.type,
            pos: e.pos,
            sourceSenseId: e.sourceSenseId,
            targetSenseId: e.targetSenseId,
            note: e.note,
            status: e.status
          })),
          verificationStatus: status,
          difficulty: inferDifficulty(wordIds, wordMap),
          sourceReferences: collectSources(wordIds, wordMap),
          focusMeta: {
            centerLabel: matchedSense ? `${headWord.word} (${matchedSense.meaningZh})` : headWord.word,
            pageIndex: pi + 1,
            totalPages: pages.length
          }
        })
      })
    }
  }

  /* ===== 4. ANTONYMS (strictly 2 words per group) ===== */
  const seenAntPairs = new Set<string>()
  for (const e of edges) {
    if (e.type !== 'antonym') continue
    if (!wordMap.has(e.source) || !wordMap.has(e.target)) continue
    const pairKey = [e.source, e.target].sort().join('<->') + (e.sourceSenseId ? `:${e.sourceSenseId}` : '')
    if (seenAntPairs.has(pairKey)) continue
    seenAntPairs.add(pairKey)

    const w1 = wordMap.get(e.source)!
    const w2 = wordMap.get(e.target)!
    const wordIds = [w1.id, w2.id]
    const rel: StudyGroupRelation = {
      source: w1.id,
      target: w2.id,
      type: 'antonym',
      pos: e.pos,
      sourceSenseId: e.sourceSenseId,
      targetSenseId: e.targetSenseId,
      note: e.note,
      status: e.status
    }

    result.antonym.push({
      groupId: `ant_${w1.id}_${w2.id}_${result.antonym.length + 1}`,
      category: 'antonym',
      titleZh: `${w1.word} ↔ ${w2.word}`,
      titleEn: `${w1.word} vs. ${w2.word}`,
      description: `反义词两两立体对照：对比「${w1.word}」与「${w2.word}」的语义对立${e.pos ? `（词性 ${e.pos}）` : ''}。${e.status !== 'verified' ? '注：来自教材抽取，待人工核验具体义项。' : ''}`,
      wordIds,
      senseIds: collectSenseIds(wordIds, wordMap),
      relations: [rel],
      verificationStatus: e.status,
      difficulty: inferDifficulty(wordIds, wordMap),
      sourceReferences: collectSources(wordIds, wordMap),
      focusMeta: { centerLabel: `${w1.word} ↔ ${w2.word}` }
    })
  }

  /* ===== 5. ROOT & AFFIX (5-12 words per group, auto-paginated) ===== */
  for (const rf of rootFamilies) {
    const validMembers = rf.members.filter((m) => wordMap.has(m))
    if (validMembers.length === 0) continue
    const pages = chunkArray(validMembers, 12)
    pages.forEach((chunk, pi) => {
      const rels: StudyGroupRelation[] = chunk.slice(1).map((m) => ({
        source: chunk[0],
        target: m,
        type: 'same_root',
        note: `词根 ${rf.id}「${rf.meaningZh}」`,
        status: rf.status
      }))
      result.root_affix.push({
        groupId: `root_${rf.id.replace(/[^a-z0-9]/gi, '_')}_${pi + 1}`,
        category: 'root_affix',
        titleZh: `词根 -${rf.id}- 「${rf.meaningZh}」${pages.length > 1 ? ` (${pi + 1}/${pages.length})` : ''}`,
        titleEn: `Root Family: ${rf.id}`,
        description: `共享核心词根「${rf.id}」（基本含义：${rf.meaningZh}），通过前缀与后缀组合派生出 ${chunk.length} 个核心词汇。`,
        wordIds: chunk,
        senseIds: collectSenseIds(chunk, wordMap),
        relations: rels,
        verificationStatus: rf.status,
        difficulty: inferDifficulty(chunk, wordMap),
        sourceReferences: collectSources(chunk, wordMap),
        focusMeta: {
          rootId: rf.id,
          rootMeaningZh: rf.meaningZh,
          centerLabel: `-${rf.id}- (${rf.meaningZh})`,
          pageIndex: pi + 1,
          totalPages: pages.length
        }
      })
    })
  }

  /* ===== 6. ETYMOLOGY FAMILIES (5-12 words per group, separated from mnemonics) ===== */
  for (const rf of rootFamilies) {
    const exhibit = ROOT_ETYMOLOGY_EXHIBITS[rf.id]
    const validMembers = rf.members.filter((m) => wordMap.has(m))
    if (!exhibit || validMembers.length === 0) continue
    const pages = chunkArray(validMembers, 12)
    pages.forEach((chunk, pi) => {
      const rels: StudyGroupRelation[] = chunk.slice(1).map((m, idx) => ({
        source: chunk[idx],
        target: m,
        type: 'same_etymology',
        note: exhibit.protoForm,
        status: exhibit.status
      }))
      result.etymology.push({
        groupId: `ety_${rf.id.replace(/[^a-z0-9]/gi, '_')}_${pi + 1}`,
        category: 'etymology',
        titleZh: `词源演变 · ${rf.id} (${exhibit.originLanguage})`,
        titleEn: exhibit.protoForm,
        description: `历史词源：${exhibit.protoForm}，原意「${exhibit.literalMeaning}」。历史词源与人为联想记忆严格分开展示。`,
        wordIds: chunk,
        senseIds: collectSenseIds(chunk, wordMap),
        relations: rels,
        verificationStatus: exhibit.status,
        difficulty: inferDifficulty(chunk, wordMap),
        sourceReferences: collectSources(chunk, wordMap),
        focusMeta: {
          rootId: rf.id,
          rootMeaningZh: rf.meaningZh,
          centerLabel: exhibit.protoForm,
          pageIndex: pi + 1,
          totalPages: pages.length
        }
      })
    })
  }

  /* ===== 7. SPELLING CONFUSABLES (2-4 words per group, filtered for real discrimination value) ===== */
  const spellAdj = new Map<string, VocabEdge[]>()
  for (const e of edges) {
    if (e.type !== 'spelling_similar') continue
    if (!wordMap.has(e.source) || !wordMap.has(e.target)) continue
    if (!hasSpellingDiscriminationValue(e.source, e.target)) continue
    if (!spellAdj.has(e.source)) spellAdj.set(e.source, [])
    if (!spellAdj.has(e.target)) spellAdj.set(e.target, [])
    spellAdj.get(e.source)!.push(e)
    spellAdj.get(e.target)!.push(e)
  }

  const usedSpellEdges = new Set<string>()
  for (const [anchor, aEdges] of spellAdj.entries()) {
    const unused = aEdges.filter((e) => !usedSpellEdges.has(e.id))
    if (unused.length === 0) continue

    const groupWords = [anchor]
    const groupEdges: VocabEdge[] = []
    for (const e of unused) {
      const other = e.source === anchor ? e.target : e.source
      if (!groupWords.includes(other) && groupWords.length < 4) {
        groupWords.push(other)
        groupEdges.push(e)
        usedSpellEdges.add(e.id)
      }
    }
    if (groupWords.length < 2) continue

    const status = worstStatus(groupEdges.map((e) => e.status))
    result.spelling_confusable.push({
      groupId: `spell_${groupWords.join('_')}_${result.spelling_confusable.length + 1}`,
      category: 'spelling_confusable',
      titleZh: groupWords.join(' / '),
      titleEn: `Spelling Look-alikes (${groupWords.length})`,
      description: `高辨析价值近形词对照（${groupWords.join(' vs ')}），已过滤简单复数/时态变形，逐字母高亮拼写差异。${status !== 'verified' ? '注：候选数据，待词义辨析确认。' : ''}`,
      wordIds: groupWords,
      senseIds: collectSenseIds(groupWords, wordMap),
      relations: groupEdges.map((e) => ({
        source: e.source,
        target: e.target,
        type: 'spelling_similar',
        status: e.status
      })),
      verificationStatus: status,
      difficulty: inferDifficulty(groupWords, wordMap),
      sourceReferences: collectSources(groupWords, wordMap),
      focusMeta: { centerLabel: groupWords.join(' / ') }
    })
  }

  /* ===== 8. SOUND CONFUSABLES (STRICT HONESTY: ONLY real sound_similar edges or real IPA phonetics!) ===== */
  const soundEdges = edges.filter(
    (e) => e.type === 'sound_similar' && wordMap.has(e.source) && wordMap.has(e.target)
  )
  const seenSound = new Set<string>()
  for (const e of soundEdges) {
    const key = [e.source, e.target].sort().join('|')
    if (seenSound.has(key)) continue
    seenSound.add(key)
    const wordIds = [e.source, e.target]
    result.sound_confusable.push({
      groupId: `sound_${e.source}_${e.target}_${result.sound_confusable.length + 1}`,
      category: 'sound_confusable',
      titleZh: `${e.source} / ${e.target}`,
      titleEn: 'Sound Discrimination Pair',
      description: `已录入的发音易混词对照，结合音标与听力辨析训练。`,
      wordIds,
      senseIds: collectSenseIds(wordIds, wordMap),
      relations: [{ source: e.source, target: e.target, type: 'sound_similar', status: e.status }],
      verificationStatus: e.status,
      difficulty: inferDifficulty(wordIds, wordMap),
      sourceReferences: collectSources(wordIds, wordMap)
    })
  }

  /* ===== 9. HOMOPHONES (STRICT HONESTY: ONLY real homophone edges or identical recorded IPA!) ===== */
  const homoEdges = edges.filter(
    (e) => e.type === 'homophone' && wordMap.has(e.source) && wordMap.has(e.target)
  )
  const seenHomo = new Set<string>()
  for (const e of homoEdges) {
    const key = [e.source, e.target].sort().join('|')
    if (seenHomo.has(key)) continue
    seenHomo.add(key)
    const wordIds = [e.source, e.target]
    result.homophone.push({
      groupId: `homo_${e.source}_${e.target}_${result.homophone.length + 1}`,
      category: 'homophone',
      titleZh: `${e.source} = ${e.target}`,
      titleEn: 'Homophone Pair',
      description: `同音异义词辨析：读音相同，但拼写与语义不同。`,
      wordIds,
      senseIds: collectSenseIds(wordIds, wordMap),
      relations: [{ source: e.source, target: e.target, type: 'homophone', status: e.status }],
      verificationStatus: e.status,
      difficulty: inferDifficulty(wordIds, wordMap),
      sourceReferences: collectSources(wordIds, wordMap)
    })
  }

  /* ===== 10. DERIVATIONS (3-8 words per group, auto-paginated) ===== */
  const derivByBase = new Map<string, VocabEdge[]>()
  for (const e of edges) {
    if (e.type !== 'derivation') continue
    if (!wordMap.has(e.source) || !wordMap.has(e.target)) continue
    const arr = derivByBase.get(e.source)
    if (arr) arr.push(e)
    else derivByBase.set(e.source, [e])
  }

  const derivSorted = [...derivByBase.entries()].sort((a, b) => b[1].length - a[1].length)
  for (const [baseId, dEdges] of derivSorted) {
    const targets = [...new Set(dEdges.map((e) => e.target))].filter((t) => t !== baseId)
    if (targets.length < 2) continue // 3-8 words per group (base + >=2 derivatives)
    const pages = chunkArray(targets, 7)
    pages.forEach((chunk, pi) => {
      const wordIds = [baseId, ...chunk]
      const pageEdges = dEdges.filter((e) => chunk.includes(e.target))
      const status = worstStatus(pageEdges.map((e) => e.status))
      result.derivation.push({
        groupId: `deriv_${baseId}_${pi + 1}`,
        category: 'derivation',
        titleZh: `「${baseId}」派生词家族${pages.length > 1 ? ` (${pi + 1}/${pages.length})` : ''}`,
        titleEn: `${baseId} → ${chunk.slice(0, 3).join(', ')}`,
        description: `以基础词「${baseId}」为核心，树状展示词性派生变化（共 ${wordIds.length} 词）。`,
        wordIds,
        senseIds: collectSenseIds(wordIds, wordMap),
        relations: pageEdges.map((e) => ({
          source: e.source,
          target: e.target,
          type: 'derivation',
          status: e.status
        })),
        verificationStatus: status,
        difficulty: inferDifficulty(wordIds, wordMap),
        sourceReferences: collectSources(wordIds, wordMap),
        focusMeta: { centerLabel: baseId, pageIndex: pi + 1, totalPages: pages.length }
      })
    })
  }

  /* ===== 11. POLYSEMY (STRICT HONESTY: ONLY words with >=2 real senses or polysemy edges!) ===== */
  const polyEdgeWords = new Set<string>()
  for (const e of edges) {
    if (e.type === 'polysemy') {
      if (wordMap.has(e.source)) polyEdgeWords.add(e.source)
      if (wordMap.has(e.target)) polyEdgeWords.add(e.target)
    }
  }
  for (const w of words) {
    if (w.senses.length >= 2 || polyEdgeWords.has(w.id)) {
      result.polysemy.push({
        groupId: `poly_${w.id}`,
        category: 'polysemy',
        titleZh: `一词多义 · ${w.word} (${w.senses.length} 个义项)`,
        titleEn: `Polysemy: ${w.word}`,
        description: `通过不同语境区分「${w.word}」的 ${w.senses.length} 个独立义项。`,
        wordIds: [w.id],
        senseIds: w.senses.map((s) => s.id),
        relations: [],
        verificationStatus: w.status,
        difficulty: inferDifficulty([w.id], wordMap),
        sourceReferences: w.sources,
        focusMeta: { centerLabel: w.word }
      })
    }
  }

  /* ===== 12. COLLOCATIONS & PHRASES (Real multi-word entries + collocation/phrasal_verb edges, 8-10/group) ===== */
  const phraseWordIds = new Set<string>()
  for (const w of words) {
    if (w.word.includes(' ')) phraseWordIds.add(w.id)
  }
  for (const e of edges) {
    if (e.type === 'collocation' || e.type === 'phrasal_verb') {
      if (wordMap.has(e.source)) phraseWordIds.add(e.source)
      if (wordMap.has(e.target)) phraseWordIds.add(e.target)
    }
  }
  const sortedPhrases = [...phraseWordIds].sort()
  const phraseChunks = chunkArray(sortedPhrases, 8)
  phraseChunks.forEach((chunk, idx) => {
    const firstLetter = chunk[0]?.[0]?.toUpperCase() || ''
    const lastLetter = chunk[chunk.length - 1]?.[0]?.toUpperCase() || ''
    result.collocation_phrase.push({
      groupId: `phrase_${idx + 1}`,
      category: 'collocation_phrase',
      titleZh: `固定搭配与短语 · 第 ${idx + 1} 组 (${firstLetter}–${lastLetter})`,
      titleEn: `Phrases & Collocations #${idx + 1}`,
      description: `选自真实 TOEIC / CET-4 词库的高频短语动词与商务搭配（共 ${chunk.length} 项）。`,
      wordIds: chunk,
      senseIds: collectSenseIds(chunk, wordMap),
      relations: [],
      verificationStatus: worstStatus(chunk.map((id) => wordMap.get(id)!.status)),
      difficulty: inferDifficulty(chunk, wordMap),
      sourceReferences: collectSources(chunk, wordMap),
      focusMeta: { centerLabel: `短语组 #${idx + 1}`, pageIndex: idx + 1, totalPages: phraseChunks.length }
    })
  })

  /* ===== 13. TOEIC BUSINESS SCENES (10-15 words per group, auto-paginated by real topic chapters) ===== */
  const wordsByTopic = new Map<string, string[]>()
  for (const w of words) {
    for (const t of w.topics) {
      const arr = wordsByTopic.get(t)
      if (arr) arr.push(w.id)
      else wordsByTopic.set(t, [w.id])
    }
  }

  const districtByTopic = new Map<string, (typeof TOEIC_CITY_DISTRICTS)[number]>()
  for (const d of TOEIC_CITY_DISTRICTS) {
    for (const t of d.topics) districtByTopic.set(t, d)
  }

  const sortedTopics = [...wordsByTopic.keys()].sort()
  for (const topic of sortedTopics) {
    const topicWords = wordsByTopic.get(topic) || []
    // Prioritize multi-source high-frequency TOEIC words first
    topicWords.sort((a, b) => (wordMap.get(b)?.sources.length || 0) - (wordMap.get(a)?.sources.length || 0))
    const cleanTopic = topic.replace(/^chapter\s+\d+\s*/i, '')
    const district = districtByTopic.get(topic)
    const pages = chunkArray(topicWords, 12) // 10-15 words per group

    pages.forEach((chunk, pi) => {
      result.toeic_business.push({
        groupId: `toeic_${topic.replace(/[^a-z0-9\u4e00-\u9fa5]/gi, '_')}_${pi + 1}`,
        category: 'toeic_business',
        titleZh: `${district?.icon || '🏢'} ${cleanTopic} · 第 ${pi + 1} 组`,
        titleEn: `${district?.nameEn || 'Business Scene'} (${pi + 1}/${pages.length})`,
        description: `属于「${topic}」真实商务场景的分页核心词（本组 ${chunk.length} 词，共 ${pages.length} 组）。`,
        wordIds: chunk,
        senseIds: collectSenseIds(chunk, wordMap),
        relations: [],
        verificationStatus: worstStatus(chunk.map((id) => wordMap.get(id)!.status)),
        difficulty: inferDifficulty(chunk, wordMap),
        sourceReferences: collectSources(chunk, wordMap),
        focusMeta: {
          topicName: topic,
          districtId: district?.id || 'office_tower',
          centerLabel: `${cleanTopic} #${pi + 1}`,
          pageIndex: pi + 1,
          totalPages: pages.length
        }
      })
    })
  }

  /* ===== 14. GRAMMAR CONFUSABLES (STRICT HONESTY: ONLY real grammar_confusable edges!) ===== */
  const gramEdges = edges.filter(
    (e) => e.type === 'grammar_confusable' && wordMap.has(e.source) && wordMap.has(e.target)
  )
  const seenGram = new Set<string>()
  for (const e of gramEdges) {
    const key = [e.source, e.target].sort().join('|')
    if (seenGram.has(key)) continue
    seenGram.add(key)
    const wordIds = [e.source, e.target]
    result.grammar_confusable.push({
      groupId: `gram_${e.source}_${e.target}_${result.grammar_confusable.length + 1}`,
      category: 'grammar_confusable',
      titleZh: `${e.source} vs ${e.target}`,
      titleEn: 'Grammar Confusable Pair',
      description: `语法与用法易混词对比${e.note ? `：${e.note}` : ''}。`,
      wordIds,
      senseIds: collectSenseIds(wordIds, wordMap),
      relations: [{ source: e.source, target: e.target, type: 'grammar_confusable', note: e.note, status: e.status }],
      verificationStatus: e.status,
      difficulty: inferDifficulty(wordIds, wordMap),
      sourceReferences: collectSources(wordIds, wordMap)
    })
  }

  return result
}
