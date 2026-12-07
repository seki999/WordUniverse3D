<script setup lang="ts">
defineProps<{
  percent: number
  label?: string
  detail?: string
  color?: string
  compact?: boolean
}>()
</script>

<template>
  <div class="lp-wrap" :class="{ compact }">
    <div v-if="label || detail" class="lp-top">
      <span v-if="label" class="lp-label">{{ label }}</span>
      <span v-if="detail" class="lp-detail">{{ detail }}</span>
    </div>
    <div class="lp-track">
      <div
        class="lp-fill"
        :style="{
          width: `${Math.max(0, Math.min(100, percent))}%`,
          background: color || 'linear-gradient(90deg, #0284c7, #16a34a)'
        }"
      ></div>
    </div>
  </div>
</template>

<style scoped>
.lp-wrap {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
}
.lp-wrap.compact {
  gap: 3px;
}
.lp-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  gap: 8px;
}
.lp-label {
  color: var(--text-secondary);
  font-weight: 500;
}
.lp-detail {
  color: var(--text-primary);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.lp-track {
  width: 100%;
  height: 7px;
  border-radius: 999px;
  background: #e2e8f0;
  overflow: hidden;
}
.lp-wrap.compact .lp-track {
  height: 5px;
}
.lp-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.28s ease;
}
</style>
