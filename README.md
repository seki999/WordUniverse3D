# WordUniverse 3D — 英语词汇宇宙

基于 **Vue 3 + TypeScript + Vite + Three.js (WebGL & CSS2DRenderer) + Web Speech API + IndexedDB + Web Workers + PWA** 的纯本地三维立体英语词汇知识图谱与间隔重复复习系统。

> 内置真实 TOEIC + CET-4 融合词库 `public/data/vocabulary_graph.json`（**7,574 个词条**、**6,156+ 条关系边**、**4 本教材来源与精确页码**、**14 个商务/认知主题**、**11 个词根家族**），零服务器、零付费 API，完全在浏览器本地运行。

## 核心特性

1. **12 个独立 3D 场景**（支持鼠标旋转、缩放、点击、搜索、视角重置与全屏）：
   - **单词宇宙**：星球式全景词汇导航与 1–3 层局部展开
   - **同义词星系**：绿色语义星云聚集
   - **反义词世界**：双极对立的能量场域
   - **词根森林**：树干为词根、果实为派生词的 3D 森林
   - **词缀工厂**：前缀 + 词根 + 后缀 3D 积木交互拼装台
   - **词源博物馆**：历史词源演变展厅（与人为联想记忆严格分栏）
   - **拼写迷宫**：近形词 3D 迷宫与逐字母编辑距离差异高亮
   - **声音实验室**：3D 声波共振聚类、英美发音对比与听力辨析
   - **单词进化空间**：双螺旋派生词与词性演变链
   - **多义词传送门**：多维语境传送门导航
   - **TOEIC 商务城市**：办公室、机场、酒店餐饮、研发工厂、金融银行、商业购物、认知核心 7 大 3D 街区
   - **遗忘怪兽竞技场**：基于真实错词与待复习词召唤的 3D 遗忘怪兽实战游戏

2. **完整的 20 种词汇关系与数据严谨性**：
   - 支持同义词、近义词、反义词、同词根、同前缀、同后缀、同词源、派生词、拼写相似词、发音相似词、同音异义词、一词多义、固定搭配、短语动词、英美差异、主题相关词、上下位词、程度变化词、正式与非正式用语、语法易混词。
   - **所有未验证数据均明确标示状态徽章**（如 `待义项确认`、`待词义辨析`、`编辑种子 (未经原书核验)`、`算法候选 (未验证)`），绝不冒充已确认数据。
   - 同/反义词支持绑定具体词性（POS）与义项；历史词源与人为联想记忆分字段独立存储。

3. **声音与口语系统（Web Speech API）**：
   - 支持英式（en-GB）、美式（en-US）及设备提供的全部英语发音。
   - 支持单词朗读、例句朗读、连续队列朗读、听力辨析训练、0.5x–1.8x 语速调节、1–5 次重复朗读及中英字幕模式切换。
   - 口语跟读通过浏览器 `SpeechRecognition` 计算**转写文本单词匹配度**并明确提示非专业音素级发音评分。

4. **7 维间隔重复复习引擎（SRS）**：
   - 独立追踪拼写、听力、口语、词义、搭配、词根、语境 7 个掌握维度。
   - 默认初始间隔周期 `[0, 1, 3, 7, 14, 30]` 天并支持自定义，根据答题质量动态调整。
   - 自动生成每日复习计划、薄弱词汇图谱与易混词列表。

5. **大规模图谱性能优化（支持 5,000–20,000 节点）**：
   - `THREE.InstancedMesh` 单 Draw Call 渲染全部词汇节点
   - 批量化 `THREE.LineSegments` 渲染可见关系边
   - Web Worker 后台计算 3D 空间布局、1–3 层 BFS 局部展开、多维筛选与声学聚类
   - 池化视锥裁剪 `CSS2DRenderer` 标签管理（严控同屏标签上限）
   - 内置 **低性能设备兼容模式** 与实时 FPS 监控

6. **数据管理与校对工作台**：
   - 词库数据库（`WordUniverseVocabDB`）与用户学习记录（`WordUniverseUserDB`）严格分离。
   - 支持 JSON / CSV / Excel (`.xlsx`) 导入与导出；导入时自动合并重复词条与教材页码，**绝不删除不同义项**。

## 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 启动本地开发服务器
npm run dev

# 3. 校验初始词库文件
npm run validate-vocab

# 4. 运行单元测试与集成测试
npm test

# 5. 构建生产版本
npm run build
```

## CLI 词库校验与转换工具

```bash
# 校验 vocabulary_graph.json 完整性与统计报告
node scripts/validate-vocab.mjs public/data/vocabulary_graph.json

# 导出为 CSV
node scripts/validate-vocab.mjs public/data/vocabulary_graph.json --export-csv vocab_export.csv
```

## GitHub Pages 自动部署

仓库已包含 `.github/workflows/deploy.yml`：
1. 在 GitHub 仓库进入 **Settings → Pages → Build and deployment**，将 Source 设置为 **GitHub Actions**。
2. 推送至 `main` 分支即可自动执行词库校验、测试、构建（`VITE_BASE_PATH=/WordUniverse3D/`）并部署至 GitHub Pages。

## 数据结构文档

详见 [docs/DATA_SCHEMA.md](./docs/DATA_SCHEMA.md)。
