# WordUniverse 3D V3 — 全量词库数据质量报告

- **词库版本**：`v3.0.0`
- **生成时间**：`2026-12-07T23:53:16.456582+00:00`
- **总词汇数量**：**7,574** 词
- **达到正式学习标准词数**（具备英文单词 + 词性 + 中英释义 + 英美 IPA + ≥3 原创例句）：**7,230** 词（95.46%）
- **进入待完善词库词数**（暂不进入每日正式学习任务）：**344** 词（4.54%）

## 字段覆盖率明细（严格区分「不适用」与「缺失」）

| 指标 | 已补全词数 | 覆盖率 | 不适用 (`not_applicable`) | 缺失 (`missing`) |
|---|---:|---:|---:|---:|
| 中文释义 | 7,535 | 99.49% | 0 | 39 |
| 英文释义 | 7,535 | 99.49% | 0 | 39 |
| 英式 IPA (`en_UK`) | 7,381 | 97.45% | 0 | 193 |
| 美式 IPA (`en_US` / CMU US) | 7,362 | 97.2% | 0 | 212 |
| ≥3 句原创双语例句 | 7,574 | 100.0% | 0 | 0 |
| 固定搭配 / 常用短语 | 7,366 | 97.25% | 0 | 208 |
| 同义词 / 近义词 | 6,852 | 90.47% | 55 | 667 |
| 反义词 | 2,056 | 27.15% | 3,405 | 2,113 |
| 词根词缀 | 4,510 | 59.55% | 609 | 2,455 |
| 真实历史词源 (Wiktionary) | 6,218 | 82.1% | 178 | 1,178 |
| 易混词（拼写或音素） | 3,182 | 42.01% | — | — |

## V3 重建学习分组统计

| 专题分类 | 分组数量 |
|---|---:|
| `synonym` | 3,271 |
| `antonym` | 959 |
| `root_affix` | 179 |
| `etymology` | 76 |
| `spelling_confusable` | 731 |
| `sound_confusable` | 1,612 |
| `homophone` | 50 |
| `derivation` | 504 |
| `polysemy` | 180 |
| `collocation_phrase` | 18 |
| `toeic_business` | 244 |
| `grammar_confusable` | 24 |

## 拆分后的按需加载 JSON 文件清单 (`public/data/v3/`)

| 文件名 | 大小 (KB) |
|---|---:|
| `words-core.json` | 4515.6 KB |
| `pronunciations.json` | 1170.4 KB |
| `definitions.json` | 4497.8 KB |
| `synonyms.json` | 9099.6 KB |
| `antonyms.json` | 737.9 KB |
| `roots.json` | 1269.6 KB |
| `etymology.json` | 3308.2 KB |
| `derivatives.json` | 1026.9 KB |
| `spelling-confusion.json` | 238.0 KB |
| `phonetic-confusion.json` | 1546.7 KB |
| `collocations.json` | 1757.7 KB |
| `examples.json` | 7238.2 KB |
| `contexts.json` | 5634.3 KB |
| `learning-groups.json` | 7810.6 KB |
| `quality-report.json` | 1.3 KB |
