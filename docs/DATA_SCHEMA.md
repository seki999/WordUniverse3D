# WordUniverse 3D 数据结构定义 (Data Schema)

本项目严格将 **词汇知识图谱数据库 (`WordUniverseVocabDB`)** 与 **用户学习记录数据库 (`WordUniverseUserDB`)** 分离存储于浏览器 IndexedDB。

## 1. 20 种词汇关系与分类 (`RelationType`)

| 编号 | 代码 (`RelationType`) | 中文名称 | 默认颜色 | 义项/词性绑定要求 |
|---|---|---|---|---|
| 1 | `synonym` | 同义词 | `#22c55e` (绿) | 必须关联词性及义项方可标为 `verified` |
| 2 | `near_synonym` | 近义词 | `#4ade80` (浅绿) | 必须关联词性及义项方可标为 `verified` |
| 3 | `antonym` | 反义词 | `#ef4444` (红) | 必须关联词性及义项方可标为 `verified` |
| 4 | `same_root` | 同词根 | `#f97316` (橙) | 关联 `rootFamilies` |
| 5 | `same_prefix` | 同前缀 | `#fb923c` | 构词前缀 |
| 6 | `same_suffix` | 同后缀 | `#fdba74` | 构词后缀 |
| 7 | `same_etymology` | 同词源 | `#d97706` | 历史词源同源 |
| 8 | `derivation` | 派生词 | `#06b6d4` (青) | 词性派生链 |
| 9 | `spelling_similar` | 拼写相似词 | `#a855f7` (紫) | 近形辨析 |
| 10 | `sound_similar` | 发音相似词 | `#3b82f6` (蓝) | 听力辨析 |
| 11 | `homophone` | 同音异义词 | `#60a5fa` (天蓝) | 同音辨析 |
| 12 | `polysemy` | 一词多义 | `#ec4899` | 多义项关联 |
| 13 | `collocation` | 固定搭配 | `#14b8a6` | 语境搭配 |
| 14 | `phrasal_verb` | 短语动词 | `#2dd4bf` | 动介/动副短语 |
| 15 | `uk_us_variant` | 英美差异 | `#818cf8` | UK/US 变体 |
| 16 | `topic_related` | 主题相关词 | `#eab308` (黄) | TOEIC/CET-4 主题 |
| 17 | `hyponym_hypernym` | 上下位词 | `#84cc16` | 属种层次 |
| 18 | `degree_scale` | 程度变化词 | `#f43f5e` | 语义强弱梯度 |
| 19 | `register_pair` | 正式与非正式用语 | `#c084fc` | 商务/口语语域 |
| 20 | `grammar_confusable` | 语法易混词 | `#f59e0b` | 句法/搭配易混 |

## 2. 验证状态规范 (`VerificationStatus`)

严禁将未核验数据冒充已确认数据，所有词条、义项、词源、词根种子与关系边均携带显式状态：

- `verified`：已人工确认
- `needs_review`：待校对（未验证）
- `needs_sense_review`：待义项确认（同/反义词尚未绑定具体词性与义项）
- `needs_meaning_review`：待词义辨析（近形词候选）
- `editorial_seed_not_source_verified`：编辑种子（未经原书核验）
- `auto_candidate`：本地算法实时计算的候选（如声音实验室声波聚类、词缀自动拆解）
- `unverified`：未验证

## 3. 历史词源 vs 人为联想记忆分离

- `WordNode.etymology: HistoricalEtymology`：仅存放历史语源（如 PIE / Latin / Old French 演变阶段），带有独立 `status`。
- `WordNode.mnemonics: MnemonicNote[]`：仅存放人为联想记忆法、谐音故事或视觉记忆技巧，界面中与历史词源严格分栏展示。

## 4. 重复词条合并策略

导入 JSON / CSV / Excel 时，系统按规范化小写词头（`normalizeWordId`）识别重复词条：
- 合并教材来源（`sources`）并完整保留每本书的页码（`page`）
- 合并主题标签（`topics`）与词根家族（`rootFamilies`）
- 对 `senses` 按 `(pos, meaningZh, meaningEn)` 去重追加，**绝不删除原有不同义项**

## 5. 用户学习记录 (`WordUniverseUserDB`)

- `WordLearningRecord.dimensions`：独立追踪 7 个维度（0–100）：`spelling`（拼写）、`listening`（听力）、`speaking`（口语）、`meaning`（词义）、`collocation`（搭配）、`root`（词根）、`context`（语境）。
- `SrsScheduleConfig.initialIntervals`：默认 `[0, 1, 3, 7, 14, 30]` 天（当天、1天、3天、7天、14天、30天），根据 `again / hard / good / easy` 与 Ease Factor 动态调整。
