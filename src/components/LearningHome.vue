<script setup lang="ts">
import { computed, ref } from 'vue'
import { PlayCircle, Sparkles, Search, BookOpen, ArrowRight, Compass, AlertCircle } from 'lucide-vue-next'
import { useVocabStore } from '@/stores/vocabStore'
import { useLearningStore } from '@/stores/learningStore'
import type { StudyCategoryId } from '@/types/studyGroup'
import LearningProgress from './LearningProgress.vue'

const emit = defineEmits<{
  (e: 'open-data-modal'): void
  (e: 'open-review-modal'): void
}>()

const vocabStore = useVocabStore()
const learningStore = useLearningStore()

const quickSearch = ref('')
const searchMatches = computed(() => {
  const q = quickSearch.value.trim().toLowerCase()
  if (!q) return []
  return vocabStore.words
    .filter((w) => w.word.toLowerCase().includes(q))
    .slice(0, 8)
})

const totalCompletedGroups = computed(
  () => Object.values(learningStore.groupProgress).filter((g) => g.completed).length
)

function startDailyNow() {
  const dailyGroups = vocabStore.studyGroupsByCategory.daily_study
  if (dailyGroups.length > 0) {
    vocabStore.openGroup('daily_study', dailyGroups[0].groupId)
  } else {
    vocabStore.openCategory('daily_study')
  }
}

function handleCategoryClick(categoryId: StudyCategoryId) {
  vocabStore.openCategory(categoryId)
}

function openWordInExplorer(wordId: string) {
  quickSearch.value = ''
  vocabStore.selectWord(wordId)
  vocabStore.openFreeExplorer('word_universe')
}
</script>

<template>
  <div class="home-page">
    <div class="home-container">
      <!-- Auto-upgrade notification banner (when migrating from V1/V2 IndexedDB cache) -->
      <div v-if="vocabStore.autoUpgradedNotice" class="upgrade-banner">
        ✨ {{ vocabStore.autoUpgradedNotice }}
      </div>

      <!-- Hero Banner -->
      <section class="hero-card">
        <div class="hero-main">
          <div class="hero-eyebrow">
            <Sparkles :size="14" /> TOEIC + CET-4 全量补全 3D 英语词汇复习系统 · V{{ vocabStore.datasetVersion }}
          </div>
          <h1>今天从哪一组单词开始？</h1>
          <p class="hero-desc">
            已全量补全真实词库 <strong>{{ vocabStore.stats.wordCount.toLocaleString() }}</strong> 词（其中
            <strong>{{ (vocabStore.v3Manifest?.formalStudyReadyWords || 0).toLocaleString() }}</strong>
            词达到正式学习标准，含英美 IPA、双语释义、搭配、真实历史词源与 ≥3 句原创例句；其余
            <strong>{{ vocabStore.v3Manifest?.pendingEnrichmentWords || 0 }}</strong>
            词进入待完善词库，不混入每日学习）。
          </p>
          <div class="hero-actions">
            <button class="btn btn-primary hero-cta" @click="startDailyNow">
              <PlayCircle :size="16" /> 立即开始今日学习
            </button>
            <button class="btn" @click="handleCategoryClick('root_affix')">
              🌳 词根词缀树
            </button>
            <button class="btn" @click="handleCategoryClick('spelling_confusable')">
              🧩 拼写易混辨析
            </button>
            <button class="btn" @click="vocabStore.openFreeExplorer()">
              <Compass :size="14" /> 高级自由图谱探索
            </button>
          </div>
        </div>

        <div class="hero-stats">
          <div class="stat-pill">
            <span class="stat-val">{{ vocabStore.dailyPlan.dueWordIds.length + vocabStore.dailyPlan.newWordIds.length }}</span>
            <span class="stat-lbl">今日计划词数</span>
          </div>
          <div class="stat-pill">
            <span class="stat-val">{{ learningStore.summaryStats.completedTodayCount }}</span>
            <span class="stat-lbl">今日已学单词</span>
          </div>
          <div class="stat-pill">
            <span class="stat-val">{{ learningStore.summaryStats.studiedCount }}</span>
            <span class="stat-lbl">累计已学词数</span>
          </div>
          <div class="stat-pill">
            <span class="stat-val">{{ totalCompletedGroups }}</span>
            <span class="stat-lbl">已完成学习组</span>
          </div>
        </div>
      </section>

      <!-- Quick Word Lookup Strip -->
      <section class="lookup-strip">
        <div class="lookup-input-wrap">
          <Search :size="15" class="lookup-icon" />
          <input
            v-model="quickSearch"
            type="text"
            class="input lookup-input"
            placeholder="快速查词（如 abandon / spect / conduct）直接定位到词库详情与图谱..."
          />
          <div v-if="searchMatches.length" class="lookup-dropdown">
            <button
              v-for="w in searchMatches"
              :key="w.id"
              class="lookup-item"
              @click="openWordInExplorer(w.id)"
            >
              <strong>{{ w.word }}</strong>
              <span>{{ w.topics[0] || w.sources.map((s) => `${s.source} P.${s.page ?? ''}`).join(' · ') || '词库词条' }}</span>
            </button>
          </div>
        </div>
        <div class="lookup-meta">
          <BookOpen :size="14" />
          <span>数据透明原则：所有未验证关系均明确标注，无数据分类显示「待补充」，绝不虚报数量。</span>
        </div>
      </section>

      <!-- 15 Learning Categories Grid -->
      <section class="section-head">
        <h2>选择学习专题（15 大入口）</h2>
        <span class="section-tip">点击任意卡片 → 查看该分类下的真实分组目录 → 进入专注 3D / 纯文字学习</span>
      </section>

      <section class="category-grid">
        <button
          v-for="item in vocabStore.categorySummaries"
          :key="item.meta.id"
          class="cat-card"
          :class="{ pending: item.isPendingData, explorer: item.meta.isExplorer }"
          @click="handleCategoryClick(item.meta.id)"
        >
          <div class="cat-top">
            <span class="cat-icon" :style="{ backgroundColor: item.meta.bgSoft, color: item.meta.color }">
              {{ item.meta.icon }}
            </span>
            <div class="cat-badges">
              <span class="batch-pill">{{ item.meta.recommendedBatchSize }}</span>
              <span v-if="item.isPendingData" class="v-badge badge-unverified">待补充</span>
              <span v-else-if="item.meta.isExplorer" class="v-badge badge-auto">高级自由探索</span>
            </div>
          </div>

          <div class="cat-titles">
            <h3>{{ item.meta.titleZh }}</h3>
            <span class="cat-en">{{ item.meta.titleEn }}</span>
          </div>

          <p class="cat-desc">
            {{ item.isPendingData ? item.meta.emptyHint : item.meta.subtitle }}
          </p>

          <div class="cat-metrics">
            <template v-if="item.meta.isExplorer">
              <span><strong>12</strong> 个 3D 场景</span>
              <span><strong>{{ item.wordCount.toLocaleString() }}</strong> 全部词条</span>
            </template>
            <template v-else-if="item.isPendingData">
              <span class="pending-note"><AlertCircle :size="12" /> 0 组 · 0 词（待补充真实数据）</span>
            </template>
            <template v-else>
              <span><strong>{{ item.groupCount }}</strong> 组</span>
              <span><strong>{{ item.wordCount.toLocaleString() }}</strong> 词</span>
              <span>已学 <strong>{{ item.studiedWordCount }}</strong></span>
            </template>
          </div>

          <div class="cat-footer">
            <LearningProgress
              :percent="item.progressPercent"
              :color="item.meta.color"
              :detail="item.isPendingData ? '待补充' : `${item.progressPercent}%`"
              compact
            />
            <span class="enter-arrow" :style="{ color: item.meta.color }">
              进入 <ArrowRight :size="13" />
            </span>
          </div>
        </button>
      </section>

      <!-- Bottom Quick Tools Banner -->
      <section class="tools-footer">
        <div>
          <strong>想要补充 IPA 音标、中文释义、一词多义或导入自己的 Excel / CSV 词表？</strong>
          <p>所有修改实时持久化到独立 IndexedDB 词库，不会覆盖你的个人学习记录。</p>
        </div>
        <div class="tools-btns">
          <button class="btn" @click="emit('open-review-modal')">查看间隔重复复习计划</button>
          <button class="btn btn-primary" @click="emit('open-data-modal')">打开数据校对与导入中心</button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.home-page {
  width: 100%;
  height: 100%;
  overflow-y: auto;
  background: linear-gradient(180deg, #f8fafc 0%, #ffffff 32%, #ffffff 100%);
  padding: 20px 18px 42px;
}
.home-container {
  max-width: 1240px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.upgrade-banner {
  padding: 10px 16px;
  border-radius: 12px;
  background: #dcfce7;
  border: 1px solid rgba(22, 163, 74, 0.38);
  color: #15803d;
  font-size: 12px;
  font-weight: 600;
}
.hero-card {
  background: linear-gradient(135deg, #f0f9ff 0%, #ffffff 55%, #eef2ff 100%);
  border: 1px solid rgba(2, 132, 199, 0.2);
  border-radius: 18px;
  padding: 24px 26px;
  display: grid;
  grid-template-columns: 1.7fr 1fr;
  gap: 20px;
  align-items: center;
  box-shadow: 0 10px 30px rgba(2, 132, 199, 0.06);
}
.hero-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: #0284c7;
  background: #e0f2fe;
  padding: 4px 10px;
  border-radius: 999px;
  margin-bottom: 10px;
}
.hero-main h1 {
  font-size: 26px;
  font-weight: 800;
  color: #0f172a;
  letter-spacing: -0.02em;
  margin-bottom: 8px;
}
.hero-desc {
  font-size: 13px;
  color: var(--text-secondary);
  max-width: 640px;
  margin-bottom: 16px;
}
.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
}
.hero-cta {
  padding: 9px 18px;
  font-size: 13px;
  font-weight: 700;
}
.hero-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.stat-pill {
  background: #ffffff;
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.stat-val {
  font-size: 22px;
  font-weight: 800;
  color: #0284c7;
  font-variant-numeric: tabular-nums;
}
.stat-lbl {
  font-size: 11px;
  color: var(--text-secondary);
}

.lookup-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
.lookup-input-wrap {
  position: relative;
  flex: 1;
  min-width: 260px;
}
.lookup-icon {
  position: absolute;
  left: 11px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-muted);
}
.lookup-input {
  padding: 9px 12px 9px 34px;
  font-size: 13px;
  border-radius: 10px;
}
.lookup-dropdown {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 30;
  background: #ffffff;
  border: 1px solid var(--border-accent);
  border-radius: 10px;
  box-shadow: 0 14px 32px rgba(15, 23, 42, 0.14);
  overflow: hidden;
}
.lookup-item {
  width: 100%;
  display: flex;
  justify-content: space-between;
  padding: 8px 12px;
  background: #ffffff;
  border: none;
  border-bottom: 1px solid #f1f5f9;
  cursor: pointer;
  color: var(--text-primary);
  text-align: left;
}
.lookup-item:hover {
  background: #f0f9ff;
}
.lookup-item span {
  font-size: 11px;
  color: var(--text-muted);
}
.lookup-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}

.section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.section-head h2 {
  font-size: 18px;
  font-weight: 800;
}
.section-tip {
  font-size: 12px;
  color: var(--text-secondary);
}

.category-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}
.cat-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  text-align: left;
  padding: 16px;
  border-radius: 15px;
  border: 1px solid var(--border-subtle);
  background: #ffffff;
  color: var(--text-primary);
  cursor: pointer;
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.04);
}
.cat-card:hover {
  transform: translateY(-2px);
  border-color: var(--border-accent);
  box-shadow: 0 12px 26px rgba(2, 132, 199, 0.1);
}
.cat-card.pending {
  background: #f8fafc;
  border-style: dashed;
}
.cat-card.explorer {
  background: linear-gradient(135deg, #eef2ff 0%, #ffffff 70%);
  border-color: rgba(79, 70, 229, 0.3);
}
.cat-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}
.cat-icon {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
}
.cat-badges {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.batch-pill {
  font-size: 10px;
  font-weight: 600;
  color: var(--text-secondary);
  background: #f1f5f9;
  padding: 2px 7px;
  border-radius: 999px;
}
.cat-titles h3 {
  font-size: 16px;
  font-weight: 800;
  margin-bottom: 2px;
}
.cat-en {
  font-size: 11px;
  color: var(--text-muted);
}
.cat-desc {
  font-size: 12px;
  color: var(--text-secondary);
  min-height: 34px;
}
.cat-metrics {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--text-secondary);
  padding-top: 2px;
}
.cat-metrics strong {
  color: var(--text-primary);
}
.pending-note {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #64748b;
  font-size: 11px;
}
.cat-footer {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  margin-top: auto;
  padding-top: 4px;
}
.enter-arrow {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.tools-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding: 16px 20px;
  border-radius: 14px;
  background: #f8fafc;
  border: 1px solid var(--border-subtle);
}
.tools-footer p {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 2px;
}
.tools-btns {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

@media (max-width: 1020px) {
  .category-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .hero-card {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 640px) {
  .home-page {
    padding: 12px 12px 32px;
  }
  .hero-card {
    padding: 16px;
  }
  .hero-main h1 {
    font-size: 21px;
  }
  .category-grid {
    grid-template-columns: 1fr;
  }
}
</style>
