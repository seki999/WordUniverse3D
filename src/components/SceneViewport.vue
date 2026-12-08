<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Maximize2, Minimize2, RotateCcw, Gauge, Cpu } from 'lucide-vue-next'
import { UniverseEngine } from '@/three/UniverseEngine'
import { useVocabStore } from '@/stores/vocabStore'
import { useLearningStore } from '@/stores/learningStore'
import { SCENE_MAP } from '@/constants/scenes'
import { speechService } from '@/services/speechService'
import SceneHudOverlay from './SceneHudOverlay.vue'

const vocabStore = useVocabStore()
const learningStore = useLearningStore()

const viewportRoot = ref<HTMLElement | null>(null)
const canvasHost = ref<HTMLElement | null>(null)
const fps = ref(60)
const isFullscreen = ref(false)
let engine: UniverseEngine | null = null

function syncSceneToEngine() {
  if (!engine) return
  engine.loadSceneData({
    sceneId: vocabStore.activeScene,
    nodes: vocabStore.sceneNodes,
    sceneEdges: vocabStore.sceneEdges,
    rootFamilies: vocabStore.rootFamilies
  })
}

function focusWord(wordId: string) {
  engine?.focusWord(wordId)
}

function focusPosition(pos: [number, number, number]) {
  engine?.focusPosition(pos[0], pos[1], pos[2], 32)
}

function handleAffixChange(payload: { prefix: string; root: string; suffix: string; matchedWord: string }) {
  engine?.updateAffixBlocks(payload.prefix, payload.root, payload.suffix, payload.matchedWord)
}

function handleMonsterHit(hpRatio: number) {
  engine?.triggerMonsterHit(hpRatio)
}

function resetCamera() {
  engine?.resetCameraForScene(vocabStore.activeScene)
}

async function toggleLowPerf() {
  const next = !learningStore.preferences.lowPerformanceMode
  await learningStore.updatePreferences({ lowPerformanceMode: next })
  engine?.setLowPerformanceMode(next)
}

async function toggleFullscreen() {
  if (!viewportRoot.value) return
  if (!document.fullscreenElement) {
    await viewportRoot.value.requestFullscreen()
    isFullscreen.value = true
  } else {
    await document.exitFullscreen()
    isFullscreen.value = false
  }
}

function onFullscreenChange() {
  isFullscreen.value = Boolean(document.fullscreenElement)
}

onMounted(() => {
  if (!canvasHost.value) return
  engine = new UniverseEngine(
    canvasHost.value,
    {
      onSelectWord: (wordId) => {
        vocabStore.selectWord(wordId)
        engine?.focusWord(wordId)
        const w = vocabStore.wordMap.get(wordId)
        if (w) {
          speechService.speak(w.word, {
            voiceName: learningStore.preferences.speechVoiceName,
            accent: learningStore.preferences.speechAccent,
            rate: learningStore.preferences.speechRate,
            repeatCount: 1
          })
        }
      },
      onHoverWord: (wordId) => {
        vocabStore.hoveredWordId = wordId
      },
      onSelectDistrict: (_districtId, topics) => {
        vocabStore.filter.topics = [...topics]
        vocabStore.refreshSceneLayout()
      },
      onSelectRootFamily: (rootId) => {
        const rf = vocabStore.rootFamilies.find((r) => r.id === rootId)
        if (rf?.members[0]) {
          vocabStore.selectWord(rf.members[0])
        }
      },
      onFpsUpdate: (val) => {
        fps.value = val
      }
    },
    learningStore.preferences.lowPerformanceMode
  )

  syncSceneToEngine()
  document.addEventListener('fullscreenchange', onFullscreenChange)
})

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  engine?.dispose()
  engine = null
})

watch([() => vocabStore.sceneNodes, () => vocabStore.sceneEdges, () => vocabStore.activeScene], () => {
  syncSceneToEngine()
})

watch(
  () => vocabStore.expandedSubgraph,
  (sub) => {
    engine?.setExpandedSubgraph(sub)
  }
)

watch(
  () => learningStore.preferences.lowPerformanceMode,
  (enabled) => {
    engine?.setLowPerformanceMode(enabled)
  }
)

defineExpose({ focusWord, resetCamera })
</script>

<template>
  <section ref="viewportRoot" class="viewport-wrap">
    <div ref="canvasHost" class="canvas-host"></div>

    <!-- Top-center scene banner & telemetry -->
    <div class="viewport-topbar glass-panel">
      <div class="scene-info">
        <span class="scene-dot" :style="{ backgroundColor: SCENE_MAP[vocabStore.activeScene].accentColor }"></span>
        <strong>{{ SCENE_MAP[vocabStore.activeScene].nameZh }}</strong>
        <span class="scene-desc">{{ SCENE_MAP[vocabStore.activeScene].shortDesc }}</span>
      </div>
      <div class="telemetry">
        <span class="metric" title="实时渲染帧率 (目标 30–60 FPS)">
          <Gauge :size="12" /> {{ fps }} FPS
        </span>
        <span class="metric">节点 {{ vocabStore.sceneNodes.length.toLocaleString() }}</span>
        <span class="metric">边 {{ (vocabStore.sceneEdges.length + (vocabStore.expandedSubgraph?.edges.length || 0)).toLocaleString() }}</span>
        <button
          class="btn btn-sm"
          :class="{ 'btn-primary': learningStore.preferences.lowPerformanceMode }"
          title="低性能设备兼容模式：降低几何精度、关闭动画与高像素比"
          @click="toggleLowPerf"
        >
          <Cpu :size="12" /> {{ learningStore.preferences.lowPerformanceMode ? '兼容模式开' : '标准画质' }}
        </button>
        <button class="btn btn-sm" title="重置视角" @click="resetCamera">
          <RotateCcw :size="12" />
        </button>
        <button class="btn btn-sm" title="全屏 3D 视口" @click="toggleFullscreen">
          <Minimize2 v-if="isFullscreen" :size="12" />
          <Maximize2 v-else :size="12" />
        </button>
      </div>
    </div>

    <!-- Hover preview pill -->
    <div v-if="vocabStore.hoveredWordId" class="hover-pill glass-panel">
      <strong>{{ vocabStore.hoveredWordId }}</strong>
      <span>· 点击展开 {{ vocabStore.filter.expandDepth }} 层关系图谱</span>
    </div>

    <!-- Scene-specific interactive HUD -->
    <SceneHudOverlay
      @focus-word="focusWord"
      @focus-position="focusPosition"
      @affix-change="handleAffixChange"
      @monster-hit="handleMonsterHit"
    />
  </section>
</template>

<style scoped>
.viewport-wrap {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #ffffff;
}
.canvas-host {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.viewport-topbar {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 15;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 6px 12px;
  max-width: calc(100% - 24px);
}
.scene-info {
  display: flex;
  align-items: center;
  gap: 7px;
  overflow: hidden;
}
.scene-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
}
.scene-desc {
  font-size: 11px;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 280px;
}
.telemetry {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-shrink: 0;
}
.metric {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
.hover-pill {
  position: absolute;
  top: 58px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 15;
  padding: 4px 12px;
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 6px;
  pointer-events: none;
  border-color: var(--border-accent);
}
.hover-pill span {
  font-size: 11px;
  color: var(--text-secondary);
}
</style>
