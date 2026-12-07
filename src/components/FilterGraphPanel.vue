<script setup lang="ts">
import { ref, watch } from 'vue'
import { Search, Filter, Layers, RotateCcw, Eye, EyeOff } from 'lucide-vue-next'
import { useVocabStore } from '@/stores/vocabStore'
import { RELATION_LIST } from '@/constants/relations'
import type { MasteryLevel } from '@/types/learning'
import type { WordNode } from '@/types/vocabulary'

const emit = defineEmits<{
  (e: 'focus-word', wordId: string): void
}>()

const vocabStore = useVocabStore()
const searchInput = ref('')
const searchResults = ref<WordNode[]>([])
const activeTab = ref<'relations' | 'filters'>('relations')

let searchTimer: ReturnType<typeof setTimeout> | null = null
watch(searchInput, (val) => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(async () => {
    if (!val.trim()) {
      searchResults.value = []
      return
    }
    searchResults.value = await vocabStore.searchWords(val, 24)
  }, 140)
})

function pickSearchWord(wordId: string) {
  vocabStore.selectWord(wordId)
  emit('focus-word', wordId)
  searchResults.value = []
  searchInput.value = wordId
}

function toggleArrayFilter<T extends string>(arr: T[], val: T) {
  const idx = arr.indexOf(val)
  if (idx >= 0) arr.splice(idx, 1)
  else arr.push(val)
  vocabStore.refreshSceneLayout()
}

const masteryOptions: Array<{ value: MasteryLevel; label: string }> = [
  { value: 'unlearned', label: '未学' },
  { value: 'learning', label: '学习中' },
  { value: 'familiar', label: '熟悉' },
  { value: 'mastered', label: '已掌握' }
]

async function handleReset() {
  searchInput.value = ''
  searchResults.value = []
  vocabStore.resetFilters()
  await vocabStore.refreshSceneLayout()
}
</script>

<template>
  <aside class="filter-panel glass-panel">
    <!-- Search bar -->
    <div class="search-box">
      <Search :size="14" class="search-icon" />
      <input
        v-model="searchInput"
        class="input search-input"
        type="text"
        placeholder="搜索 7,574+ 词汇 / 词根 / 释义..."
      />
      <button v-if="searchInput" class="clear-btn" @click="searchInput = ''; searchResults = []">×</button>
    </div>

    <div v-if="searchResults.length" class="search-dropdown">
      <button
        v-for="w in searchResults"
        :key="w.id"
        class="search-item"
        @click="pickSearchWord(w.id)"
      >
        <span class="word-name">{{ w.word }}</span>
        <span class="word-meta">
          {{ w.topics[0] || w.sources.map((s) => s.source).join(',') || '扩展词' }}
        </span>
      </button>
    </div>

    <!-- Expand depth 1-3 hops -->
    <div class="section-row">
      <span class="section-title"><Layers :size="13" /> 点击展开深度</span>
      <div class="depth-group">
        <button
          v-for="d in ([1, 2, 3] as const)"
          :key="d"
          class="btn btn-sm"
          :class="{ 'btn-primary': vocabStore.filter.expandDepth === d }"
          @click="vocabStore.setExpandDepth(d)"
        >
          {{ d }}层
        </button>
      </div>
    </div>

    <!-- Sub-tabs: 20 Relations vs Multi-filters -->
    <div class="tab-bar">
      <button class="tab-btn" :class="{ active: activeTab === 'relations' }" @click="activeTab = 'relations'">
        20种关系图谱
      </button>
      <button class="tab-btn" :class="{ active: activeTab === 'filters' }" @click="activeTab = 'filters'">
        <Filter :size="12" /> 多维筛选 ({{ vocabStore.filteredCount }})
      </button>
    </div>

    <!-- 20 Relations Toggle List -->
    <div v-if="activeTab === 'relations'" class="scroll-body">
      <div class="quick-actions">
        <button class="btn btn-sm" @click="vocabStore.setAllRelationsVisibility(true)">
          <Eye :size="12" /> 全部显示
        </button>
        <button class="btn btn-sm" @click="vocabStore.setAllRelationsVisibility(false)">
          <EyeOff :size="12" /> 全部隐藏
        </button>
      </div>

      <div class="relation-list">
        <label
          v-for="rel in RELATION_LIST"
          :key="rel.type"
          class="relation-row"
          :title="rel.description"
        >
          <input
            type="checkbox"
            :checked="vocabStore.filter.visibleRelations[rel.type]"
            @change="vocabStore.toggleRelationVisibility(rel.type)"
          />
          <span class="dot" :style="{ backgroundColor: rel.color }"></span>
          <span class="rel-name">{{ rel.labelZh }}</span>
          <span class="rel-count">{{ vocabStore.stats.relCounts[rel.type] || 0 }}</span>
        </label>
      </div>
    </div>

    <!-- Multi-dimensional Filters -->
    <div v-else class="scroll-body">
      <div class="filter-block">
        <div class="block-label">教材来源 (保留原书与页码)</div>
        <div class="chip-wrap">
          <button
            v-for="(info, sid) in vocabStore.sources"
            :key="sid"
            class="chip"
            :class="{ active: vocabStore.filter.sources.includes(String(sid)) }"
            :title="info.file"
            @click="toggleArrayFilter(vocabStore.filter.sources, String(sid))"
          >
            {{ sid }} ({{ info.count || '?' }})
          </button>
        </div>
      </div>

      <div class="filter-block">
        <div class="block-label">主题章节 (TOEIC / CET-4)</div>
        <div class="chip-wrap">
          <button
            v-for="topic in vocabStore.allTopics"
            :key="topic"
            class="chip"
            :class="{ active: vocabStore.filter.topics.includes(topic) }"
            @click="toggleArrayFilter(vocabStore.filter.topics, topic)"
          >
            {{ topic.replace(/^chapter\s+\d+\s*/i, '') }}
          </button>
        </div>
      </div>

      <div class="filter-block">
        <div class="block-label">掌握程度</div>
        <div class="chip-wrap">
          <button
            v-for="m in masteryOptions"
            :key="m.value"
            class="chip"
            :class="{ active: vocabStore.filter.masteryLevels.includes(m.value) }"
            @click="toggleArrayFilter(vocabStore.filter.masteryLevels, m.value)"
          >
            {{ m.label }}
          </button>
        </div>
      </div>

      <div class="filter-block" v-if="vocabStore.allPosList.length">
        <div class="block-label">词性 (POS)</div>
        <div class="chip-wrap">
          <button
            v-for="pos in vocabStore.allPosList"
            :key="pos"
            class="chip"
            :class="{ active: vocabStore.filter.posList.includes(pos) }"
            @click="toggleArrayFilter(vocabStore.filter.posList, pos)"
          >
            {{ pos }}
          </button>
        </div>
      </div>

      <div class="filter-block">
        <div class="block-label">错词次数 ≥ {{ vocabStore.filter.minErrorCount }}</div>
        <input
          v-model.number="vocabStore.filter.minErrorCount"
          type="range"
          min="0"
          max="10"
          step="1"
          class="range-input"
          @change="vocabStore.refreshSceneLayout()"
        />
        <label class="inline-check">
          <input
            v-model="vocabStore.filter.weakOnly"
            type="checkbox"
            @change="vocabStore.refreshSceneLayout()"
          />
          仅显示薄弱词汇图谱
        </label>
      </div>

      <div class="filter-block">
        <div class="block-label">校对验证状态</div>
        <select
          v-model="vocabStore.filter.verificationFilter"
          class="select"
          @change="vocabStore.refreshSceneLayout()"
        >
          <option value="all">全部数据 (含未验证标记)</option>
          <option value="verified_only">仅显示已人工确认</option>
          <option value="unverified_only">仅显示待校对 / 未验证</option>
        </select>
      </div>

      <button class="btn btn-sm" style="width: 100%; margin-top: 8px" @click="handleReset">
        <RotateCcw :size="12" /> 重置全部筛选
      </button>
    </div>
  </aside>
</template>

<style scoped>
.filter-panel {
  width: 268px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  max-height: calc(100vh - 74px);
  position: relative;
}
.search-box {
  position: relative;
  display: flex;
  align-items: center;
}
.search-icon {
  position: absolute;
  left: 9px;
  color: var(--text-muted);
  pointer-events: none;
}
.search-input {
  padding-left: 28px;
  padding-right: 24px;
}
.clear-btn {
  position: absolute;
  right: 6px;
  background: none;
  border: none;
  color: var(--text-secondary);
  font-size: 16px;
  cursor: pointer;
}
.search-dropdown {
  position: absolute;
  top: 46px;
  left: 12px;
  right: 12px;
  z-index: 30;
  max-height: 260px;
  overflow-y: auto;
  background: #0b1326;
  border: 1px solid var(--border-accent);
  border-radius: 10px;
  box-shadow: 0 14px 30px rgba(0, 0, 0, 0.6);
}
.search-item {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 7px 10px;
  background: transparent;
  border: none;
  border-bottom: 1px solid rgba(148, 163, 184, 0.1);
  color: var(--text-primary);
  cursor: pointer;
  text-align: left;
}
.search-item:hover {
  background: rgba(56, 189, 248, 0.16);
}
.word-name {
  font-weight: 600;
}
.word-meta {
  font-size: 10px;
  color: var(--text-muted);
}
.section-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.section-title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--text-secondary);
}
.depth-group {
  display: flex;
  gap: 4px;
}
.tab-bar {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  background: rgba(15, 23, 42, 0.7);
  padding: 3px;
  border-radius: 9px;
}
.tab-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 5px 6px;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font-size: 11px;
  cursor: pointer;
}
.tab-btn.active {
  background: rgba(56, 189, 248, 0.22);
  color: #e0f2fe;
  font-weight: 600;
}
.scroll-body {
  overflow-y: auto;
  flex: 1;
  padding-right: 2px;
}
.quick-actions {
  display: flex;
  gap: 6px;
  margin-bottom: 8px;
}
.relation-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.relation-row {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 6px;
  border-radius: 6px;
  cursor: pointer;
}
.relation-row:hover {
  background: rgba(30, 41, 59, 0.65);
}
.rel-name {
  flex: 1;
  font-size: 12px;
}
.rel-count {
  font-size: 10px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.filter-block {
  margin-bottom: 11px;
}
.block-label {
  font-size: 11px;
  color: var(--text-secondary);
  margin-bottom: 5px;
}
.chip-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.range-input {
  width: 100%;
  accent-color: var(--accent-blue);
}
.inline-check {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  font-size: 12px;
  color: var(--text-primary);
  cursor: pointer;
}
</style>
