<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  Volume2,
  Mic,
  Star,
  BookOpen,
  Edit3,
  X,
  Sparkles,
  History,
  Lightbulb,
  AlertTriangle
} from 'lucide-vue-next'
import { useVocabStore } from '@/stores/vocabStore'
import { useLearningStore } from '@/stores/learningStore'
import { RELATION_MAP, VERIFICATION_META } from '@/constants/relations'
import { ROOT_ETYMOLOGY_EXHIBITS } from '@/constants/morphology'
import { MASTERY_DIMENSIONS, MASTERY_DIMENSION_LABELS, type ReviewGrade } from '@/types/learning'
import { speechService, type RecognitionResultPayload } from '@/services/speechService'
import { analyzeAffixes } from '@/utils/linguistics'

const emit = defineEmits<{
  (e: 'focus-word', wordId: string): void
  (e: 'open-proofread', wordId: string): void
}>()

const vocabStore = useVocabStore()
const learningStore = useLearningStore()

const isListening = ref(false)
const speechMatch = ref<RecognitionResultPayload | null>(null)
const speechError = ref<string | null>(null)

const word = computed(() => vocabStore.selectedWord)
const detail = computed(() => (word.value ? vocabStore.getWordDetail(word.value.id) : null))
const record = computed(() => (word.value ? learningStore.getRecord(word.value.id) : null))
const affixInfo = computed(() => (word.value ? analyzeAffixes(word.value.word) : null))

onMounted(() => {
  vocabStore.ensureV3DetailsLoaded()
})

const rootExhibit = computed(() => {
  if (!word.value?.rootFamilies?.length) return null
  return ROOT_ETYMOLOGY_EXHIBITS[word.value.rootFamilies[0]] || null
})

const groupedEdges = computed(() => {
  if (!word.value) return []
  const wid = word.value.id
  const groups = new Map<
    string,
    Array<{ id: string; partner: string; edge: (typeof vocabStore.selectedWordEdges)[number] }>
  >()
  for (const e of vocabStore.selectedWordEdges) {
    const partner = e.source === wid ? e.target : e.source
    if (!groups.has(e.type)) groups.set(e.type, [])
    groups.get(e.type)!.push({ id: e.id, partner, edge: e })
  }
  return [...groups.entries()].map(([type, items]) => ({
    type,
    meta: RELATION_MAP[type as keyof typeof RELATION_MAP],
    items
  }))
})

function speak(accent: 'en-US' | 'en-GB') {
  if (!word.value) return
  speechService.speak(word.value.word, {
    accent,
    rate: learningStore.preferences.speechRate,
    repeatCount: learningStore.preferences.speechRepeatCount
  })
}

function speakExample(text: string) {
  speechService.speak(text, {
    accent: learningStore.preferences.speechAccent,
    rate: learningStore.preferences.speechRate,
    repeatCount: 1
  })
}

function startSpeakingPractice() {
  if (!word.value) return
  speechError.value = null
  speechMatch.value = null
  isListening.value = true
  const targetWord = word.value.word
  const wordId = word.value.id

  speechService.listenAndMatch(targetWord, learningStore.preferences.speechAccent, {
    onResult: async (payload) => {
      speechMatch.value = payload
      const grade: ReviewGrade =
        payload.matchScore >= 95 ? 'easy' : payload.matchScore >= 75 ? 'good' : payload.matchScore >= 50 ? 'hard' : 'again'
      await learningStore.recordReview({
        wordId,
        dimension: 'speaking',
        grade,
        sceneId: vocabStore.activeScene
      })
    },
    onError: (msg) => {
      speechError.value = msg
    },
    onEnd: () => {
      isListening.value = false
    }
  })
}

async function quickGrade(grade: ReviewGrade) {
  if (!word.value) return
  await learningStore.recordReview({
    wordId: word.value.id,
    dimension: 'meaning',
    grade,
    sceneId: vocabStore.activeScene
  })
}

function jumpToWord(partnerId: string) {
  vocabStore.selectWord(partnerId)
  emit('focus-word', partnerId)
}
</script>

<template>
  <aside v-if="word && record" class="inspector glass-panel">
    <div class="inspector-header">
      <div>
        <div class="word-title-row">
          <h2>{{ word.word }}</h2>
          <button
            class="icon-btn"
            :class="{ starred: record.starred }"
            title="收藏重点词"
            @click="learningStore.toggleStarred(word.id)"
          >
            <Star :size="15" :fill="record.starred ? '#eab308' : 'none'" />
          </button>
        </div>
        <div class="badge-row">
          <span class="v-badge" :class="VERIFICATION_META[word.status]?.badgeClass">
            {{ VERIFICATION_META[word.status]?.labelZh || word.status }}
          </span>
          <span v-if="word.phoneticUS" class="phonetic">US {{ word.phoneticUS }}</span>
          <span v-if="word.phoneticUK" class="phonetic">UK {{ word.phoneticUK }}</span>
        </div>
      </div>
      <div class="header-actions">
        <button class="btn btn-sm" title="进入数据校对" @click="emit('open-proofread', word.id)">
          <Edit3 :size="12" /> 校对
        </button>
        <button class="icon-btn" title="关闭面板" @click="vocabStore.selectWord(null)">
          <X :size="15" />
        </button>
      </div>
    </div>

    <!-- Audio & Speaking controls -->
    <div class="audio-bar">
      <button class="btn btn-sm" @click="speak('en-US')"><Volume2 :size="13" /> 美式朗读</button>
      <button class="btn btn-sm" @click="speak('en-GB')"><Volume2 :size="13" /> 英式朗读</button>
      <button
        class="btn btn-sm"
        :class="isListening ? 'btn-danger' : 'btn-primary'"
        @click="isListening ? speechService.stopListening() : startSpeakingPractice()"
      >
        <Mic :size="13" /> {{ isListening ? '停止录音' : '口语匹配' }}
      </button>
    </div>

    <div v-if="speechMatch" class="speech-feedback">
      <div class="sf-top">
        <span>识别文本: <strong>{{ speechMatch.transcript }}</strong></span>
        <span class="sf-score">匹配度 {{ speechMatch.matchScore }}%</span>
      </div>
      <div class="sf-disclaimer">{{ speechMatch.disclaimer }}</div>
    </div>
    <div v-if="speechError" class="speech-error">{{ speechError }}</div>

    <div class="inspector-scroll">
      <!-- Textbook sources & pages -->
      <div class="card">
        <div class="card-title"><BookOpen :size="13" /> 教材来源与页码</div>
        <div v-if="word.sources.length" class="source-list">
          <span
            v-for="src in word.sources"
            :key="`${src.source}_${src.page}`"
            class="source-pill"
            :title="vocabStore.sources[src.source]?.file || src.source"
          >
            {{ src.source }} <template v-if="src.page">· P.{{ src.page }}</template>
          </span>
        </div>
        <div v-else class="empty-hint">该词为图谱派生/关联扩展词，尚未绑定教材页码。</div>
        <div v-if="word.topics.length" class="topic-row">
          <span v-for="t in word.topics" :key="t" class="topic-pill">{{ t }}</span>
        </div>
      </div>

      <!-- Senses / Meanings -->
      <div class="card">
        <div class="card-title">词性与义项 ({{ word.senses.length }})</div>
        <div v-if="word.senses.length" class="sense-list">
          <div v-for="s in word.senses" :key="s.id" class="sense-item">
            <div class="sense-head">
              <span class="pos-tag">{{ s.pos }}</span>
              <span class="meaning-zh">{{ s.meaningZh }}</span>
              <span class="v-badge" :class="VERIFICATION_META[s.status]?.badgeClass">
                {{ VERIFICATION_META[s.status]?.isVerified ? '已确认' : '未验证' }}
              </span>
            </div>
            <div v-if="s.meaningEn" class="meaning-en">{{ s.meaningEn }}</div>
            <div v-if="s.exampleEn" class="example-box">
              <span>{{ s.exampleEn }}</span>
              <button class="mini-speak" @click="speakExample(s.exampleEn)">🔊</button>
              <div v-if="s.exampleZh && learningStore.preferences.subtitleMode !== 'en'" class="example-zh">
                {{ s.exampleZh }}
              </div>
            </div>
          </div>
        </div>
        <div v-else class="empty-hint">
          初始 <code>vocabulary_graph.json</code> 仅包含词条、来源页码、主题及关系边；可点击右上角「校对」补充词性义项与例句。
        </div>
      </div>

      <!-- Morphology + Strictly separated Historical Etymology vs Mnemonics -->
      <div class="card">
        <div class="card-title"><History :size="13" /> 历史词源与构词结构 (与联想记忆分离)</div>
        <div v-if="affixInfo && (affixInfo.prefix || affixInfo.suffix)" class="affix-chips">
          <span v-if="affixInfo.prefix" class="affix-pill pre">前缀 {{ affixInfo.prefix }}-</span>
          <span class="affix-pill stem">词干 {{ affixInfo.stem }}</span>
          <span v-if="affixInfo.suffix" class="affix-pill suf">-{{ affixInfo.suffix }} 后缀</span>
          <span class="v-badge badge-auto">算法拆分(未验证)</span>
        </div>
        <div v-if="word.etymology" class="ety-box">
          <span class="v-badge" :class="VERIFICATION_META[word.etymology.status]?.badgeClass">
            {{ VERIFICATION_META[word.etymology.status]?.labelZh }}
          </span>
          <p v-if="word.etymology.protoForm"><strong>词源演变:</strong> {{ word.etymology.protoForm }}</p>
          <p v-if="word.etymology.summary">{{ word.etymology.summary }}</p>
        </div>
        <div v-else-if="detail?.etymology.evolutionZh" class="ety-box">
          <span class="v-badge" :class="VERIFICATION_META[detail.etymology.status]?.badgeClass">
            {{ VERIFICATION_META[detail.etymology.status]?.labelZh }}
          </span>
          <p>{{ detail.etymology.evolutionZh }}</p>
        </div>
        <div v-else-if="rootExhibit" class="ety-box">
          <span class="v-badge badge-seed">编辑种子 (未经原书核验)</span>
          <p><strong>词根 {{ rootExhibit.rootId }}:</strong> {{ rootExhibit.protoForm }}</p>
          <p>{{ rootExhibit.literalMeaning }}</p>
        </div>
        <div v-else class="empty-hint">暂无历史词源记录，可在校对界面录入权威词源。</div>
      </div>

      <div class="card">
        <div class="card-title"><Lightbulb :size="13" /> 人为联想记忆 (独立存储，非词源)</div>
        <div v-if="word.mnemonics.length" class="mnemonic-list">
          <div v-for="m in word.mnemonics" :key="m.id" class="mnemonic-item">
            <p>{{ m.content }}</p>
            <span class="v-badge" :class="VERIFICATION_META[m.status]?.badgeClass">
              {{ VERIFICATION_META[m.status]?.labelZh }}
            </span>
          </div>
        </div>
        <div v-else-if="detail?.contexts.mnemonics.length" class="mnemonic-list">
          <div v-for="m in detail.contexts.mnemonics.slice(0, 2)" :key="m.id" class="mnemonic-item">
            <p>{{ m.content }}</p>
            <span class="v-badge" :class="VERIFICATION_META[m.status]?.badgeClass">
              {{ VERIFICATION_META[m.status]?.labelZh }}
            </span>
          </div>
        </div>
        <div v-else-if="rootExhibit" class="mnemonic-item">
          <p>{{ rootExhibit.mnemonicExample }}</p>
          <span class="v-badge badge-seed">记忆提示 · 非历史词源</span>
        </div>
        <div v-else class="empty-hint">暂无个人联想记忆笔记。</div>
      </div>

      <!-- 7-Dimension Mastery & Quick SRS -->
      <div class="card">
        <div class="card-title">
          <Sparkles :size="13" /> 7维掌握度 (综合 {{ record.overallMastery }}% · 错词 {{ record.errorCount }}次)
        </div>
        <div class="dim-grid">
          <div v-for="dim in MASTERY_DIMENSIONS" :key="dim" class="dim-row">
            <span class="dim-label">{{ MASTERY_DIMENSION_LABELS[dim] }}</span>
            <div class="dim-bar-bg">
              <div class="dim-bar-fill" :style="{ width: `${record.dimensions[dim]}%` }"></div>
            </div>
            <span class="dim-val">{{ record.dimensions[dim] }}</span>
          </div>
        </div>
        <div class="srs-quick-bar">
          <button class="btn btn-sm btn-danger" @click="quickGrade('again')">重来 (当天)</button>
          <button class="btn btn-sm" @click="quickGrade('hard')">困难</button>
          <button class="btn btn-sm btn-primary" @click="quickGrade('good')">良好</button>
          <button class="btn btn-sm btn-success" @click="quickGrade('easy')">简单</button>
        </div>
      </div>

      <!-- Knowledge Graph Relations -->
      <div class="card">
        <div class="card-title">
          知识图谱关联 ({{ vocabStore.selectedWordEdges.length }}条边 · 当前展开 {{ vocabStore.expandedSubgraph?.nodeIds.length || 0 }}词)
        </div>
        <div v-if="groupedEdges.length" class="rel-groups">
          <div v-for="grp in groupedEdges" :key="grp.type" class="rel-group">
            <div class="rel-group-head">
              <span class="dot" :style="{ backgroundColor: grp.meta?.color || '#94a3b8' }"></span>
              <strong>{{ grp.meta?.labelZh || grp.type }}</strong>
              <span class="rel-count">({{ grp.items.length }})</span>
            </div>
            <div class="partner-wrap">
              <button
                v-for="item in grp.items.slice(0, 24)"
                :key="item.id"
                class="partner-chip"
                :title="`${VERIFICATION_META[item.edge.status]?.labelZh || item.edge.status}${item.edge.evidence ? ' | 来源: ' + item.edge.evidence + (item.edge.page ? ' P.' + item.edge.page : '') : ''}`"
                @click="jumpToWord(item.partner)"
              >
                <span>{{ item.partner }}</span>
                <span v-if="item.edge.pos" class="edge-pos">{{ item.edge.pos }}</span>
                <AlertTriangle
                  v-if="item.edge.status !== 'verified'"
                  :size="10"
                  class="unverified-icon"
                />
              </button>
            </div>
          </div>
        </div>
        <div v-else class="empty-hint">暂无已登记的关系边，可点击「校对」添加 20 种关系之一。</div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.inspector {
  width: 332px;
  max-height: calc(100vh - 74px);
  display: flex;
  flex-direction: column;
  padding: 12px;
  gap: 10px;
}
.inspector-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}
.word-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.word-title-row h2 {
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.badge-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 4px;
  align-items: center;
}
.phonetic {
  font-size: 11px;
  color: var(--text-secondary);
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.icon-btn {
  background: #f8fafc;
  border: 1px solid var(--border-subtle);
  color: var(--text-secondary);
  border-radius: 7px;
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.icon-btn:hover {
  color: var(--text-primary);
  background: #e0f2fe;
  border-color: var(--border-accent);
}
.icon-btn.starred {
  color: #ca8a04;
  border-color: rgba(202, 138, 4, 0.5);
  background: #fefce8;
}
.audio-bar {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 6px;
}
.speech-feedback {
  background: #ecfeff;
  border: 1px solid rgba(8, 145, 178, 0.35);
  border-radius: 8px;
  padding: 7px 9px;
}
.sf-top {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
}
.sf-score {
  font-weight: 700;
  color: #0e7490;
}
.sf-disclaimer {
  font-size: 10px;
  color: var(--text-secondary);
  margin-top: 3px;
}
.speech-error {
  font-size: 11px;
  color: #b91c1c;
  background: #fee2e2;
  border-radius: 7px;
  padding: 6px 8px;
}
.inspector-scroll {
  overflow-y: auto;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding-right: 2px;
}
.card {
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  padding: 9px 10px;
}
.card-title {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 700;
  color: var(--accent-blue);
  margin-bottom: 7px;
}
.source-list,
.topic-row,
.affix-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.topic-row {
  margin-top: 6px;
}
.source-pill {
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 11px;
  background: #e0f2fe;
  color: #0369a1;
  border: 1px solid rgba(2, 132, 199, 0.3);
}
.topic-pill {
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 11px;
  background: #fef9c3;
  color: #a16207;
  border: 1px solid rgba(202, 138, 4, 0.32);
}
.empty-hint {
  font-size: 11px;
  color: var(--text-muted);
}
.sense-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.sense-item {
  border-left: 2px solid var(--accent-blue);
  padding-left: 8px;
}
.sense-head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.pos-tag {
  font-weight: 700;
  color: #0284c7;
  font-size: 11px;
}
.meaning-zh {
  font-size: 12px;
  color: var(--text-primary);
}
.meaning-en {
  font-size: 11px;
  color: var(--text-secondary);
  margin-top: 2px;
}
.example-box {
  margin-top: 4px;
  font-size: 11px;
  color: #334155;
  background: #f1f5f9;
  padding: 5px 7px;
  border-radius: 6px;
}
.example-zh {
  color: var(--text-muted);
  margin-top: 2px;
}
.mini-speak {
  background: none;
  border: none;
  cursor: pointer;
  margin-left: 5px;
}
.affix-pill {
  padding: 2px 6px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 600;
}
.affix-pill.pre {
  background: #dbeafe;
  color: #1d4ed8;
}
.affix-pill.stem {
  background: #ffedd5;
  color: #c2410c;
}
.affix-pill.suf {
  background: #cffafe;
  color: #0e7490;
}
.ety-box,
.mnemonic-item {
  margin-top: 6px;
  font-size: 11px;
  color: var(--text-primary);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dim-grid {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dim-row {
  display: grid;
  grid-template-columns: 36px 1fr 26px;
  align-items: center;
  gap: 7px;
  font-size: 11px;
}
.dim-label {
  color: var(--text-secondary);
}
.dim-bar-bg {
  height: 6px;
  background: #e2e8f0;
  border-radius: 99px;
  overflow: hidden;
}
.dim-bar-fill {
  height: 100%;
  background: linear-gradient(90deg, #0284c7, #16a34a);
  border-radius: 99px;
  transition: width 0.25s ease;
}
.dim-val {
  text-align: right;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.srs-quick-bar {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
  margin-top: 8px;
}
.rel-groups {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rel-group-head {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  margin-bottom: 4px;
}
.rel-count {
  color: var(--text-muted);
}
.partner-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.partner-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 7px;
  border-radius: 7px;
  border: 1px solid var(--border-subtle);
  background: #ffffff;
  color: var(--text-primary);
  font-size: 11px;
  cursor: pointer;
}
.partner-chip:hover {
  border-color: var(--accent-blue);
  background: #f0f9ff;
}
.edge-pos {
  font-size: 10px;
  color: #0284c7;
}
.unverified-icon {
  color: #d97706;
}
</style>
