<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  Play,
  Pause,
  Square,
  SkipBack,
  SkipForward,
  Repeat,
  RotateCcw,
  Box,
  FileText,
  ClipboardCheck,
  ChevronLeft,
  ChevronRight,
  History,
  Lightbulb,
  Volume2,
  ArrowDownCircle
} from 'lucide-vue-next'
import { useVocabStore } from '@/stores/vocabStore'
import { useLearningStore } from '@/stores/learningStore'
import { VERIFICATION_META } from '@/constants/relations'
import { ROOT_ETYMOLOGY_EXHIBITS } from '@/constants/morphology'
import { UniverseEngine } from '@/three/UniverseEngine'
import {
  speechService,
  type BilingualPhase,
  type BilingualQueueItem,
  type RichSpeechSegment
} from '@/services/speechService'
import LearningNavigation from './LearningNavigation.vue'
import ComparisonCard from './ComparisonCard.vue'
import GroupQuiz from './GroupQuiz.vue'

const emit = defineEmits<{
  (e: 'open-proofread', wordId: string): void
}>()

const vocabStore = useVocabStore()
const learningStore = useLearningStore()

const canvasHost = ref<HTMLElement | null>(null)
let engine: UniverseEngine | null = null

const group = computed(() => vocabStore.activeGroup)
const groupWords = computed(() =>
  (group.value?.wordIds || [])
    .map((id) => vocabStore.wordMap.get(id))
    .filter((w): w is NonNullable<typeof w> => Boolean(w))
)

const selectedWordId = ref<string | null>(null)
const showQuiz = ref(false)
const scrollContainerRef = ref<HTMLElement | null>(null)
const isReadingFullWord = ref(false)
const fullWordReadLabel = ref('')

const selectedWordNode = computed(() =>
  selectedWordId.value ? vocabStore.wordMap.get(selectedWordId.value) || null : null
)

const selectedWordContextSense = computed(() => {
  const w = selectedWordNode.value
  if (!w || !w.senses.length) return null
  const tp = (group.value?.focusMeta?.targetPos || '').toLowerCase()
  const norm = (p: string) => (p === 'vt.' || p === 'vi.' || p === 'v.' ? 'v.' : p === 'a.' ? 'adj.' : p.toLowerCase())
  if (tp) {
    const matched = w.senses.find((s) => norm(s.pos) === norm(tp))
    if (matched) return matched
  }
  return w.senses[0]
})

function scrollToWordCard(wordId: string) {
  nextTick(() => {
    const el = scrollContainerRef.value?.querySelector(`[data-word-card="${CSS.escape(wordId)}"]`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  })
}

async function toggleReadFullSelectedWord() {
  if (isReadingFullWord.value) {
    speechService.stopRichSequence()
    isReadingFullWord.value = false
    fullWordReadLabel.value = ''
    return
  }
  const w = selectedWordNode.value
  if (!w) return

  if (!vocabStore.v3DetailsLoaded) {
    await vocabStore.ensureV3DetailsLoaded()
  }
  const det = vocabStore.getWordDetail(w.id)
  const segs: RichSpeechSegment[] = []

  // 1. Word itself
  segs.push({ lang: 'en', text: w.word, label: '单词' })

  // 2. All senses (matching POS first): Chinese + English definitions
  const tp = (group.value?.focusMeta?.targetPos || '').toLowerCase()
  const norm = (p: string) => (p === 'vt.' || p === 'vi.' || p === 'v.' ? 'v.' : p === 'a.' ? 'adj.' : p.toLowerCase())
  const orderedSenses = tp
    ? [
        ...w.senses.filter((s) => norm(s.pos) === norm(tp)),
        ...w.senses.filter((s) => norm(s.pos) !== norm(tp))
      ]
    : w.senses

  orderedSenses.slice(0, 4).forEach((s, i) => {
    if (s.meaningZh) {
      segs.push({ lang: 'zh', text: `${s.meaningZh}`, label: `中文释义 ${i + 1}` })
    }
    if (s.meaningEn) {
      segs.push({ lang: 'en', text: s.meaningEn, label: `英文释义 ${i + 1}` })
    }
  })

  // 3. Collocations (EN + ZH)
  if (det?.collocations?.length) {
    det.collocations.slice(0, 4).forEach((c, i) => {
      segs.push({ lang: 'en', text: c.en, label: `固定搭配 ${i + 1}` })
      if (c.zh) segs.push({ lang: 'zh', text: c.zh, label: `搭配释义 ${i + 1}` })
    })
  }

  // 4. All 3 example sentences (EN + ZH)
  if (det?.examples?.length) {
    det.examples.slice(0, 3).forEach((ex, i) => {
      segs.push({ lang: 'en', text: ex.en, label: `例句 ${i + 1}` })
      if (ex.zh) segs.push({ lang: 'zh', text: ex.zh, label: `例句翻译 ${i + 1}` })
    })
  }

  // 5. Synonyms & Antonyms
  const syns = [...(det?.synonyms || []), ...(det?.nearSynonyms || [])].slice(0, 4).map((x) => x.word)
  if (syns.length) {
    segs.push({ lang: 'zh', text: '同近义词', label: '同近义词' })
    segs.push({ lang: 'en', text: syns.join(', '), label: '同近义词' })
  }
  const ants = (det?.antonyms || []).slice(0, 3).map((x) => x.word)
  if (ants.length) {
    segs.push({ lang: 'zh', text: '反义词', label: '反义词' })
    segs.push({ lang: 'en', text: ants.join(', '), label: '反义词' })
  }

  // 6. Historical etymology, memory method, business usage & grammar
  if (det?.etymology?.evolutionZh) {
    segs.push({ lang: 'zh', text: `历史词源：${det.etymology.evolutionZh}`, label: '历史词源' })
  }
  if (det?.contexts?.businessUsage) {
    segs.push({ lang: 'zh', text: det.contexts.businessUsage, label: '商务用法' })
  }
  if (det?.contexts?.grammarNotes) {
    segs.push({ lang: 'zh', text: det.contexts.grammarNotes, label: '语法说明' })
  }
  if (det?.contexts?.mnemonics?.[0]?.content) {
    segs.push({ lang: 'zh', text: det.contexts.mnemonics[0].content, label: '记忆方法' })
  }

  isReadingFullWord.value = true
  speechService.speakRichSequence(segs, {
    voiceName: learningStore.preferences.speechVoiceName,
    accent: learningStore.preferences.speechAccent,
    rate: learningStore.preferences.speechRate,
    onStep: (seg, idx, total) => {
      fullWordReadLabel.value = `${seg.label} (${idx + 1}/${total})`
    },
    onEnd: () => {
      isReadingFullWord.value = false
      fullWordReadLabel.value = ''
    }
  })
}

// Bilingual continuous player state (6-step: EN word -> ZH meaning -> EN coll -> ZH coll -> EN ex -> ZH ex)
const playerState = ref<'idle' | 'playing' | 'paused'>('idle')
const speakingWordId = ref<string | null>(null)
const speakingPhase = ref<BilingualPhase>('en_word')
const loopEnabled = ref(false)
const includeChinese = ref(true)

const PHASE_LABELS: Record<BilingualPhase, string> = {
  en_word: '英文单词',
  zh_meaning: '中文释义',
  en_coll: '英文搭配',
  zh_coll: '中文搭配',
  en_ex: '英文例句',
  zh_ex: '中文翻译'
}

const viewMode = computed({
  get: () => learningStore.preferences.learningViewMode,
  set: (v: '3d' | 'text') => learningStore.updatePreferences({ learningViewMode: v })
})

const autoAdvance = computed({
  get: () => learningStore.preferences.autoAdvanceAfterSpeech,
  set: (v: 'quiz' | 'next_group' | 'off') => learningStore.updatePreferences({ autoAdvanceAfterSpeech: v })
})

const etymologyExhibit = computed(() => {
  const rootId = group.value?.focusMeta?.rootId
  return rootId ? ROOT_ETYMOLOGY_EXHIBITS[rootId] || null : null
})

function mountOrUpdate3D() {
  if (viewMode.value !== '3d' || showQuiz.value || !group.value) {
    if (engine) {
      engine.dispose()
      engine = null
    }
    return
  }
  nextTick(() => {
    if (!canvasHost.value || !group.value) return
    if (!engine) {
      engine = new UniverseEngine(
        canvasHost.value,
        {
          onSelectWord: (wid) => {
            if (isReadingFullWord.value) {
              speechService.stopRichSequence()
              isReadingFullWord.value = false
              fullWordReadLabel.value = ''
            }
            selectedWordId.value = wid
            engine?.selectFocusedWord(wid, true)
            const w = vocabStore.wordMap.get(wid)
            if (w) {
              speechService.speak(w.word, {
                voiceName: learningStore.preferences.speechVoiceName,
                accent: learningStore.preferences.speechAccent,
                rate: learningStore.preferences.speechRate,
                repeatCount: 1
              })
            }
          }
        },
        learningStore.preferences.lowPerformanceMode
      )
    }
    engine.loadFocusedGroup(group.value, vocabStore.wordMap, selectedWordId.value)
  })
}

watch(
  () => group.value?.groupId,
  () => {
    speechService.stop()
    isReadingFullWord.value = false
    fullWordReadLabel.value = ''
    playerState.value = 'idle'
    speakingWordId.value = null
    showQuiz.value = false
    selectedWordId.value = group.value?.wordIds[0] || null
    mountOrUpdate3D()
  },
  { immediate: true }
)

watch([viewMode, showQuiz], () => {
  mountOrUpdate3D()
})

onMounted(() => {
  vocabStore.ensureV3DetailsLoaded()
  mountOrUpdate3D()
})

onBeforeUnmount(() => {
  speechService.stop()
  engine?.dispose()
  engine = null
})

function handleSelectCard(wordId: string) {
  selectedWordId.value = wordId
  engine?.selectFocusedWord(wordId, true)
  const w = vocabStore.wordMap.get(wordId)
  if (w) {
    speechService.speak(w.word, {
      voiceName: learningStore.preferences.speechVoiceName,
      accent: learningStore.preferences.speechAccent,
      rate: learningStore.preferences.speechRate,
      repeatCount: 1
    })
  }
}

function resetCamera() {
  engine?.resetFocusedCamera()
}

/* ===== 6-STEP BILINGUAL CONTINUOUS READING CONTROLS ===== */
function buildQueueItems(): BilingualQueueItem[] {
  return groupWords.value.map((w) => {
    const det = vocabStore.getWordDetail(w.id)
    const firstColl = det?.collocations?.[0]
    const firstEx = det?.examples?.[0]
    return {
      wordId: w.id,
      enText: w.word,
      zhText: w.senses[0]?.meaningZh?.split(/[；;]/)[0] || '',
      collocationEn: firstColl?.en,
      collocationZh: firstColl?.zh,
      exampleEn: firstEx?.en,
      exampleZh: firstEx?.zh
    }
  })
}

function startOrResumeReading() {
  if (playerState.value === 'paused') {
    speechService.resumeBilingualQueue()
    return
  }
  const items = buildQueueItems()
  if (!items.length) return
  const startIdx = Math.max(0, items.findIndex((i) => i.wordId === selectedWordId.value))
  speechService.startBilingualQueue(items, {
    startIndex: startIdx >= 0 ? startIdx : 0,
    rate: learningStore.preferences.speechRate,
    repeatCount: learningStore.preferences.speechRepeatCount,
    loop: loopEnabled.value,
    includeZh: includeChinese.value,
    accent: learningStore.preferences.speechAccent,
    voiceName: learningStore.preferences.speechVoiceName,
    callbacks: {
      onItemChange: (item, _idx, phase) => {
        speakingWordId.value = item.wordId
        speakingPhase.value = phase
        selectedWordId.value = item.wordId
        engine?.selectFocusedWord(item.wordId)
        if (group.value) {
          learningStore.markGroupWordStudied(
            group.value.groupId,
            group.value.category,
            item.wordId,
            group.value.wordIds.length
          )
        }
      },
      onStateChange: (st) => {
        playerState.value = st
        if (st === 'idle') speakingWordId.value = null
      },
      onComplete: () => {
        speakingWordId.value = null
        if (autoAdvance.value === 'quiz') {
          showQuiz.value = true
        } else if (autoAdvance.value === 'next_group' && vocabStore.nextGroup) {
          goNextGroup()
        }
      }
    }
  })
}

function pauseReading() {
  speechService.pauseBilingualQueue()
}

function stopReading() {
  speechService.stopBilingualQueue()
  speakingWordId.value = null
}

function prevWordReading() {
  if (playerState.value === 'idle') {
    const idx = groupWords.value.findIndex((w) => w.id === selectedWordId.value)
    const nextIdx = idx > 0 ? idx - 1 : groupWords.value.length - 1
    if (groupWords.value[nextIdx]) handleSelectCard(groupWords.value[nextIdx].id)
  } else {
    speechService.prevBilingualItem()
  }
}

function nextWordReading() {
  if (playerState.value === 'idle') {
    const idx = groupWords.value.findIndex((w) => w.id === selectedWordId.value)
    const nextIdx = (idx + 1) % Math.max(groupWords.value.length, 1)
    if (groupWords.value[nextIdx]) handleSelectCard(groupWords.value[nextIdx].id)
  } else {
    speechService.nextBilingualItem()
  }
}

function updateSpeechRate(val: number) {
  learningStore.updatePreferences({ speechRate: val })
  speechService.updateBilingualSettings({ rate: val })
}

function updateRepeatCount(val: number) {
  learningStore.updatePreferences({ speechRepeatCount: val })
  speechService.updateBilingualSettings({ repeatCount: val })
}

function toggleLoop() {
  loopEnabled.value = !loopEnabled.value
  speechService.updateBilingualSettings({ loop: loopEnabled.value })
}

async function handleMarkStudied(wordId: string) {
  if (!group.value) return
  await learningStore.markGroupWordStudied(
    group.value.groupId,
    group.value.category,
    wordId,
    group.value.wordIds.length
  )
  await learningStore.recordReview({
    wordId,
    dimension: 'meaning',
    grade: 'good',
    sceneId: `group_${group.value.category}`
  })
}

function goPrevGroup() {
  if (vocabStore.prevGroup) {
    vocabStore.openGroup(vocabStore.activeCategoryId, vocabStore.prevGroup.groupId)
  }
}

function goNextGroup() {
  if (vocabStore.nextGroup) {
    vocabStore.openGroup(vocabStore.activeCategoryId, vocabStore.nextGroup.groupId)
  }
}
</script>

<template>
  <div v-if="group" class="group-page">
    <LearningNavigation />

    <div ref="scrollContainerRef" class="group-scroll">
      <div class="group-container">
        <!-- Rationale Banner: Why these words belong together -->
        <section class="group-banner">
          <div class="gb-left">
            <div class="gb-title-row">
              <h1>{{ group.titleZh }}</h1>
              <span class="v-badge" :class="VERIFICATION_META[group.verificationStatus]?.badgeClass">
                {{ VERIFICATION_META[group.verificationStatus]?.labelZh }}
              </span>
              <span class="count-pill">{{ group.wordIds.length }} 词专注学习</span>
            </div>
            <p class="gb-desc">{{ group.description }}</p>
          </div>

          <div class="gb-controls">
            <div class="mode-switch">
              <button
                class="btn btn-sm"
                :class="{ 'btn-primary': viewMode === '3d' && !showQuiz }"
                @click="viewMode = '3d'; showQuiz = false"
              >
                <Box :size="13" /> 3D 模式
              </button>
              <button
                class="btn btn-sm"
                :class="{ 'btn-primary': viewMode === 'text' && !showQuiz }"
                @click="viewMode = 'text'; showQuiz = false"
              >
                <FileText :size="13" /> 纯文字模式
              </button>
            </div>
            <button
              class="btn btn-sm"
              :class="showQuiz ? 'btn-primary' : 'btn-success'"
              @click="showQuiz = !showQuiz"
            >
              <ClipboardCheck :size="13" /> {{ showQuiz ? '返回单词学习' : '本组测验' }}
            </button>
          </div>
        </section>

        <!-- Bilingual Continuous Reader Bar -->
        <section class="player-bar">
          <div class="player-main">
            <button
              v-if="playerState !== 'playing'"
              class="btn btn-sm btn-primary"
              @click="startOrResumeReading"
            >
              <Play :size="13" /> {{ playerState === 'paused' ? '继续朗读' : '整组连续朗读' }}
            </button>
            <button v-else class="btn btn-sm" @click="pauseReading">
              <Pause :size="13" /> 暂停
            </button>
            <button class="btn btn-sm" :disabled="playerState === 'idle'" @click="stopReading">
              <Square :size="12" /> 停止
            </button>
            <button class="btn btn-sm" title="上一词" @click="prevWordReading">
              <SkipBack :size="13" />
            </button>
            <button class="btn btn-sm" title="下一词" @click="nextWordReading">
              <SkipForward :size="13" />
            </button>
            <button
              class="btn btn-sm"
              :class="{ 'btn-primary': loopEnabled }"
              title="循环朗读本组"
              @click="toggleLoop"
            >
              <Repeat :size="12" /> 循环
            </button>
            <span v-if="speakingWordId" class="now-tag">
              朗读中：<strong>{{ speakingWordId }}</strong> · {{ PHASE_LABELS[speakingPhase] }}
            </span>
          </div>

          <div class="player-opts">
            <label class="opt-inline">
              <span>语速 {{ learningStore.preferences.speechRate.toFixed(1) }}x</span>
              <input
                type="range"
                min="0.5"
                max="1.8"
                step="0.1"
                :value="learningStore.preferences.speechRate"
                @input="updateSpeechRate(Number(($event.target as HTMLInputElement).value))"
              />
            </label>
            <label class="opt-inline">
              <span>重复</span>
              <select
                class="select mini-select"
                :value="learningStore.preferences.speechRepeatCount"
                @change="updateRepeatCount(Number(($event.target as HTMLSelectElement).value))"
              >
                <option v-for="n in 5" :key="n" :value="n">{{ n }}次</option>
              </select>
            </label>
            <label class="opt-inline">
              <input v-model="includeChinese" type="checkbox" @change="speechService.updateBilingualSettings({ includeZh: includeChinese })" />
              <span>中英交替</span>
            </label>
            <label class="opt-inline">
              <span>朗读结束</span>
              <select v-model="autoAdvance" class="select mini-select">
                <option value="quiz">自动进入测验</option>
                <option value="next_group">自动进入下一组</option>
                <option value="off">关闭自动切换</option>
              </select>
            </label>
          </div>
        </section>

        <!-- Mode A: Group Quiz -->
        <GroupQuiz
          v-if="showQuiz"
          :group="group"
          :has-next-group="Boolean(vocabStore.nextGroup)"
          @close="showQuiz = false"
          @next-group="goNextGroup"
        />

        <!-- Mode B: Learning View (Focused 3D Stage + 2D Comparison Cards) -->
        <template v-else>
          <!-- Focused 3D Stage (Fixed camera, zero auto-drift, <=15 words) -->
          <section v-if="viewMode === '3d'" class="stage-card">
            <div ref="canvasHost" class="stage-canvas"></div>
            <div class="stage-hud-top">
              <span class="stage-tip">固定视角（可拖拽旋转缩放）· 点击 3D 词球切换焦点并自动朗读</span>
              <button class="btn btn-sm" @click="resetCamera">
                <RotateCcw :size="12" /> 一键恢复视角
              </button>
            </div>
            <!-- Selected 3D Word Quick Focus Bar -->
            <div v-if="selectedWordNode" class="stage-selected-bar">
              <div class="ssb-info">
                <strong class="ssb-word">{{ selectedWordNode.word }}</strong>
                <span v-if="selectedWordNode.phoneticUK" class="ssb-ipa">英 {{ selectedWordNode.phoneticUK }}</span>
                <span v-if="selectedWordNode.phoneticUS" class="ssb-ipa">美 {{ selectedWordNode.phoneticUS }}</span>
                <span v-if="selectedWordContextSense" class="ssb-meaning">
                  <em>{{ selectedWordContextSense.pos }}</em> {{ selectedWordContextSense.meaningZh }}
                </span>
              </div>
              <div class="ssb-actions">
                <span v-if="isReadingFullWord && fullWordReadLabel" class="now-tag">
                  {{ fullWordReadLabel }}
                </span>
                <button
                  class="btn btn-sm"
                  :class="isReadingFullWord ? 'btn-danger' : ''"
                  title="依次朗读该单词的词性释义、搭配、全部例句、同反义词、词源与用法"
                  @click="toggleReadFullSelectedWord"
                >
                  <Square v-if="isReadingFullWord" :size="12" />
                  <Volume2 v-else :size="12" />
                  {{ isReadingFullWord ? '停止朗读' : '朗读全部内容' }}
                </button>
                <button class="btn btn-sm btn-primary" @click="scrollToWordCard(selectedWordNode.id)">
                  <ArrowDownCircle :size="12" /> 查看详细卡片
                </button>
              </div>
            </div>
          </section>

          <!-- Separated Historical Etymology vs Mnemonics box for root/etymology groups -->
          <section v-if="etymologyExhibit && (group.category === 'etymology' || group.category === 'root_affix')" class="ety-split">
            <div class="ety-box">
              <div class="ety-head">
                <History :size="14" /> <strong>历史词源演变（与联想记忆严格分开）</strong>
                <span class="v-badge badge-seed">编辑种子 (未经原书核验)</span>
              </div>
              <div class="ety-stages">
                <div v-for="st in etymologyExhibit.stages" :key="st.era" class="ety-stage">
                  <div class="es-lang">{{ st.language }}</div>
                  <div class="es-form">{{ st.form }}</div>
                  <div class="es-gloss">{{ st.gloss }}</div>
                </div>
              </div>
            </div>
            <div class="mnem-box">
              <div class="ety-head">
                <Lightbulb :size="14" /> <strong>人为联想记忆（非历史词源）</strong>
              </div>
              <p>{{ etymologyExhibit.mnemonicExample }}</p>
            </div>
          </section>

          <!-- 2D Word Cards Grid (Bidirectional sync with 3D) -->
          <section class="cards-section">
            <div class="cards-head">
              <h2>本组单词对照卡片（{{ groupWords.length }} 词）</h2>
              <span>点击任意卡片可在 3D 画面中高亮聚焦</span>
            </div>
            <div class="cards-grid">
              <ComparisonCard
                v-for="w in groupWords"
                :key="w.id"
                :word="w"
                :group="group"
                :anchor-word-id="group.wordIds[0]"
                :selected="selectedWordId === w.id"
                :speaking="speakingWordId === w.id"
                @select="handleSelectCard"
                @proofread="emit('open-proofread', $event)"
                @mark-studied="handleMarkStudied"
              />
            </div>
          </section>

          <!-- Bottom Sequential Flow Bar -->
          <section class="bottom-flow">
            <button class="btn" :disabled="!vocabStore.prevGroup" @click="goPrevGroup">
              <ChevronLeft :size="14" /> 上一组
            </button>
            <button class="btn btn-success" @click="showQuiz = true">
              <ClipboardCheck :size="14" /> 学完了，开始本组测验
            </button>
            <button class="btn btn-primary" :disabled="!vocabStore.nextGroup" @click="goNextGroup">
              直接进入下一组 <ChevronRight :size="14" />
            </button>
          </section>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.group-page {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #f8fafc;
}
.group-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 14px 18px 36px;
}
.group-container {
  width: min(90%, 2400px);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.group-banner {
  background: #ffffff;
  border: 1px solid var(--border-subtle);
  border-radius: 14px;
  padding: 14px 18px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 14px;
  flex-wrap: wrap;
}
.gb-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 5px;
}
.gb-title-row h1 {
  font-size: 20px;
  font-weight: 800;
}
.count-pill {
  font-size: 11px;
  font-weight: 700;
  color: #0369a1;
  background: #e0f2fe;
  padding: 2px 8px;
  border-radius: 999px;
}
.gb-desc {
  font-size: 13px;
  color: var(--text-secondary);
}
.gb-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.mode-switch {
  display: inline-flex;
  gap: 4px;
  background: #f1f5f9;
  padding: 3px;
  border-radius: 10px;
}

.player-bar {
  background: #ffffff;
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  padding: 10px 14px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.player-main,
.player-opts {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.now-tag {
  font-size: 12px;
  color: #15803d;
  background: #dcfce7;
  padding: 3px 9px;
  border-radius: 999px;
}
.opt-inline {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--text-secondary);
}
.opt-inline input[type='range'] {
  width: 74px;
  accent-color: #0284c7;
}
.mini-select {
  width: auto;
  padding: 3px 6px;
  font-size: 11px;
}

.stage-card {
  position: relative;
  width: 100%;
  height: clamp(380px, 46vh, 560px);
  background: #ffffff;
  border: 1px solid var(--border-subtle);
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 6px 22px rgba(15, 23, 42, 0.05);
}
.stage-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.stage-hud-top {
  position: absolute;
  top: 10px;
  left: 12px;
  right: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  pointer-events: none;
  z-index: 10;
}
.stage-hud-top button {
  pointer-events: auto;
}
.stage-tip {
  font-size: 11px;
  color: #475569;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid var(--border-subtle);
  padding: 4px 10px;
  border-radius: 999px;
}
.stage-selected-bar {
  position: absolute;
  bottom: 10px;
  left: 12px;
  right: 12px;
  z-index: 12;
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(2, 132, 199, 0.4);
  border-radius: 12px;
  padding: 8px 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  box-shadow: 0 6px 20px rgba(2, 132, 199, 0.12);
}
.ssb-info {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}
.ssb-word {
  font-size: 16px;
  font-weight: 800;
  color: #0284c7;
}
.ssb-ipa {
  font-size: 11px;
  color: var(--text-secondary);
}
.ssb-meaning {
  font-size: 12px;
  color: #0f172a;
  font-weight: 600;
}
.ssb-meaning em {
  font-style: normal;
  color: #0284c7;
  background: #e0f2fe;
  padding: 0 5px;
  border-radius: 4px;
  margin-right: 4px;
}
.ssb-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.ety-split {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 12px;
}
.ety-box,
.mnem-box {
  background: #ffffff;
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.mnem-box {
  background: #fefce8;
  border-color: rgba(202, 138, 4, 0.35);
}
.ety-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #0f172a;
}
.ety-stages {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.ety-stage {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 7px 8px;
}
.es-lang {
  font-size: 10px;
  font-weight: 700;
  color: #b45309;
}
.es-form {
  font-size: 12px;
  font-weight: 700;
  margin: 2px 0;
}
.es-gloss {
  font-size: 11px;
  color: var(--text-secondary);
}

.cards-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 10px;
  flex-wrap: wrap;
  gap: 6px;
}
.cards-head h2 {
  font-size: 16px;
  font-weight: 800;
}
.cards-head span {
  font-size: 12px;
  color: var(--text-secondary);
}
.cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(420px, 1fr));
  gap: 16px;
}
.bottom-flow {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  background: #ffffff;
  border: 1px solid var(--border-subtle);
  border-radius: 14px;
  flex-wrap: wrap;
}

@media (max-width: 860px) {
  .cards-grid,
  .ety-split {
    grid-template-columns: 1fr;
  }
  .ety-stages {
    grid-template-columns: repeat(2, 1fr);
  }
  .stage-card {
    height: 300px;
  }
}
@media (max-width: 640px) {
  .group-scroll {
    padding: 10px 10px 28px;
  }
  .group-container {
    width: 100%;
  }
  .stage-tip {
    display: none;
  }
}
</style>
