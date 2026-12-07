<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  Globe2,
  SlidersHorizontal,
  Headphones,
  Brain,
  Database,
  Loader2,
  AlertTriangle
} from 'lucide-vue-next'
import { useVocabStore } from '@/stores/vocabStore'
import { useLearningStore } from '@/stores/learningStore'
import { SCENE_LIST } from '@/constants/scenes'
import SceneViewport from '@/components/SceneViewport.vue'
import FilterGraphPanel from '@/components/FilterGraphPanel.vue'
import WordInspectorPanel from '@/components/WordInspectorPanel.vue'
import AudioStudioModal from '@/components/AudioStudioModal.vue'
import ReviewCenterModal from '@/components/ReviewCenterModal.vue'
import DataManagerModal from '@/components/DataManagerModal.vue'

const vocabStore = useVocabStore()
const learningStore = useLearningStore()

const viewportRef = ref<InstanceType<typeof SceneViewport> | null>(null)
const showLeftPanel = ref(true)
const showAudioModal = ref(false)
const showReviewModal = ref(false)
const showDataModal = ref(false)
const proofreadTargetWord = ref<string | null>(null)

function handleFocusWord(wordId: string) {
  viewportRef.value?.focusWord(wordId)
}

function handleOpenProofread(wordId: string) {
  proofreadTargetWord.value = wordId
  showDataModal.value = true
}

onMounted(async () => {
  await learningStore.init()
  await vocabStore.loadInitialDataset()
})
</script>

<template>
  <div class="app-shell">
    <!-- Top Header & 12-Scene Navigation Bar -->
    <header class="top-nav">
      <div class="brand">
        <Globe2 :size="20" class="brand-icon" />
        <div class="brand-text">
          <span class="brand-title">WordUniverse 3D</span>
          <span class="brand-sub">
            {{ vocabStore.stats.wordCount.toLocaleString() }} 词 · {{ vocabStore.stats.edgeCount.toLocaleString() }} 边
          </span>
        </div>
      </div>

      <!-- 12 Independent 3D Scenes Strip -->
      <nav class="scene-strip" aria-label="12个3D词汇场景">
        <button
          v-for="sc in SCENE_LIST"
          :key="sc.id"
          class="scene-tab"
          :class="{ active: vocabStore.activeScene === sc.id }"
          :title="`${sc.nameZh} (${sc.nameEn}) — ${sc.shortDesc}`"
          @click="vocabStore.switchScene(sc.id)"
        >
          <span class="dot" :style="{ backgroundColor: sc.accentColor }"></span>
          {{ sc.nameZh }}
        </button>
      </nav>

      <!-- Global System Actions -->
      <div class="global-actions">
        <button
          class="btn btn-sm"
          :class="{ 'btn-primary': showLeftPanel }"
          title="显示/隐藏图谱筛选栏"
          @click="showLeftPanel = !showLeftPanel"
        >
          <SlidersHorizontal :size="13" /> 图谱
        </button>
        <button class="btn btn-sm" @click="showAudioModal = true">
          <Headphones :size="13" /> 声音
        </button>
        <button class="btn btn-sm btn-primary" @click="showReviewModal = true">
          <Brain :size="13" /> 复习
          <span v-if="learningStore.summaryStats.dueTodayCount > 0" class="due-pill">
            {{ learningStore.summaryStats.dueTodayCount }}
          </span>
        </button>
        <button class="btn btn-sm" @click="proofreadTargetWord = vocabStore.selectedWordId; showDataModal = true">
          <Database :size="13" /> 数据/校对
        </button>
      </div>
    </header>

    <!-- Main 3D Stage -->
    <main class="stage">
      <SceneViewport ref="viewportRef" />

      <div v-if="showLeftPanel" class="overlay-left">
        <FilterGraphPanel @focus-word="handleFocusWord" />
      </div>

      <div v-if="vocabStore.selectedWord" class="overlay-right">
        <WordInspectorPanel
          @focus-word="handleFocusWord"
          @open-proofread="handleOpenProofread"
        />
      </div>

      <!-- Loading Overlay -->
      <div v-if="vocabStore.isLoading" class="loading-overlay">
        <div class="loading-card glass-panel">
          <Loader2 :size="30" class="spin" />
          <h3>WordUniverse 3D 正在加载真实词库</h3>
          <p>{{ vocabStore.loadStatusText }}</p>
        </div>
      </div>

      <!-- Error Overlay -->
      <div v-if="vocabStore.loadError" class="loading-overlay">
        <div class="loading-card glass-panel error-card">
          <AlertTriangle :size="30" />
          <h3>词库加载失败</h3>
          <p>{{ vocabStore.loadError }}</p>
          <button class="btn btn-primary" @click="vocabStore.loadInitialDataset(true)">重试导入</button>
        </div>
      </div>
    </main>

    <!-- Modals -->
    <AudioStudioModal
      v-if="showAudioModal"
      @close="showAudioModal = false"
      @focus-word="handleFocusWord"
    />
    <ReviewCenterModal
      v-if="showReviewModal"
      @close="showReviewModal = false"
      @focus-word="handleFocusWord"
      @show-weak-graph="vocabStore.switchScene('word_universe')"
    />
    <DataManagerModal
      v-if="showDataModal"
      :initial-word-id="proofreadTargetWord"
      @close="showDataModal = false"
    />
  </div>
</template>

<style scoped>
.app-shell {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.top-nav {
  height: 52px;
  background: rgba(8, 13, 27, 0.96);
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 12px;
  z-index: 30;
  flex-shrink: 0;
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.brand-icon {
  color: var(--accent-blue);
}
.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}
.brand-title {
  font-size: 14px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.brand-sub {
  font-size: 10px;
  color: var(--text-secondary);
}
.scene-strip {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 5px;
  overflow-x: auto;
  padding: 4px 2px;
  scrollbar-width: none;
}
.scene-strip::-webkit-scrollbar {
  display: none;
}
.scene-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 9px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: rgba(15, 23, 42, 0.65);
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.14s ease;
}
.scene-tab:hover {
  color: #fff;
  background: rgba(30, 41, 59, 0.85);
}
.scene-tab.active {
  color: #fff;
  background: rgba(56, 189, 248, 0.2);
  border-color: rgba(56, 189, 248, 0.6);
  font-weight: 700;
}
.global-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.due-pill {
  background: #f43f5e;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  padding: 0 5px;
  border-radius: 99px;
}
.stage {
  position: relative;
  flex: 1;
  overflow: hidden;
}
.overlay-left {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 20;
}
.overlay-right {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 20;
}
.loading-overlay {
  position: absolute;
  inset: 0;
  z-index: 50;
  background: rgba(6, 9, 20, 0.82);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
}
.loading-card {
  padding: 26px 32px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
  max-width: 420px;
}
.loading-card p {
  color: var(--text-secondary);
  font-size: 12px;
}
.error-card {
  border-color: rgba(239, 68, 68, 0.65);
  color: #fecaca;
}
.spin {
  animation: spin 1s linear infinite;
  color: var(--accent-blue);
}
@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>
