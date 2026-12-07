import { PREFIX_BLUEPRINTS, SUFFIX_BLUEPRINTS } from '@/constants/morphology'

export interface CharDiffToken {
  char: string
  status: 'same' | 'changed' | 'added' | 'removed'
}

/**
 * Computes Levenshtein edit distance between two lowercase strings.
 */
export function levenshteinDistance(a: string, b: string): number {
  const s1 = a.toLowerCase().trim()
  const s2 = b.toLowerCase().trim()
  if (s1 === s2) return 0
  if (!s1.length) return s2.length
  if (!s2.length) return s1.length

  const prev = new Array<number>(s2.length + 1)
  const curr = new Array<number>(s2.length + 1)
  for (let j = 0; j <= s2.length; j++) prev[j] = j

  for (let i = 1; i <= s1.length; i++) {
    curr[0] = i
    for (let j = 1; j <= s2.length; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= s2.length; j++) prev[j] = curr[j]
  }
  return prev[s2.length]
}

/**
 * Character-level visual alignment diff for Spelling Maze.
 */
export function computeSpellingDiff(source: string, target: string): {
  sourceTokens: CharDiffToken[]
  targetTokens: CharDiffToken[]
  distance: number
} {
  const a = source.toLowerCase()
  const b = target.toLowerCase()
  const m = a.length
  const n = b.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))

  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
    }
  }

  const sourceTokens: CharDiffToken[] = []
  const targetTokens: CharDiffToken[] = []
  let i = m
  let j = n
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
      sourceTokens.unshift({ char: a[i - 1], status: 'same' })
      targetTokens.unshift({ char: b[j - 1], status: 'same' })
      i--
      j--
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      sourceTokens.unshift({ char: a[i - 1], status: 'changed' })
      targetTokens.unshift({ char: b[j - 1], status: 'changed' })
      i--
      j--
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      sourceTokens.unshift({ char: a[i - 1], status: 'removed' })
      i--
    } else {
      targetTokens.unshift({ char: b[j - 1], status: 'added' })
      j--
    }
  }

  return { sourceTokens, targetTokens, distance: dp[m][n] }
}

/**
 * Lightweight English phonetic key (Metaphone-style approximation) for local sound-similarity candidate discovery.
 * NOTE: Results are strictly labeled 'auto_candidate' (unverified), never authoritative IPA.
 */
export function computePhoneticKey(word: string): string {
  let w = word.toLowerCase().replace(/[^a-z]/g, '')
  if (!w) return ''

  // Common silent prefixes / digraph normalization
  w = w
    .replace(/^(kn|gn|pn|ae|wr)/, (m) => m.slice(1))
    .replace(/^wh/, 'w')
    .replace(/^x/, 's')
    .replace(/mb$/, 'm')
    .replace(/ph/g, 'f')
    .replace(/ght/g, 't')
    .replace(/gh/g, '')
    .replace(/tion/g, 'xn')
    .replace(/sion/g, 'xn')
    .replace(/sh/g, 'x')
    .replace(/ch/g, 'x')
    .replace(/th/g, '0')
    .replace(/ck/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/q/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'f')
    .replace(/d(?=[gei])/g, 'j')
    .replace(/g(?=[eiy])/g, 'j')
    .replace(/y(?=[aeiou])/g, 'y')
    .replace(/([a-z])\1+/g, '$1')

  // Retain initial vowel if present, strip internal vowels
  const first = w[0]
  const rest = w.slice(1).replace(/[aeiouy]/g, '')
  return (first + rest).slice(0, 6)
}

/**
 * Evaluates spoken transcript match against target word/phrase using normalized string & Levenshtein similarity.
 * Explicitly returns transcript match percentage — NOT phoneme-level pronunciation assessment.
 */
export function evaluateTranscriptMatch(
  target: string,
  transcript: string
): {
  score: number
  exactMatch: boolean
  matchedToken: string
  disclaimer: string
} {
  const cleanTarget = target.toLowerCase().replace(/[^a-z0-9\s'-]/g, '').trim()
  const cleanTranscript = transcript.toLowerCase().replace(/[^a-z0-9\s'-]/g, '').trim()
  const disclaimer = '基于浏览器语音识别转写文本的单词匹配度，非专业音素级发音评分'

  if (!cleanTarget || !cleanTranscript) {
    return { score: 0, exactMatch: false, matchedToken: '', disclaimer }
  }

  if (cleanTranscript === cleanTarget) {
    return { score: 100, exactMatch: true, matchedToken: cleanTranscript, disclaimer }
  }

  const words = cleanTranscript.split(/\s+/).filter(Boolean)
  if (words.includes(cleanTarget)) {
    return { score: 100, exactMatch: true, matchedToken: cleanTarget, disclaimer }
  }

  // Evaluate best token or full phrase distance
  let bestScore = 0
  let bestToken = cleanTranscript
  const candidates = [cleanTranscript, ...words]
  for (const cand of candidates) {
    const dist = levenshteinDistance(cleanTarget, cand)
    const maxLen = Math.max(cleanTarget.length, cand.length, 1)
    const sim = Math.max(0, Math.round((1 - dist / maxLen) * 100))
    if (sim > bestScore) {
      bestScore = sim
      bestToken = cand
    }
  }

  return {
    score: bestScore,
    exactMatch: bestScore === 100,
    matchedToken: bestToken,
    disclaimer
  }
}

/**
 * Heuristic affix analyzer for Affix Factory preview (results are auto_candidate).
 */
export function analyzeAffixes(word: string): {
  prefix: string | null
  stem: string
  suffix: string | null
} {
  const lower = word.toLowerCase().trim()
  if (lower.includes(' ') || lower.length < 4) {
    return { prefix: null, stem: lower, suffix: null }
  }

  let matchedPrefix: string | null = null
  const sortedPrefixes = [...PREFIX_BLUEPRINTS].sort((a, b) => b.affix.length - a.affix.length)
  for (const p of sortedPrefixes) {
    if (lower.startsWith(p.affix) && lower.length - p.affix.length >= 3) {
      matchedPrefix = p.affix
      break
    }
  }

  const afterPrefix = matchedPrefix ? lower.slice(matchedPrefix.length) : lower
  let matchedSuffix: string | null = null
  const sortedSuffixes = [...SUFFIX_BLUEPRINTS].sort((a, b) => b.affix.length - a.affix.length)
  for (const s of sortedSuffixes) {
    if (afterPrefix.endsWith(s.affix) && afterPrefix.length - s.affix.length >= 2) {
      matchedSuffix = s.affix
      break
    }
  }

  const stem = matchedSuffix ? afterPrefix.slice(0, -matchedSuffix.length) : afterPrefix
  return { prefix: matchedPrefix, stem: stem || lower, suffix: matchedSuffix }
}
