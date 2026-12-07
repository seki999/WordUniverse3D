<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Volume2, Swords, Sparkles, RefreshCw, Compass, ShieldAlert, CheckCircle2 } from 'lucide-vue-next'
import { useVocabStore } from '@/stores/vocabStore'
import { useLearningStore } from '@/stores/learningStore'
import { PREFIX_BLUEPRINTS, SUFFIX_BLUEPRINTS, ROOT_ETYMOLOGY_EXHIBITS, TOEIC_CITY_DISTRICTS } from '@/constants/morphology'
import { computeSpellingDiff } from '@/utils/linguistics'
import { speechService } from '@/services/speechService'

const emit = defineEmits<{
  (e: 'focus-word', wordId: string): void
  (e: 'focus-position', pos: [number, number, number]): void
  (e: 'affix-change', payload: { prefix: string; root: string; suffix: string; matchedWord: string }): void
  (e: 'monster-hit', hpRatio: number): void
}>()

const vocabStore = useVocabStore()
const learningStore = useLearningStore()

/* ===== 1. AFFIX FACTORY BUILDER ===== */
const selectedPrefix = ref('re')
const selectedRoot = ref('duct')
const selectedSuffix = ref('ion')

const affixMatches = computed(() => {
  const pre = selectedPrefix.value.toLowerCase()
  const root = selectedRoot.value.toLowerCase().split('/')[0]
  const suf = selectedSuffix.value.toLowerCase()
  const exactCombined = `${pre}${root}${suf}`

  return vocabStore.words
    .filter((w) => {
      const wl = w.word.toLowerCase()
      if (wl === exactCombined) return true
      const hasRoot = root ? wl.includes(root) : true
      const hasPre = pre ? wl.startsWith(pre) : true
      const hasSuf = suf ? wl.endsWith(suf) : true
      return hasRoot && (hasPre || hasSuf)
    })
    .slice(0, 14)
})

watch([selectedPrefix, selectedRoot, selectedSuffix, affixMatches], () => {
  if (vocabStore.activeScene === 'affix_factory') {
    emit('affix-change', {
      prefix: selectedPrefix.value,
      root: selectedRoot.value,
      suffix: selectedSuffix.value,
      matchedWord: affixMatches.value[0]?.word || `${selectedPrefix.value}${selectedRoot.value}${selectedSuffix.value}`
    })
  }
}, { immediate: true })

/* ===== 2. SPELLING MAZE DIFF COMPARATOR ===== */
const spellingEdges = computed(() =>
  vocabStore.edges.filter((e) => e.type === 'spelling_similar').slice(0, 120)
)
const spellingPairIdx = ref(0)
const activeSpellingPair = computed(() => {
  if (vocabStore.selectedWordId) {
    const found = vocabStore.selectedWordEdges.find((e) => e.type === 'spelling_similar')
    if (found) return found
  }
  return spellingEdges.value[spellingPairIdx.value % Math.max(spellingEdges.value.length, 1)] || null
})
const spellingDiff = computed(() => {
  if (!activeSpellingPair.value) return null
  return computeSpellingDiff(activeSpellingPair.value.source, activeSpellingPair.value.target)
})

function nextSpellingPair() {
  spellingPairIdx.value = (spellingPairIdx.value + 1) % Math.max(spellingEdges.value.length, 1)
  const pair = spellingEdges.value[spellingPairIdx.value]
  if (pair) {
    vocabStore.selectWord(pair.source)
    emit('focus-word', pair.source)
  }
}

/* ===== 3. SOUND LAB CLUSTER & LISTENING QUIZ ===== */
const soundClusterIdx = ref(0)
const activeSoundCluster = computed(() => vocabStore.soundClusters[soundClusterIdx.value] || null)
const soundQuizTarget = ref<string | null>(null)
const soundQuizFeedback = ref<string>('')

function startSoundListeningQuiz() {
  const cluster = activeSoundCluster.value
  if (!cluster || cluster.words.length < 2) return
  const pick = cluster.words[Math.floor(Math.random() * cluster.words.length)]
  soundQuizTarget.value = pick
  soundQuizFeedback.value = '请仔细听发音并点击下方匹配的单词...'
  speechService.speak(pick, { accent: learningStore.preferences.speechAccent, rate: learningStore.preferences.speechRate })
}

async function answerSoundQuiz(wordId: string) {
  if (!soundQuizTarget.value) return
  const correct = wordId === soundQuizTarget.value
  soundQuizFeedback.value = correct
    ? `✅ 辨析正确！目标词为 ${soundQuizTarget.value}`
    : `❌ 误选为 ${wordId}，正确答案是 ${soundQuizTarget.value}`
  await learningStore.recordReview({
    wordId: soundQuizTarget.value,
    dimension: 'listening',
    grade: correct ? 'good' : 'again',
    sceneId: 'sound_lab',
    confusedWithWordId: correct ? undefined : wordId
  })
}

/* ===== 4. ETYMOLOGY MUSEUM EXHIBIT ===== */
const selectedMuseumRoot = ref('duct')
const activeExhibit = computed(() => ROOT_ETYMOLOGY_EXHIBITS[selectedMuseumRoot.value] || ROOT_ETYMOLOGY_EXHIBITS.duct)

/* ===== 5. MONSTER ARENA BOSS BATTLE ===== */
const monsterMaxHp = 100
const monsterHp = ref(100)
const comboCount = ref(0)
const battleLog = ref('点击「发起攻击」召唤基于你的错词/待复习词的遗忘怪兽！')
const currentQuestion = ref<{
  targetId: string
  prompt: string
  mode: 'spelling_listen' | 'relation_choice'
  options?: string[]
  correctAnswer: string
} | null>(null)
const spellingAnswerInput = ref('')

function pickBattlePool(): string[] {
  const plan = learningStore.dailyPlan
  const pool = [...new Set([...plan.weakWordIds, ...plan.dueWordIds, ...plan.newWordIds])]
  if (pool.length >= 4) return pool
  return vocabStore.words.slice(0, 60).map((w) => w.id)
}

function generateMonsterQuestion() {
  const pool = pickBattlePool()
  const targetId = pool[Math.floor(Math.random() * pool.length)]
  const relEdges = vocabStore.edges.filter(
    (e) =>
      (e.source === targetId || e.target === targetId) &&
      (e.type === 'synonym' || e.type === 'antonym' || e.type === 'derivation')
  )

  spellingAnswerInput.value = ''
  vocabStore.selectWord(targetId)
  emit('focus-word', targetId)

  if (relEdges.length > 0 && Math.random() > 0.45) {
    const edge = relEdges[0]
    const partner = edge.source === targetId ? edge.target : edge.source
    const distractors: string[] = []
    while (distractors.length < 3) {
      const cand = vocabStore.words[Math.floor(Math.random() * vocabStore.words.length)]?.id
      if (cand && cand !== targetId && cand !== partner && !distractors.includes(cand)) {
        distractors.push(cand)
      }
    }
    const options = [partner, ...distractors].sort(() => Math.random() - 0.5)
    const relLabel = edge.type === 'synonym' ? '同义词' : edge.type === 'antonym' ? '反义词' : '派生关联词'
    currentQuestion.value = {
      targetId,
      prompt: `选出「${targetId}」在词库图谱中的 ${relLabel}（${edge.status === 'verified' ? '已确认' : '待校对参考'}）`,
      mode: 'relation_choice',
      options,
      correctAnswer: partner
    }
  } else {
    currentQuestion.value = {
      targetId,
      prompt: `听音拼写攻击！点击播放发音，输入听到的英语单词（提示首字母：${targetId[0]}...，长度 ${targetId.length}）`,
      mode: 'spelling_listen',
      correctAnswer: targetId
    }
    speechService.speak(targetId, { accent: learningStore.preferences.speechAccent, rate: 0.95 })
  }
}

async function submitMonsterAnswer(answer: string) {
  if (!currentQuestion.value) return
  const q = currentQuestion.value
  const isCorrect = answer.trim().toLowerCase() === q.correctAnswer.toLowerCase()

  if (isCorrect) {
    comboCount.value++
    const dmg = 20 + Math.min(15, comboCount.value * 3)
    monsterHp.value = Math.max(0, monsterHp.value - dmg)
    emit('monster-hit', monsterHp.value / monsterMaxHp)
    battleLog.value = `⚔️ 命中要害！造成 ${dmg} 点记忆伤害 (连击 x${comboCount.value})`
    await learningStore.recordReview({
      wordId: q.targetId,
      dimension: q.mode === 'spelling_listen' ? 'spelling' : 'meaning',
      grade: 'good',
      sceneId: 'monster_arena'
    })
    if (monsterHp.value <= 0) {
      battleLog.value = `🏆 遗忘怪兽被彻底击败！所有参战词已更新间隔重复周期！`
      setTimeout(() => {
        monsterHp.value = monsterMaxHp
        emit('monster-hit', 1)
      }, 2200)
    }
  } else {
    comboCount.value = 0
    battleLog.value = `🛡️ 攻击偏离！正确答案为「${q.correctAnswer}」，已加入错词薄弱图谱。`
    await learningStore.recordReview({
      wordId: q.targetId,
      dimension: q.mode === 'spelling_listen' ? 'spelling' : 'meaning',
      grade: 'again',
      sceneId: 'monster_arena',
      confusedWithWordId: q.mode === 'relation_choice' ? answer : undefined
    })
  }
  generateMonsterQuestion()
}

function speakWord(w: string) {
  speechService.speak(w, { accent: learningStore.preferences.speechAccent, rate: learningStore.preferences.speechRate })
}

function jumpWord(id: string) {
  vocabStore.selectWord(id)
  emit('focus-word', id)
}

function focusDistrict(dist: (typeof TOEIC_CITY_DISTRICTS)[number]) {
  emit('focus-position', [dist.position[0], dist.size[1] * 0.5, dist.position[2]])
}
</script>

<template>
  <!-- 1. AFFIX FACTORY HUD -->
  <div v-if="vocabStore.activeScene === 'affix_factory'" class="scene-hud glass-panel">
    <div class="hud-title">🏭 词缀工厂 · 3D 构词积木台 <span class="v-badge badge-seed">教学拼装模式</span></div>
    <div class="affix-selectors">
      <label>
        <span>前缀 Prefix</span>
        <select v-model="selectedPrefix" class="select">
          <option value="">(无前缀)</option>
          <option v-for="p in PREFIX_BLUEPRINTS" :key="p.affix" :value="p.affix">
            {{ p.affix }}- ({{ p.meaningZh }})
          </option>
        </select>
      </label>
      <label>
        <span>词根 Root</span>
        <select v-model="selectedRoot" class="select">
          <option v-for="rf in vocabStore.rootFamilies" :key="rf.id" :value="rf.id">
            {{ rf.id }} ({{ rf.meaningZh }})
          </option>
        </select>
      </label>
      <label>
        <span>后缀 Suffix</span>
        <select v-model="selectedSuffix" class="select">
          <option value="">(无后缀)</option>
          <option v-for="s in SUFFIX_BLUEPRINTS" :key="s.affix" :value="s.affix">
            -{{ s.affix }} ({{ s.posHint }} {{ s.meaningZh }})
          </option>
        </select>
      </label>
    </div>
    <div class="hud-matches">
      <span class="match-label">真实词库匹配 ({{ affixMatches.length }}):</span>
      <button v-for="w in affixMatches" :key="w.id" class="chip active" @click="jumpWord(w.id)">
        {{ w.word }}
      </button>
    </div>
  </div>

  <!-- 2. SPELLING MAZE HUD -->
  <div v-else-if="vocabStore.activeScene === 'spelling_maze' && activeSpellingPair && spellingDiff" class="scene-hud glass-panel">
    <div class="hud-head">
      <div class="hud-title">
        🧩 拼写迷宫 · 近形词字母差异辨析
        <span class="v-badge badge-warn">{{ activeSpellingPair.status === 'verified' ? '已确认' : '待词义辨析' }}</span>
      </div>
      <button class="btn btn-sm btn-primary" @click="nextSpellingPair">
        <RefreshCw :size="12" /> 下一组近形词
      </button>
    </div>
    <div class="diff-compare">
      <div class="diff-word" @click="jumpWord(activeSpellingPair.source)">
        <button class="mini-btn" @click.stop="speakWord(activeSpellingPair.source)"><Volume2 :size="12" /></button>
        <span
          v-for="(tok, i) in spellingDiff.sourceTokens"
          :key="i"
          class="diff-char"
          :class="`char-${tok.status}`"
        >{{ tok.char }}</span>
      </div>
      <span class="vs-badge">编辑距离 {{ spellingDiff.distance }}</span>
      <div class="diff-word" @click="jumpWord(activeSpellingPair.target)">
        <button class="mini-btn" @click.stop="speakWord(activeSpellingPair.target)"><Volume2 :size="12" /></button>
        <span
          v-for="(tok, i) in spellingDiff.targetTokens"
          :key="i"
          class="diff-char"
          :class="`char-${tok.status}`"
        >{{ tok.char }}</span>
      </div>
    </div>
  </div>

  <!-- 3. SOUND LAB HUD -->
  <div v-else-if="vocabStore.activeScene === 'sound_lab' && activeSoundCluster" class="scene-hud glass-panel">
    <div class="hud-head">
      <div class="hud-title">
        🔊 声音实验室 · 相似发音簇 [{{ activeSoundCluster.key }}]
        <span class="v-badge badge-auto">算法候选(未验证)</span>
      </div>
      <div class="hud-btns">
        <button class="btn btn-sm" @click="soundClusterIdx = (soundClusterIdx + 1) % vocabStore.soundClusters.length">
          切换声波簇
        </button>
        <button class="btn btn-sm btn-primary" @click="startSoundListeningQuiz">
          <Volume2 :size="12" /> 听力辨析挑战
        </button>
      </div>
    </div>
    <div v-if="soundQuizFeedback" class="quiz-banner">{{ soundQuizFeedback }}</div>
    <div class="hud-matches">
      <button
        v-for="wid in activeSoundCluster.words"
        :key="wid"
        class="chip active"
        @click="soundQuizTarget ? answerSoundQuiz(wid) : (speakWord(wid), jumpWord(wid))"
      >
        🔊 {{ wid }}
      </button>
    </div>
  </div>

  <!-- 4. ETYMOLOGY MUSEUM HUD -->
  <div v-else-if="vocabStore.activeScene === 'etymology_museum'" class="scene-hud glass-panel">
    <div class="hud-head">
      <div class="hud-title">
        🏛️ 词源博物馆 · 历史演变展厅
        <span class="v-badge badge-seed">编辑种子(未经原书核验)</span>
      </div>
      <select v-model="selectedMuseumRoot" class="select" style="width: 170px">
        <option v-for="rf in vocabStore.rootFamilies" :key="rf.id" :value="rf.id">
          词根 {{ rf.id }} ({{ rf.meaningZh }})
        </option>
      </select>
    </div>
    <div class="museum-split">
      <div class="museum-col">
        <div class="col-label">📜 历史词源演变 (Historical Etymology)</div>
        <div class="timeline-row">
          <div v-for="st in activeExhibit.stages" :key="st.era" class="timeline-node">
            <div class="era">{{ st.language }}</div>
            <div class="form">{{ st.form }}</div>
            <div class="gloss">{{ st.gloss }}</div>
          </div>
        </div>
      </div>
      <div class="museum-col mnemonic-col">
        <div class="col-label">💡 联想记忆角 (独立存储，非词源)</div>
        <p>{{ activeExhibit.mnemonicExample }}</p>
      </div>
    </div>
  </div>

  <!-- 5. ROOT FOREST HUD -->
  <div v-else-if="vocabStore.activeScene === 'root_forest'" class="scene-hud glass-panel">
    <div class="hud-title">🌳 词根森林 · 点击词根树干快速定位 <span class="v-badge badge-seed">11 个核心词根种子</span></div>
    <div class="hud-matches">
      <button
        v-for="rf in vocabStore.rootFamilies"
        :key="rf.id"
        class="chip active"
        @click="jumpWord(rf.members[0])"
      >
        {{ rf.id }}「{{ rf.meaningZh }}」({{ rf.members.length }})
      </button>
    </div>
  </div>

  <!-- 6. TOEIC BUSINESS CITY HUD -->
  <div v-else-if="vocabStore.activeScene === 'toeic_city'" class="scene-hud glass-panel">
    <div class="hud-title"><Compass :size="13" /> TOEIC 商务城市 · 点击建筑传送至对应职场街区</div>
    <div class="hud-matches">
      <button
        v-for="dist in TOEIC_CITY_DISTRICTS"
        :key="dist.id"
        class="chip active"
        :style="{ borderColor: dist.color }"
        @click="focusDistrict(dist)"
      >
        {{ dist.icon }} {{ dist.nameZh }}
      </button>
    </div>
  </div>

  <!-- 7. FORGETTING MONSTER ARENA HUD -->
  <div v-else-if="vocabStore.activeScene === 'monster_arena'" class="scene-hud glass-panel monster-hud">
    <div class="hud-head">
      <div class="hud-title">
        <Swords :size="14" /> 遗忘怪兽竞技场 · 错词与待复习词实战
      </div>
      <div class="hp-wrap">
        <span>BOSS HP {{ monsterHp }}/{{ monsterMaxHp }}</span>
        <div class="hp-bar"><div class="hp-fill" :style="{ width: `${monsterHp}%` }"></div></div>
        <span class="combo-tag">Combo x{{ comboCount }}</span>
      </div>
    </div>

    <div class="battle-log">
      <ShieldAlert :size="13" /> {{ battleLog }}
    </div>

    <div v-if="!currentQuestion" class="battle-start">
      <button class="btn btn-primary" @click="generateMonsterQuestion">
        <Sparkles :size="13" /> 召唤遗忘怪兽 · 开始对战
      </button>
    </div>

    <div v-else class="battle-question">
      <div class="q-prompt">{{ currentQuestion.prompt }}</div>
      <div v-if="currentQuestion.mode === 'relation_choice'" class="q-options">
        <button
          v-for="opt in currentQuestion.options"
          :key="opt"
          class="btn"
          @click="submitMonsterAnswer(opt)"
        >
          {{ opt }}
        </button>
      </div>
      <form v-else class="q-spelling" @submit.prevent="submitMonsterAnswer(spellingAnswerInput)">
        <button type="button" class="btn" @click="speakWord(currentQuestion.targetId)">
          <Volume2 :size="13" /> 重听单词
        </button>
        <input
          v-model="spellingAnswerInput"
          class="input"
          placeholder="输入你听到的英文拼写..."
          autocomplete="off"
        />
        <button type="submit" class="btn btn-primary"><CheckCircle2 :size="13" /> 发射攻击</button>
      </form>
    </div>
  </div>
</template>

<style scoped>
.scene-hud {
  position: absolute;
  bottom: 14px;
  left: 50%;
  transform: translateX(-50%);
  width: min(740px, calc(100% - 28px));
  padding: 10px 14px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.hud-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.hud-title {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 700;
  font-size: 13px;
}
.hud-btns {
  display: flex;
  gap: 6px;
}
.affix-selectors {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.affix-selectors label {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 11px;
  color: var(--text-secondary);
}
.hud-matches {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}
.match-label {
  font-size: 11px;
  color: var(--text-secondary);
}
.diff-compare {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  flex-wrap: wrap;
}
.diff-word {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 6px 12px;
  border-radius: 9px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid var(--border-subtle);
  cursor: pointer;
}
.mini-btn {
  background: none;
  border: none;
  color: var(--accent-blue);
  cursor: pointer;
  margin-right: 6px;
}
.diff-char {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 18px;
  font-weight: 700;
  padding: 0 2px;
  border-radius: 4px;
}
.char-same {
  color: #e2e8f0;
}
.char-changed {
  color: #fde047;
  background: rgba(234, 179, 8, 0.22);
}
.char-added {
  color: #4ade80;
  background: rgba(34, 197, 94, 0.22);
}
.char-removed {
  color: #fca5a5;
  background: rgba(239, 68, 68, 0.22);
}
.vs-badge {
  font-size: 11px;
  color: #d8b4fe;
  padding: 3px 8px;
  border-radius: 99px;
  background: rgba(168, 85, 247, 0.2);
}
.quiz-banner {
  font-size: 12px;
  padding: 5px 9px;
  border-radius: 7px;
  background: rgba(59, 130, 246, 0.18);
  color: #bfdbfe;
}
.museum-split {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 10px;
}
.museum-col {
  background: rgba(15, 23, 42, 0.7);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 8px;
}
.mnemonic-col {
  border-color: rgba(234, 179, 8, 0.35);
}
.col-label {
  font-size: 11px;
  font-weight: 700;
  color: var(--accent-blue);
  margin-bottom: 6px;
}
.timeline-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.timeline-node {
  background: rgba(30, 41, 59, 0.7);
  border-radius: 6px;
  padding: 5px 6px;
}
.timeline-node .era {
  font-size: 10px;
  color: #fbbf24;
}
.timeline-node .form {
  font-size: 11px;
  font-weight: 700;
  margin: 2px 0;
}
.timeline-node .gloss {
  font-size: 10px;
  color: var(--text-secondary);
}
.monster-hud {
  border-color: rgba(244, 63, 94, 0.55);
}
.hp-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
}
.hp-bar {
  width: 120px;
  height: 9px;
  background: rgba(15, 23, 42, 0.9);
  border-radius: 99px;
  overflow: hidden;
  border: 1px solid rgba(244, 63, 94, 0.45);
}
.hp-fill {
  height: 100%;
  background: linear-gradient(90deg, #e11d48, #fb7185);
  transition: width 0.25s ease;
}
.combo-tag {
  color: #fde047;
  font-weight: 700;
}
.battle-log {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #fecdd3;
}
.battle-question {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.q-prompt {
  font-size: 12px;
  font-weight: 600;
}
.q-options {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.q-spelling {
  display: flex;
  gap: 6px;
}
</style>
