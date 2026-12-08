<script setup lang="ts">
import { computed } from 'vue'
import { ArrowLeft, ChevronLeft, ChevronRight, Home } from 'lucide-vue-next'
import { useVocabStore } from '@/stores/vocabStore'
import { STUDY_CATEGORY_MAP } from '@/constants/categories'

const vocabStore = useVocabStore()

const activeCategoryMeta = computed(() => STUDY_CATEGORY_MAP[vocabStore.activeCategoryId])

function handleBack() {
  if (vocabStore.viewLevel === 'group') {
    vocabStore.openCategory(vocabStore.activeCategoryId)
  } else {
    vocabStore.goHome()
  }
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
  <div class="nav-strip" :class="{ 'has-center-pager': vocabStore.viewLevel === 'group' }">
    <div class="nav-left">
      <button class="btn btn-sm" @click="handleBack">
        <ArrowLeft :size="13" /> 返回
      </button>

      <nav class="breadcrumbs" aria-label="学习路径导航">
        <button class="crumb-link" @click="vocabStore.goHome()">
          <Home :size="12" /> 学习首页
        </button>

        <template v-if="vocabStore.viewLevel === 'explorer'">
          <span class="crumb-sep">/</span>
          <span class="crumb-current">全部词库与自由图谱探索</span>
        </template>

        <template v-else-if="vocabStore.viewLevel === 'category' || vocabStore.viewLevel === 'group'">
          <span class="crumb-sep">/</span>
          <button
            class="crumb-link"
            :class="{ current: vocabStore.viewLevel === 'category' }"
            @click="vocabStore.openCategory(vocabStore.activeCategoryId)"
          >
            {{ activeCategoryMeta?.icon }} {{ activeCategoryMeta?.titleZh }}
          </button>
        </template>

        <template v-if="vocabStore.viewLevel === 'group' && vocabStore.activeGroup">
          <span class="crumb-sep">/</span>
          <span class="crumb-current">{{ vocabStore.activeGroup.titleZh }}</span>
        </template>
      </nav>
    </div>

    <div v-if="vocabStore.viewLevel === 'group'" class="nav-center">
      <span class="group-pos">
        第 {{ vocabStore.activeGroupIndex + 1 }} / {{ vocabStore.activeCategoryGroups.length }} 组
      </span>
      <button
        class="btn btn-sm"
        :disabled="!vocabStore.prevGroup"
        @click="goPrevGroup"
      >
        <ChevronLeft :size="13" /> 上一组
      </button>
      <button
        class="btn btn-sm btn-primary"
        :disabled="!vocabStore.nextGroup"
        @click="goNextGroup"
      >
        下一组 <ChevronRight :size="13" />
      </button>
    </div>
    <div v-if="vocabStore.viewLevel === 'group'" class="nav-spacer" aria-hidden="true"></div>
  </div>
</template>

<style scoped>
.nav-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 18px;
  background: #ffffff;
  border-bottom: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}
.nav-strip.has-center-pager {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
}
.nav-left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  min-width: 0;
}
.breadcrumbs {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12px;
}
.crumb-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 2px 5px;
  border-radius: 6px;
  font-size: 12px;
}
.crumb-link:hover {
  color: var(--accent-blue);
  background: #f0f9ff;
}
.crumb-link.current,
.crumb-current {
  color: var(--text-primary);
  font-weight: 700;
}
.crumb-sep {
  color: #cbd5e1;
}
.nav-center {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.nav-spacer {
  min-width: 0;
}
.group-pos {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
@media (max-width: 960px) {
  .nav-strip.has-center-pager {
    display: flex;
    flex-direction: column;
    align-items: stretch;
  }
  .nav-center {
    justify-content: center;
  }
  .nav-spacer {
    display: none;
  }
}
</style>
