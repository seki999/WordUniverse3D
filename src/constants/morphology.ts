import type { EtymologyStage, VerificationStatus } from '@/types/vocabulary'

export interface AffixBlueprint {
  affix: string
  kind: 'prefix' | 'suffix'
  meaningZh: string
  posHint?: string
  status: VerificationStatus
}

/**
 * Editorial reference blocks for the 3D Affix Factory & Morphology analyzer.
 * Explicitly tagged as editorial_seed_not_source_verified.
 */
export const PREFIX_BLUEPRINTS: AffixBlueprint[] = [
  { affix: 're', kind: 'prefix', meaningZh: '再次 / 返回', status: 'editorial_seed_not_source_verified' },
  { affix: 'un', kind: 'prefix', meaningZh: '否定 / 相反', status: 'editorial_seed_not_source_verified' },
  { affix: 'in', kind: 'prefix', meaningZh: '向内 / 否定', status: 'editorial_seed_not_source_verified' },
  { affix: 'im', kind: 'prefix', meaningZh: '向内 / 否定', status: 'editorial_seed_not_source_verified' },
  { affix: 'dis', kind: 'prefix', meaningZh: '分离 / 否定', status: 'editorial_seed_not_source_verified' },
  { affix: 'pre', kind: 'prefix', meaningZh: '提前 / 在前', status: 'editorial_seed_not_source_verified' },
  { affix: 'pro', kind: 'prefix', meaningZh: '向前 / 支持', status: 'editorial_seed_not_source_verified' },
  { affix: 'con', kind: 'prefix', meaningZh: '共同 / 一起', status: 'editorial_seed_not_source_verified' },
  { affix: 'com', kind: 'prefix', meaningZh: '共同 / 一起', status: 'editorial_seed_not_source_verified' },
  { affix: 'sub', kind: 'prefix', meaningZh: '在下 / 次级', status: 'editorial_seed_not_source_verified' },
  { affix: 'trans', kind: 'prefix', meaningZh: '跨越 / 转移', status: 'editorial_seed_not_source_verified' },
  { affix: 'ex', kind: 'prefix', meaningZh: '向外 / 出去', status: 'editorial_seed_not_source_verified' },
  { affix: 'de', kind: 'prefix', meaningZh: '向下 / 去除', status: 'editorial_seed_not_source_verified' },
  { affix: 'ad', kind: 'prefix', meaningZh: '朝向 / 加强', status: 'editorial_seed_not_source_verified' },
  { affix: 'ab', kind: 'prefix', meaningZh: '离开 / 偏离', status: 'editorial_seed_not_source_verified' },
  { affix: 'inter', kind: 'prefix', meaningZh: '在…之间', status: 'editorial_seed_not_source_verified' },
  { affix: 'over', kind: 'prefix', meaningZh: '过度 / 在上', status: 'editorial_seed_not_source_verified' },
  { affix: 'mis', kind: 'prefix', meaningZh: '错误 / 不当', status: 'editorial_seed_not_source_verified' },
  { affix: 'per', kind: 'prefix', meaningZh: '贯穿 / 完全', status: 'editorial_seed_not_source_verified' },
  { affix: 'ob', kind: 'prefix', meaningZh: '对着 / 逆向', status: 'editorial_seed_not_source_verified' }
]

export const SUFFIX_BLUEPRINTS: AffixBlueprint[] = [
  { affix: 'tion', kind: 'suffix', meaningZh: '行为/状态名词', posHint: 'n.', status: 'editorial_seed_not_source_verified' },
  { affix: 'sion', kind: 'suffix', meaningZh: '行为/状态名词', posHint: 'n.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ment', kind: 'suffix', meaningZh: '结果/过程名词', posHint: 'n.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ance', kind: 'suffix', meaningZh: '性质/状态名词', posHint: 'n.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ence', kind: 'suffix', meaningZh: '性质/状态名词', posHint: 'n.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ity', kind: 'suffix', meaningZh: '抽象性质名词', posHint: 'n.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ness', kind: 'suffix', meaningZh: '状态/属性名词', posHint: 'n.', status: 'editorial_seed_not_source_verified' },
  { affix: 'er', kind: 'suffix', meaningZh: '人/器具名词', posHint: 'n.', status: 'editorial_seed_not_source_verified' },
  { affix: 'or', kind: 'suffix', meaningZh: '执行者名词', posHint: 'n.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ist', kind: 'suffix', meaningZh: '专业人士/主义者', posHint: 'n.', status: 'editorial_seed_not_source_verified' },
  { affix: 'able', kind: 'suffix', meaningZh: '可…的', posHint: 'adj.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ible', kind: 'suffix', meaningZh: '可…的', posHint: 'adj.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ive', kind: 'suffix', meaningZh: '具有…倾向的', posHint: 'adj.', status: 'editorial_seed_not_source_verified' },
  { affix: 'al', kind: 'suffix', meaningZh: '…属性的', posHint: 'adj.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ous', kind: 'suffix', meaningZh: '充满…的', posHint: 'adj.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ful', kind: 'suffix', meaningZh: '富有…的', posHint: 'adj.', status: 'editorial_seed_not_source_verified' },
  { affix: 'less', kind: 'suffix', meaningZh: '无…的', posHint: 'adj.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ize', kind: 'suffix', meaningZh: '使…化', posHint: 'v.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ate', kind: 'suffix', meaningZh: '使产生/动词后缀', posHint: 'v.', status: 'editorial_seed_not_source_verified' },
  { affix: 'ly', kind: 'suffix', meaningZh: '副词方式标记', posHint: 'adv.', status: 'editorial_seed_not_source_verified' }
]

export interface RootEtymologyExhibit {
  rootId: string
  originLanguage: string
  protoForm: string
  literalMeaning: string
  stages: EtymologyStage[]
  mnemonicExample: string
  status: VerificationStatus
}

/**
 * Historical etymology exhibits for the 11 root families present in vocabulary_graph.json.
 * Historical etymology is stored separately from mnemonicExample, and clearly marked as editorial_seed_not_source_verified.
 */
export const ROOT_ETYMOLOGY_EXHIBITS: Record<string, RootEtymologyExhibit> = {
  duct: {
    rootId: 'duct',
    originLanguage: 'Latin',
    protoForm: 'PIE *deuk- → Latin dūcere / ductus',
    literalMeaning: 'to lead, draw, bring (引导、拉引)',
    stages: [
      { era: 'Proto-Indo-European', language: 'PIE', form: '*deuk-', gloss: '引导、牵引' },
      { era: 'Classical Latin', language: 'Latin', form: 'dūcere / ductus', gloss: '带领、传导' },
      { era: 'Old French / Middle English', language: 'Middle English', form: 'conduire / produc-', gloss: '引入商务与科学词汇' },
      { era: 'Modern English', language: 'English', form: 'conduct, produce, reduce, deduct', gloss: '管理、生产、减少、扣除' }
    ],
    mnemonicExample: '【人为联想记忆，非词源】把 duct 想象成空调管道（duct），引导气流流向各处。',
    status: 'editorial_seed_not_source_verified'
  },
  'mit/miss': {
    rootId: 'mit/miss',
    originLanguage: 'Latin',
    protoForm: 'PIE *meit- → Latin mittere / missus',
    literalMeaning: 'to send, let go (送出、派遣、放行)',
    stages: [
      { era: 'Proto-Indo-European', language: 'PIE', form: '*meit-', gloss: '交换、送出' },
      { era: 'Classical Latin', language: 'Latin', form: 'mittere / missus', gloss: '派遣、发送' },
      { era: 'Middle English', language: 'Middle English', form: 'admitte / submitte', gloss: '允许进入、提交' },
      { era: 'Modern English', language: 'English', form: 'admit, submit, permit, transmit, mission', gloss: '承认、提交、允许、传输、任务' }
    ],
    mnemonicExample: '【人为联想记忆，非词源】mission（任务）就是“被派送出去要完成的事”。',
    status: 'editorial_seed_not_source_verified'
  },
  'tain/ten': {
    rootId: 'tain/ten',
    originLanguage: 'Latin',
    protoForm: 'PIE *ten- → Latin tenēre → Old French tenir',
    literalMeaning: 'to hold, keep, stretch (持有、握住)',
    stages: [
      { era: 'Proto-Indo-European', language: 'PIE', form: '*ten-', gloss: '伸展、拉紧' },
      { era: 'Classical Latin', language: 'Latin', form: 'tenēre', gloss: '握持、保留' },
      { era: 'Old French', language: 'Old French', form: 'tenir / -tain', gloss: '法语元音变化形成 -tain' },
      { era: 'Modern English', language: 'English', form: 'retain, maintain, contain, obtain, tenant', gloss: '保留、维持、包含、获得、租户' }
    ],
    mnemonicExample: '【人为联想记忆，非词源】container（集装箱）把货物牢牢“持握”在里面。',
    status: 'editorial_seed_not_source_verified'
  },
  spect: {
    rootId: 'spect',
    originLanguage: 'Latin',
    protoForm: 'PIE *spek- → Latin specere / spectāre',
    literalMeaning: 'to look at, observe (看、审视)',
    stages: [
      { era: 'Proto-Indo-European', language: 'PIE', form: '*spek-', gloss: '观察、注视' },
      { era: 'Classical Latin', language: 'Latin', form: 'specere / spectāre', gloss: '细看、检视' },
      { era: 'Old French / Middle English', language: 'Middle English', form: 'respect / suspect', gloss: '回头看→尊重；暗中看→怀疑' },
      { era: 'Modern English', language: 'English', form: 'inspect, respect, prospect, spectator', gloss: '检查、尊重、前景、观众' }
    ],
    mnemonicExample: '【人为联想记忆，非词源】spectacles（眼镜）是用来“看”的工具。',
    status: 'editorial_seed_not_source_verified'
  },
  port: {
    rootId: 'port',
    originLanguage: 'Latin',
    protoForm: 'PIE *per- → Latin portāre',
    literalMeaning: 'to carry, bear (搬运、携带)',
    stages: [
      { era: 'Proto-Indo-European', language: 'PIE', form: '*per-', gloss: '引领穿过、运送' },
      { era: 'Classical Latin', language: 'Latin', form: 'portāre', gloss: '搬运、承载' },
      { era: 'Old French', language: 'Old French', form: 'porter', gloss: '携带、运输' },
      { era: 'Modern English', language: 'English', form: 'transport, import, export, portable, porter', gloss: '运输、进口、出口、便携的、搬运工' }
    ],
    mnemonicExample: '【人为联想记忆，非词源】airport（机场）和 seaport（港口）都是“搬运客货”的枢纽。',
    status: 'editorial_seed_not_source_verified'
  },
  tract: {
    rootId: 'tract',
    originLanguage: 'Latin',
    protoForm: 'PIE *tragh- → Latin trahere / tractus',
    literalMeaning: 'to draw, pull, drag (拉、拽)',
    stages: [
      { era: 'Proto-Indo-European', language: 'PIE', form: '*tragh-', gloss: '拖拽' },
      { era: 'Classical Latin', language: 'Latin', form: 'trahere / tractus', gloss: '拉动、吸引' },
      { era: 'Middle English', language: 'Middle English', form: 'contract / abstract', gloss: '拉到一起→合同；抽出→抽象' },
      { era: 'Modern English', language: 'English', form: 'attract, distract, contract, abstract, subtract', gloss: '吸引、分心、合同、抽象、减去' }
    ],
    mnemonicExample: '【人为联想记忆，非词源】tractor（拖拉机）就是专门用来“拉”的机器。',
    status: 'editorial_seed_not_source_verified'
  },
  'scrib/script': {
    rootId: 'scrib/script',
    originLanguage: 'Latin',
    protoForm: 'PIE *skribh- → Latin scrībere / scrīptus',
    literalMeaning: 'to scratch, carve, write (刻画、书写)',
    stages: [
      { era: 'Proto-Indo-European', language: 'PIE', form: '*skribh-', gloss: '划刻、切开' },
      { era: 'Classical Latin', language: 'Latin', form: 'scrībere / scrīptus', gloss: '书写、记录' },
      { era: 'Middle English', language: 'Middle English', form: 'describen / script', gloss: '描写、手稿' },
      { era: 'Modern English', language: 'English', form: 'describe, prescribe, subscribe, description, script', gloss: '描述、开处方、订阅、说明书、脚本' }
    ],
    mnemonicExample: '【人为联想记忆，非词源】subscribe（订阅）原意是“在文件下方签名”。',
    status: 'editorial_seed_not_source_verified'
  },
  struct: {
    rootId: 'struct',
    originLanguage: 'Latin',
    protoForm: 'PIE *stere- → Latin struere / structus',
    literalMeaning: 'to pile up, build (堆砌、建造)',
    stages: [
      { era: 'Proto-Indo-European', language: 'PIE', form: '*stere-', gloss: '铺展、层叠' },
      { era: 'Classical Latin', language: 'Latin', form: 'struere / structus', gloss: '搭建、构造' },
      { era: 'Middle English', language: 'Middle English', form: 'construccion / instruct', gloss: '建筑、在内心搭建知识→指导' },
      { era: 'Modern English', language: 'English', form: 'construct, structure, instruct, infrastructure', gloss: '建造、结构、指导、基础设施' }
    ],
    mnemonicExample: '【人为联想记忆，非词源】把 struct 记作“建筑钢架结构”。',
    status: 'editorial_seed_not_source_verified'
  },
  cred: {
    rootId: 'cred',
    originLanguage: 'Latin',
    protoForm: 'PIE *kred-dhē- → Latin crēdere',
    literalMeaning: 'to place trust/heart in, believe (托付真心、相信)',
    stages: [
      { era: 'Proto-Indo-European', language: 'PIE', form: '*kred-dhē-', gloss: '将心托付' },
      { era: 'Classical Latin', language: 'Latin', form: 'crēdere', gloss: '信任、赊账' },
      { era: 'Middle French / English', language: 'English', form: 'credit / credible', gloss: '信用、可信的' },
      { era: 'Modern English', language: 'English', form: 'credit, credible, incredible', gloss: '信用/学分、可信的、难以置信的' }
    ],
    mnemonicExample: '【人为联想记忆，非词源】credit card（信用卡）就是凭“信任”先消费后还款。',
    status: 'editorial_seed_not_source_verified'
  },
  dict: {
    rootId: 'dict',
    originLanguage: 'Latin',
    protoForm: 'PIE *deik- → Latin dīcere / dictus',
    literalMeaning: 'to point out, say, declare (指出、说、宣称)',
    stages: [
      { era: 'Proto-Indo-European', language: 'PIE', form: '*deik-', gloss: '指明、陈述' },
      { era: 'Classical Latin', language: 'Latin', form: 'dīcere / dictus', gloss: '说出、口述' },
      { era: 'Middle English', language: 'Middle English', form: 'dictate / predict', gloss: '听写口述、预先说出' },
      { era: 'Modern English', language: 'English', form: 'predict, dictate', gloss: '预测、口述/支配' }
    ],
    mnemonicExample: '【人为联想记忆，非词源】dictionary（词典）是记录人类所有“说法与词汇”的书。',
    status: 'editorial_seed_not_source_verified'
  },
  'vis/vid': {
    rootId: 'vis/vid',
    originLanguage: 'Latin',
    protoForm: 'PIE *weid- → Latin vidēre / vīsus',
    literalMeaning: 'to see, perceive (看见、察觉)',
    stages: [
      { era: 'Proto-Indo-European', language: 'PIE', form: '*weid-', gloss: '看见→知晓' },
      { era: 'Classical Latin', language: 'Latin', form: 'vidēre / vīsus', gloss: '视觉、观看' },
      { era: 'Old French / Middle English', language: 'Middle English', form: 'vision / visible / evident', gloss: '视力、可见的、显而易见的' },
      { era: 'Modern English', language: 'English', form: 'vision, visible, visual, video, revise, provide, evidence', gloss: '愿景、可见的、视觉的、视频、修订、提供、证据' }
    ],
    mnemonicExample: '【人为联想记忆，非词源】provide（提供）= pro（提前）+ vid（看到）→ 提前预见需求并备好。',
    status: 'editorial_seed_not_source_verified'
  }
}

export interface ToeicDistrict {
  id: string
  nameZh: string
  nameEn: string
  topics: string[]
  position: [number, number, number]
  size: [number, number, number]
  color: string
  icon: string
}

/**
 * 3D architectural districts for TOEIC Business City mapped directly to real topics in vocabulary_graph.json.
 */
export const TOEIC_CITY_DISTRICTS: ToeicDistrict[] = [
  {
    id: 'office_tower',
    nameZh: '商务办公大厦',
    nameEn: 'Office & HR Tower',
    topics: ['chapter 01 办公室事务', 'chapter 02 商务谈判', 'chapter 03 求职与面试', 'chapter 09 企划'],
    position: [-26, 0, -18],
    size: [14, 24, 14],
    color: '#38bdf8',
    icon: '🏢'
  },
  {
    id: 'airport_hub',
    nameZh: '国际机场与物流枢纽',
    nameEn: 'Airport & Logistics Hub',
    topics: ['chapter 10 运输', 'chapter 11 旅行'],
    position: [28, 0, -22],
    size: [18, 12, 14],
    color: '#60a5fa',
    icon: '✈️'
  },
  {
    id: 'hotel_dining',
    nameZh: '商务酒店与餐饮街区',
    nameEn: 'Hotel & Dining Plaza',
    topics: ['chapter 12 就餐', 'chapter 11 旅行'],
    position: [26, 0, 20],
    size: [14, 18, 14],
    color: '#f59e0b',
    icon: '🏨'
  },
  {
    id: 'tech_factory',
    nameZh: '研发中心与智造工厂',
    nameEn: 'R&D & Tech Factory',
    topics: ['chapter 04 产品研发与生产', 'chapter 08 科技'],
    position: [-28, 0, 20],
    size: [18, 14, 15],
    color: '#06b6d4',
    icon: '🏭'
  },
  {
    id: 'finance_bank',
    nameZh: '金融银行总部',
    nameEn: 'Finance & Banking Center',
    topics: ['chapter 06 财务', 'chapter 07 金融与投资'],
    position: [0, 0, -28],
    size: [15, 28, 15],
    color: '#22c55e',
    icon: '🏦'
  },
  {
    id: 'shopping_mall',
    nameZh: '商业购物与营销广场',
    nameEn: 'Retail & Marketing Mall',
    topics: ['chapter 05 市场营销', 'chapter 13 购物'],
    position: [0, 0, 26],
    size: [18, 13, 14],
    color: '#ec4899',
    icon: '🏬'
  },
  {
    id: 'academy_dome',
    nameZh: '认知核心馆',
    nameEn: 'Core Cognition Center',
    topics: ['chapter 14 认知词汇'],
    position: [0, 0, 0],
    size: [13, 16, 13],
    color: '#a855f7',
    icon: '🌐'
  }
]
