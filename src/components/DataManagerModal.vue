<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Database, Upload, Download, CheckCircle, Trash2, Plus, X, ShieldCheck, RefreshCw } from 'lucide-vue-next'
import { useVocabStore } from '@/stores/vocabStore'
import { useLearningStore } from '@/stores/learningStore'
import { RELATION_LIST, RELATION_MAP, VERIFICATION_META } from '@/constants/relations'
import type { RelationType, VerificationStatus, VocabEdge, WordNode } from '@/types/vocabulary'
import {
  exportDatasetToCsv,
  exportDatasetToExcelBlob,
  exportDatasetToJson,
  normalizeVocabularyJson,
  normalizeWordId,
  parseCsvString,
  parseExcelArrayBuffer,
  type ImportMergeReport
} from '@/services/importer'

const props = defineProps<{
  initialWordId?: string | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const vocabStore = useVocabStore()
const learningStore = useLearningStore()

const activeTab = ref<'proofread' | 'vocab_io' | 'user_io'>('proofread')
const editSearch = ref(props.initialWordId || vocabStore.selectedWordId || 'abandon')
const activeWordId = ref(props.initialWordId || vocabStore.selectedWordId || 'abandon')

// Editable draft fields
const draftStatus = ref<VerificationStatus>('needs_review')
const draftPhoneticUS = ref('')
const draftPhoneticUK = ref('')
const draftEtymologyProto = ref('')
const draftEtymologySummary = ref('')
const draftEtymologyStatus = ref<VerificationStatus>('unverified')
const draftMnemonic = ref('')
const newSensePos = ref('v.')
const newSenseZh = ref('')
const newSenseEn = ref('')
const newSenseExample = ref('')

// New edge form
const newEdgeType = ref<RelationType>('synonym')
const newEdgeTarget = ref('')
const newEdgePos = ref('v.')
const newEdgeSenseId = ref('')
const newEdgeEvidence = ref('')
const newEdgePage = ref<string>('')
const newEdgeStatus = ref<VerificationStatus>('verified')

// Import / Export feedback
const ioMessage = ref('')
const lastMergeReport = ref<ImportMergeReport | null>(null)
const userBackupMessage = ref('')

const currentWord = computed<WordNode | null>(() => vocabStore.wordMap.get(activeWordId.value) || null)
const currentEdges = computed<VocabEdge[]>(() =>
  vocabStore.edges.filter((e) => e.source === activeWordId.value || e.target === activeWordId.value)
)

function loadWordIntoForm(wid: string) {
  const w = vocabStore.wordMap.get(wid)
  if (!w) return
  draftStatus.value = w.status
  draftPhoneticUS.value = w.phoneticUS || ''
  draftPhoneticUK.value = w.phoneticUK || ''
  draftEtymologyProto.value = w.etymology?.protoForm || ''
  draftEtymologySummary.value = w.etymology?.summary || ''
  draftEtymologyStatus.value = w.etymology?.status || 'unverified'
  draftMnemonic.value = w.mnemonics[0]?.content || ''
  newEdgeSenseId.value = w.senses[0]?.id || ''
}

watch(activeWordId, (id) => loadWordIntoForm(id), { immediate: true })

function lookupEditWord() {
  const id = normalizeWordId(editSearch.value)
  if (vocabStore.wordMap.has(id)) {
    activeWordId.value = id
  } else {
    ioMessage.value = `词库中未找到「${editSearch.value}」，可先导入或新建词条。`
  }
}

async function saveWordMetadata() {
  if (!currentWord.value) return
  const updated: WordNode = JSON.parse(JSON.stringify(currentWord.value))
  updated.status = draftStatus.value
  updated.phoneticUS = draftPhoneticUS.value.trim() || undefined
  updated.phoneticUK = draftPhoneticUK.value.trim() || undefined

  if (draftEtymologyProto.value.trim() || draftEtymologySummary.value.trim()) {
    updated.etymology = {
      ...(updated.etymology || {}),
      protoForm: draftEtymologyProto.value.trim() || undefined,
      summary: draftEtymologySummary.value.trim() || undefined,
      status: draftEtymologyStatus.value
    }
  }
  if (draftMnemonic.value.trim()) {
    updated.mnemonics = [
      {
        id: updated.mnemonics[0]?.id || `mn_${Date.now()}`,
        type: 'association',
        content: draftMnemonic.value.trim(),
        status: 'unverified'
      }
    ]
  }
  await vocabStore.saveWordEdit(updated)
  ioMessage.value = `✅ 已保存词条「${updated.word}」的校对信息（历史词源与联想记忆已分栏存储）`
}

async function addSenseToWord() {
  if (!currentWord.value || !newSenseZh.value.trim()) return
  const updated: WordNode = JSON.parse(JSON.stringify(currentWord.value))
  updated.senses.push({
    id: `sense_${Date.now()}`,
    pos: newSensePos.value,
    meaningZh: newSenseZh.value.trim(),
    meaningEn: newSenseEn.value.trim() || undefined,
    exampleEn: newSenseExample.value.trim() || undefined,
    status: 'verified'
  })
  await vocabStore.saveWordEdit(updated)
  newSenseZh.value = ''
  newSenseEn.value = ''
  newSenseExample.value = ''
  ioMessage.value = `✅ 已新增义项并保留原有全部义项`
}

async function addRelationEdge() {
  if (!currentWord.value || !newEdgeTarget.value.trim()) return
  const tgtId = normalizeWordId(newEdgeTarget.value)
  if (!vocabStore.wordMap.has(tgtId)) {
    ioMessage.value = `目标词「${tgtId}」不存在于当前词库，请确认拼写。`
    return
  }
  const requiresSense = RELATION_MAP[newEdgeType.value]?.requiresSenseBinding
  if (requiresSense && newEdgeStatus.value === 'verified' && !newEdgePos.value) {
    ioMessage.value = '同义词/近义词/反义词若标记为已确认，必须指定词性与义项！'
    return
  }

  const edge: VocabEdge = {
    id: `${newEdgeType.value}:${currentWord.value.id}<->${tgtId}:${Date.now()}`,
    source: currentWord.value.id,
    target: tgtId,
    type: newEdgeType.value,
    pos: requiresSense ? newEdgePos.value : undefined,
    sourceSenseId: requiresSense && newEdgeSenseId.value ? newEdgeSenseId.value : undefined,
    evidence: newEdgeEvidence.value.trim() || 'MANUAL',
    page: newEdgePage.value ? Number(newEdgePage.value) : undefined,
    status: newEdgeStatus.value
  }
  await vocabStore.saveEdgeEdit(edge)
  newEdgeTarget.value = ''
  ioMessage.value = `✅ 已添加关系边：${currentWord.value.id} —[${RELATION_MAP[edge.type].labelZh}]→ ${tgtId}`
}

async function verifyEdge(edge: VocabEdge) {
  const updated: VocabEdge = {
    ...edge,
    pos: edge.pos || (RELATION_MAP[edge.type]?.requiresSenseBinding ? newEdgePos.value : undefined),
    sourceSenseId: edge.sourceSenseId || (RELATION_MAP[edge.type]?.requiresSenseBinding ? newEdgeSenseId.value || 'sense_manual' : undefined),
    status: 'verified'
  }
  await vocabStore.saveEdgeEdit(updated)
  ioMessage.value = `✅ 已确认关系边 ${edge.source} ↔ ${edge.target}`
}

/* ===== IMPORT / EXPORT ===== */
async function handleVocabFileImport(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const ext = file.name.split('.').pop()?.toLowerCase()
    let incoming
    if (ext === 'json') {
      const text = await file.text()
      incoming = normalizeVocabularyJson(JSON.parse(text))
    } else if (ext === 'csv') {
      const text = await file.text()
      incoming = parseCsvString(text)
    } else if (ext === 'xlsx' || ext === 'xls') {
      const buf = await file.arrayBuffer()
      incoming = parseExcelArrayBuffer(buf)
    } else {
      throw new Error('仅支持 .json / .csv / .xlsx 文件格式')
    }
    const report = await vocabStore.importAndMergeDataset(incoming)
    lastMergeReport.value = report
    ioMessage.value = `✅ 导入完成！新增 ${report.addedWords} 词，智能合并重复词 ${report.mergedDuplicates} 个（完整保留 ${report.preservedDistinctSenses} 个独立义项），新增 ${report.addedEdges} 条关系边。`
  } catch (err) {
    ioMessage.value = `❌ 导入失败：${err instanceof Error ? err.message : String(err)}`
  }
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function exportVocab(format: 'json' | 'csv' | 'xlsx') {
  const ds = vocabStore.getCurrentDataset()
  if (format === 'json') {
    downloadBlob(new Blob([exportDatasetToJson(ds)], { type: 'application/json' }), 'word_universe_vocab.json')
  } else if (format === 'csv') {
    downloadBlob(new Blob([exportDatasetToCsv(ds)], { type: 'text/csv;charset=utf-8' }), 'word_universe_vocab.csv')
  } else {
    downloadBlob(exportDatasetToExcelBlob(ds), 'word_universe_vocab.xlsx')
  }
}

async function exportUserBackup() {
  const json = await learningStore.exportLearningData()
  downloadBlob(new Blob([json], { type: 'application/json' }), 'word_universe_learning_records.json')
  userBackupMessage.value = '✅ 已独立导出用户学习记录与 SRS 进度（不含词库本体）。'
}

async function importUserBackup(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const count = await learningStore.importLearningData(await file.text())
    userBackupMessage.value = `✅ 成功恢复 ${count} 条用户学习记录！`
  } catch (err) {
    userBackupMessage.value = `❌ 恢复失败：${err instanceof Error ? err.message : String(err)}`
  }
}
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-shell">
      <div class="modal-header">
        <h3><Database :size="16" style="vertical-align: -2px" /> 数据管理与词库校对中心</h3>
        <button class="btn btn-sm" @click="emit('close')"><X :size="14" /></button>
      </div>

      <div class="sub-tabs">
        <button class="tab-btn" :class="{ active: activeTab === 'proofread' }" @click="activeTab = 'proofread'">
          <ShieldCheck :size="13" /> 数据校对工作台
        </button>
        <button class="tab-btn" :class="{ active: activeTab === 'vocab_io' }" @click="activeTab = 'vocab_io'">
          <Upload :size="13" /> 词库导入 / 导出 (JSON · CSV · Excel)
        </button>
        <button class="tab-btn" :class="{ active: activeTab === 'user_io' }" @click="activeTab = 'user_io'">
          <Download :size="13" /> 用户学习记录独立备份
        </button>
      </div>

      <div class="modal-body">
        <div v-if="ioMessage" class="banner-msg">{{ ioMessage }}</div>

        <!-- TAB 1: PROOFREADING WORKBENCH -->
        <div v-if="activeTab === 'proofread'" class="proof-layout">
          <div class="lookup-bar">
            <input v-model="editSearch" class="input" placeholder="输入要校对的英文单词..." @keyup.enter="lookupEditWord" />
            <button class="btn btn-primary" @click="lookupEditWord">定位词条</button>
          </div>

          <div v-if="currentWord" class="proof-grid">
            <!-- Left: Word metadata, senses, etymology vs mnemonics -->
            <div class="card-block">
              <div class="block-head">
                <h4>{{ currentWord.word }}</h4>
                <select v-model="draftStatus" class="select" style="width: 170px">
                  <option value="verified">已人工确认 (verified)</option>
                  <option value="needs_review">待校对 (needs_review)</option>
                  <option value="unverified">未验证 (unverified)</option>
                </select>
              </div>

              <div class="two-col">
                <input v-model="draftPhoneticUS" class="input" placeholder="美式音标 e.g. /əˈbændən/" />
                <input v-model="draftPhoneticUK" class="input" placeholder="英式音标 e.g. /əˈbændən/" />
              </div>

              <div class="sub-box">
                <div class="sub-title">📜 历史词源 (独立存储)</div>
                <input v-model="draftEtymologyProto" class="input" placeholder="词源演变路径 (如 Latin dūcere)" />
                <textarea v-model="draftEtymologySummary" class="textarea" rows="2" placeholder="权威历史词源说明..."></textarea>
                <select v-model="draftEtymologyStatus" class="select">
                  <option value="verified">历史词源已核验</option>
                  <option value="editorial_seed_not_source_verified">编辑种子 (未经原书核验)</option>
                  <option value="unverified">未验证</option>
                </select>
              </div>

              <div class="sub-box">
                <div class="sub-title">💡 人为联想记忆 (严禁与历史词源混存)</div>
                <textarea v-model="draftMnemonic" class="textarea" rows="2" placeholder="输入个人记忆法/联想故事..."></textarea>
              </div>

              <button class="btn btn-primary" @click="saveWordMetadata">保存词条校对</button>

              <!-- Add distinct sense -->
              <div class="sub-box">
                <div class="sub-title">新增词性与义项 (现有 {{ currentWord.senses.length }} 个，自动保留不同义项)</div>
                <div class="two-col">
                  <select v-model="newSensePos" class="select">
                    <option value="n.">n.</option>
                    <option value="v.">v.</option>
                    <option value="vt.">vt.</option>
                    <option value="vi.">vi.</option>
                    <option value="adj.">adj.</option>
                    <option value="adv.">adv.</option>
                    <option value="prep.">prep.</option>
                    <option value="phr.">phr.</option>
                  </select>
                  <input v-model="newSenseZh" class="input" placeholder="中文释义..." />
                </div>
                <input v-model="newSenseEn" class="input" placeholder="英文释义 (可选)" />
                <input v-model="newSenseExample" class="input" placeholder="商务/四级例句 (可选)" />
                <button class="btn btn-sm btn-success" @click="addSenseToWord"><Plus :size="12" /> 添加义项</button>
              </div>
            </div>

            <!-- Right: Relations Editor (all 20 types + POS/sense binding) -->
            <div class="card-block">
              <h4>关系边校对 ({{ currentEdges.length }} 条)</h4>
              <div class="sub-box">
                <div class="sub-title">添加新关系 (支持 20 种关系，同/反义词绑定词性与义项)</div>
                <div class="two-col">
                  <select v-model="newEdgeType" class="select">
                    <option v-for="r in RELATION_LIST" :key="r.type" :value="r.type">
                      {{ r.labelZh }} ({{ r.type }})
                    </option>
                  </select>
                  <input v-model="newEdgeTarget" class="input" placeholder="目标单词 (如 quit)" />
                </div>
                <div class="two-col" v-if="RELATION_MAP[newEdgeType]?.requiresSenseBinding">
                  <select v-model="newEdgePos" class="select">
                    <option value="v.">词性: v.</option>
                    <option value="n.">词性: n.</option>
                    <option value="adj.">词性: adj.</option>
                    <option value="adv.">词性: adv.</option>
                  </select>
                  <select v-model="newEdgeSenseId" class="select">
                    <option value="">关联义项 (可选/推荐)</option>
                    <option v-for="s in currentWord.senses" :key="s.id" :value="s.id">
                      {{ s.pos }} {{ s.meaningZh }}
                    </option>
                  </select>
                </div>
                <div class="two-col">
                  <input v-model="newEdgeEvidence" class="input" placeholder="教材依据 (如 S3)" />
                  <input v-model="newEdgePage" class="input" placeholder="页码 (如 14)" />
                </div>
                <div class="two-col">
                  <select v-model="newEdgeStatus" class="select">
                    <option value="verified">已人工确认 (verified)</option>
                    <option value="needs_sense_review">待义项确认</option>
                    <option value="needs_review">待校对</option>
                  </select>
                  <button class="btn btn-primary" @click="addRelationEdge"><Plus :size="12" /> 添加关系</button>
                </div>
              </div>

              <div class="edge-list">
                <div v-for="e in currentEdges" :key="e.id" class="edge-row">
                  <span class="dot" :style="{ backgroundColor: RELATION_MAP[e.type]?.color }"></span>
                  <div class="edge-info">
                    <strong>{{ RELATION_MAP[e.type]?.labelZh }}</strong>
                    <span> → {{ e.source === currentWord.id ? e.target : e.source }}</span>
                    <span v-if="e.pos" class="edge-tag">[{{ e.pos }}]</span>
                    <span v-if="e.evidence" class="edge-tag">{{ e.evidence }}<template v-if="e.page"> P.{{ e.page }}</template></span>
                    <span class="v-badge" :class="VERIFICATION_META[e.status]?.badgeClass">
                      {{ VERIFICATION_META[e.status]?.labelZh }}
                    </span>
                  </div>
                  <div class="edge-ops">
                    <button
                      v-if="e.status !== 'verified'"
                      class="btn btn-sm btn-success"
                      title="确认关系有效"
                      @click="verifyEdge(e)"
                    >
                      <CheckCircle :size="12" /> 确认
                    </button>
                    <button class="btn btn-sm btn-danger" title="删除关系" @click="vocabStore.removeEdge(e.id)">
                      <Trash2 :size="12" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- TAB 2: VOCAB IMPORT / EXPORT -->
        <div v-else-if="activeTab === 'vocab_io'" class="io-layout">
          <div class="card-block">
            <h4>导入词库 (支持 JSON / CSV / Excel .xlsx)</h4>
            <p class="hint">
              支持 <code>vocabulary_graph.json</code> v1.0 格式及标准表格列（<code>word, pos, meaning_zh, source, page, topics, root_families, relation_type, relation_target, etymology, mnemonic, status</code>）。导入时自动识别重复词条、合并教材页码，<strong>绝不删除已有不同义项</strong>。
            </p>
            <label class="file-drop">
              <Upload :size="18" />
              <span>选择 .json / .csv / .xlsx 文件合并导入词库</span>
              <input type="file" accept=".json,.csv,.xlsx,.xls" hidden @change="handleVocabFileImport" />
            </label>
            <div v-if="lastMergeReport" class="report-box">
              新增词条：<strong>{{ lastMergeReport.addedWords }}</strong> ｜
              识别并合并重复词：<strong>{{ lastMergeReport.mergedDuplicates }}</strong> ｜
              保留独立义项：<strong>{{ lastMergeReport.preservedDistinctSenses }}</strong> ｜
              新增关系边：<strong>{{ lastMergeReport.addedEdges }}</strong>
            </div>
          </div>

          <div class="card-block">
            <h4>导出词库数据库 (共 {{ vocabStore.stats.wordCount.toLocaleString() }} 词 / {{ vocabStore.stats.edgeCount.toLocaleString() }} 关系边)</h4>
            <div class="btn-row">
              <button class="btn btn-primary" @click="exportVocab('json')"><Download :size="13" /> 导出 JSON</button>
              <button class="btn" @click="exportVocab('csv')"><Download :size="13" /> 导出 CSV</button>
              <button class="btn" @click="exportVocab('xlsx')"><Download :size="13" /> 导出 Excel (.xlsx)</button>
              <button class="btn btn-danger" @click="vocabStore.resetToBundledDataset()">
                <RefreshCw :size="13" /> 重置为初始 vocabulary_graph.json
              </button>
            </div>
          </div>
        </div>

        <!-- TAB 3: SEPARATED USER LEARNING DB -->
        <div v-else class="io-layout">
          <div class="card-block">
            <h4>用户学习记录独立存储 (WordUniverseUserDB)</h4>
            <p class="hint">
              用户学习进度（7维掌握度、SRS 复习间隔、错词混淆对、学习日志与偏好）与词汇数据库（WordUniverseVocabDB）严格分离存储于不同 IndexedDB 实例，更新或重置词库不会丢失你的学习记录。
            </p>
            <div v-if="userBackupMessage" class="banner-msg">{{ userBackupMessage }}</div>
            <div class="btn-row">
              <button class="btn btn-primary" @click="exportUserBackup">
                <Download :size="13" /> 导出个人学习记录 JSON
              </button>
              <label class="btn">
                <Upload :size="13" /> 导入恢复个人学习记录
                <input type="file" accept=".json" hidden @change="importUserBackup" />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sub-tabs {
  display: flex;
  gap: 6px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--border-subtle);
}
.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--border-subtle);
  background: rgba(15, 23, 42, 0.7);
  color: var(--text-secondary);
  cursor: pointer;
}
.tab-btn.active {
  background: rgba(56, 189, 248, 0.22);
  border-color: var(--accent-blue);
  color: #fff;
  font-weight: 600;
}
.banner-msg {
  margin-bottom: 10px;
  padding: 8px 11px;
  border-radius: 8px;
  background: rgba(14, 116, 144, 0.22);
  border: 1px solid rgba(56, 189, 248, 0.45);
  color: #e0f2fe;
}
.lookup-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}
.proof-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
.io-layout {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.card-block {
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  padding: 13px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.block-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px;
}
.sub-box {
  background: rgba(6, 9, 20, 0.55);
  border: 1px solid var(--border-subtle);
  border-radius: 9px;
  padding: 9px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sub-title {
  font-size: 11px;
  font-weight: 700;
  color: var(--accent-blue);
}
.edge-list {
  max-height: 290px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.edge-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  background: rgba(15, 23, 42, 0.72);
  border-radius: 7px;
}
.edge-info {
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  font-size: 11px;
}
.edge-tag {
  color: var(--text-secondary);
}
.edge-ops {
  display: flex;
  gap: 4px;
}
.file-drop {
  border: 1.5px dashed var(--border-accent);
  border-radius: 11px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  background: rgba(15, 23, 42, 0.6);
  color: #bae6fd;
}
.file-drop:hover {
  background: rgba(56, 189, 248, 0.14);
}
.hint {
  font-size: 12px;
  color: var(--text-secondary);
}
.report-box {
  font-size: 12px;
  padding: 9px;
  border-radius: 8px;
  background: rgba(22, 163, 74, 0.18);
  border: 1px solid rgba(34, 197, 94, 0.45);
  color: #bbf7d0;
}
.btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
@media (max-width: 820px) {
  .proof-grid {
    grid-template-columns: 1fr;
  }
}
</style>
