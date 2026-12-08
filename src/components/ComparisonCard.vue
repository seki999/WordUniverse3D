<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Volume2,
  Star,
  Edit3,
  CheckCircle2,
  BookOpen,
  History,
  Lightbulb,
  ChevronDown,
  ChevronUp,
  Briefcase
} from 'lucide-vue-next'
import type { WordNode } from '@/types/vocabulary'
import type { StudyGroup } from '@/types/studyGroup'
import { useVocabStore } from '@/stores/vocabStore'
import { useLearningStore } from '@/stores/learningStore'
import { VERIFICATION_META } from '@/constants/relations'
import { computeSpellingDiff } from '@/utils/linguistics'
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

const vocabStore = useVocabStore()
const learningStore = useLearningStore()
const expandedExtra = ref(false)

const record = computed(() => learningStore.getRecord(props.word.id))
const detail = computed(() => vocabStore.getWordDetail(props.word.id))

const ipaUK = computed(() => props.word.phoneticUK || detail.value?.pronunciation.ipaUK || '')
const ipaUS = computed(() => props.word.phoneticUS || detail.value?.pronunciation.ipaUS || '')

function normalizePosGroup(pos?: string): string {
  const s = (pos || '').trim().toLowerCase()
  if (s === 'vt.' || s === 'vi.' || s === 'v.') return 'v.'
  if (s === 'a.' || s === 'adj.') return 'adj.'
  return s
}

const targetPos = computed(() => normalizePosGroup(props.group.focusMeta?.targetPos))

const orderedSenses = computed(() => {
  const list = props.word.senses || []
  if (!targetPos.value) return list
  const matching = list.filter((s) => normalizePosGroup(s.pos) === targetPos.value)
  const others = list.filter((s) => normalizePosGroup(s.pos) !== targetPos.value)
  return [...matching, ...others]
})

function isMatchingGroupPos(pos: string): boolean {
  return Boolean(targetPos.value) && normalizePosGroup(pos) === targetPos.value
}

const collocations = computed(() => detail.value?.collocations || [])
const examples = computed(() => detail.value?.examples || [])
const synonyms = computed(() => detail.value?.synonyms || [])
const nearSynonyms = computed(() => detail.value?.nearSynonyms || [])
const antonyms = computed(() => detail.value?.antonyms || [])
const derivatives = computed(() => detail.value?.derivatives || [])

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

function speak(text: string, accent: 'en-US' | 'en-GB' = 'en-US') {
  speechService.speak(text, {
    accent,
    rate: learningStore.preferences.speechRate,
    repeatCount: 1
  })
}
</script>

<template>
  <article
    :data-word-card="word.id"
    class="comp-card"
    :class="{ selected, speaking }"
    @click="emit('select', word.id)"
  >
    <!-- Header row: Word + UK/US IPA + Audio + Star -->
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
            {{ VERIFICATION_META[word.status]?.labelZh || word.status }}
          </span>
        </div>

        <div class="ipa-row">
          <span class="ipa-pill" :title="detail?.pronunciation.ipaUKSource || 'UK IPA'">
            英 UK <strong>{{ ipaUK || '待补充' }}</strong>
          </span>
          <span class="ipa-pill" :title="detail?.pronunciation.ipaUSSource || 'US IPA'">
            美 US <strong>{{ ipaUS || '待补充' }}</strong>
          </span>
        </div>
      </div>

      <div class="cc-actions" @click.stop>
        <button class="btn btn-sm" title="美式发音" @click="speak(word.word, 'en-US')">
          <Volume2 :size="12" /> 美
        </button>
        <button class="btn btn-sm" title="英式发音" @click="speak(word.word, 'en-GB')">
          <Volume2 :size="12" /> 英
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

    <!-- 1. POS + Chinese & English Definitions -->
    <div class="cc-body">
      <div class="cc-field">
        <span class="field-lbl">词性与中英释义</span>
        <div v-if="orderedSenses.length" class="senses-wrap">
          <div
            v-for="(s, idx) in orderedSenses.slice(0, 5)"
            :key="s.id"
            class="sense-line"
            :class="{ 'sense-matched': idx === 0 && isMatchingGroupPos(s.pos) }"
          >
            <div class="sense-zh-row">
              <span class="pos-pill">{{ s.pos }}</span>
              <span class="zh-def">{{ s.meaningZh }}</span>
              <span v-if="idx === 0 && isMatchingGroupPos(s.pos)" class="match-pos-tag">本组对应义项</span>
            </div>
            <div v-if="s.meaningEn" class="en-def">{{ s.meaningEn }}</div>
          </div>
        </div>
        <span v-else class="missing-tag">待补充词性释义</span>
      </div>

      <!-- 2. Collocations & Common Phrases -->
      <div class="cc-field">
        <span class="field-lbl">固定搭配与常用短语</span>
        <div v-if="collocations.length" class="colloc-list" @click.stop>
          <button
            v-for="c in collocations.slice(0, 4)"
            :key="c.en"
            class="colloc-chip"
            :title="`来源: ${c.source} (${c.status}) — 点击朗读搭配`"
            @click="speak(c.en, 'en-US')"
          >
            <Volume2 :size="11" />
            <strong>{{ c.en }}</strong>
            <span class="col-zh">{{ c.zh }}</span>
          </button>
        </div>
        <span v-else class="missing-tag">待补充固定搭配</span>
      </div>

      <!-- 3. >=3 Original Bilingual Example Sentences -->
      <div class="cc-field">
        <span class="field-lbl">多场景例句与翻译 ({{ examples.length }} 句 · 含待人工复核标记)</span>
        <div v-if="examples.length" class="examples-list" @click.stop>
          <div v-for="(ex, i) in examples.slice(0, 3)" :key="i" class="example-block">
            <div class="ex-top">
              <span class="ex-scene">{{ ex.scenario }}</span>
              <button class="mini-speak" title="朗读例句" @click="speak(ex.en, 'en-US')">
                <Volume2 :size="12" /> 朗读
              </button>
            </div>
            <div class="ex-en">{{ ex.en }}</div>
            <div class="ex-zh">{{ ex.zh }}</div>
          </div>
        </div>
        <span v-else-if="vocabStore.v3DetailsLoading" class="missing-tag">正在按需加载例句模块...</span>
        <span v-else class="missing-tag">待补充例句</span>
      </div>

      <!-- 4. Relations Strip: Synonyms, Near-Synonyms, Antonyms, Roots, Sound/Spelling Confusables -->
      <div v-if="detail" class="rel-summary-box">
        <div v-if="synonyms.length || nearSynonyms.length" class="rel-row">
          <span class="rel-k syn">同/近义词</span>
          <span class="rel-v">
            {{ [...synonyms, ...nearSynonyms].slice(0, 5).map((x) => x.word).join(' · ') }}
          </span>
        </div>
        <div class="rel-row">
          <span class="rel-k ant">反义词</span>
          <span v-if="antonyms.length" class="rel-v">
            {{ antonyms.slice(0, 4).map((x) => x.word).join(' · ') }}
          </span>
          <span v-else-if="detail.antonymStatus === 'not_applicable'" class="rel-na">不适用 (无典型反义词)</span>
          <span v-else class="rel-na">待补充</span>
        </div>
        <div v-if="detail.roots.roots.length || detail.roots.prefixes.length || detail.roots.suffixes.length" class="rel-row">
          <span class="rel-k root">词根词缀</span>
          <span class="rel-v">
            <template v-if="detail.roots.prefixes.length">前缀 {{ detail.roots.prefixes.map((p) => p + '-').join(', ') }} ｜ </template>
            <template v-if="detail.roots.roots.length">词根 {{ detail.roots.roots.join(', ') }} ｜ </template>
            <template v-if="detail.roots.suffixes.length">后缀 {{ detail.roots.suffixes.map((s) => '-' + s).join(', ') }}</template>
          </span>
        </div>
        <div v-if="derivatives.length" class="rel-row">
          <span class="rel-k drv">派生词</span>
          <span class="rel-v">
            {{ derivatives.slice(0, 5).map((d) => d.toPos ? `${d.word}(${d.toPos})` : d.word).join(' · ') }}
          </span>
        </div>
        <div v-if="detail.homophones.length || detail.soundConfusables.length || detail.spellingConfusables.length" class="rel-row">
          <span class="rel-k conf">易混词</span>
          <span class="rel-v">
            <template v-if="detail.homophones.length">同音: {{ detail.homophones.map((h) => h.word).join(', ') }} ｜ </template>
            <template v-if="detail.soundConfusables.length">近音: {{ detail.soundConfusables.slice(0, 3).map((s) => s.word).join(', ') }} ｜ </template>
            <template v-if="detail.spellingConfusables.length">近形: {{ detail.spellingConfusables.slice(0, 3).map((s) => s.word).join(', ') }}</template>
          </span>
        </div>
      </div>

      <!-- 5. Expandable Deep Learning Details (Historical Etymology vs Mnemonic, Business Usage, Grammar, Discrimination) -->
      <div v-if="detail" class="deep-toggle-wrap" @click.stop>
        <button class="deep-toggle-btn" @click="expandedExtra = !expandedExtra">
          <span>{{ expandedExtra ? '收起词源、语法与辨析详情' : '展开真实历史词源 · 商务用法 · 语法 · 记忆法 · 辨析' }}</span>
          <ChevronUp v-if="expandedExtra" :size="13" />
          <ChevronDown v-else :size="13" />
        </button>

        <div v-if="expandedExtra" class="deep-drawer">
          <!-- Historical Etymology (strictly separate from mnemonics) -->
          <div class="deep-item">
            <div class="deep-title">
              <History :size="12" /> 真实历史词源（与人为联想严格分离）
              <span class="v-badge" :class="VERIFICATION_META[detail.etymology.status]?.badgeClass">
                {{ VERIFICATION_META[detail.etymology.status]?.labelZh }}
              </span>
            </div>
            <p v-if="detail.etymology.evolutionZh">{{ detail.etymology.evolutionZh }}</p>
            <p v-else-if="detail.etymology.status === 'not_applicable'" class="missing-tag">固定多词短语，不适用单词词源链。</p>
            <p v-else class="missing-tag">Wiktionary 词源库未收录该词演变路径（待补充）。</p>
          </div>

          <!-- Human Memory Method / Mnemonic -->
          <div class="deep-item mnem">
            <div class="deep-title"><Lightbulb :size="12" /> 单词记忆方法（人为联想 / 教材速记，非词源）</div>
            <p v-for="m in detail.contexts.mnemonics.slice(0, 2)" :key="m.id">{{ m.content }}</p>
          </div>

          <!-- Business English & Multi-Scenario -->
          <div class="deep-item">
            <div class="deep-title"><Briefcase :size="12" /> 商务英语与多场景用法</div>
            <p>{{ detail.contexts.businessUsage }}</p>
            <p class="sub-line"><strong>语法说明：</strong>{{ detail.contexts.grammarNotes }}</p>
          </div>

          <!-- Discrimination & Near-Synonym Distinctions -->
          <div v-if="detail.contexts.discrimination.length || nearSynonyms.length" class="deep-item">
            <div class="deep-title">相关词汇与近义词使用区别</div>
            <ul class="disc-list">
              <li v-for="(d, i) in detail.contexts.discrimination" :key="i">{{ d }}</li>
              <li v-for="ns in nearSynonyms.slice(0, 2)" :key="ns.word">
                <strong>{{ ns.word }}</strong>：{{ ns.distinction }}
              </li>
            </ul>
          </div>
        </div>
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
          <CheckCircle2 :size="12" /> 已掌握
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
  padding: 15px;
  display: flex;
  flex-direction: column;
  gap: 11px;
  cursor: pointer;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
  box-shadow: 0 3px 12px rgba(15, 23, 42, 0.04);
}
.comp-card:hover {
  border-color: rgba(2, 132, 199, 0.45);
}
.comp-card.selected {
  border-color: #0284c7;
  box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.14), 0 8px 20px rgba(2, 132, 199, 0.1);
}
.comp-card.speaking {
  border-color: #16a34a;
  background: #f0fdf4;
  box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.2);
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
  font-size: 21px;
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
  gap: 7px;
  flex-wrap: wrap;
  margin-top: 4px;
}
.ipa-pill {
  font-size: 11px;
  color: var(--text-secondary);
  background: #f8fafc;
  padding: 2px 7px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
}
.ipa-pill strong {
  font-weight: 600;
  color: #0369a1;
  font-family: 'Segoe UI', 'Lucida Sans Unicode', sans-serif;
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
  gap: 9px;
  flex: 1;
}
.cc-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.field-lbl {
  font-size: 10px;
  font-weight: 700;
  color: var(--text-muted);
  letter-spacing: 0.02em;
}
.senses-wrap {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.sense-line {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.sense-line.sense-matched {
  background: #f0fdf4;
  border: 1px solid rgba(22, 163, 74, 0.3);
  border-radius: 7px;
  padding: 5px 7px;
}
.match-pos-tag {
  font-size: 10px;
  font-weight: 700;
  color: #15803d;
  background: #dcfce7;
  padding: 1px 6px;
  border-radius: 999px;
  flex-shrink: 0;
}
.sense-zh-row {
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
  padding: 0 6px;
  border-radius: 4px;
  flex-shrink: 0;
}
.zh-def {
  color: #0f172a;
  font-weight: 600;
}
.en-def {
  font-size: 11px;
  color: #475569;
  padding-left: 4px;
}
.colloc-list {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.colloc-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  background: #f0fdfa;
  color: #0f766e;
  border: 1px solid rgba(13, 148, 136, 0.25);
  padding: 3px 8px;
  border-radius: 7px;
  cursor: pointer;
}
.colloc-chip:hover {
  background: #ccfbf1;
}
.col-zh {
  color: #475569;
}
.examples-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.example-block {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 7px 9px;
  font-size: 12px;
}
.ex-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 3px;
}
.ex-scene {
  font-size: 10px;
  font-weight: 700;
  color: #0369a1;
  background: #e0f2fe;
  padding: 1px 6px;
  border-radius: 999px;
}
.mini-speak {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 1px 6px;
  font-size: 10px;
  color: #0369a1;
  cursor: pointer;
}
.ex-en {
  color: #0f172a;
  font-weight: 500;
}
.ex-zh {
  font-size: 11px;
  color: var(--text-secondary);
  margin-top: 2px;
}
.rel-summary-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 9px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.rel-row {
  display: flex;
  align-items: baseline;
  gap: 7px;
  font-size: 11px;
}
.rel-k {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  flex-shrink: 0;
}
.rel-k.syn { background: #dcfce7; color: #15803d; }
.rel-k.ant { background: #fee2e2; color: #b91c1c; }
.rel-k.root { background: #ffedd5; color: #c2410c; }
.rel-k.drv { background: #cffafe; color: #0e7490; }
.rel-k.conf { background: #f3e8ff; color: #7e22ce; }
.rel-v { color: #1e293b; font-weight: 500; }
.rel-na { color: #94a3b8; font-style: italic; }

.deep-toggle-btn {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #0369a1;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.deep-toggle-btn:hover {
  background: #f0f9ff;
}
.deep-drawer {
  margin-top: 7px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.deep-item {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 11px;
  color: #334155;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.deep-item.mnem {
  background: #fefce8;
  border-color: rgba(202, 138, 4, 0.35);
}
.deep-title {
  display: flex;
  align-items: center;
  gap: 5px;
  font-weight: 700;
  color: #0f172a;
}
.sub-line {
  color: #475569;
}
.disc-list {
  padding-left: 16px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.missing-tag {
  font-size: 11px;
  color: #94a3b8;
  font-style: italic;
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
