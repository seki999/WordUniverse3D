<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Volume2, Mic, CheckCircle2, XCircle, RotateCcw, ChevronRight, Award } from 'lucide-vue-next'
import type { StudyGroup } from '@/types/studyGroup'
import type { MasteryDimension } from '@/types/learning'
import { useVocabStore } from '@/stores/vocabStore'
import { useLearningStore } from '@/stores/learningStore'
import { speechService, type RecognitionResultPayload } from '@/services/speechService'
import { analyzeAffixes } from '@/utils/linguistics'

export type QuizModeId =
  | 'listening'
  | 'spelling'
  | 'en_to_zh'
  | 'zh_to_en'
  | 'synonym_choice'
  | 'antonym_choice'
  | 'root_affix'
  | 'cloze'
  | 'speaking'

interface QuizQuestion {
  id: string
  wordId: string
  mode: QuizModeId
  dimension: MasteryDimension
  prompt: string
  hint?: string
  audioText?: string
  options?: string[]
  correctAnswer: string
  inputType: 'choice' | 'typing' | 'speaking'
}

const props = defineProps<{
  group: StudyGroup
  hasNextGroup: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'next-group'): void
  (e: 'completed', scorePercent: number): void
}>()

const vocabStore = useVocabStore()
const learningStore = useLearningStore()

const QUIZ_MODE_LABELS: Record<QuizModeId, string> = {
  listening: '听力辨析',
  spelling: '拼写测试',
  en_to_zh: '看英文选中文',
  zh_to_en: '看中文选英文',
  synonym_choice: '同义词选择',
  antonym_choice: '反义词选择',
  root_affix: '词根词缀组合',
  cloze: '例句填空',
  speaking: '口语朗读'
}

const groupWords = computed(() =>
  props.group.wordIds.map((id) => vocabStore.wordMap.get(id)).filter((w): w is NonNullable<typeof w> => Boolean(w))
)

const availableModes = computed<QuizModeId[]>(() => {
  const modes: QuizModeId[] = ['listening', 'spelling']
  const wordsWithZh = groupWords.value.filter((w) => w.senses.some((s) => s.meaningZh.trim()))
  if (wordsWithZh.length >= 2) {
    modes.unshift('en_to_zh', 'zh_to_en')
  }
  const wordsWithEx = groupWords.value.filter((w) => {
    const det = vocabStore.getWordDetail(w.id)
    return (
      det?.examples?.some((ex) => ex.en.toLowerCase().includes(w.word.toLowerCase())) ||
      w.senses.some((s) => s.exampleEn?.toLowerCase().includes(w.word.toLowerCase()))
    )
  })
  if (wordsWithEx.length >= 1) modes.push('cloze')
  if (props.group.category === 'synonym' || props.group.relations.some((r) => r.type === 'synonym' || r.type === 'near_synonym')) {
    modes.push('synonym_choice')
  }
  if (props.group.category === 'antonym' || props.group.relations.some((r) => r.type === 'antonym')) {
    modes.push('antonym_choice')
  }
  if (props.group.category === 'root_affix' || props.group.category === 'derivation') {
    modes.push('root_affix')
  }
  modes.push('speaking')
  return modes
})

const selectedMode = ref<'auto' | QuizModeId>('auto')
const questions = ref<QuizQuestion[]>([])
const currentIdx = ref(0)
const typingAnswer = ref('')
const feedback = ref<{ ok: boolean; text: string } | null>(null)
const correctCount = ref(0)
const finished = ref(false)
const isListeningMic = ref(false)
const speakingResult = ref<RecognitionResultPayload | null>(null)
const speakingError = ref('')

function pickDistractorWords(exclude: string[], count: number): string[] {
  const pool = [...props.group.wordIds.filter((id) => !exclude.includes(id))]
  while (pool.length < count && vocabStore.words.length > exclude.length) {
    const cand = vocabStore.words[Math.floor(Math.random() * vocabStore.words.length)].id
    if (!exclude.includes(cand) && !pool.includes(cand)) pool.push(cand)
  }
  return pool.sort(() => Math.random() - 0.5).slice(0, count)
}

function generateQuestions() {
  const list: QuizQuestion[] = []
  const words = groupWords.value.slice(0, 10)
  const modesPool = selectedMode.value === 'auto' ? availableModes.value.filter((m) => m !== 'speaking') : [selectedMode.value]

  words.forEach((w, idx) => {
    const mode = modesPool[idx % Math.max(modesPool.length, 1)] || 'listening'

    if (mode === 'en_to_zh' && w.senses[0]?.meaningZh) {
      const correctZh = w.senses[0].meaningZh
      const distractorZhs = groupWords.value
        .filter((o) => o.id !== w.id && o.senses[0]?.meaningZh)
        .map((o) => o.senses[0].meaningZh)
        .slice(0, 3)
      if (distractorZhs.length >= 1) {
        list.push({
          id: `q_${idx}`,
          wordId: w.id,
          mode,
          dimension: 'meaning',
          prompt: `请选择「${w.word}」的正确中文释义：`,
          audioText: w.word,
          options: [correctZh, ...distractorZhs].sort(() => Math.random() - 0.5),
          correctAnswer: correctZh,
          inputType: 'choice'
        })
        return
      }
    }

    if (mode === 'zh_to_en' && w.senses[0]?.meaningZh) {
      const dist = pickDistractorWords([w.id], 3)
      list.push({
        id: `q_${idx}`,
        wordId: w.id,
        mode,
        dimension: 'meaning',
        prompt: `请选择符合中文释义「${w.senses[0].pos} ${w.senses[0].meaningZh}」的英语单词：`,
        options: [w.word, ...dist].sort(() => Math.random() - 0.5),
        correctAnswer: w.word,
        inputType: 'choice'
      })
      return
    }

    if (mode === 'cloze') {
      const detEx = vocabStore
        .getWordDetail(w.id)
        ?.examples?.find((ex) => ex.en.toLowerCase().includes(w.word.toLowerCase()))
      const exEn = detEx?.en || w.senses[0]?.exampleEn
      const exZh = detEx?.zh || w.senses[0]?.exampleZh
      if (exEn) {
        const masked = exEn.replace(new RegExp(w.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '______')
        const dist = pickDistractorWords([w.id], 3)
        list.push({
          id: `q_${idx}`,
          wordId: w.id,
          mode,
          dimension: 'context',
          prompt: `例句填空：${masked}`,
          hint: exZh,
          options: [w.word, ...dist].sort(() => Math.random() - 0.5),
          correctAnswer: w.word,
          inputType: 'choice'
        })
        return
      }
    }

    if (mode === 'synonym_choice') {
      const rel = props.group.relations.find(
        (r) => (r.type === 'synonym' || r.type === 'near_synonym') && (r.source === w.id || r.target === w.id)
      )
      const partner = rel ? (rel.source === w.id ? rel.target : rel.source) : props.group.wordIds.find((id) => id !== w.id)
      if (partner) {
        const dist = pickDistractorWords([w.id, partner], 3)
        list.push({
          id: `q_${idx}`,
          wordId: w.id,
          mode,
          dimension: 'meaning',
          prompt: `选出与「${w.word}」在本组中互为同/近义关联的单词：`,
          audioText: w.word,
          options: [partner, ...dist].sort(() => Math.random() - 0.5),
          correctAnswer: partner,
          inputType: 'choice'
        })
        return
      }
    }

    if (mode === 'antonym_choice') {
      const rel = props.group.relations.find((r) => r.type === 'antonym' && (r.source === w.id || r.target === w.id))
      const partner = rel ? (rel.source === w.id ? rel.target : rel.source) : props.group.wordIds.find((id) => id !== w.id)
      if (partner) {
        const dist = pickDistractorWords([w.id, partner], 3)
        list.push({
          id: `q_${idx}`,
          wordId: w.id,
          mode,
          dimension: 'meaning',
          prompt: `选出「${w.word}」的反义词：`,
          audioText: w.word,
          options: [partner, ...dist].sort(() => Math.random() - 0.5),
          correctAnswer: partner,
          inputType: 'choice'
        })
        return
      }
    }

    if (mode === 'root_affix') {
      const aff = analyzeAffixes(w.word)
      const partsLabel = [aff.prefix ? `${aff.prefix}-` : '', aff.stem, aff.suffix ? `-${aff.suffix}` : '']
        .filter(Boolean)
        .join(' + ')
      const dist = pickDistractorWords([w.id], 3)
      list.push({
        id: `q_${idx}`,
        wordId: w.id,
        mode,
        dimension: 'root',
        prompt: `根据构词拆解「${partsLabel}」选出对应单词：`,
        hint: props.group.focusMeta?.rootId ? `词根提示：-${props.group.focusMeta.rootId}-（${props.group.focusMeta.rootMeaningZh || ''}）` : undefined,
        options: [w.word, ...dist].sort(() => Math.random() - 0.5),
        correctAnswer: w.word,
        inputType: 'choice'
      })
      return
    }

    if (mode === 'speaking') {
      list.push({
        id: `q_${idx}`,
        wordId: w.id,
        mode: 'speaking',
        dimension: 'speaking',
        prompt: `请点击麦克风大声朗读单词「${w.word}」：`,
        hint: '通过浏览器语音识别计算转写文本匹配度，非专业音素级发音评分',
        audioText: w.word,
        correctAnswer: w.word,
        inputType: 'speaking'
      })
      return
    }

    if (mode === 'spelling') {
      list.push({
        id: `q_${idx}`,
        wordId: w.id,
        mode: 'spelling',
        dimension: 'spelling',
        prompt: `听音拼写测试（首字母 ${w.word[0]}…，共 ${w.word.length} 个字符）：`,
        hint: w.senses[0]?.meaningZh || props.group.titleZh,
        audioText: w.word,
        correctAnswer: w.word,
        inputType: 'typing'
      })
      return
    }

    // Default: Listening discrimination
    const dist = pickDistractorWords([w.id], 3)
    list.push({
      id: `q_${idx}`,
      wordId: w.id,
      mode: 'listening',
      dimension: 'listening',
      prompt: '请点击播放发音，选出你听到的正确单词：',
      audioText: w.word,
      options: [w.word, ...dist].sort(() => Math.random() - 0.5),
      correctAnswer: w.word,
      inputType: 'choice'
    })
  })

  questions.value = list
  currentIdx.value = 0
  correctCount.value = 0
  finished.value = false
  feedback.value = null
  typingAnswer.value = ''
  speakingResult.value = null
  speakingError.value = ''
}

watch([() => props.group.groupId, selectedMode], generateQuestions, { immediate: true })

const currentQuestion = computed(() => questions.value[currentIdx.value] || null)
const finalScorePercent = computed(() =>
  questions.value.length ? Math.round((correctCount.value / questions.value.length) * 100) : 0
)

function playCurrentAudio() {
  if (!currentQuestion.value?.audioText) return
  speechService.speak(currentQuestion.value.audioText, {
    accent: learningStore.preferences.speechAccent,
    rate: learningStore.preferences.speechRate,
    repeatCount: 1
  })
}

async function submitAnswer(userAnswer: string) {
  if (!currentQuestion.value || feedback.value) return
  const q = currentQuestion.value
  const ok = userAnswer.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase()
  if (ok) correctCount.value++

  feedback.value = {
    ok,
    text: ok ? `回答正确！答案：${q.correctAnswer}` : `回答有误，正确答案是：${q.correctAnswer}`
  }

  await learningStore.recordReview({
    wordId: q.wordId,
    dimension: q.dimension,
    grade: ok ? 'good' : 'again',
    sceneId: `group_${props.group.category}`,
    confusedWithWordId: !ok && q.inputType === 'choice' ? userAnswer : undefined
  })
}

function startSpeakingCheck() {
  if (!currentQuestion.value) return
  speakingError.value = ''
  speakingResult.value = null
  isListeningMic.value = true
  const q = currentQuestion.value

  speechService.listenAndMatch(q.correctAnswer, learningStore.preferences.speechAccent, {
    onResult: async (res) => {
      speakingResult.value = res
      const ok = res.matchScore >= 75
      if (ok) correctCount.value++
      feedback.value = {
        ok,
        text: `识别结果「${res.transcript}」，文本匹配度 ${res.matchScore}%（${res.disclaimer}）`
      }
      await learningStore.recordReview({
        wordId: q.wordId,
        dimension: 'speaking',
        grade: res.matchScore >= 90 ? 'easy' : ok ? 'good' : 'again',
        sceneId: `group_${props.group.category}`
      })
    },
    onError: (err) => {
      speakingError.value = err
    },
    onEnd: () => {
      isListeningMic.value = false
    }
  })
}

async function nextQuestion() {
  if (currentIdx.value + 1 < questions.value.length) {
    currentIdx.value++
    feedback.value = null
    typingAnswer.value = ''
    speakingResult.value = null
    speakingError.value = ''
  } else {
    finished.value = true
    const score = finalScorePercent.value
    await learningStore.recordGroupQuizResult(
      props.group.groupId,
      props.group.category,
      props.group.wordIds,
      score
    )
    emit('completed', score)
  }
}
</script>

<template>
  <section class="quiz-shell">
    <div class="quiz-header">
      <div>
        <h3>本组综合测验 · {{ group.titleZh }}</h3>
        <span class="q-sub">每题实时更新 7 维掌握度、间隔重复周期与错词本</span>
      </div>
      <div class="mode-pills">
        <button class="chip" :class="{ active: selectedMode === 'auto' }" @click="selectedMode = 'auto'">
          智能混考
        </button>
        <button
          v-for="m in availableModes"
          :key="m"
          class="chip"
          :class="{ active: selectedMode === m }"
          @click="selectedMode = m"
        >
          {{ QUIZ_MODE_LABELS[m] }}
        </button>
      </div>
    </div>

    <!-- Finished Summary -->
    <div v-if="finished" class="quiz-summary">
      <Award :size="40" class="award-icon" />
      <h2>测验完成！正确率 {{ finalScorePercent }}%</h2>
      <p>
        答对 {{ correctCount }} / {{ questions.length }} 题，已自动保存本组进度与所有单词的 SRS 复习计划。
      </p>
      <div class="sum-actions">
        <button class="btn" @click="generateQuestions">
          <RotateCcw :size="13" /> 再测一遍
        </button>
        <button class="btn" @click="emit('close')">返回本组学习卡片</button>
        <button v-if="hasNextGroup" class="btn btn-primary" @click="emit('next-group')">
          直接进入下一组 <ChevronRight :size="14" />
        </button>
      </div>
    </div>

    <!-- Active Question Card -->
    <div v-else-if="currentQuestion" class="quiz-card">
      <div class="q-progress">
        <span class="q-badge">{{ QUIZ_MODE_LABELS[currentQuestion.mode] }}</span>
        <span>第 {{ currentIdx + 1 }} / {{ questions.length }} 题</span>
      </div>

      <div class="q-prompt">{{ currentQuestion.prompt }}</div>
      <div v-if="currentQuestion.hint" class="q-hint">{{ currentQuestion.hint }}</div>

      <div v-if="currentQuestion.audioText" class="q-audio">
        <button class="btn btn-primary" @click="playCurrentAudio">
          <Volume2 :size="14" /> 播放发音
        </button>
      </div>

      <!-- Choice Question -->
      <div v-if="currentQuestion.inputType === 'choice'" class="choice-grid">
        <button
          v-for="opt in currentQuestion.options"
          :key="opt"
          class="choice-btn"
          :disabled="Boolean(feedback)"
          :class="{
            correct: feedback && opt === currentQuestion.correctAnswer,
            wrong: feedback && !feedback.ok && opt !== currentQuestion.correctAnswer
          }"
          @click="submitAnswer(opt)"
        >
          {{ opt }}
        </button>
      </div>

      <!-- Typing Question -->
      <form
        v-else-if="currentQuestion.inputType === 'typing'"
        class="typing-form"
        @submit.prevent="submitAnswer(typingAnswer)"
      >
        <input
          v-model="typingAnswer"
          class="input"
          :disabled="Boolean(feedback)"
          placeholder="输入你听到的英文拼写..."
          autocomplete="off"
        />
        <button type="submit" class="btn btn-primary" :disabled="Boolean(feedback)">提交拼写</button>
      </form>

      <!-- Speaking Question -->
      <div v-else class="speaking-box">
        <button
          class="btn"
          :class="isListeningMic ? 'btn-danger' : 'btn-primary'"
          :disabled="Boolean(feedback)"
          @click="isListeningMic ? speechService.stopListening() : startSpeakingCheck()"
        >
          <Mic :size="14" /> {{ isListeningMic ? '正在聆听，点击停止' : '点击麦克风开始朗读' }}
        </button>
        <div v-if="speakingError" class="speak-err">{{ speakingError }}</div>
      </div>

      <!-- Feedback & Next -->
      <div v-if="feedback" class="feedback-bar" :class="feedback.ok ? 'ok' : 'bad'">
        <div class="fb-left">
          <CheckCircle2 v-if="feedback.ok" :size="16" />
          <XCircle v-else :size="16" />
          <span>{{ feedback.text }}</span>
        </div>
        <button class="btn btn-primary btn-sm" @click="nextQuestion">
          {{ currentIdx + 1 < questions.length ? '下一题' : '查看测验结果' }} <ChevronRight :size="13" />
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.quiz-shell {
  background: #ffffff;
  border: 1px solid var(--border-subtle);
  border-radius: 16px;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-shadow: 0 6px 24px rgba(15, 23, 42, 0.05);
}
.quiz-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}
.quiz-header h3 {
  font-size: 16px;
  font-weight: 800;
}
.q-sub {
  font-size: 11px;
  color: var(--text-secondary);
}
.mode-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.quiz-card {
  background: #f8fafc;
  border: 1px solid var(--border-subtle);
  border-radius: 14px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  align-items: center;
  text-align: center;
}
.q-progress {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  color: var(--text-secondary);
}
.q-badge {
  background: #e0f2fe;
  color: #0369a1;
  font-weight: 700;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
}
.q-prompt {
  font-size: 17px;
  font-weight: 700;
  color: #0f172a;
}
.q-hint {
  font-size: 12px;
  color: var(--text-secondary);
}
.choice-grid {
  width: min(760px, 100%);
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.choice-btn {
  padding: 12px 14px;
  border-radius: 10px;
  border: 1.5px solid var(--border-subtle);
  background: #ffffff;
  color: #0f172a;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.14s ease;
}
.choice-btn:hover:not(:disabled) {
  border-color: #0284c7;
  background: #f0f9ff;
}
.choice-btn.correct {
  border-color: #16a34a;
  background: #dcfce7;
  color: #15803d;
}
.typing-form {
  width: min(440px, 100%);
  display: flex;
  gap: 8px;
}
.speaking-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.speak-err {
  font-size: 12px;
  color: #b91c1c;
}
.feedback-bar {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  flex-wrap: wrap;
}
.feedback-bar.ok {
  background: #dcfce7;
  color: #15803d;
}
.feedback-bar.bad {
  background: #fee2e2;
  color: #b91c1c;
}
.fb-left {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}
.quiz-summary {
  padding: 28px 16px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.award-icon {
  color: #16a34a;
}
.sum-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
  margin-top: 8px;
}
@media (max-width: 600px) {
  .choice-grid {
    grid-template-columns: 1fr;
  }
}
</style>
