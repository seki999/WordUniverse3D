<script setup lang="ts">
import { computed, ref } from 'vue'
import { Brain, Calendar, AlertCircle, Volume2, X, Target, Sparkles } from 'lucide-vue-next'
import { useVocabStore } from '@/stores/vocabStore'
import { useLearningStore } from '@/stores/learningStore'
import {
  MASTERY_DIMENSIONS,
  MASTERY_DIMENSION_LABELS,
  type MasteryDimension,
  type ReviewGrade
} from '@/types/learning'
import { speechService } from '@/services/speechService'

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'focus-word', wordId: string): void
  (e: 'show-weak-graph'): void
}>()

const vocabStore = useVocabStore()
const learningStore = useLearningStore()

const activeTab = ref<'plan' | 'session' | 'weak' | 'confusable'>('plan')
const intervalInput = ref(learningStore.preferences.srsConfig.initialIntervals.join(', '))

// Interactive review session state
const reviewQueue = ref<string[]>([])
const reviewIdx = ref(0)
const selectedDimension = ref<MasteryDimension>('meaning')
const showAnswer = ref(false)
const spellingGuess = ref('')
const spellingCheckMsg = ref('')

const currentReviewWord = computed(() => {
  const id = reviewQueue.value[reviewIdx.value]
  return id ? vocabStore.wordMap.get(id) || null : null
})

const currentReviewRecord = computed(() =>
  currentReviewWord.value ? learningStore.getRecord(currentReviewWord.value.id) : null
)

const currentReviewEdges = computed(() => {
  if (!currentReviewWord.value) return []
  const wid = currentReviewWord.value.id
  return vocabStore.edges.filter((e) => e.source === wid || e.target === wid).slice(0, 10)
})

function startSession(source: 'daily' | 'weak' | 'new') {
  const plan = learningStore.dailyPlan
  const ids =
    source === 'weak'
      ? plan.weakWordIds
      : source === 'new'
        ? plan.newWordIds
        : [...plan.dueWordIds, ...plan.newWordIds]
  reviewQueue.value = ids.length ? ids : vocabStore.words.slice(0, 20).map((w) => w.id)
  reviewIdx.value = 0
  showAnswer.value = false
  spellingGuess.value = ''
  spellingCheckMsg.value = ''
  activeTab.value = 'session'
}

function checkSpelling() {
  if (!currentReviewWord.value) return
  const ok = spellingGuess.value.trim().toLowerCase() === currentReviewWord.value.word.toLowerCase()
  spellingCheckMsg.value = ok ? '✅ 拼写完全正确！' : `❌ 正确拼写为：${currentReviewWord.value.word}`
  showAnswer.value = true
}

async function gradeCurrent(grade: ReviewGrade) {
  if (!currentReviewWord.value) return
  await learningStore.recordReview({
    wordId: currentReviewWord.value.id,
    dimension: selectedDimension.value,
    grade,
    sceneId: vocabStore.activeScene
  })
  showAnswer.value = false
  spellingGuess.value = ''
  spellingCheckMsg.value = ''
  if (reviewIdx.value + 1 < reviewQueue.value.length) {
    reviewIdx.value++
  } else {
    activeTab.value = 'plan'
  }
}

async function saveIntervals() {
  const parsed = intervalInput.value
    .split(/[,，\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n >= 0)
  if (parsed.length >= 2) {
    await learningStore.updateSrsConfig({ initialIntervals: parsed })
  }
}

function openWeakGraphIn3D() {
  vocabStore.filter.weakOnly = true
  vocabStore.refreshSceneLayout()
  emit('show-weak-graph')
  emit('close')
}

function jumpWord(wordId: string) {
  vocabStore.selectWord(wordId)
  emit('focus-word', wordId)
  emit('close')
}
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-shell">
      <div class="modal-header">
        <h3><Brain :size="16" style="vertical-align: -2px" /> 间隔重复复习引擎 (SRS & 7维掌握度)</h3>
        <button class="btn btn-sm" @click="emit('close')"><X :size="14" /></button>
      </div>

      <div class="sub-tabs">
        <button class="tab-btn" :class="{ active: activeTab === 'plan' }" @click="activeTab = 'plan'">
          <Calendar :size="13" /> 每日复习计划
        </button>
        <button class="tab-btn" :class="{ active: activeTab === 'session' }" @click="startSession('daily')">
          <Sparkles :size="13" /> 7维强化复习
        </button>
        <button class="tab-btn" :class="{ active: activeTab === 'weak' }" @click="activeTab = 'weak'">
          <Target :size="13" /> 薄弱词汇图谱 ({{ learningStore.dailyPlan.weakWordIds.length }})
        </button>
        <button class="tab-btn" :class="{ active: activeTab === 'confusable' }" @click="activeTab = 'confusable'">
          <AlertCircle :size="13" /> 易混词列表 ({{ learningStore.dailyPlan.confusablePairs.length }})
        </button>
      </div>

      <div class="modal-body">
        <!-- TAB 1: DAILY PLAN -->
        <div v-if="activeTab === 'plan'" class="plan-layout">
          <div class="stat-cards">
            <div class="stat-box">
              <div class="stat-num">{{ learningStore.dailyPlan.dueWordIds.length }}</div>
              <div class="stat-lbl">今日到期复习</div>
            </div>
            <div class="stat-box">
              <div class="stat-num">{{ learningStore.dailyPlan.newWordIds.length }}</div>
              <div class="stat-lbl">推荐新词任务</div>
            </div>
            <div class="stat-box">
              <div class="stat-num">{{ learningStore.summaryStats.completedTodayCount }}</div>
              <div class="stat-lbl">今日已完成</div>
            </div>
            <div class="stat-box">
              <div class="stat-num">{{ learningStore.summaryStats.mastered }}</div>
              <div class="stat-lbl">已掌握单词</div>
            </div>
          </div>

          <div class="action-strip">
            <button class="btn btn-primary" @click="startSession('daily')">开始今日复习计划</button>
            <button class="btn" @click="startSession('new')">学习推荐新词</button>
            <button class="btn btn-danger" @click="openWeakGraphIn3D">在 3D 宇宙中查看薄弱词汇图谱</button>
          </div>

          <div class="srs-config-box">
            <h4>初始间隔重复周期配置 (天) — 默认：当天(0), 1, 3, 7, 14, 30 天</h4>
            <div class="inline-form">
              <input v-model="intervalInput" class="input" placeholder="0, 1, 3, 7, 14, 30" />
              <button class="btn btn-primary" @click="saveIntervals">保存周期</button>
            </div>
            <p class="hint-text">
              答题表现「重来 / 困难 / 良好 / 简单」将动态调整 Ease Factor 与下次复习时间，并同步记录拼写、听力、口语、词义、搭配、词根与语境 7 个维度。
            </p>
          </div>
        </div>

        <!-- TAB 2: INTERACTIVE SESSION -->
        <div v-else-if="activeTab === 'session' && currentReviewWord && currentReviewRecord" class="session-box">
          <div class="session-meta">
            <span>进度：{{ reviewIdx + 1 }} / {{ reviewQueue.length }}</span>
            <div class="dim-picker">
              <span>训练维度：</span>
              <button
                v-for="d in MASTERY_DIMENSIONS"
                :key="d"
                class="chip"
                :class="{ active: selectedDimension === d }"
                @click="selectedDimension = d"
              >
                {{ MASTERY_DIMENSION_LABELS[d] }} ({{ currentReviewRecord.dimensions[d] }})
              </button>
            </div>
          </div>

          <div class="flashcard">
            <div class="fc-word">
              <template v-if="selectedDimension === 'spelling' && !showAnswer">
                <span class="masked">{{ currentReviewWord.word[0] }}{{ '•'.repeat(Math.max(1, currentReviewWord.word.length - 1)) }}</span>
              </template>
              <template v-else>{{ currentReviewWord.word }}</template>
              <button
                class="btn btn-sm"
                @click="speechService.speak(currentReviewWord.word, { accent: learningStore.preferences.speechAccent })"
              >
                <Volume2 :size="13" /> 朗读
              </button>
            </div>

            <div class="fc-sources">
              <span v-for="s in currentReviewWord.sources" :key="`${s.source}_${s.page}`" class="chip">
                {{ s.source }} P.{{ s.page }}
              </span>
              <span v-for="t in currentReviewWord.topics" :key="t" class="chip active">{{ t }}</span>
            </div>

            <div v-if="selectedDimension === 'spelling'" class="spell-input-row">
              <input
                v-model="spellingGuess"
                class="input"
                placeholder="输入听到的单词拼写..."
                @keyup.enter="checkSpelling"
              />
              <button class="btn btn-primary" @click="checkSpelling">校验拼写</button>
            </div>
            <div v-if="spellingCheckMsg" class="spell-msg">{{ spellingCheckMsg }}</div>

            <button v-if="!showAnswer" class="btn btn-primary" @click="showAnswer = true">显示义项与关联图谱</button>

            <div v-else class="answer-reveal">
              <div v-if="currentReviewWord.senses.length">
                <div v-for="s in currentReviewWord.senses" :key="s.id">
                  <strong>{{ s.pos }}</strong> {{ s.meaningZh }}
                </div>
              </div>
              <div v-else class="hint-text">词库关系线索：</div>
              <div class="rel-chips">
                <span v-for="e in currentReviewEdges" :key="e.id" class="chip">
                  {{ e.type }} → {{ e.source === currentReviewWord.id ? e.target : e.source }}
                </span>
              </div>
            </div>

            <div class="grade-bar">
              <button class="btn btn-danger" @click="gradeCurrent('again')">重来 (当天重现)</button>
              <button class="btn" @click="gradeCurrent('hard')">困难 (缩短间隔)</button>
              <button class="btn btn-primary" @click="gradeCurrent('good')">良好 (进入下阶段)</button>
              <button class="btn btn-success" @click="gradeCurrent('easy')">简单 (加速跳跃)</button>
            </div>
          </div>
        </div>

        <!-- TAB 3: WEAK WORDS -->
        <div v-else-if="activeTab === 'weak'" class="list-view">
          <div class="action-strip">
            <button class="btn btn-primary" @click="startSession('weak')">针对薄弱词发起复习</button>
            <button class="btn" @click="openWeakGraphIn3D">在 3D 图谱中聚焦薄弱词</button>
          </div>
          <div v-if="learningStore.dailyPlan.weakWordIds.length" class="weak-grid">
            <button
              v-for="wid in learningStore.dailyPlan.weakWordIds"
              :key="wid"
              class="weak-card"
              @click="jumpWord(wid)"
            >
              <strong>{{ wid }}</strong>
              <span>掌握度 {{ learningStore.getRecord(wid).overallMastery }}% · 错 {{ learningStore.getRecord(wid).errorCount }}次</span>
            </button>
          </div>
          <div v-else class="hint-text">目前暂无薄弱词记录，开始复习或在「遗忘怪兽竞技场」对战后系统将自动生成你的薄弱词汇图谱。</div>
        </div>

        <!-- TAB 4: CONFUSABLE PAIRS -->
        <div v-else-if="activeTab === 'confusable'" class="list-view">
          <div class="conf-table">
            <div v-for="pair in learningStore.dailyPlan.confusablePairs" :key="`${pair.source}_${pair.target}`" class="conf-row">
              <button class="chip active" @click="jumpWord(pair.source)">{{ pair.source }}</button>
              <span class="vs">↔</span>
              <button class="chip active" @click="jumpWord(pair.target)">{{ pair.target }}</button>
              <span class="conf-reason">{{ pair.reason }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sub-tabs {
  display: flex;
  gap: 6px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}
.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--border-subtle);
  background: #f8fafc;
  color: var(--text-secondary);
  cursor: pointer;
}
.tab-btn.active {
  background: #e0f2fe;
  border-color: var(--accent-blue);
  color: #0369a1;
  font-weight: 600;
}
.stat-cards {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  margin-bottom: 14px;
}
.stat-box {
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  padding: 12px;
  text-align: center;
}
.stat-num {
  font-size: 24px;
  font-weight: 800;
  color: var(--accent-blue);
}
.stat-lbl {
  font-size: 11px;
  color: var(--text-secondary);
  margin-top: 3px;
}
.action-strip {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.srs-config-box {
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.inline-form {
  display: flex;
  gap: 8px;
}
.hint-text {
  font-size: 11px;
  color: var(--text-secondary);
}
.session-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.dim-picker {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.flashcard {
  background: var(--bg-card);
  border: 1px solid var(--border-accent);
  border-radius: 14px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}
.fc-word {
  font-size: 28px;
  font-weight: 800;
  display: flex;
  align-items: center;
  gap: 10px;
}
.masked {
  letter-spacing: 0.16em;
  color: var(--accent-blue);
}
.fc-sources,
.rel-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: center;
}
.spell-input-row {
  display: flex;
  gap: 8px;
  width: min(420px, 100%);
}
.spell-msg {
  font-size: 13px;
  font-weight: 600;
  color: #b45309;
}
.answer-reveal {
  width: 100%;
  background: #ffffff;
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
}
.grade-bar {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  width: 100%;
}
.weak-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 8px;
}
.weak-card {
  background: var(--bg-card);
  border: 1px solid rgba(244, 63, 94, 0.4);
  border-radius: 9px;
  padding: 9px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-align: left;
  color: var(--text-primary);
  cursor: pointer;
}
.weak-card span {
  font-size: 11px;
  color: var(--text-secondary);
}
.conf-table {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.conf-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  background: var(--bg-card);
  border-radius: 8px;
}
.vs {
  color: var(--accent-purple);
}
.conf-reason {
  margin-left: auto;
  font-size: 11px;
  color: var(--text-secondary);
}
</style>
