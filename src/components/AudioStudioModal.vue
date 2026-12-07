<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Volume2, Square, Play, Mic, Headphones, X, Subtitles } from 'lucide-vue-next'
import { useVocabStore } from '@/stores/vocabStore'
import { useLearningStore } from '@/stores/learningStore'
import { speechService, type RecognitionResultPayload, type VoiceOption } from '@/services/speechService'

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'focus-word', wordId: string): void
}>()

const vocabStore = useVocabStore()
const learningStore = useLearningStore()

const voices = ref<VoiceOption[]>([])
const isPlayingPlaylist = ref(false)
const currentPlaylistWord = ref<string>('')
const currentPlaylistIdx = ref(0)

// Listening discrimination state
const listenQuestion = ref<{ target: string; options: string[] } | null>(null)
const listenFeedback = ref('')

// Speaking practice state
const speakTarget = ref(vocabStore.selectedWord?.word || 'accomplish')
const isRecognizing = ref(false)
const recognitionResult = ref<RecognitionResultPayload | null>(null)
const recognitionError = ref('')

function loadVoices() {
  voices.value = speechService.getEnglishVoices()
}

onMounted(() => {
  loadVoices()
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = loadVoices
  }
})

const playlistWords = computed(() => {
  const nodes = vocabStore.sceneNodes.slice(0, 40)
  return nodes.map((n) => n.id)
})

const currentWordObj = computed(() => vocabStore.wordMap.get(currentPlaylistWord.value) || null)

function updatePref(patch: Record<string, unknown>) {
  learningStore.updatePreferences(patch)
}

function startContinuous() {
  const list = playlistWords.value
  if (!list.length) return
  isPlayingPlaylist.value = true
  speechService.startContinuousReading(list, {
    voiceName: learningStore.preferences.speechVoiceName,
    accent: learningStore.preferences.speechAccent,
    rate: learningStore.preferences.speechRate,
    repeatCount: learningStore.preferences.speechRepeatCount,
    onItemStart: (text, idx) => {
      currentPlaylistWord.value = text
      currentPlaylistIdx.value = idx + 1
      vocabStore.selectWord(text)
    },
    onEnd: () => {
      isPlayingPlaylist.value = false
    }
  })
}

function stopContinuous() {
  speechService.stop()
  isPlayingPlaylist.value = false
}

function nextListeningQuiz() {
  const spellingPairs = vocabStore.edges.filter((e) => e.type === 'spelling_similar')
  const edge = spellingPairs[Math.floor(Math.random() * Math.max(spellingPairs.length, 1))]
  const target = edge ? edge.source : vocabStore.words[0]?.id || 'abandon'
  const options = [target]
  if (edge) options.push(edge.target)
  while (options.length < 4 && vocabStore.words.length >= 4) {
    const cand = vocabStore.words[Math.floor(Math.random() * vocabStore.words.length)].id
    if (!options.includes(cand)) options.push(cand)
  }
  options.sort(() => Math.random() - 0.5)
  listenQuestion.value = { target, options }
  listenFeedback.value = '正在朗读，请根据读音选择正确单词...'
  speechService.speak(target, {
    voiceName: learningStore.preferences.speechVoiceName,
    accent: learningStore.preferences.speechAccent,
    rate: learningStore.preferences.speechRate,
    repeatCount: learningStore.preferences.speechRepeatCount
  })
}

async function submitListeningChoice(choice: string) {
  if (!listenQuestion.value) return
  const ok = choice === listenQuestion.value.target
  listenFeedback.value = ok
    ? `✅ 听力辨析正确！目标词：${listenQuestion.value.target}`
    : `❌ 误选为 ${choice}，正确单词为 ${listenQuestion.value.target}`
  await learningStore.recordReview({
    wordId: listenQuestion.value.target,
    dimension: 'listening',
    grade: ok ? 'good' : 'again',
    sceneId: vocabStore.activeScene,
    confusedWithWordId: ok ? undefined : choice
  })
}

function startSpeakingMatch() {
  recognitionError.value = ''
  recognitionResult.value = null
  isRecognizing.value = true
  speechService.listenAndMatch(speakTarget.value, learningStore.preferences.speechAccent, {
    onResult: async (res) => {
      recognitionResult.value = res
      if (vocabStore.wordMap.has(speakTarget.value.toLowerCase())) {
        await learningStore.recordReview({
          wordId: speakTarget.value.toLowerCase(),
          dimension: 'speaking',
          grade: res.matchScore >= 90 ? 'easy' : res.matchScore >= 70 ? 'good' : 'again',
          sceneId: vocabStore.activeScene
        })
      }
    },
    onError: (err) => {
      recognitionError.value = err
    },
    onEnd: () => {
      isRecognizing.value = false
    }
  })
}
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-shell">
      <div class="modal-header">
        <h3><Headphones :size="16" style="vertical-align: -2px" /> 声音实验室 · 语音朗读 / 听力辨析 / 口语匹配</h3>
        <button class="btn btn-sm" @click="emit('close')"><X :size="14" /></button>
      </div>

      <div class="modal-body audio-grid">
        <!-- Settings Card -->
        <section class="panel-card">
          <h4>语音参数与字幕设置</h4>
          <div class="form-grid">
            <label>
              <span>口音偏好</span>
              <select
                class="select"
                :value="learningStore.preferences.speechAccent"
                @change="updatePref({ speechAccent: ($event.target as HTMLSelectElement).value })"
              >
                <option value="en-US">美式英语 (en-US)</option>
                <option value="en-GB">英式英语 (en-GB)</option>
                <option value="all">全部设备英语发音</option>
              </select>
            </label>
            <label>
              <span>指定设备语音 ({{ voices.length }} 个英语声库)</span>
              <select
                class="select"
                :value="learningStore.preferences.speechVoiceName"
                @change="updatePref({ speechVoiceName: ($event.target as HTMLSelectElement).value })"
              >
                <option value="">自动匹配口音</option>
                <option v-for="v in voices" :key="v.name" :value="v.name">
                  [{{ v.accentTag }}] {{ v.name }} ({{ v.lang }})
                </option>
              </select>
            </label>
            <label>
              <span>语速调节: {{ learningStore.preferences.speechRate.toFixed(1) }}x</span>
              <input
                type="range"
                min="0.5"
                max="1.8"
                step="0.1"
                :value="learningStore.preferences.speechRate"
                @input="updatePref({ speechRate: Number(($event.target as HTMLInputElement).value) })"
              />
            </label>
            <label>
              <span>单词重复朗读次数: {{ learningStore.preferences.speechRepeatCount }} 次</span>
              <input
                type="range"
                min="1"
                max="5"
                step="1"
                :value="learningStore.preferences.speechRepeatCount"
                @input="updatePref({ speechRepeatCount: Number(($event.target as HTMLInputElement).value) })"
              />
            </label>
            <label>
              <span><Subtitles :size="12" /> 中英字幕模式</span>
              <select
                class="select"
                :value="learningStore.preferences.subtitleMode"
                @change="updatePref({ subtitleMode: ($event.target as HTMLSelectElement).value })"
              >
                <option value="bilingual">中英双语字幕</option>
                <option value="en">仅英文字幕</option>
                <option value="zh">仅中文释义</option>
                <option value="none">盲听模式 (隐藏字幕)</option>
              </select>
            </label>
          </div>
        </section>

        <!-- Continuous Reading -->
        <section class="panel-card">
          <h4>连续朗读队列 (当前场景前 {{ playlistWords.length }} 词)</h4>
          <div class="row-actions">
            <button v-if="!isPlayingPlaylist" class="btn btn-primary" @click="startContinuous">
              <Play :size="13" /> 开始连续朗读
            </button>
            <button v-else class="btn btn-danger" @click="stopContinuous">
              <Square :size="13" /> 停止朗读
            </button>
            <span v-if="currentPlaylistWord" class="now-playing">
              正在朗读 ({{ currentPlaylistIdx }}/{{ playlistWords.length }}):
              <strong v-if="learningStore.preferences.subtitleMode !== 'none' && learningStore.preferences.subtitleMode !== 'zh'">
                {{ currentPlaylistWord }}
              </strong>
              <span v-else>[字幕已隐藏]</span>
            </span>
          </div>
          <div v-if="currentWordObj && learningStore.preferences.subtitleMode !== 'none'" class="subtitle-box">
            <div v-if="learningStore.preferences.subtitleMode !== 'zh'" class="sub-en">{{ currentWordObj.word }}</div>
            <div v-if="learningStore.preferences.subtitleMode !== 'en'" class="sub-zh">
              {{ currentWordObj.senses[0]?.meaningZh || currentWordObj.topics.join(' / ') || '可在校对台补充中文释义' }}
            </div>
          </div>
        </section>

        <!-- Listening Discrimination -->
        <section class="panel-card">
          <h4>听力辨析训练 (含近形干扰词)</h4>
          <div class="row-actions">
            <button class="btn btn-primary" @click="nextListeningQuiz">
              <Volume2 :size="13" /> 播放新听力题
            </button>
            <button
              v-if="listenQuestion"
              class="btn"
              @click="speechService.speak(listenQuestion.target, { accent: learningStore.preferences.speechAccent, rate: learningStore.preferences.speechRate })"
            >
              再听一遍
            </button>
          </div>
          <p v-if="listenFeedback" class="feedback-line">{{ listenFeedback }}</p>
          <div v-if="listenQuestion" class="option-grid">
            <button
              v-for="opt in listenQuestion.options"
              :key="opt"
              class="btn"
              @click="submitListeningChoice(opt)"
            >
              {{ opt }}
            </button>
          </div>
        </section>

        <!-- Speaking Practice -->
        <section class="panel-card">
          <h4>口语跟读练习 (浏览器 SpeechRecognition)</h4>
          <p class="disclaimer-box">
            ⚠️ 说明：本功能通过浏览器内置语音识别计算<strong>转写文本单词匹配度</strong>，用于辅助口语练习，<strong>不等同于专业音素级发音评分</strong>。
          </p>
          <div class="row-actions">
            <input v-model="speakTarget" class="input" placeholder="输入或选择练习单词/短句" />
            <button class="btn" @click="speechService.speak(speakTarget, { accent: learningStore.preferences.speechAccent })">
              <Volume2 :size="13" /> 示范
            </button>
            <button
              class="btn"
              :class="isRecognizing ? 'btn-danger' : 'btn-primary'"
              @click="isRecognizing ? speechService.stopListening() : startSpeakingMatch()"
            >
              <Mic :size="13" /> {{ isRecognizing ? '停止' : '开始跟读' }}
            </button>
          </div>
          <div v-if="recognitionResult" class="match-result">
            <div>识别文本：<strong>{{ recognitionResult.transcript }}</strong></div>
            <div>单词匹配度：<strong class="score-hi">{{ recognitionResult.matchScore }}%</strong></div>
            <div class="small-note">{{ recognitionResult.disclaimer }}</div>
          </div>
          <div v-if="recognitionError" class="err-line">{{ recognitionError }}</div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.audio-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
.panel-card {
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  padding: 13px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.panel-card h4 {
  font-size: 13px;
  color: var(--accent-blue);
}
.form-grid {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.form-grid label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
  color: var(--text-secondary);
}
.row-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.now-playing {
  font-size: 12px;
  color: #bae6fd;
}
.subtitle-box {
  background: rgba(6, 9, 20, 0.78);
  border: 1px solid var(--border-accent);
  border-radius: 9px;
  padding: 10px 12px;
  text-align: center;
}
.sub-en {
  font-size: 20px;
  font-weight: 800;
}
.sub-zh {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 3px;
}
.option-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.feedback-line {
  font-size: 12px;
  color: #fde047;
}
.disclaimer-box {
  font-size: 11px;
  color: #fde68a;
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.35);
  border-radius: 8px;
  padding: 7px 9px;
}
.match-result {
  background: rgba(14, 116, 144, 0.18);
  border: 1px solid rgba(6, 182, 212, 0.45);
  border-radius: 8px;
  padding: 9px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.score-hi {
  color: #67e8f9;
  font-size: 16px;
}
.small-note {
  font-size: 10px;
  color: var(--text-secondary);
}
.err-line {
  font-size: 11px;
  color: #fca5a5;
}
@media (max-width: 760px) {
  .audio-grid {
    grid-template-columns: 1fr;
  }
}
</style>
