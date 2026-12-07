import type { SceneMeta, SceneId } from '@/types/scene'

export const SCENE_LIST: SceneMeta[] = [
  {
    id: 'word_universe',
    nameZh: '单词宇宙',
    nameEn: 'Word Universe',
    shortDesc: '星球式全景词汇知识图谱，支持 1–3 层局部展开与多维筛选',
    accentColor: '#38bdf8',
    primaryRelations: ['synonym', 'antonym', 'same_root', 'derivation', 'spelling_similar', 'topic_related']
  },
  {
    id: 'synonym_galaxy',
    nameZh: '同义词星系',
    nameEn: 'Synonym Galaxy',
    shortDesc: '绿色语义星云聚集同义词与近义词，支持按词性义项辨析',
    accentColor: '#22c55e',
    primaryRelations: ['synonym', 'near_synonym', 'degree_scale', 'register_pair']
  },
  {
    id: 'antonym_world',
    nameZh: '反义词世界',
    nameEn: 'Antonym World',
    shortDesc: '双极对立的能量场域，直观呈现反义词对与义项对应关系',
    accentColor: '#ef4444',
    primaryRelations: ['antonym']
  },
  {
    id: 'root_forest',
    nameZh: '词根森林',
    nameEn: 'Root Forest',
    shortDesc: '树干为词根、树冠果实为同根派生词的立体森林景观',
    accentColor: '#f97316',
    primaryRelations: ['same_root', 'derivation']
  },
  {
    id: 'affix_factory',
    nameZh: '词缀工厂',
    nameEn: 'Affix Factory',
    shortDesc: '前缀、词根、后缀 3D 积木交互工坊，拼装匹配真实词库',
    accentColor: '#06b6d4',
    primaryRelations: ['same_prefix', 'same_root', 'same_suffix', 'derivation']
  },
  {
    id: 'etymology_museum',
    nameZh: '词源博物馆',
    nameEn: 'Etymology Museum',
    shortDesc: '历史词源演变展厅，与人为联想记忆角严格分栏展示',
    accentColor: '#d97706',
    primaryRelations: ['same_etymology', 'same_root']
  },
  {
    id: 'spelling_maze',
    nameZh: '拼写迷宫',
    nameEn: 'Spelling Maze',
    shortDesc: '近形词立体迷宫，逐字母高亮拼写差异并支持辨析挑战',
    accentColor: '#a855f7',
    primaryRelations: ['spelling_similar', 'uk_us_variant', 'grammar_confusable']
  },
  {
    id: 'sound_lab',
    nameZh: '声音实验室',
    nameEn: 'Sound Lab',
    shortDesc: '3D 声波共振实验室，辨析发音相似词、同音词与口语匹配',
    accentColor: '#3b82f6',
    primaryRelations: ['sound_similar', 'homophone']
  },
  {
    id: 'word_evolution',
    nameZh: '单词进化空间',
    nameEn: 'Word Evolution Space',
    shortDesc: '双螺旋与进化树形态展示不同词性与多级派生链条',
    accentColor: '#06b6d4',
    primaryRelations: ['derivation', 'same_suffix']
  },
  {
    id: 'polysemy_portal',
    nameZh: '多义词传送门',
    nameEn: 'Polysemy Portal',
    shortDesc: '同一单词通往不同主题语境与义项维度的 3D 传送门',
    accentColor: '#ec4899',
    primaryRelations: ['polysemy', 'collocation', 'phrasal_verb']
  },
  {
    id: 'toeic_city',
    nameZh: 'TOEIC商务城市',
    nameEn: 'TOEIC Business City',
    shortDesc: '办公室、机场、酒店、工厂、银行、商场等 3D 商务街区词库',
    accentColor: '#eab308',
    primaryRelations: ['topic_related', 'collocation', 'register_pair']
  },
  {
    id: 'monster_arena',
    nameZh: '遗忘怪兽竞技场',
    nameEn: 'Forgetting Monster Arena',
    shortDesc: '由错词与待复习词召唤的 3D 遗忘怪兽对战复习游戏',
    accentColor: '#f43f5e',
    primaryRelations: ['synonym', 'antonym', 'spelling_similar']
  }
]

export const SCENE_MAP: Record<SceneId, SceneMeta> = SCENE_LIST.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<SceneId, SceneMeta>
)
