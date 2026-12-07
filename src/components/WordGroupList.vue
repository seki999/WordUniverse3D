<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowRight, CheckCircle2, BookOpen, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import type { StudyGroup } from '@/types/studyGroup'
import { useLearningStore } from '@/stores/learningStore'
import { VERIFICATION_META } from '@/constants/relations'
import LearningProgress from './LearningProgress.vue'

const props = defineProps<{
  groups: StudyGroup[]
  accentColor: string
}>()

const emit = defineEmits<{
  (e: 'select-group', group: StudyGroup): void
}>()

const learningStore = useLearningStore()
const pageSize = 24
const currentPage = ref(1)

watch(
  () => props.groups.length,
  () => {
    currentPage.value = 1
  }
)

const totalPages = computed(() => Math.max(1, Math.ceil(props.groups.length / pageSize)))

const pagedGroups = computed(() => {
  const start = (currentPage.value - 1) * pageSize
  return props.groups.slice(start, start + pageSize)
})

function groupPercent(group: StudyGroup): number {
  const gp = learningStore.getGroupProgress(group.groupId)
  if (gp?.completed) return 100
  let studied = 0
  for (const wid of group.wordIds) {
    const rec = learningStore.records[wid]
    if ((rec && rec.level !== 'unlearned') || gp?.studiedWordIds.includes(wid)) studied++
  }
  return group.wordIds.length ? Math.round((studied / group.wordIds.length) * 100) : 0
}

const difficultyLabels = {
  foundation: '高频基础',
  core: '核心进阶',
  advanced: '拓展拔高'
}
</script>

<template>
  <div class="group-list-wrap">
    <div class="group-grid">
      <button
        v-for="(grp, idx) in pagedGroups"
        :key="grp.groupId"
        class="group-card"
        @click="emit('select-group', grp)"
      >
        <div class="gc-head">
          <span class="gc-index">#{{ (currentPage - 1) * pageSize + idx + 1 }}</span>
          <div class="gc-badges">
            <span class="diff-pill">{{ difficultyLabels[grp.difficulty] }}</span>
            <span class="v-badge" :class="VERIFICATION_META[grp.verificationStatus]?.badgeClass">
              {{ VERIFICATION_META[grp.verificationStatus]?.labelZh }}
            </span>
          </div>
        </div>

        <div class="gc-titles">
          <h4>{{ grp.titleZh }}</h4>
          <span class="gc-en">{{ grp.titleEn }}</span>
        </div>

        <p class="gc-desc">{{ grp.description }}</p>

        <div class="word-preview">
          <span v-for="wid in grp.wordIds.slice(0, 8)" :key="wid" class="word-chip">
            {{ wid }}
          </span>
          <span v-if="grp.wordIds.length > 8" class="word-more">+{{ grp.wordIds.length - 8 }}</span>
        </div>

        <div v-if="grp.sourceReferences.length" class="gc-sources">
          <BookOpen :size="11" />
          <span>
            {{ grp.sourceReferences.slice(0, 3).map((s) => (s.page ? `${s.source} P.${s.page}` : s.source)).join(' · ') }}
          </span>
        </div>

        <div class="gc-foot">
          <LearningProgress
            :percent="groupPercent(grp)"
            :color="accentColor"
            :detail="`${grp.wordIds.length} 词 · ${groupPercent(grp)}%`"
            compact
          />
          <span class="gc-go" :style="{ color: accentColor }">
            <CheckCircle2 v-if="learningStore.getGroupProgress(grp.groupId)?.completed" :size="13" />
            开始学习 <ArrowRight :size="13" />
          </span>
        </div>
      </button>
    </div>

    <!-- Clean Pagination for Large Categories -->
    <div v-if="totalPages > 1" class="pager">
      <button class="btn btn-sm" :disabled="currentPage <= 1" @click="currentPage--">
        <ChevronLeft :size="13" /> 上一页
      </button>
      <span class="pager-info">第 {{ currentPage }} / {{ totalPages }} 页（共 {{ groups.length }} 组）</span>
      <button class="btn btn-sm" :disabled="currentPage >= totalPages" @click="currentPage++">
        下一页 <ChevronRight :size="13" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.group-list-wrap {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.group-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}
.group-card {
  display: flex;
  flex-direction: column;
  gap: 9px;
  text-align: left;
  padding: 15px;
  border-radius: 14px;
  border: 1px solid var(--border-subtle);
  background: #ffffff;
  color: var(--text-primary);
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
  box-shadow: 0 3px 12px rgba(15, 23, 42, 0.04);
}
.group-card:hover {
  transform: translateY(-2px);
  border-color: var(--border-accent);
  box-shadow: 0 10px 24px rgba(2, 132, 199, 0.1);
}
.gc-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}
.gc-index {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
}
.gc-badges {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.diff-pill {
  font-size: 10px;
  font-weight: 600;
  color: #475569;
  background: #f1f5f9;
  padding: 2px 7px;
  border-radius: 999px;
}
.gc-titles h4 {
  font-size: 15px;
  font-weight: 800;
  margin-bottom: 2px;
}
.gc-en {
  font-size: 11px;
  color: var(--text-muted);
}
.gc-desc {
  font-size: 12px;
  color: var(--text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.word-preview {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.word-chip {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 6px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  color: #0f172a;
}
.word-more {
  font-size: 11px;
  color: var(--text-muted);
  padding: 2px 4px;
}
.gc-sources {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--text-muted);
}
.gc-foot {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  margin-top: auto;
  padding-top: 4px;
}
.gc-go {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}
.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 8px 0;
}
.pager-info {
  font-size: 12px;
  color: var(--text-secondary);
}

@media (max-width: 1020px) {
  .group-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .group-grid {
    grid-template-columns: 1fr;
  }
}
</style>
