import { describe, expect, it } from 'vitest'
import {
  applyReviewGrade,
  buildDailyStudyPlan,
  createEmptyLearningRecord
} from '@/services/srsEngine'
import { DEFAULT_SRS_CONFIG, MASTERY_DIMENSIONS } from '@/types/learning'
import { computeSpellingDiff, evaluateTranscriptMatch } from '@/utils/linguistics'
import type { VocabEdge, WordNode } from '@/types/vocabulary'

describe('SRS Engine, 7-Dimension Mastery & Linguistics', () => {
  it('progresses through initial intervals [0, 1, 3, 7, 14, 30] and adapts on mistakes', () => {
    const now = 1_700_000_000_000
    let rec = createEmptyLearningRecord('abandon')
    expect(Object.keys(rec.dimensions).sort()).toEqual([...MASTERY_DIMENSIONS].sort())

    // 1st good -> step 1 -> 1 day
    rec = applyReviewGrade(rec, 'abandon', 'meaning', 'good', DEFAULT_SRS_CONFIG, now)
    expect(rec.intervalDays).toBe(1)
    expect(rec.dimensions.meaning).toBeGreaterThan(0)

    // 2nd good -> step 2 -> 3 days
    rec = applyReviewGrade(rec, 'abandon', 'spelling', 'good', DEFAULT_SRS_CONFIG, now)
    expect(rec.intervalDays).toBe(3)
    expect(rec.dimensions.spelling).toBeGreaterThan(0)

    // 3rd good -> step 3 -> 7 days
    rec = applyReviewGrade(rec, 'abandon', 'listening', 'good', DEFAULT_SRS_CONFIG, now)
    expect(rec.intervalDays).toBe(7)

    // Mistake ('again') resets interval to 0 (same day) and records confused partner
    rec = applyReviewGrade(rec, 'abandon', 'spelling', 'again', DEFAULT_SRS_CONFIG, now, 'abundant')
    expect(rec.intervalDays).toBe(0)
    expect(rec.errorCount).toBe(1)
    expect(rec.lapses).toBe(1)
    expect(rec.confusedWith).toContain('abundant')
  })

  it('generates daily plan, weak words list, and confusable pairs automatically', () => {
    const now = 1_700_000_000_000
    const words: WordNode[] = [
      { id: 'adapt', word: 'adapt', sources: [{ source: 'S1', page: 10 }], topics: [], categories: [], rootFamilies: [], senses: [], mnemonics: [], status: 'needs_review' },
      { id: 'adopt', word: 'adopt', sources: [{ source: 'S1', page: 11 }], topics: [], categories: [], rootFamilies: [], senses: [], mnemonics: [], status: 'needs_review' },
      { id: 'abate', word: 'abate', sources: [{ source: 'S2', page: 233 }], topics: [], categories: [], rootFamilies: [], senses: [], mnemonics: [], status: 'needs_review' }
    ]
    const edges: VocabEdge[] = [
      { id: 'sp_1', source: 'adapt', target: 'adopt', type: 'spelling_similar', status: 'needs_meaning_review' }
    ]
    const weakRec = applyReviewGrade(undefined, 'adapt', 'spelling', 'again', DEFAULT_SRS_CONFIG, now - 86_400_000, 'adopt')
    const plan = buildDailyStudyPlan(words, edges, { adapt: weakRec }, DEFAULT_SRS_CONFIG, now)

    expect(plan.dueWordIds).toContain('adapt')
    expect(plan.weakWordIds).toContain('adapt')
    expect(plan.newWordIds).toContain('adopt')
    expect(plan.confusablePairs.some((p) => p.source === 'adapt' && p.target === 'adopt')).toBe(true)
  })

  it('computes accurate character diffs and speech transcript match with explicit disclaimer', () => {
    const diff = computeSpellingDiff('adapt', 'adopt')
    expect(diff.distance).toBe(1)
    expect(diff.sourceTokens.some((t) => t.status === 'changed' && t.char === 'a')).toBe(true)

    const exact = evaluateTranscriptMatch('accomplish', 'accomplish')
    expect(exact.score).toBe(100)
    expect(exact.exactMatch).toBe(true)
    expect(exact.disclaimer).toContain('非专业音素级发音评分')

    const partial = evaluateTranscriptMatch('accommodation', 'accomodation')
    expect(partial.score).toBeGreaterThan(85)
    expect(partial.exactMatch).toBe(false)
  })
})
