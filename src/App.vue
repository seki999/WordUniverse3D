<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  Globe2,
  Home,
  Compass,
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
import LearningHome from '@/components/LearningHome.vue'
import CategoryDirectory from '@/components/CategoryDirectory.vue'
import GroupLearningView from '@/components/GroupLearningView.vue'
import LearningNavigation from '@/components/LearningNavigation.vue'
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

function handleShowWeakGraph() {
  vocabStore.openFreeExplorer('word_universe')
}

onMounted(async () => {
  await learningStore.init()
  await vocabStore.loadInitialDataset()
})
</script>

<template>
  <div class="app-shell">
    <!-- Global Clean Top Navigation -->
    <header class="top-nav">
      <button class="brand" title="返回学习首页" @click="vocabStore.goHome()">
        <Globe2 :size="20" class="brand-icon" />
        <div class="brand-text">
          <span class="brand-title">WordUniverse 3D</span>
          <span class="brand-sub">
            {{ vocabStore.stats.wordCount.toLocaleString() }} 词 · 结构化 3D 英语复习
          </span>
        </div>
      </button>

      <!-- Primary Mode Switcher (Home vs Advanced Free Graph Explorer) -->
      <div class="mode-nav">
        <button
          class="mode-btn"
          :class="{ active: vocabStore.viewLevel !== 'explorer' }"
          @click="vocabStore.goHome()"
        >
          <Home :size="13" /> <span>学习中心</span>
        </button>
        <button
          class="mode-btn"
          :class="{ active: vocabStore.viewLevel === 'explorer' }"
          @click="vocabStore.openFreeExplorer()"
        >
          <Compass :size="13" /> <span>自由图谱探索</span>
        </button>
      </div>

      <!-- Global Utility Buttons -->
      <div class="global-actions">
        <button
          v-if="vocabStore.viewLevel === 'explorer'"
          class="btn btn-sm"
          :class="{ 'btn-primary': showLeftPanel }"
          title="显示/隐藏图谱筛选栏"
          @click="showLeftPanel = !showLeftPanel"
        >
          <SlidersHorizontal :size="13" /> <span class="hide-xs">图谱</span>
        </button>
        <button class="btn btn-sm" @click="showAudioModal = true">
          <Headphones :size="13" /> <span class="hide-xs">声音</span>
        </button>
        <button class="btn btn-sm btn-primary" @click="showReviewModal = true">
          <Brain :size="13" /> <span class="hide-xs">复习</span>
          <span v-if="learningStore.summaryStats.dueTodayCount > 0" class="due-pill">
            {{ learningStore.summaryStats.dueTodayCount }}
          </span>
        </button>
        <button
          class="btn btn-sm"
          @click="proofreadTargetWord = vocabStore.selectedWordId; showDataModal = true"
        >
          <Database :size="13" /> <span class="hide-xs">数据/校对</span>
        </button>
      </div>
    </header>

    <!-- Main Content Router (3-Level Structured Learning + Advanced Free Explorer) -->
    <main class="main-body">
      <!-- LEVEL 1: Modern Chinese Learning Homepage (Default Entry!) -->
      <LearningHome
        v-if="vocabStore.viewLevel === 'home'"
        @open-data-modal="proofreadTargetWord = null; showDataModal = true"
        @open-review-modal="showReviewModal = true"
      />

      <!-- LEVEL 2: Category Group Directory -->
      <CategoryDirectory
        v-else-if="vocabStore.viewLevel === 'category'"
        @open-data-modal="proofreadTargetWord = null; showDataModal = true"
      />

      <!-- LEVEL 3: Focused Single-Group Learning Workspace (3D + 2D Cards + Audio + Quiz) -->
      <GroupLearningView
        v-else-if="vocabStore.viewLevel === 'group'"
        @open-proofread="handleOpenProofread"
      />

      <!-- ADVANCED MODE: Full Knowledge Graph & 12-Scene Free Explorer -->
      <div v-else class="explorer-shell">
        <LearningNavigation />
        <nav class="scene-strip" aria-label="12个高级自由探索3D场景">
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

        <div class="stage">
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
        </div>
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

    <!-- Modals (Available everywhere) -->
    <AudioStudioModal
      v-if="showAudioModal"
      @close="showAudioModal = false"
      @focus-word="handleFocusWord"
    />
    <ReviewCenterModal
      v-if="showReviewModal"
      @close="showReviewModal = false"
      @focus-word="handleFocusWord"
      @show-weak-graph="handleShowWeakGraph"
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
  background: #ffffff;
}
.top-nav {
  height: 54px;
  background: rgba(255, 255, 255, 0.96);
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 14px;
  z-index: 30;
  flex-shrink: 0;
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text-primary);
  text-align: left;
  padding: 4px 6px;
  border-radius: 8px;
}
.brand:hover {
  background: #f1f5f9;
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
.mode-nav {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #f1f5f9;
  padding: 3px;
  border-radius: 10px;
}
.mode-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 12px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.mode-btn.active {
  background: #ffffff;
  color: #0284c7;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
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
.main-body {
  position: relative;
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.explorer-shell {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.scene-strip {
  display: flex;
  align-items: center;
  gap: 5px;
  overflow-x: auto;
  padding: 6px 14px;
  background: #f8fafc;
  border-bottom: 1px solid var(--border-subtle);
  scrollbar-width: none;
  flex-shrink: 0;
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
  background: #ffffff;
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.14s ease;
}
.scene-tab:hover {
  color: var(--text-primary);
  background: #e2e8f0;
}
.scene-tab.active {
  color: #0369a1;
  background: #e0f2fe;
  border-color: rgba(2, 132, 199, 0.55);
  font-weight: 700;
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
  background: rgba(255, 255, 255, 0.88);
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
  border-color: rgba(220, 38, 38, 0.55);
  color: #b91c1c;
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

@media (max-width: 720px) {
  .brand-sub,
  .hide-xs {
    display: none;
  }
  .top-nav {
    height: auto;
    min-height: 48px;
    flex-wrap: wrap;
    padding: 6px 10px;
    gap: 6px;
  }
  .brand-title {
    font-size: 13px;
  }
  .mode-btn {
    padding: 4px 8px;
    font-size: 11px;
  }
}
</style>
