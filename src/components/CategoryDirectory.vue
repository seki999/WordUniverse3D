<script setup lang="ts">
import { computed, ref } from 'vue'
import { Search, Play, Database, AlertCircle } from 'lucide-vue-next'
import { useVocabStore } from '@/stores/vocabStore'
import { STUDY_CATEGORY_MAP } from '@/constants/categories'
import type { GroupDifficulty, StudyGroup } from '@/types/studyGroup'
import LearningNavigation from './LearningNavigation.vue'
import LearningProgress from './LearningProgress.vue'
import WordGroupList from './WordGroupList.vue'

const emit = defineEmits<{
  (e: 'open-data-modal'): void
}>()

const vocabStore = useVocabStore()

const searchQuery = ref('')
const difficultyFilter = ref<'all' | GroupDifficulty>('all')
const topicSubFilter = ref('all')

const meta = computed(() => STUDY_CATEGORY_MAP[vocabStore.activeCategoryId])
const summary = computed(() =>
  vocabStore.categorySummaries.find((s) => s.meta.id === vocabStore.activeCategoryId)
)

const availableTopicTabs = computed(() => {
  if (vocabStore.activeCategoryId !== 'toeic_business') return []
  const set = new Set<string>()
  for (const g of vocabStore.activeCategoryGroups) {
    if (g.focusMeta?.topicName) set.add(g.focusMeta.topicName)
  }
  return [...set].sort()
})

const filteredGroups = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return vocabStore.activeCategoryGroups.filter((g) => {
    if (difficultyFilter.value !== 'all' && g.difficulty !== difficultyFilter.value) return false
    if (topicSubFilter.value !== 'all' && g.focusMeta?.topicName !== topicSubFilter.value) return false
    if (!q) return true
    return (
      g.titleZh.toLowerCase().includes(q) ||
      g.titleEn.toLowerCase().includes(q) ||
      g.description.toLowerCase().includes(q) ||
      g.wordIds.some((w) => w.toLowerCase().includes(q))
    )
  })
})

function handleSelectGroup(group: StudyGroup) {
  vocabStore.openGroup(vocabStore.activeCategoryId, group.groupId)
}

function startFirstGroup() {
  if (filteredGroups.value.length > 0) {
    handleSelectGroup(filteredGroups.value[0])
  }
}
</script>

<template>
  <div class="dir-page">
    <LearningNavigation />

    <div class="dir-scroll">
      <div class="dir-container">
        <!-- Category Header -->
        <section class="cat-header" :style="{ borderLeftColor: meta.color }">
          <div class="ch-main">
            <div class="ch-title-row">
              <span class="ch-icon" :style="{ backgroundColor: meta.bgSoft, color: meta.color }">{{ meta.icon }}</span>
              <div>
                <h1>{{ meta.titleZh }}</h1>
                <span class="ch-en">{{ meta.titleEn }} · {{ meta.recommendedBatchSize }}</span>
              </div>
            </div>
            <p class="ch-sub">{{ meta.subtitle }}</p>
          </div>

          <div class="ch-right" v-if="summary">
            <LearningProgress
              :percent="summary.progressPercent"
              :color="meta.color"
              label="专题学习进度"
              :detail="`${summary.completedGroupCount}/${summary.groupCount} 组 · 已学 ${summary.studiedWordCount}/${summary.wordCount} 词`"
            />
            <button
              v-if="filteredGroups.length > 0"
              class="btn btn-primary"
              @click="startFirstGroup"
            >
              <Play :size="13" /> 按顺序开始第 1 组
            </button>
          </div>
        </section>

        <!-- Empty / Pending Data State (Honest — NEVER fabricates groups!) -->
        <section v-if="vocabStore.activeCategoryGroups.length === 0" class="empty-state">
          <AlertCircle :size="36" class="empty-icon" />
          <h3>当前专题：待补充真实数据</h3>
          <p>{{ meta.emptyHint }}</p>
          <div class="empty-actions">
            <button class="btn btn-primary" @click="emit('open-data-modal')">
              <Database :size="14" /> 前往数据校对 / 导入补充
            </button>
            <button class="btn" @click="vocabStore.goHome()">返回学习首页</button>
          </div>
        </section>

        <!-- Group Filters & Directory -->
        <template v-else>
          <section class="dir-toolbar">
            <div class="search-wrap">
              <Search :size="14" class="s-icon" />
              <input
                v-model="searchQuery"
                class="input s-input"
                placeholder="在当前专题内搜索单词、词根或分组标题..."
              />
            </div>

            <div class="filter-pills">
              <select v-model="difficultyFilter" class="select" style="width: 130px">
                <option value="all">全部难度</option>
                <option value="foundation">高频基础</option>
                <option value="core">核心进阶</option>
                <option value="advanced">拓展拔高</option>
              </select>

              <select
                v-if="availableTopicTabs.length"
                v-model="topicSubFilter"
                class="select"
                style="width: 185px"
              >
                <option value="all">全部商务章节 ({{ availableTopicTabs.length }})</option>
                <option v-for="t in availableTopicTabs" :key="t" :value="t">
                  {{ t }}
                </option>
              </select>
            </div>
          </section>

          <WordGroupList
            :groups="filteredGroups"
            :accent-color="meta.color"
            @select-group="handleSelectGroup"
          />
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dir-page {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #f8fafc;
}
.dir-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 18px;
}
.dir-container {
  width: min(90%, 2400px);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
@media (max-width: 640px) {
  .dir-container {
    width: 100%;
  }
}
.cat-header {
  background: #ffffff;
  border: 1px solid var(--border-subtle);
  border-left: 5px solid #0284c7;
  border-radius: 14px;
  padding: 18px 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
}
.ch-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 6px;
}
.ch-icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
}
.ch-title-row h1 {
  font-size: 21px;
  font-weight: 800;
}
.ch-en {
  font-size: 11px;
  color: var(--text-muted);
}
.ch-sub {
  font-size: 13px;
  color: var(--text-secondary);
}
.ch-right {
  min-width: 260px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: flex-end;
}
.dir-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.search-wrap {
  position: relative;
  flex: 1;
  min-width: 220px;
}
.s-icon {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-muted);
}
.s-input {
  padding-left: 32px;
}
.filter-pills {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.empty-state {
  background: #ffffff;
  border: 1.5px dashed #cbd5e1;
  border-radius: 16px;
  padding: 48px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.empty-icon {
  color: #64748b;
}
.empty-state p {
  color: var(--text-secondary);
  max-width: 520px;
}
.empty-actions {
  display: flex;
  gap: 10px;
  margin-top: 6px;
}
</style>
