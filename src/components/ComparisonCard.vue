<script setup lang="ts">
import { computed } from 'vue'
import { Volume2, Star, Edit3, CheckCircle2, BookOpen } from 'lucide-vue-next'
import type { WordNode } from '@/types/vocabulary'
import type { StudyGroup } from '@/types/studyGroup'
import { useLearningStore } from '@/stores/learningStore'
import { VERIFICATION_META } from '@/constants/relations'
import { analyzeAffixes, computeSpellingDiff } from '@/utils/linguistics'
import { speechService } from '@/services/speechService'
import LearningProgress from './LearningProgress.vue'

const props = defineProps<{
  word: WordNode
  group: StudyGroup
  anchorWordId?: string
  selected: boolean
  speaking: boolean
}>()

const emit = defineEmits<{
  (e: 'select', wordId: string): void
  (e: 'proofread', wordId: string): void
  (e: 'mark-studied', wordId: string): void
}>()

const learningStore = useLearningStore()

const record = computed(() => learningStore.getRecord(props.word.id))
const primarySense = computed(() => props.word.senses[0] || null)
const collocations = computed(() => {
  const list: string[] = []
  for (const s of props.word.senses) {
    if (s.collocations?.length) list.push(...s.collocations)
  }
  return list
})

const spellingDiffTokens = computed(() => {
  if (props.group.category !== 'spelling_confusable') return null
  const partner =
    props.anchorWordId && props.anchorWordId !== props.word.id
      ? props.anchorWordId
      : props.group.wordIds.find((id) => id !== props.word.id)
  if (!partner) return null
  const diff = computeSpellingDiff(partner, props.word.id)
  return { partner, tokens: diff.targetTokens, distance: diff.distance }
})

const affixBreakdown = computed(() => {
  if (props.group.category !== 'root_affix' && props.group.category !== 'derivation') return null
  return analyzeAffixes(props.word.word)
})

const groupDistinctionNote = computed(() => {
  const rel = props.group.relations.find((r) => r.source === props.word.id || r.target === props.word.id)
  if (rel?.note) return rel.note
  if (spellingDiffTokens.value) {
    return `与「${spellingDiffTokens.value.partner}」拼写编辑距离为 ${spellingDiffTokens.value.distance}，注意高亮字母差异`
  }
  if (affixBreakdown.value && (affixBreakdown.value.prefix || affixBreakdown.value.suffix)) {
    const parts = [
      affixBreakdown.value.prefix ? `前缀 ${affixBreakdown.value.prefix}-` : '',
      `词干 ${affixBreakdown.value.stem}`,
      affixBreakdown.value.suffix ? `后缀 -${affixBreakdown.value.suffix}` : ''
    ].filter(Boolean)
    return `构词拆解参考（算法候选，未验证）：${parts.join(' + ')}`
  }
  if (props.word.topics.length) {
    return `所属教材主题：${props.word.topics.join(' / ')}`
  }
  return null
})

function speak(accent: 'en-US' | 'en-GB') {
  speechService.speak(props.word.word, {
    accent,
    rate: learningStore.preferences.speechRate,
    repeatCount: 1
  })
}
</script>

<template>
  <article
    class="comp-card"
    :class="{ selected, speaking }"
    @click="emit('select', word.id)"
  >
    <!-- Header row: Word + Audio + Star -->
    <div class="cc-head">
      <div class="cc-word-block">
        <div class="cc-word-line">
          <h3 v-if="!spellingDiffTokens">{{ word.word }}</h3>
          <h3 v-else class="diff-heading">
            <span
              v-for="(tok, idx) in spellingDiffTokens.tokens"
              :key="idx"
              :class="`wu-sc-${tok.status}`"
            >{{ tok.char }}</span>
          </h3>
          <span class="v-badge" :class="VERIFICATION_META[word.status]?.badgeClass">
            {{ VERIFICATION_META[word.status]?.isVerified ? '已确认' : '待校对' }}
          </span>
        </div>

        <!-- UK & US IPA (Honest missing markers) -->
        <div class="ipa-row">
          <span class="ipa-pill">
            UK: <strong>{{ word.phoneticUK || '待补充' }}</strong>
          </span>
          <span class="ipa-pill">
            US: <strong>{{ word.phoneticUS || '待补充' }}</strong>
          </span>
        </div>
      </div>

      <div class="cc-actions" @click.stop>
        <button class="btn btn-sm" title="美式发音" @click="speak('en-US')">
          <Volume2 :size="12" /> US
        </button>
        <button class="btn btn-sm" title="英式发音" @click="speak('en-GB')">
          <Volume2 :size="12" /> UK
        </button>
        <button
          class="btn btn-sm"
          :class="{ 'star-on': record.starred }"
          title="收藏单词"
          @click="learningStore.toggleStarred(word.id)"
        >
          <Star :size="12" :fill="record.starred ? '#ca8a04' : 'none'" />
        </button>
      </div>
    </div>

    <!-- POS & Chinese Meaning -->
    <div class="cc-body">
      <div class="cc-field">
        <span class="field-lbl">词性与中文释义</span>
        <div v-if="word.senses.length" class="senses-wrap">
          <div v-for="s in word.senses" :key="s.id" class="sense-line">
            <span class="pos-pill">{{ s.pos }}</span>
            <span>{{ s.meaningZh }}</span>
          </div>
        </div>
        <span v-else class="missing-tag">待补充（初始词库未含释义，可点右下角「校对」补充）</span>
      </div>

      <!-- Example Sentence & Chinese Translation -->
      <div class="cc-field">
        <span class="field-lbl">例句与翻译</span>
        <div v-if="primarySense?.exampleEn" class="example-block">
          <div class="ex-en">{{ primarySense.exampleEn }}</div>
          <div class="ex-zh">{{ primarySense.exampleZh || '中文翻译：待补充' }}</div>
        </div>
        <span v-else class="missing-tag">待补充例句</span>
      </div>

      <!-- Collocations -->
      <div class="cc-field">
        <span class="field-lbl">固定搭配</span>
        <div v-if="collocations.length" class="colloc-wrap">
          <span v-for="c in collocations" :key="c" class="colloc-chip">{{ c }}</span>
        </div>
        <span v-else-if="word.word.includes(' ')" class="colloc-chip">{{ word.word }}</span>
        <span v-else class="missing-tag">待补充搭配</span>
      </div>

      <!-- Distinction from Peers -->
      <div class="cc-field">
        <span class="field-lbl">与同组单词的区别 / 归组依据</span>
        <p v-if="groupDistinctionNote" class="distinction-text">{{ groupDistinctionNote }}</p>
        <span v-else class="missing-tag">待补充同组辨析说明</span>
      </div>

      <!-- Textbook Sources -->
      <div v-if="word.sources.length" class="cc-sources">
        <BookOpen :size="11" />
        <span v-for="s in word.sources" :key="`${s.source}_${s.page}`" class="src-tag">
          {{ s.source }}<template v-if="s.page"> P.{{ s.page }}</template>
        </span>
      </div>
    </div>

    <!-- Footer: Mastery & Actions -->
    <div class="cc-foot" @click.stop>
      <div class="mastery-wrap">
        <LearningProgress
          :percent="record.overallMastery"
          label="掌握程度"
          :detail="`${record.overallMastery}% · 错${record.errorCount}次`"
          compact
        />
      </div>
      <div class="foot-btns">
        <button class="btn btn-sm btn-success" @click="emit('mark-studied', word.id)">
          <CheckCircle2 :size="12" /> 已看懂
        </button>
        <button class="btn btn-sm" @click="emit('proofread', word.id)">
          <Edit3 :size="12" /> 校对
        </button>
      </div>
    </div>
  </article>
</template>

<style scoped>
.comp-card {
  background: #ffffff;
  border: 1.5px solid var(--border-subtle);
  border-radius: 14px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  cursor: pointer;
  transition: border-color 0.16s ease, box-shadow 0.16s ease, transform 0.14s ease;
  box-shadow: 0 3px 10px rgba(15, 23, 42, 0.04);
}
.comp-card:hover {
  border-color: rgba(2, 132, 199, 0.45);
}
.comp-card.selected {
  border-color: #0284c7;
  box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.15), 0 8px 20px rgba(2, 132, 199, 0.1);
}
.comp-card.speaking {
  border-color: #16a34a;
  background: #f0fdf4;
  box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.18);
}
.cc-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}
.cc-word-line {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.cc-word-line h3 {
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #0f172a;
}
.diff-heading {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  display: inline-flex;
  gap: 1px;
}
.ipa-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 4px;
}
.ipa-pill {
  font-size: 11px;
  color: var(--text-secondary);
  background: #f8fafc;
  padding: 1px 6px;
  border-radius: 5px;
  border: 1px solid #e2e8f0;
}
.ipa-pill strong {
  font-weight: 600;
  color: #334155;
}
.cc-actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}
.star-on {
  color: #ca8a04;
  background: #fefce8;
  border-color: rgba(202, 138, 4, 0.45);
}
.cc-body {
  display: flex;
  flex-direction: column;
  gap: 7px;
  flex: 1;
}
.cc-field {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.field-lbl {
  font-size: 10px;
  font-weight: 700;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.02em;
}
.senses-wrap {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.sense-line {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 13px;
}
.pos-pill {
  font-size: 11px;
  font-weight: 700;
  color: #0284c7;
  background: #e0f2fe;
  padding: 0 5px;
  border-radius: 4px;
}
.missing-tag {
  font-size: 11px;
  color: #94a3b8;
  font-style: italic;
}
.example-block {
  background: #f8fafc;
  border-radius: 7px;
  padding: 6px 8px;
  font-size: 12px;
}
.ex-zh {
  font-size: 11px;
  color: var(--text-secondary);
  margin-top: 2px;
}
.colloc-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.colloc-chip {
  font-size: 11px;
  background: #ccfbf1;
  color: #0f766e;
  padding: 2px 7px;
  border-radius: 6px;
  font-weight: 600;
  width: fit-content;
}
.distinction-text {
  font-size: 12px;
  color: #334155;
  background: #f8fafc;
  padding: 5px 8px;
  border-radius: 7px;
  border-left: 2.5px solid #0284c7;
}
.cc-sources {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  color: var(--text-muted);
  font-size: 11px;
}
.src-tag {
  background: #f1f5f9;
  color: #475569;
  padding: 1px 6px;
  border-radius: 5px;
}
.cc-foot {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid #f1f5f9;
}
.mastery-wrap {
  flex: 1;
}
.foot-btns {
  display: flex;
  gap: 5px;
}
</style>
