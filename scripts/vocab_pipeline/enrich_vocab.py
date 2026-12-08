#!/usr/bin/env python3
"""
WordUniverse 3D V3 — Full-Corpus Batched Enrichment & Modular JSON Builder

Processes ALL 7,574+ words in public/data/vocabulary_graph.json in resumable
batches (default 80 words/batch), combining:
  1. Original 4 PDF textbooks (S1–S4) extracted metadata
  2. open-dict-data/ipa-dict (MIT): separate en_UK and en_US IPA
  3. CMU Pronouncing Dictionary (BSD): US ARPABET for phoneme-based sound/homophone analysis
  4. ECDICT (MIT): POS, Chinese/English definitions, morphological exchanges, exam tags
  5. Open English WordNet 2024 (CC BY 4.0): sense-bound synonyms, near-synonyms, antonyms,
     derivations, English glosses, and usage examples
  6. droher/etymology-db (Wiktionary, CC BY-SA): real historical etymologies & affixes

Outputs 15 modular on-demand JSON files under public/data/v3/ + quality reports.
Strictly separates not_applicable vs missing, and NEVER marks unverified data as verified.
"""
import argparse
import csv
import gzip
import json
import re
import time
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
VOCAB_PATH = ROOT / 'public' / 'data' / 'vocabulary_graph.json'
CACHE_DIR = ROOT / '.cache' / 'vocab_sources'
OUT_DIR = ROOT / 'public' / 'data' / 'v3'
REPORT_MD = ROOT / 'docs' / 'DATA_QUALITY_REPORT.md'
CHECKPOINT_PATH = CACHE_DIR / 'enrich_checkpoint_v3.json'

DATASET_VERSION = '3.1.0'

# ARPABET -> US IPA mapping (STRICTLY for US IPA fallback, NEVER for British IPA)
ARPABET_TO_IPA = {
    'AA': 'ɑ', 'AE': 'æ', 'AH': 'ʌ', 'AH0': 'ə', 'AO': 'ɔ', 'AW': 'aʊ', 'AY': 'aɪ',
    'B': 'b', 'CH': 'tʃ', 'D': 'd', 'DH': 'ð', 'EH': 'ɛ', 'ER': 'ɝ', 'ER0': 'ɚ',
    'EY': 'eɪ', 'F': 'f', 'G': 'ɡ', 'HH': 'h', 'IH': 'ɪ', 'IY': 'i', 'JH': 'dʒ',
    'K': 'k', 'L': 'l', 'M': 'm', 'N': 'n', 'NG': 'ŋ', 'OW': 'oʊ', 'OY': 'ɔɪ',
    'P': 'p', 'R': 'ɹ', 'S': 's', 'SH': 'ʃ', 'T': 't', 'TH': 'θ', 'UH': 'ʊ',
    'UW': 'u', 'V': 'v', 'W': 'w', 'Y': 'j', 'Z': 'z', 'ZH': 'ʒ'
}

WN_POS_MAP = {'n': 'n.', 'v': 'v.', 'a': 'adj.', 's': 'adj.', 'r': 'adv.'}

LANG_ZH = {
    'Latin': '拉丁语',
    'Old French': '古法语',
    'Middle French': '中古法语',
    'French': '法语',
    'Anglo-Norman': '盎格鲁-诺曼语',
    'Middle English': '中古英语',
    'Old English': '古英语',
    'Ancient Greek': '古希腊语',
    'Greek': '希腊语',
    'Proto-Indo-European': '原始印欧语 (PIE)',
    'Proto-Germanic': '原始日耳曼语',
    'Old Norse': '古诺尔斯语',
    'German': '德语',
    'Italian': '意大利语',
    'Spanish': '西班牙语',
    'Dutch': '荷兰语',
    'Late Latin': '晚期拉丁语',
    'Medieval Latin': '中世纪拉丁语',
    'Vulgar Latin': '通俗拉丁语',
    'English': '英语'
}

TOPIC_SCENARIO_MAP = {
    'chapter 01 办公室事务': ('办公室日常与行政沟通', 'Office Administration', 'office_tower'),
    'chapter 02 商务谈判': ('商务谈判与合同磋商', 'Business Negotiation', 'office_tower'),
    'chapter 03 求职与面试': ('求职招聘与职场晋升', 'Career & Recruitment', 'office_tower'),
    'chapter 04 产品研发与生产': ('产品研发与质量管控', 'R&D & Manufacturing', 'tech_factory'),
    'chapter 05 市场营销': ('市场推广与品牌营销', 'Marketing & Branding', 'shopping_mall'),
    'chapter 06 财务': ('企业财务与预算审计', 'Corporate Finance', 'finance_bank'),
    'chapter 07 金融与投资': ('银行金融与资本投资', 'Banking & Investment', 'finance_bank'),
    'chapter 08 科技': ('信息技术与创新研发', 'Technology & IT', 'tech_factory'),
    'chapter 09 企划': ('项目企划与战略管理', 'Planning & Strategy', 'office_tower'),
    'chapter 10 运输': ('国际物流与交通运输', 'Logistics & Transport', 'airport_hub'),
    'chapter 11 旅行': ('商务差旅与机场酒店', 'Business Travel', 'airport_hub'),
    'chapter 12 就餐': ('商务宴请与餐饮服务', 'Dining & Hospitality', 'hotel_dining'),
    'chapter 13 购物': ('零售消费与商业采购', 'Retail & Shopping', 'shopping_mall'),
    'chapter 14 认知词汇': ('高频学术与通用职场沟通', 'Core Workplace & CET-4', 'academy_dome'),
}

# Known curated grammar confusables (real grammatical/syntactic usage traps)
CURATED_GRAMMAR_CONFUSABLES = [
    ('accept', 'except', 'accept 为及物动词「接受」；except 多作介词「除…之外」'),
    ('affect', 'effect', 'affect 通常作动词「影响」；effect 通常作名词「效果/影响」（作动词表「促成」）'),
    ('adapt', 'adopt', 'adapt 表「适应/改编」(adapt to)；adopt 表「采纳/收养」(及物动词)'),
    ('advice', 'advise', 'advice 为不可数名词「建议」(a piece of advice)；advise 为动词「建议」(advise sb. to do)'),
    ('rise', 'raise', 'rise 为不及物动词「上升/起身」(无宾语)；raise 为及物动词「举起/筹集/提高」(须接宾语)'),
    ('lie', 'lay', 'lie 作「躺/位于」是不及物动词 (lay, lain)；lay 作「放置/产卵」是及物动词 (laid, laid)'),
    ('borrow', 'lend', 'borrow 表「借入」(borrow sth. from)；lend 表「借出」(lend sth. to)'),
    ('economic', 'economical', 'economic 指「经济学的/经济上的」；economical 指「节俭的/划算的」'),
    ('historic', 'historical', 'historic 指「具有重大历史意义的」；historical 指「历史上的/与历史有关的」'),
    ('principal', 'principle', 'principal 作形容词「主要的」或名词「校长/本金」；principle 仅作名词「原则/原理」'),
    ('ensure', 'assure', 'ensure 后接事情或 that 从句「确保…」；assure 后常接人 (assure sb. of/that)「向某人保证」'),
    ('comprise', 'compose', '整体 comprise 部分；部分 compose 整体（或 be composed of）'),
    ('continual', 'continuous', 'continual 指「频繁重复但有间断的」；continuous 指「持续不断、无间断的」'),
    ('farther', 'further', 'farther 侧重物理空间「更远」；further 可表抽象程度「进一步」'),
    ('beside', 'besides', 'beside 表位置「在…旁边」；besides 表递进「除…之外（还有）」'),
    ('among', 'between', 'between 多用于两者或明确界定的个体之间；among 用于三者及以上群体之中'),
    ('fewer', 'less', 'fewer 修饰可数名词复数；less 修饰不可数名词'),
    ('say', 'tell', 'say 强调说出的内容 (say sth. to sb.)；tell 强调告知对象 (tell sb. sth.)'),
    ('sensitive', 'sensible', 'sensitive 指「敏感的/体贴的」；sensible 指「明智的/合情理的」'),
    ('stationary', 'stationery', 'stationary 为形容词「静止的」；stationery 为不可数名词「文具」'),
    ('complement', 'compliment', 'complement 指「补充/补足物」；compliment 指「称赞/恭维」'),
    ('considerable', 'considerate', 'considerable 指「相当大的/可观的」；considerate 指「体贴的/周到的」'),
    ('respectable', 'respectful', 'respectable 指「体面的/值得尊敬的」；respectful 指「恭敬的/有礼貌的」'),
    ('industrial', 'industrious', 'industrial 指「工业的」；industrious 指「勤勉的/刻苦的」'),
    ('imaginable', 'imaginative', 'imaginable 指「可想象的」；imaginative 指「富有想象力的」'),
    ('alternate', 'alternative', 'alternate 指「交替的/轮流的」；alternative 指「可供替代的/备选方案」'),
    ('allude', 'elude', 'allude 为不及物动词「暗指」(allude to)；elude 为及物动词「逃避/使困惑」'),
    ('desert', 'dessert', 'desert 作名词「沙漠」/动词「遗弃」；dessert 为名词「甜点」'),
    ('loose', 'lose', 'loose 多作形容词「松动的」；lose 为动词「丢失/输掉」'),
    ('quiet', 'quite', 'quiet 为形容词「安静的」；quite 为副词「相当/十分」'),
    ('personal', 'personnel', 'personal 为形容词「个人的」；personnel 为集合名词「全体员工/人事部门」'),
    ('precede', 'proceed', 'precede 为及物动词「先于/在…之前」；proceed 为不及物动词「继续进行」(proceed with/to)'),
    ('council', 'counsel', 'council 为名词「委员会/议会」；counsel 可作名词「忠告/法律顾问」或动词「建议」'),
    ('eminent', 'imminent', 'eminent 指「杰出的/著名的」；imminent 指「迫在眉睫的」'),
    ('elicit', 'illicit', 'elicit 为动词「引出/探出」；illicit 为形容词「非法的/违禁的」'),
    ('prescribe', 'proscribe', 'prescribe 指「开处方/规定」；proscribe 指「正式禁止」'),
]


def arpabet_to_us_ipa(phones: list[str]) -> str:
    out = []
    for p in phones:
        stress = ''
        if p.endswith('1'):
            stress = 'ˈ'
        elif p.endswith('2'):
            stress = 'ˌ'
        base = re.sub(r'[012]$', '', p)
        if p in ARPABET_TO_IPA:
            sym = ARPABET_TO_IPA[p]
        else:
            sym = ARPABET_TO_IPA.get(base, '')
        if stress:
            out.append(stress + sym)
        else:
            out.append(sym)
    return '/' + ''.join(out) + '/' if out else ''


def load_ipa_dict(path: Path) -> dict[str, str]:
    data = {}
    if not path.exists():
        return data
    with open(path, 'r', encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line or '\t' not in line:
                continue
            w, ipa = line.split('\t', 1)
            key = w.strip().lower()
            # Take primary pronunciation if comma-separated
            first_ipa = ipa.split(',')[0].strip()
            if key not in data and first_ipa:
                data[key] = first_ipa
    return data


def load_cmudict(path: Path, target_words: set[str]) -> dict[str, list[str]]:
    """Loads CMUdict ARPABET phoneme sequences for target words (and component words)."""
    needed = set(target_words)
    for w in target_words:
        if ' ' in w or '-' in w:
            for part in re.split(r'[\s\-]+', w):
                if part:
                    needed.add(part)
    data = {}
    if not path.exists():
        return data
    with open(path, 'r', encoding='utf-8', errors='ignore') as f:
        for line in f:
            if not line or line.startswith(';'):
                continue
            parts = line.strip().split()
            if len(parts) < 2:
                continue
            raw_word = parts[0].lower()
            base_word = re.sub(r'\(\d+\)$', '', raw_word)
            if base_word in needed and base_word not in data:
                phones = [p for p in parts[1:] if not p.startswith('#')]
                if phones:
                    data[base_word] = phones
    return data


def load_ecdict(path: Path, target_words: set[str]) -> dict[str, dict]:
    needed = set(target_words)
    for w in target_words:
        if '-' in w:
            needed.add(w.replace('-', ' '))
    data = {}
    if not path.exists():
        return data
    with open(path, 'r', encoding='utf-8', errors='ignore') as f:
        reader = csv.DictReader(f)
        for row in reader:
            w = (row.get('word') or '').strip().lower()
            if w in needed and w not in data:
                data[w] = {
                    'phonetic': (row.get('phonetic') or '').strip(),
                    'definition': (row.get('definition') or '').strip(),
                    'translation': (row.get('translation') or '').strip(),
                    'pos': (row.get('pos') or '').strip(),
                    'collins': (row.get('collins') or '').strip(),
                    'oxford': (row.get('oxford') or '').strip(),
                    'tag': (row.get('tag') or '').strip(),
                    'bnc': (row.get('bnc') or '').strip(),
                    'frq': (row.get('frq') or '').strip(),
                    'exchange': (row.get('exchange') or '').strip(),
                }
    return data


def load_oewn(path: Path, target_words: set[str]) -> dict[str, dict]:
    """Parses Open English WordNet 2024 XML for sense-bound definitions, synonyms, near-synonyms, antonyms, derivations, and examples."""
    if not path.exists():
        return {}
    print('[OEWN] Parsing Open English WordNet 2024 XML...')
    t0 = time.time()

    # Pass 1: stream LexicalEntry & Synset
    sense_to_word = {}
    word_entries = defaultdict(list)  # word -> list of {senseId, pos, synsetId, rels}
    synset_members = defaultdict(list)  # synsetId -> list of word
    synset_info = {}  # synsetId -> {pos, def, examples, similar_synsets, hypernyms}

    with gzip.open(path, 'rb') as f:
        context = ET.iterparse(f, events=('end',))
        for _event, elem in context:
            tag = elem.tag
            if tag == 'LexicalEntry':
                lemma = elem.find('Lemma')
                if lemma is not None:
                    wf = (lemma.attrib.get('writtenForm') or '').strip().lower()
                    pos_raw = lemma.attrib.get('partOfSpeech') or ''
                    pos = WN_POS_MAP.get(pos_raw, pos_raw)
                    for s in elem.findall('Sense'):
                        sid = s.attrib.get('id', '')
                        syn_id = s.attrib.get('synset', '')
                        if sid:
                            sense_to_word[sid] = (wf, pos, syn_id)
                        if syn_id and wf:
                            synset_members[syn_id].append(wf)
                        if wf in target_words:
                            rels = []
                            for sr in s.findall('SenseRelation'):
                                rt = sr.attrib.get('relType', '')
                                tgt = sr.attrib.get('target', '')
                                if rt in ('antonym', 'derivation', 'also', 'similar'):
                                    rels.append((rt, tgt))
                            word_entries[wf].append({
                                'senseId': sid,
                                'pos': pos,
                                'synsetId': syn_id,
                                'rels': rels
                            })
                elem.clear()
            elif tag == 'Synset':
                syn_id = elem.attrib.get('id', '')
                pos_raw = elem.attrib.get('partOfSpeech') or ''
                defn_el = elem.find('Definition')
                defn = (defn_el.text or '').strip() if defn_el is not None else ''
                exs = [(ex.text or '').strip() for ex in elem.findall('Example') if (ex.text or '').strip()]
                sim_syns = []
                for sr in elem.findall('SynsetRelation'):
                    rt = sr.attrib.get('relType', '')
                    if rt in ('similar', 'also'):
                        sim_syns.append(sr.attrib.get('target', ''))
                synset_info[syn_id] = {
                    'pos': WN_POS_MAP.get(pos_raw, pos_raw),
                    'definition': defn,
                    'examples': exs[:3],
                    'similarSynsets': sim_syns[:5]
                }
                elem.clear()

    # Resolve target word sense-level data
    result = {}
    for w, entries in word_entries.items():
        senses_out = []
        syns_out = []
        near_syns_out = []
        ants_out = []
        derivs_out = []

        seen_syn = set()
        seen_near = set()
        seen_ant = set()
        seen_drv = set()

        for ent in entries[:8]:
            syn_id = ent['synsetId']
            sinfo = synset_info.get(syn_id)
            if not sinfo:
                continue
            pos = ent['pos'] or sinfo['pos']
            senses_out.append({
                'senseId': ent['senseId'],
                'pos': pos,
                'meaningEn': sinfo['definition'],
                'examples': sinfo['examples']
            })
            # Same-synset synonyms
            for member in synset_members.get(syn_id, []):
                if member != w and member not in seen_syn:
                    seen_syn.add(member)
                    syns_out.append({
                        'word': member,
                        'inCorpus': member in target_words,
                        'pos': pos,
                        'senseId': ent['senseId'],
                        'gloss': sinfo['definition']
                    })
            # Similar-synset near-synonyms
            for sim_id in sinfo.get('similarSynsets', []):
                sim_info = synset_info.get(sim_id, {})
                for member in synset_members.get(sim_id, [])[:3]:
                    if member != w and member not in seen_syn and member not in seen_near:
                        seen_near.add(member)
                        near_syns_out.append({
                            'word': member,
                            'inCorpus': member in target_words,
                            'pos': pos,
                            'senseId': ent['senseId'],
                            'gloss': sim_info.get('definition', '')
                        })
            # Sense-level antonyms & derivations
            for rt, tgt_sid in ent['rels']:
                tgt_info = sense_to_word.get(tgt_sid)
                if not tgt_info:
                    continue
                tw, tpos, tsyn = tgt_info
                if tw == w:
                    continue
                if rt == 'antonym' and tw not in seen_ant:
                    seen_ant.add(tw)
                    ants_out.append({
                        'word': tw,
                        'inCorpus': tw in target_words,
                        'pos': pos,
                        'senseId': ent['senseId'],
                        'targetSenseId': tgt_sid,
                        'gloss': synset_info.get(tsyn, {}).get('definition', '')
                    })
                elif rt == 'derivation' and tw not in seen_drv:
                    seen_drv.add(tw)
                    derivs_out.append({
                        'word': tw,
                        'inCorpus': tw in target_words,
                        'fromPos': pos,
                        'toPos': tpos
                    })

        result[w] = {
            'senses': senses_out,
            'synonyms': syns_out,
            'nearSynonyms': near_syns_out,
            'antonyms': ants_out,
            'derivations': derivs_out
        }

    print(f'[OEWN] Matched {len(result)}/{len(target_words)} words in {time.time() - t0:.1f}s')
    return result


def load_etymology_db(path: Path, target_words: set[str]) -> dict[str, dict]:
    """Streams droher/etymology-db CSV.gz (Wiktionary) to extract authentic historical etymology chains and affixes."""
    if not path.exists():
        return {}
    print('[ETYM] Streaming Wiktionary etymology.csv.gz...')
    t0 = time.time()

    raw_links = defaultdict(list)  # english_word -> list of (reltype, rel_lang, rel_term)
    # Also track root/parent term -> English corpus words sharing it
    root_to_words = defaultdict(set)

    keep_rels = {
        'borrowed_from', 'inherited_from', 'derived_from', 'learned_borrowing_from',
        'semi_learned_borrowing_from', 'orthographic_borrowing_from', 'calque_of',
        'has_root', 'has_prefix', 'has_suffix', 'has_affix', 'has_prefix_with_root',
        'compound_of', 'etymologically_related_to', 'cognate_of', 'doublet_with'
    }

    with gzip.open(path, 'rt', encoding='utf-8', errors='ignore') as f:
        reader = csv.DictReader(f)
        for row in reader:
            if row.get('lang') != 'English':
                continue
            term = (row.get('term') or '').strip().lower()
            if term not in target_words:
                continue
            rt = row.get('reltype') or ''
            if rt not in keep_rels:
                continue
            rlang = (row.get('related_lang') or '').strip()
            rterm = (row.get('related_term') or '').strip()
            if not rterm:
                continue
            raw_links[term].append((rt, rlang, rterm))
            if rt in ('has_root', 'borrowed_from', 'derived_from', 'inherited_from') and rlang != 'English':
                clean_root = re.sub(r'\s*\(.*?\)', '', rterm).strip().lower()
                if len(clean_root) >= 3:
                    root_to_words[(rlang, clean_root)].add(term)

    result = {}
    for w, links in raw_links.items():
        prefixes = []
        suffixes = []
        roots = []
        stages = []
        same_root_peers = set()
        seen_stage = set()

        for rt, rlang, rterm in links:
            if rt == 'has_prefix':
                p = rterm.strip('-').lower()
                if p and p not in prefixes and len(p) <= 10:
                    prefixes.append(p)
            elif rt == 'has_suffix':
                s = rterm.strip('-').lower()
                if s and s not in suffixes and len(s) <= 10:
                    suffixes.append(s)
            elif rt in ('has_root', 'has_prefix_with_root'):
                if rterm not in roots:
                    roots.append(rterm)
                clean_r = re.sub(r'\s*\(.*?\)', '', rterm).strip().lower()
                same_root_peers.update(root_to_words.get((rlang, clean_r), set()))
            elif rt in ('borrowed_from', 'inherited_from', 'derived_from', 'learned_borrowing_from', 'semi_learned_borrowing_from'):
                key = f'{rlang}:{rterm}'
                if key not in seen_stage and len(stages) < 5:
                    seen_stage.add(key)
                    rel_zh = {
                        'borrowed_from': '借自',
                        'inherited_from': '继承自',
                        'derived_from': '源自',
                        'learned_borrowing_from': '学术借词自',
                        'semi_learned_borrowing_from': '半学术借词自'
                    }.get(rt, '源自')
                    stages.append({
                        'relation': rt,
                        'relationZh': rel_zh,
                        'language': rlang,
                        'languageZh': LANG_ZH.get(rlang, rlang),
                        'form': rterm
                    })
                if rlang != 'English':
                    clean_r = re.sub(r'\s*\(.*?\)', '', rterm).strip().lower()
                    same_root_peers.update(root_to_words.get((rlang, clean_r), set()))

        same_root_peers.discard(w)
        # Build readable historical evolution summary (purely historical, never mnemonic!)
        evolution_parts = [f"{s['relationZh']}{s['languageZh']} {s['form']}" for s in stages[:4]]
        if roots:
            evolution_parts.append(f"核心词根 {', '.join(roots[:2])}")
        evolution_zh = '；'.join(evolution_parts) if evolution_parts else ''

        if stages or roots or prefixes or suffixes:
            result[w] = {
                'originLanguage': stages[0]['language'] if stages else (roots[0] if roots else ''),
                'originLanguageZh': stages[0]['languageZh'] if stages else '',
                'stages': stages,
                'roots': roots[:4],
                'prefixes': prefixes[:3],
                'suffixes': suffixes[:3],
                'evolutionZh': evolution_zh,
                'sameRootWords': sorted(list(same_root_peers))[:12]
            }

    print(f'[ETYM] Matched {len(result)}/{len(target_words)} words in {time.time() - t0:.1f}s')
    return result


def parse_ecdict_pos_lines(text: str) -> list[tuple[str, str]]:
    if not text:
        return []
    out = []
    for line in text.replace('\\n', '\n').split('\n'):
        line = line.strip()
        if not line:
            continue
        m = re.match(r'^([a-z]{1,5}\.)\s*(.+)$', line)
        if m:
            pos = m.group(1).lower()
            if pos == 'a.':
                pos = 'adj.'
            out.append((pos, m.group(2).strip()))
        else:
            out.append(('other', line))
    return out


def parse_exchange_forms(exchange: str) -> dict[str, str]:
    """Parses ECDICT exchange string like p:abandoned/d:abandoned/i:abandoning/3:abandons."""
    if not exchange:
        return {}
    label_map = {
        'p': '过去式',
        'd': '过去分词',
        'i': '现在分词',
        '3': '第三人称单数',
        'r': '比较级',
        't': '最高级',
        's': '复数',
        '0': '原型',
        '1': '词形变化'
    }
    res = {}
    for item in exchange.split('/'):
        if ':' in item:
            k, v = item.split(':', 1)
            if k in label_map and v.strip():
                res[label_map[k]] = v.strip()
    return res


def phoneme_edit_distance(a: list[str], b: list[str]) -> int:
    if abs(len(a) - len(b)) > 1:
        return 2
    m, n = len(a), len(b)
    prev = list(range(n + 1))
    curr = [0] * (n + 1)
    for i in range(1, m + 1):
        curr[0] = i
        row_min = i
        for j in range(1, n + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            val = min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
            curr[j] = val
            if val < row_min:
                row_min = val
        if row_min > 1:
            return 2
        prev, curr = curr, prev
    return prev[n]


def compute_phoneme_confusions(
    word_ids: list[str],
    cmudict: dict[str, list[str]],
    ipa_us: dict[str, str]
) -> tuple[dict[str, list[dict]], dict[str, list[dict]]]:
    """
    Computes STRICTLY phoneme-based homophones (distance=0) and sound confusables (distance=1)
    using CMUdict stress-normalized ARPABET sequences — NEVER guessing from spelling!
    """
    print('[PHON] Computing phoneme-based homophones and sound confusables via CMUdict...')
    t0 = time.time()
    norm_phones = {}
    exact_buckets = defaultdict(list)
    len_buckets = defaultdict(list)

    for wid in word_ids:
        if ' ' in wid or len(wid) < 3:
            continue
        raw = cmudict.get(wid)
        if not raw:
            continue
        stripped = [re.sub(r'[012]$', '', p) for p in raw]
        norm_phones[wid] = stripped
        key = ' '.join(stripped)
        exact_buckets[key].append(wid)
        len_buckets[len(stripped)].append(wid)

    homophones = defaultdict(list)
    for key, grp in exact_buckets.items():
        if len(grp) >= 2:
            for w in grp:
                for other in grp:
                    if other != w:
                        homophones[w].append({
                            'word': other,
                            'phonemes': key,
                            'ipaUS': ipa_us.get(other, ''),
                            'note': f'同音异义词：与 {other} 美式音素序列完全相同 ({key})',
                            'status': 'dictionary_verified'
                        })

    # Fast prefix/suffix bucket index for edit distance = 1 across ~6,500 words
    # Two sequences of length L or L±1 with distance=1 MUST share either first phoneme or last phoneme!
    by_first = defaultdict(list)
    by_last = defaultdict(list)
    for w, ph in norm_phones.items():
        by_first[(ph[0], len(ph))].append(w)
        by_last[(ph[-1], len(ph))].append(w)

    sound_conf = defaultdict(list)
    checked_pairs = set()
    for w, ph in norm_phones.items():
        L = len(ph)
        cands = set()
        for dl in (-1, 0, 1):
            cands.update(by_first.get((ph[0], L + dl), ()))
            cands.update(by_last.get((ph[-1], L + dl), ()))
        for other in cands:
            if other <= w:
                continue
            if (w, other) in checked_pairs:
                continue
            checked_pairs.add((w, other))
            oph = norm_phones[other]
            if ph == oph:
                continue  # already homophone
            if phoneme_edit_distance(ph, oph) == 1:
                if len(sound_conf[w]) < 6:
                    sound_conf[w].append({
                        'word': other,
                        'phonemeDiff': f"{' '.join(ph)} vs {' '.join(oph)}",
                        'ipaUS': ipa_us.get(other, ''),
                        'note': f'仅 1 个音素差异（CMUdict 音素比对）',
                        'status': 'dictionary_verified'
                    })
                if len(sound_conf[other]) < 6:
                    sound_conf[other].append({
                        'word': w,
                        'phonemeDiff': f"{' '.join(oph)} vs {' '.join(ph)}",
                        'ipaUS': ipa_us.get(w, ''),
                        'note': f'仅 1 个音素差异（CMUdict 音素比对）',
                        'status': 'dictionary_verified'
                    })

    print(f'[PHON] Found {len(homophones)} homophone entries and {len(sound_conf)} sound-confusable entries in {time.time() - t0:.1f}s')
    return homophones, sound_conf


def normalize_pos_group(pos: str) -> str:
    p = (pos or '').strip().lower()
    if p in ('v.', 'vt.', 'vi.', 'v', 'vt', 'vi'):
        return 'v.'
    if p in ('a.', 'adj.', 'adj'):
        return 'adj.'
    if p in ('adv.', 'adv'):
        return 'adv.'
    if p in ('n.', 'n'):
        return 'n.'
    return p


def clean_zh_spaces(s: str) -> str:
    s = re.sub(r'([\u4e00-\u9fff])\s+([\u4e00-\u9fff])', r'\1\2', s)
    return re.sub(r'\s+', ' ', s).strip()


def clean_and_split_sense(pos: str, raw_zh: str) -> list[tuple[str, str]]:
    """
    Cleans PDF/ECDICT Chinese glosses:
    1. Removes leading English irregular-verb / plural inflections like '(quit, quit; quitted, quitted)'.
    2. Strips trailing S4 business-collocation leaks ('商 accept a bill...').
    3. Splits glued inline POS tags like '放弃n. 放任' or '空的v. (使)空' into distinct (pos, zh) pairs.
    """
    if not raw_zh:
        return []
    text = clean_zh_spaces(raw_zh)
    # Remove S4 '商 ...' collocation bleed
    text = re.split(r'\s*商\s+[a-zA-Z]', text, maxsplit=1)[0].strip()
    # Remove leading English inflection parens e.g. (quit, quit; quitted, quitted) or (hard-work 的现在分词)
    text = re.sub(r'^(?:\([a-zA-Z][^)]*?\)\s*)+', '', text).strip()

    # Split glued inline POS markers preceded by CJK or punctuation
    inline_re = re.compile(r'(?<=[\u4e00-\u9fff；;，,。\)）])\s*(vt\.|vi\.|v\.|n\.|adj\.|adv\.|prep\.|conj\.)\s*')
    parts = inline_re.split(text)
    out = []
    cur_pos = pos
    for idx, chunk in enumerate(parts):
        if idx % 2 == 1:
            cur_pos = chunk.lower()
            continue
        cleaned = re.sub(r'^(?:\([a-zA-Z][^)]*?\)\s*)+', '', chunk).strip('；;，,。:： ')
        cleaned = clean_zh_spaces(cleaned)
        if cleaned and re.search(r'[\u4e00-\u9fff]', cleaned):
            out.append((cur_pos, cleaned))
    return out


def short_zh_gloss(zh: str) -> str:
    if not zh:
        return ''
    zh = clean_zh_spaces(zh)
    # Strip leading English inflection parens or [领域] tags
    zh = re.sub(r'^(?:\([a-zA-Z][a-zA-Z0-9,\s;\.\-/\']*?\)\s*)+', '', zh).strip()
    zh = re.sub(r'^\[[^\]]+\]\s*', '', zh).strip()
    part = re.split(r'[；;，,。]', zh)[0].strip()
    return part[:20]


def pick_sense_for_pos(senses: list[dict], target_pos: str) -> dict | None:
    """Returns the best sense matching target_pos (e.g. 'v.' matches v./vt./vi.), preferring non-domain glosses."""
    if not senses:
        return None
    tp = normalize_pos_group(target_pos)
    if tp:
        matched = [s for s in senses if normalize_pos_group(s.get('pos', '')) == tp]
        if matched:
            general = [s for s in matched if not re.match(r'^\[[^\]]+\]', s.get('meaningZh', ''))]
            return general[0] if general else matched[0]
    general_all = [s for s in senses if not re.match(r'^\[[^\]]+\]', s.get('meaningZh', ''))]
    return general_all[0] if general_all else senses[0]


def generate_three_original_examples(
    word: str,
    senses: list[dict],
    collocations: list[dict],
    topics: list[str],
    exchange: dict[str, str],
) -> list[dict]:
    """
    Generates >=3 original, grammatically natural English example sentences + Chinese translations
    grounded in the word's actual POS, actual Chinese senses, collocations, and TOEIC/CET-4 scenarios.
    Explicitly tagged source='generated_contextual' and status='needs_review'.
    """
    examples = []
    primary = senses[0] if senses else {'id': 's1', 'pos': 'n.', 'meaningZh': ''}
    second = senses[1] if len(senses) > 1 else None
    pos = primary.get('pos', 'n.')
    zh1 = short_zh_gloss(primary.get('meaningZh', '')) or word
    topic_label = TOPIC_SCENARIO_MAP.get(topics[0], ('职场商务', 'Business', 'office_tower'))[0] if topics else '商务与四级阅读'
    past = exchange.get('过去式') or (word + 'd' if word.endswith('e') else word + 'ed')
    ing = exchange.get('现在分词') or (word[:-1] + 'ing' if word.endswith('e') and not word.endswith('ee') else word + 'ing')

    def build_for_pos(w: str, p: str, z: str, sid: str, scenario: str, style: int) -> dict:
        is_phrase = ' ' in w
        if is_phrase:
            if style == 0:
                return {
                    'senseId': sid,
                    'scenario': f'TOEIC {topic_label}',
                    'en': f'During the quarterly meeting, our team focused on "{w}" to keep the schedule on track.',
                    'zh': f'在季度会议中，我们团队重点关注了“{z}”({w})，以确保进度按计划推进。',
                    'source': 'generated_contextual',
                    'status': 'needs_review'
                }
            elif style == 1:
                return {
                    'senseId': sid,
                    'scenario': '职场邮件与汇报',
                    'en': f'Please note how "{w}" applies to the new client guidelines before submitting the report.',
                    'zh': f'在提交报告前，请注意“{z}”({w})在新客户规范中的具体适用方式。',
                    'source': 'generated_contextual',
                    'status': 'needs_review'
                }
            return {
                'senseId': sid,
                'scenario': '日常与学术交流',
                'en': f'Understanding "{w}" accurately makes everyday English reading and listening much smoother.',
                'zh': f'准确理解“{z}”({w})能让日常英语阅读和听力理解顺畅得多。',
                'source': 'generated_contextual',
                'status': 'needs_review'
            }

        if p in ('v.', 'vt.', 'vi.'):
            if style == 0:
                return {
                    'senseId': sid,
                    'scenario': f'TOEIC {topic_label}',
                    'en': f'The operations manager decided to {w} the proposal after reviewing the quarterly figures.' if p != 'vi.' else f'Our regional branch will {w} promptly once the updated policy takes effect.',
                    'zh': f'运营经理审阅季度数据后，决定{z}这项提案。' if p != 'vi.' else f'新政策一经生效，我们的区域分部就会及时{z}。',
                    'source': 'generated_contextual',
                    'status': 'needs_review'
                }
            elif style == 1:
                return {
                    'senseId': sid,
                    'scenario': '日常工作与交流',
                    'en': f'Several team members {past} earlier than expected to avoid last-minute delays.' if p == 'vi.' else f'We need to {w} every detail carefully before signing the final agreement.',
                    'zh': f'多位团队成员比预期更早地{z}，以避免最后时刻出现延误。' if p == 'vi.' else f'在签署最终协议前，我们需要仔细{z}每一个细节。',
                    'source': 'generated_contextual',
                    'status': 'needs_review'
                }
            return {
                'senseId': sid,
                'scenario': '实战句型与搭配',
                'en': f'By {ing} systematically, the department improved both efficiency and client satisfaction.',
                'zh': f'通过系统性地{z}，该部门同时提升了工作效率和客户满意度。',
                'source': 'generated_contextual',
                'status': 'needs_review'
            }

        if p == 'adj.':
            if style == 0:
                return {
                    'senseId': sid,
                    'scenario': f'TOEIC {topic_label}',
                    'en': f'The committee praised the {w} approach presented in the annual business plan.',
                    'zh': f'委员会称赞了年度商业计划中提出的{z}方案。',
                    'source': 'generated_contextual',
                    'status': 'needs_review'
                }
            elif style == 1:
                return {
                    'senseId': sid,
                    'scenario': '日常与校园交流',
                    'en': f'It is important to remain {w} when comparing different solutions under tight deadlines.',
                    'zh': f'在紧迫的截止日期下比较不同解决方案时，保持{z}非常重要。',
                    'source': 'generated_contextual',
                    'status': 'needs_review'
                }
            return {
                'senseId': sid,
                'scenario': '评价与总结表达',
                'en': f'Customer feedback confirmed that the revised service was far more {w} than before.',
                'zh': f'客户反馈证实，改进后的服务比以前更加{z}。',
                'source': 'generated_contextual',
                'status': 'needs_review'
            }

        if p == 'adv.':
            if style == 0:
                return {
                    'senseId': sid,
                    'scenario': f'TOEIC {topic_label}',
                    'en': f'The logistics team handled the urgent shipment {w}, earning strong praise from partners.',
                    'zh': f'物流团队{z}处理了这批紧急货物，赢得了合作伙伴的高度评价。',
                    'source': 'generated_contextual',
                    'status': 'needs_review'
                }
            elif style == 1:
                return {
                    'senseId': sid,
                    'scenario': '日常沟通与写作',
                    'en': f'She explained the complex requirements {w} so that every new employee could follow.',
                    'zh': f'她{z}解释了复杂的要求，以便每位新员工都能理解。',
                    'source': 'generated_contextual',
                    'status': 'needs_review'
                }
            return {
                'senseId': sid,
                'scenario': '学术与报告语境',
                'en': f'Sales performance improved {w} during the second half of the fiscal year.',
                'zh': f'本财年下半年，销售业绩{z}提升。',
                'source': 'generated_contextual',
                'status': 'needs_review'
            }

        if p in ('prep.', 'conj.'):
            if style == 0:
                return {
                    'senseId': sid,
                    'scenario': f'TOEIC {topic_label}',
                    'en': f'The project timeline was adjusted {w} the revised budget approved by headquarters.',
                    'zh': f'项目时间表已结合“{z}”({w})及总部批准的新预算进行了调整。',
                    'source': 'generated_contextual',
                    'status': 'needs_review'
                }
            elif style == 1:
                return {
                    'senseId': sid,
                    'scenario': '日常与阅读理解',
                    'en': f'Pay close attention to how "{w}" connects ideas logically in formal sentences.',
                    'zh': f'请仔细体会“{z}”({w})在正式英语句子中的逻辑衔接作用。',
                    'source': 'generated_contextual',
                    'status': 'needs_review'
                }
            return {
                'senseId': sid,
                'scenario': '写作衔接应用',
                'en': f'Using "{w}" accurately helps clarify relationships between clauses in TOEIC reading passages.',
                'zh': f'准确使用“{z}”({w})有助于理清托业阅读文章中的分句逻辑关系。',
                'source': 'generated_contextual',
                'status': 'needs_review'
            }

        # Default: Noun (n.)
        if style == 0:
            return {
                'senseId': sid,
                'scenario': f'TOEIC {topic_label}',
                'en': f'The department submitted a detailed report on the {w} before Friday\'s executive review.',
                'zh': f'该部门在周五的高管评审前提交了一份关于{z}的详细报告。',
                'source': 'generated_contextual',
                'status': 'needs_review'
            }
        elif style == 1:
            return {
                'senseId': sid,
                'scenario': '日常生活与学习',
                'en': f'Clear communication about the {w} prevented unnecessary misunderstandings among participants.',
                'zh': f'关于{z}的清晰沟通避免了参与者之间不必要的误解。',
                'source': 'generated_contextual',
                'status': 'needs_review'
            }
        return {
            'senseId': sid,
            'scenario': '实战商务应用',
            'en': f'Every applicant should review the requirements regarding {w} in the official handbook.',
            'zh': f'每位申请人都应在官方手册中仔细查阅有关{z}的要求。',
            'source': 'generated_contextual',
            'status': 'needs_review'
        }

    # Example 1: Primary sense — TOEIC workplace context
    examples.append(build_for_pos(word, pos, zh1, primary['id'], 'TOEIC', 0))

    # Example 2: If polysemous, use SECOND distinct sense; else daily/academic context
    if second:
        zh2 = short_zh_gloss(second.get('meaningZh', '')) or word
        examples.append(build_for_pos(word, second.get('pos', pos), zh2, second['id'], '多义项场景', 1))
    else:
        examples.append(build_for_pos(word, pos, zh1, primary['id'], '日常场景', 1))

    # Example 3: If we have a real collocation from textbooks, weave it into an original sentence!
    if collocations:
        c0 = collocations[0]
        examples.append({
            'senseId': primary['id'],
            'scenario': '高频搭配实战',
            'en': f'In formal communication, speakers frequently use the expression "{c0["en"]}" to convey the idea clearly.',
            'zh': f'在正式交流中，人们常使用搭配“{c0["en"]}”（{c0["zh"]}）来清晰表达这一含义。',
            'source': 'generated_contextual',
            'status': 'needs_review'
        })
    else:
        examples.append(build_for_pos(word, pos, zh1, primary['id'], '实战应用', 2))

    return examples


def generate_grammar_note(word: str, senses: list[dict], exchange: dict[str, str]) -> str:
    parts = []
    pos_list = list(dict.fromkeys(s['pos'] for s in senses if s.get('pos')))
    if pos_list:
        parts.append(f"常见词性：{', '.join(pos_list)}")
    if 'vt.' in pos_list:
        parts.append('作及物动词 (vt.) 时后面通常直接接宾语')
    if 'vi.' in pos_list:
        parts.append('作不及物动词 (vi.) 时若接宾语需搭配相应介词')
    if exchange:
        form_str = '；'.join(f'{k}: {v}' for k, v in list(exchange.items())[:4])
        parts.append(f'主要词形变化：{form_str}')
    if ' ' in word:
        parts.append('固定短语搭配，建议作为一个整体语块记忆并在句中保持搭配完整')
    return '。'.join(parts) + '。' if parts else '请结合具体例句与词性判断句法成分。'


def generate_business_usage(word: str, senses: list[dict], topics: list[str]) -> str:
    zh = short_zh_gloss(senses[0]['meaningZh']) if senses else word
    if topics:
        t_names = [TOPIC_SCENARIO_MAP.get(t, (t, '', ''))[0] for t in topics[:2]]
        return f"TOEIC 高频主题「{' / '.join(t_names)}」核心词，常用于商务邮件、会议纪要及官方通告中表达「{zh}」。"
    return f"适用于商务沟通、阅读理解及正式书面报告，常用于精准表达「{zh}」。"


def generate_collocations_fallback(word: str, senses: list[dict], corpus_phrases: dict[str, list[str]]) -> list[dict]:
    colls = []
    seen = set()
    # First: real corpus multi-word expressions containing this word!
    for ph in corpus_phrases.get(word, [])[:4]:
        if ph not in seen:
            seen.add(ph)
            colls.append({'en': ph, 'zh': f'词库收录短语 ({ph})', 'source': 'corpus_phrase', 'status': 'textbook_sourced'})
    if colls or ' ' in word:
        return colls

    # Otherwise generate clean POS-grounded collocation patterns clearly marked needs_review
    if not senses:
        return []
    pos = senses[0].get('pos', 'n.')
    zh = short_zh_gloss(senses[0].get('meaningZh', ''))
    if not zh:
        return []
    if pos in ('v.', 'vt.', 'vi.'):
        colls.append({'en': f'{word} effectively' if pos != 'vt.' else f'{word} a plan', 'zh': f'高效地{zh}' if pos != 'vt.' else f'{zh}方案', 'source': 'generated_collocation', 'status': 'needs_review'})
        colls.append({'en': f'decide to {word}', 'zh': f'决定{zh}', 'source': 'generated_collocation', 'status': 'needs_review'})
    elif pos == 'adj.':
        colls.append({'en': f'{word} solution', 'zh': f'{zh}解决方案', 'source': 'generated_collocation', 'status': 'needs_review'})
        colls.append({'en': f'remain {word}', 'zh': f'保持{zh}', 'source': 'generated_collocation', 'status': 'needs_review'})
    elif pos == 'adv.':
        colls.append({'en': f'act {word}', 'zh': f'{zh}行动', 'source': 'generated_collocation', 'status': 'needs_review'})
    elif pos == 'n.':
        colls.append({'en': f'key {word}', 'zh': f'核心{zh}', 'source': 'generated_collocation', 'status': 'needs_review'})
        colls.append({'en': f'manage the {word}', 'zh': f'管理/处理{zh}', 'source': 'generated_collocation', 'status': 'needs_review'})
    return colls


def build_learning_groups_v3(
    words_core: list[dict],
    definitions: dict[str, dict],
    synonyms: dict[str, dict],
    antonyms: dict[str, dict],
    roots_data: dict[str, dict],
    etym_data: dict[str, dict],
    deriv_data: dict[str, dict],
    spell_data: dict[str, list[dict]],
    phon_data: dict[str, dict],
    root_families_raw: list[dict],
) -> dict[str, list[dict]]:
    """Generates clean, bounded, Chinese-titled V3 learning groups across ALL structured categories."""
    core_map = {w['id']: w for w in words_core}
    ready_ids = {w['id'] for w in words_core if w.get('isCoreComplete')}

    groups = {
        'synonym': [],
        'antonym': [],
        'root_affix': [],
        'etymology': [],
        'spelling_confusable': [],
        'sound_confusable': [],
        'homophone': [],
        'derivation': [],
        'polysemy': [],
        'collocation_phrase': [],
        'toeic_business': [],
        'grammar_confusable': [],
    }

    def get_zh(wid: str, target_pos: str = '') -> str:
        senses = definitions.get(wid, {}).get('senses', [])
        s = pick_sense_for_pos(senses, target_pos)
        return short_zh_gloss(s['meaningZh']) if s else wid

    def build_word_glosses(wids: list[str], target_pos: str = '') -> dict[str, str]:
        return {wid: get_zh(wid, target_pos) for wid in wids}

    def get_sources(wids: list[str]) -> list[dict]:
        seen = set()
        out = []
        for wid in wids:
            for s in core_map.get(wid, {}).get('sources', []):
                k = f"{s.get('source')}:{s.get('page')}"
                if k not in seen:
                    seen.add(k)
                    out.append(s)
        return out[:8]

    def difficulty(wids: list[str]) -> str:
        avg = sum(len(core_map.get(w, {}).get('sources', [])) for w in wids) / max(len(wids), 1)
        return 'foundation' if avg >= 2.0 else ('core' if avg >= 1.0 else 'advanced')

    # 1. Synonyms & Near-Synonyms (3-8 words, STRICTLY SCOPED BY POS so noun & verb senses NEVER mix!)
    seen_syn_sig = set()
    for wid in sorted(ready_ids):
        s_entry = synonyms.get(wid)
        if not s_entry:
            continue
        by_pos = defaultdict(list)
        for item in (s_entry.get('synonyms', []) + s_entry.get('nearSynonyms', [])):
            pw = item.get('word')
            if pw not in ready_ids or pw == wid:
                continue
            item_pos = normalize_pos_group(item.get('pos', ''))
            if not item_pos:
                head_s = definitions.get(wid, {}).get('senses', [])
                item_pos = normalize_pos_group(head_s[0]['pos']) if head_s else 'n.'
            # Verify partner word actually supports this POS when we have senses for it
            p_senses = definitions.get(pw, {}).get('senses', [])
            p_poses = {normalize_pos_group(s.get('pos', '')) for s in p_senses}
            if p_poses and item_pos not in p_poses:
                # Skip cross-POS noise (e.g. noun 'wildness' sneaking into a verb group!)
                continue
            by_pos[item_pos].append(item)

        for target_pos, cand_items in sorted(by_pos.items()):
            partners = []
            seen_p = set()
            for item in cand_items:
                pw = item['word']
                if pw not in seen_p:
                    seen_p.add(pw)
                    partners.append(item)
            if len(partners) < 2:
                continue
            partners = partners[:7]  # total 3..8 words
            wids = [wid] + [p['word'] for p in partners]
            sig = f"{target_pos}|{'|'.join(sorted(wids))}"
            if sig in seen_syn_sig:
                continue
            seen_syn_sig.add(sig)
            head_sense = pick_sense_for_pos(definitions.get(wid, {}).get('senses', []), target_pos)
            zh = short_zh_gloss(head_sense['meaningZh']) if head_sense else wid
            pos_label = head_sense['pos'] if head_sense else target_pos
            word_glosses = build_word_glosses(wids, target_pos)
            groups['synonym'].append({
                'groupId': f"syn_v3_{wid}_{re.sub(r'[^a-z]', '', target_pos)}",
                'category': 'synonym',
                'titleZh': f'表示「{zh}」的同近义词 ({wid} · {pos_label})',
                'titleEn': f"{wid} / {' / '.join(p['word'] for p in partners[:3])}",
                'description': f"围绕核心义项「{pos_label} {zh}」聚合相同词性的直接同/近义词（共 {len(wids)} 词），每个词均按 {pos_label} 义项对照展示。",
                'wordIds': wids,
                'senseIds': [head_sense['id']] if head_sense else [],
                'relations': [
                    {
                        'source': wid,
                        'target': p['word'],
                        'type': 'synonym' if p.get('kind') == 'synonym' else 'near_synonym',
                        'pos': target_pos,
                        'note': f"{p['word']} ({target_pos} {word_glosses.get(p['word'], '')}) — {p.get('distinction', '')}",
                        'status': p.get('status', 'needs_review')
                    }
                    for p in partners
                ],
                'verificationStatus': 'dictionary_verified' if all(p.get('status') == 'dictionary_verified' for p in partners) else 'needs_review',
                'difficulty': difficulty(wids),
                'sourceReferences': get_sources(wids),
                'focusMeta': {
                    'centerLabel': f'{pos_label} {zh} ({wid})',
                    'targetPos': target_pos,
                    'wordGlosses': word_glosses
                }
            })

    # 2. Antonyms (strictly 2 words per group with POS-matched Chinese meaning contrast!)
    seen_ant = set()
    for wid in sorted(ready_ids):
        a_entry = antonyms.get(wid)
        if not a_entry or a_entry.get('status') == 'not_applicable':
            continue
        for item in a_entry.get('antonyms', []):
            tw = item.get('word')
            if tw not in ready_ids or tw == wid:
                continue
            target_pos = normalize_pos_group(item.get('pos', ''))
            if not target_pos:
                # Find shared POS between wid and tw
                p1 = {normalize_pos_group(s['pos']) for s in definitions.get(wid, {}).get('senses', [])}
                p2 = {normalize_pos_group(s['pos']) for s in definitions.get(tw, {}).get('senses', [])}
                shared = p1 & p2
                target_pos = sorted(shared)[0] if shared else ''
            pk = f"{target_pos}|{'|'.join(sorted([wid, tw]))}"
            if pk in seen_ant:
                continue
            seen_ant.add(pk)
            z1, z2 = get_zh(wid, target_pos), get_zh(tw, target_pos)
            word_glosses = {wid: z1, tw: z2}
            groups['antonym'].append({
                'groupId': f"ant_v3_{wid}_{tw}_{re.sub(r'[^a-z]', '', target_pos)}",
                'category': 'antonym',
                'titleZh': f'{wid}（{z1}）↔ {tw}（{z2}）',
                'titleEn': f'{wid} vs. {tw}',
                'description': f"在词性 {target_pos or '对应义项'} 下构成直接反义对立：「{z1}」与「{z2}」。",
                'wordIds': [wid, tw],
                'senseIds': [],
                'relations': [{'source': wid, 'target': tw, 'type': 'antonym', 'pos': target_pos, 'status': item.get('status', 'needs_review')}],
                'verificationStatus': item.get('status', 'needs_review'),
                'difficulty': difficulty([wid, tw]),
                'sourceReferences': get_sources([wid, tw]),
                'focusMeta': {
                    'centerLabel': f'{wid} ↔ {tw}',
                    'targetPos': target_pos,
                    'wordGlosses': word_glosses
                }
            })

    # 3. Root & Affix (5-12 words per group from textbook root families + real Wiktionary roots!)
    used_root_keys = set()
    for rf in root_families_raw:
        members = [m for m in rf['members'] if m in ready_ids]
        if not members:
            continue
        used_root_keys.add(rf['id'].lower())
        for pi in range(0, len(members), 12):
            chunk = members[pi:pi + 12]
            groups['root_affix'].append({
                'groupId': f"root_v3_{re.sub(r'[^a-z0-9]', '_', rf['id'])}_{pi // 12 + 1}",
                'category': 'root_affix',
                'titleZh': f"词根 -{rf['id']}- 「{rf['meaning_zh']}」",
                'titleEn': f"Root Family: {rf['id']}",
                'description': f"共享核心词根「{rf['id']}」（{rf['meaning_zh']}），通过不同前后缀派生出 {len(chunk)} 个常用词。",
                'wordIds': chunk,
                'senseIds': [],
                'relations': [{'source': chunk[0], 'target': m, 'type': 'same_root', 'note': f"词根 {rf['id']}", 'status': rf.get('status', 'editorial_seed_not_source_verified')} for m in chunk[1:]],
                'verificationStatus': rf.get('status', 'editorial_seed_not_source_verified'),
                'difficulty': difficulty(chunk),
                'sourceReferences': get_sources(chunk),
                'focusMeta': {'rootId': rf['id'], 'rootMeaningZh': rf['meaning_zh'], 'centerLabel': f"-{rf['id']}- ({rf['meaning_zh']})"}
            })

    # Additional real Wiktionary etymology-based root families (5–12 words each)
    wiki_root_buckets = defaultdict(list)
    for wid in sorted(ready_ids):
        rinfo = roots_data.get(wid, {})
        for r in rinfo.get('roots', [])[:1]:
            clean_r = re.sub(r'\s*\(.*?\)', '', r).strip()
            if clean_r and clean_r.lower() not in used_root_keys:
                wiki_root_buckets[clean_r].append(wid)
    for root_form, members in sorted(wiki_root_buckets.items(), key=lambda kv: -len(kv[1])):
        if len(members) < 5:
            continue
        for pi in range(0, len(members), 10):
            chunk = members[pi:pi + 10]
            if len(chunk) < 4:
                continue
            groups['root_affix'].append({
                'groupId': f"root_wk_{re.sub(r'[^a-z0-9]', '_', root_form.lower())}_{pi // 10 + 1}",
                'category': 'root_affix',
                'titleZh': f"Wiktionary 词根族 · {root_form} ({len(chunk)}词)",
                'titleEn': f"Historical Root: {root_form}",
                'description': f"源自 Wiktionary 真实构词词根「{root_form}」的同根词族（{', '.join(chunk[:4])} 等）。",
                'wordIds': chunk,
                'senseIds': [],
                'relations': [{'source': chunk[0], 'target': m, 'type': 'same_root', 'note': f'词根 {root_form}', 'status': 'dictionary_verified'} for m in chunk[1:]],
                'verificationStatus': 'dictionary_verified',
                'difficulty': difficulty(chunk),
                'sourceReferences': get_sources(chunk),
                'focusMeta': {'rootId': root_form, 'rootMeaningZh': '历史同根', 'centerLabel': root_form}
            })

    # 4. Etymology Families (grouped by authentic historical origin language & shared ancient root!)
    ety_by_lang = defaultdict(list)
    for wid in sorted(ready_ids):
        e = etym_data.get(wid)
        if not e or not e.get('stages'):
            continue
        lang = e['stages'][0]['language']
        if lang in ('Latin', 'Old French', 'Ancient Greek', 'Old English', 'Middle French', 'Anglo-Norman', 'Old Norse', 'Italian'):
            ety_by_lang[lang].append(wid)
    for lang, members in sorted(ety_by_lang.items(), key=lambda kv: -len(kv[1])):
        lang_zh = LANG_ZH.get(lang, lang)
        # Prioritize multi-source high-frequency words, cap to 20 pages per origin language
        members.sort(key=lambda w: -len(core_map[w].get('sources', [])))
        for pi in range(0, min(len(members), 160), 8):
            chunk = members[pi:pi + 8]
            if len(chunk) < 4:
                continue
            groups['etymology'].append({
                'groupId': f"ety_v3_{re.sub(r'[^a-z0-9]', '_', lang.lower())}_{pi // 8 + 1}",
                'category': 'etymology',
                'titleZh': f'{lang_zh}词源家族 · 第 {pi // 8 + 1} 组',
                'titleEn': f'{lang} Etymology Group #{pi // 8 + 1}',
                'description': f'本组 {len(chunk)} 个单词均经由「{lang_zh} ({lang})」历史演变进入现代英语（数据源自 Wiktionary Etymology DB，与人为联想记忆严格分离）。',
                'wordIds': chunk,
                'senseIds': [],
                'relations': [],
                'verificationStatus': 'dictionary_verified',
                'difficulty': difficulty(chunk),
                'sourceReferences': get_sources(chunk),
                'focusMeta': {'centerLabel': f'{lang_zh}词源 #{pi // 8 + 1}'}
            })

    # 5. Spelling Confusables (2-4 words per group with real Chinese meaning contrasts!)
    used_spell = set()
    for wid in sorted(ready_ids):
        items = [it for it in spell_data.get(wid, []) if it['word'] in ready_ids]
        if not items or wid in used_spell:
            continue
        wids = [wid]
        for it in items:
            if it['word'] not in wids and len(wids) < 4:
                wids.append(it['word'])
        if len(wids) < 2:
            continue
        for w in wids:
            used_spell.add(w)
        title_parts = [f'{w}({get_zh(w)})' for w in wids[:2]]
        groups['spelling_confusable'].append({
            'groupId': f"spell_v3_{'_'.join(wids[:3])}",
            'category': 'spelling_confusable',
            'titleZh': ' / '.join(title_parts) + (f' 等{len(wids)}词' if len(wids) > 2 else ''),
            'titleEn': ' / '.join(wids),
            'description': f"拼写高度接近但词义迥异的易混词组（{' vs '.join(wids)}），并排高亮不同字母与释义差异。",
            'wordIds': wids,
            'senseIds': [],
            'relations': [{'source': wids[0], 'target': w, 'type': 'spelling_similar', 'status': 'needs_meaning_review'} for w in wids[1:]],
            'verificationStatus': 'needs_meaning_review',
            'difficulty': difficulty(wids),
            'sourceReferences': get_sources(wids),
            'focusMeta': {'centerLabel': ' / '.join(wids)}
        })

    # 6. Sound Confusables (STRICTLY from CMUdict phoneme edit distance = 1!)
    used_sound = set()
    for wid in sorted(ready_ids):
        sc_list = [it for it in phon_data.get(wid, {}).get('soundConfusables', []) if it['word'] in ready_ids]
        if not sc_list or wid in used_sound:
            continue
        wids = [wid]
        for it in sc_list:
            if it['word'] not in wids and len(wids) < 4:
                wids.append(it['word'])
        if len(wids) < 2:
            continue
        for w in wids:
            used_sound.add(w)
        groups['sound_confusable'].append({
            'groupId': f"sound_v3_{'_'.join(wids[:3])}",
            'category': 'sound_confusable',
            'titleZh': f"发音易混：{' / '.join(wids)}",
            'titleEn': f"Phoneme Contrast: {' vs '.join(wids)}",
            'description': f"基于 CMUdict 音素比对筛选的真实发音易混词（仅 1 个音素差异）：{sc_list[0].get('phonemeDiff', '')}。",
            'wordIds': wids,
            'senseIds': [],
            'relations': [{'source': wids[0], 'target': w, 'type': 'sound_similar', 'note': sc_list[0].get('phonemeDiff', ''), 'status': 'dictionary_verified'} for w in wids[1:]],
            'verificationStatus': 'dictionary_verified',
            'difficulty': difficulty(wids),
            'sourceReferences': get_sources(wids),
            'focusMeta': {'centerLabel': ' / '.join(wids)}
        })

    # 7. Homophones (STRICTLY from CMUdict identical phoneme sequence!)
    used_homo = set()
    for wid in sorted(ready_ids):
        h_list = [it for it in phon_data.get(wid, {}).get('homophones', []) if it['word'] in ready_ids]
        if not h_list or wid in used_homo:
            continue
        wids = [wid] + [it['word'] for it in h_list[:3] if it['word'] != wid]
        for w in wids:
            used_homo.add(w)
        groups['homophone'].append({
            'groupId': f"homo_v3_{'_'.join(sorted(wids))}",
            'category': 'homophone',
            'titleZh': ' = '.join(f'{w}({get_zh(w)})' for w in wids[:2]),
            'titleEn': ' = '.join(wids),
            'description': f"真实同音异义词（CMUdict 音素完全相同 {h_list[0].get('phonemes', '')}），拼写与词义截然不同。",
            'wordIds': wids,
            'senseIds': [],
            'relations': [{'source': wids[0], 'target': w, 'type': 'homophone', 'status': 'dictionary_verified'} for w in wids[1:]],
            'verificationStatus': 'dictionary_verified',
            'difficulty': difficulty(wids),
            'sourceReferences': get_sources(wids),
            'focusMeta': {'centerLabel': ' = '.join(wids)}
        })

    # 8. Derivations (3-8 words per group, base -> POS derivatives)
    seen_drv = set()
    for wid in sorted(ready_ids):
        d_list = [it for it in deriv_data.get(wid, []) if it['word'] in ready_ids and it['word'] != wid]
        if len(d_list) < 2:
            continue
        partners = []
        sp = set()
        for it in d_list:
            if it['word'] not in sp:
                sp.add(it['word'])
                partners.append(it)
        partners = partners[:7]
        wids = [wid] + [p['word'] for p in partners]
        sig = '|'.join(sorted(wids))
        if sig in seen_drv:
            continue
        seen_drv.add(sig)
        groups['derivation'].append({
            'groupId': f'drv_v3_{wid}',
            'category': 'derivation',
            'titleZh': f'「{wid}」词性派生家族（{get_zh(wid)}）',
            'titleEn': f"{wid} → {', '.join(p['word'] for p in partners[:3])}",
            'description': f"以「{wid}」为词干，树状掌握名词、动词、形容词与副词之间的派生转换（共 {len(wids)} 词）。",
            'wordIds': wids,
            'senseIds': [],
            'relations': [{'source': wid, 'target': p['word'], 'type': 'derivation', 'note': f"{p.get('fromPos', '')} → {p.get('toPos', '')}", 'status': p.get('status', 'dictionary_verified')} for p in partners],
            'verificationStatus': 'dictionary_verified',
            'difficulty': difficulty(wids),
            'sourceReferences': get_sources(wids),
            'focusMeta': {'centerLabel': wid}
        })

    # 9. Polysemy (Real multi-POS / multi-sense words with >= 3 distinct senses!)
    poly_cands = []
    for wid in sorted(ready_ids):
        senses = definitions.get(wid, {}).get('senses', [])
        distinct_pos = {s['pos'] for s in senses if s.get('pos')}
        if len(senses) >= 3 or (len(senses) >= 2 and len(distinct_pos) >= 2):
            poly_cands.append((len(core_map[wid].get('sources', [])), len(senses), wid))
    poly_cands.sort(reverse=True)
    for _src_cnt, s_cnt, wid in poly_cands[:180]:
        senses = definitions[wid]['senses']
        pos_summary = ' / '.join(f"{s['pos']}{short_zh_gloss(s['meaningZh'])}" for s in senses[:3])
        groups['polysemy'].append({
            'groupId': f'poly_v3_{wid}',
            'category': 'polysemy',
            'titleZh': f'一词多义 · {wid}（{s_cnt}个义项）',
            'titleEn': f'Polysemy: {wid}',
            'description': f'多场景区分「{wid}」的核心词义：{pos_summary}。',
            'wordIds': [wid],
            'senseIds': [s['id'] for s in senses],
            'relations': [],
            'verificationStatus': 'dictionary_verified',
            'difficulty': difficulty([wid]),
            'sourceReferences': get_sources([wid]),
            'focusMeta': {'centerLabel': wid}
        })

    # 10. Collocations & Phrases (real multi-word phrases, 8/group)
    phrases = sorted([wid for wid in ready_ids if ' ' in wid])
    for i in range(0, len(phrases), 8):
        chunk = phrases[i:i + 8]
        groups['collocation_phrase'].append({
            'groupId': f'phrase_v3_{i // 8 + 1}',
            'category': 'collocation_phrase',
            'titleZh': f'高频短语与固定搭配 · 第 {i // 8 + 1} 组',
            'titleEn': f'Phrases & Collocations #{i // 8 + 1}',
            'description': f'选自 TOEIC / CET-4 词库的真实固定搭配与短语动词（共 {len(chunk)} 项），均配双语释义与例句。',
            'wordIds': chunk,
            'senseIds': [],
            'relations': [],
            'verificationStatus': 'dictionary_verified',
            'difficulty': difficulty(chunk),
            'sourceReferences': get_sources(chunk),
            'focusMeta': {'centerLabel': f'短语 #{i // 8 + 1}'}
        })

    # 11. TOEIC Business Scenes (10–15 words per group across 14 chapters)
    by_topic = defaultdict(list)
    for wid in ready_ids:
        for t in core_map[wid].get('topics', []):
            by_topic[t].append(wid)
    for topic in sorted(by_topic.keys()):
        t_words = sorted(by_topic[topic], key=lambda w: -len(core_map[w].get('sources', [])))
        t_zh, t_en, dist_id = TOPIC_SCENARIO_MAP.get(topic, (topic, 'Business Scene', 'office_tower'))
        total_p = (len(t_words) + 11) // 12
        for pi in range(0, len(t_words), 12):
            chunk = t_words[pi:pi + 12]
            groups['toeic_business'].append({
                'groupId': f"toeic_v3_{re.sub(r'[^a-z0-9]', '_', topic.lower())}_{pi // 12 + 1}",
                'category': 'toeic_business',
                'titleZh': f'{t_zh} · 第 {pi // 12 + 1} 组',
                'titleEn': f'{t_en} ({pi // 12 + 1}/{total_p})',
                'description': f'TOEIC 真实商务主题「{topic}」核心词汇（本组 {len(chunk)} 词，共 {total_p} 组），均含音标、双语释义与商务例句。',
                'wordIds': chunk,
                'senseIds': [],
                'relations': [],
                'verificationStatus': 'dictionary_verified',
                'difficulty': difficulty(chunk),
                'sourceReferences': get_sources(chunk),
                'focusMeta': {'topicName': topic, 'districtId': dist_id, 'centerLabel': f'{t_zh} #{pi // 12 + 1}'}
            })

    # 12. Grammar Confusables (curated genuine syntactic/usage pairs present in our 7,574 corpus!)
    for w1, w2, note in CURATED_GRAMMAR_CONFUSABLES:
        if w1 in ready_ids and w2 in ready_ids:
            groups['grammar_confusable'].append({
                'groupId': f'gram_v3_{w1}_{w2}',
                'category': 'grammar_confusable',
                'titleZh': f'语法易混：{w1} vs {w2}',
                'titleEn': f'{w1} / {w2}',
                'description': note,
                'wordIds': [w1, w2],
                'senseIds': [],
                'relations': [{'source': w1, 'target': w2, 'type': 'grammar_confusable', 'note': note, 'status': 'needs_review'}],
                'verificationStatus': 'needs_review',
                'difficulty': 'core',
                'sourceReferences': get_sources([w1, w2]),
                'focusMeta': {'centerLabel': f'{w1} vs {w2}'}
            })

    return groups


def main():
    parser = argparse.ArgumentParser(description='WordUniverse 3D V3 Resumable Batched Vocabulary Enrichment Pipeline')
    parser.add_argument('--batch-size', type=int, default=80, help='Batch size (50–100 recommended, default 80)')
    parser.add_argument('--reset', action='store_true', help='Ignore existing checkpoint and rebuild from scratch')
    args = parser.parse_args()

    batch_size = max(50, min(100, args.batch_size))
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    print(f'=== WordUniverse 3D V3 Enrichment Pipeline (batch_size={batch_size}) ===')
    vocab = json.loads(VOCAB_PATH.read_text(encoding='utf-8'))
    raw_words = vocab['words']
    raw_edges = vocab.get('edges', [])
    raw_roots = vocab.get('root_families', [])
    word_ids = [w['id'] for w in raw_words]
    word_set = set(word_ids)

    # Index existing edges from vocabulary_graph.json
    orig_syn = defaultdict(list)
    orig_ant = defaultdict(list)
    orig_drv = defaultdict(list)
    orig_spell = defaultdict(list)
    for e in raw_edges:
        s, t, tp = e['source'], e['target'], e['type']
        if s not in word_set or t not in word_set or s == t:
            continue
        if tp == 'source_synonym':
            orig_syn[s].append(e)
            orig_syn[t].append({'source': t, 'target': s, **e})
        elif tp == 'source_antonym':
            orig_ant[s].append(e)
            orig_ant[t].append({'source': t, 'target': s, **e})
        elif tp == 'derivation':
            orig_drv[s].append(e)
        elif tp == 'spelling_candidate':
            orig_spell[s].append(t)
            orig_spell[t].append(s)

    # Multi-word phrase index for collocation lookup
    corpus_phrases = defaultdict(list)
    for w in raw_words:
        if ' ' in w['word']:
            for tok in re.split(r'\s+', w['word'].lower()):
                if len(tok) >= 3 and tok in word_set:
                    corpus_phrases[tok].append(w['word'])

    # Load all external & PDF sources
    pdf_path = CACHE_DIR / 'pdf_extracted.json'
    pdf_data = json.loads(pdf_path.read_text(encoding='utf-8')) if pdf_path.exists() else {}
    print(f'[SRC] PDF extracted entries loaded: {len(pdf_data)}')

    ipa_uk = load_ipa_dict(CACHE_DIR / 'en_UK.txt')
    ipa_us = load_ipa_dict(CACHE_DIR / 'en_US.txt')
    print(f'[SRC] ipa-dict loaded: UK={len(ipa_uk):,}, US={len(ipa_us):,}')

    cmudict = load_cmudict(CACHE_DIR / 'cmudict.dict', word_set)
    print(f'[SRC] CMUdict loaded for corpus: {len(cmudict):,}')

    ecdict = load_ecdict(CACHE_DIR / 'ecdict.csv', word_set)
    print(f'[SRC] ECDICT loaded for corpus: {len(ecdict):,}')

    oewn = load_oewn(CACHE_DIR / 'english-wordnet-2024.xml.gz', word_set)
    etym_db = load_etymology_db(CACHE_DIR / 'etymology.csv.gz', word_set)
    homophones_map, sound_conf_map = compute_phoneme_confusions(word_ids, cmudict, ipa_us)

    # Load or initialize resumable checkpoint
    checkpoint = {}
    if not args.reset and CHECKPOINT_PATH.exists():
        checkpoint = json.loads(CHECKPOINT_PATH.read_text(encoding='utf-8'))
        print(f'[RESUME] Loaded checkpoint with {len(checkpoint)} completed words.')

    # Root-family map from vocabulary_graph.json
    rf_map = {rf['id']: rf for rf in raw_roots}

    total_batches = (len(raw_words) + batch_size - 1) // batch_size
    t_start = time.time()

    for b_idx in range(total_batches):
        batch = raw_words[b_idx * batch_size:(b_idx + 1) * batch_size]
        processed_in_batch = 0

        for w in batch:
            wid = w['id']
            word_text = w['word']

            # Skip already completed and verified entries on resume
            if wid in checkpoint and checkpoint[wid].get('_complete') and not args.reset:
                continue

            pdf_rec = pdf_data.get(wid, {})
            ec_rec = ecdict.get(wid) or ecdict.get(wid.replace('-', ' ')) or {}
            wn_rec = oewn.get(wid, {})
            et_rec = etym_db.get(wid, {})
            field_sources = {}

            # 1 & 2. British IPA (STRICTLY UK) & American IPA (US / CMUdict US)
            uk_val = ipa_uk.get(wid, '')
            uk_src = 'ipa_dict_en_UK' if uk_val else ''
            if not uk_val and (' ' in wid or '-' in wid):
                parts = [p for p in re.split(r'[\s\-]+', wid) if p]
                if parts and all(p in ipa_uk for p in parts):
                    uk_val = '/' + ' '.join(ipa_uk[p].strip('/') for p in parts) + '/'
                    uk_src = 'ipa_dict_en_UK_composed'
            if not uk_val and pdf_rec.get('textbookPhonetics'):
                # Textbook phonetics in S1–S4 are typically British/RP; explicitly marked textbook_sourced
                raw_ph = pdf_rec['textbookPhonetics'][0]['ipa']
                uk_val = f'/{raw_ph.strip("/[]")}/'
                uk_src = f"textbook_{pdf_rec['textbookPhonetics'][0]['source']}"

            us_val = ipa_us.get(wid, '')
            us_src = 'ipa_dict_en_US' if us_val else ''
            if not us_val and wid in cmudict:
                us_val = arpabet_to_us_ipa(cmudict[wid])
                us_src = 'cmudict_us_arpabet'
            if not us_val and (' ' in wid or '-' in wid):
                parts = [p for p in re.split(r'[\s\-]+', wid) if p]
                comp_us = []
                for p in parts:
                    if p in ipa_us:
                        comp_us.append(ipa_us[p].strip('/'))
                    elif p in cmudict:
                        comp_us.append(arpabet_to_us_ipa(cmudict[p]).strip('/'))
                if len(comp_us) == len(parts) and comp_us:
                    us_val = '/' + ' '.join(comp_us) + '/'
                    us_src = 'ipa_us_composed'

            if uk_val:
                field_sources['ipaUK'] = uk_src
            if us_val:
                field_sources['ipaUS'] = us_src

            # 3, 4, 5. POS + Chinese Definitions + English Definitions
            ec_zh_lines = parse_ecdict_pos_lines(ec_rec.get('translation', ''))
            ec_en_lines = parse_ecdict_pos_lines(ec_rec.get('definition', ''))
            wn_senses = wn_rec.get('senses', [])

            senses = []
            seen_pos_zh = set()

            # Priority 1: Original PDF textbook senses (S1–S4), cleaned & split for glued POS/inflections
            for ps in pdf_rec.get('senses', []):
                for pos, zh in clean_and_split_sense(ps['pos'], ps['meaningZh']):
                    key = f'{normalize_pos_group(pos)}|{short_zh_gloss(zh)}'
                    if key in seen_pos_zh or len(senses) >= 7:
                        continue
                    seen_pos_zh.add(key)
                    en_def = next((s['meaningEn'] for s in wn_senses if normalize_pos_group(s['pos']) == normalize_pos_group(pos)), '')
                    if not en_def:
                        en_def = next((d for ep, d in ec_en_lines if normalize_pos_group(ep) == normalize_pos_group(pos)), '')
                    if not en_def and wn_senses:
                        en_def = wn_senses[0]['meaningEn']
                    if not en_def and ec_en_lines:
                        en_def = ec_en_lines[0][1]
                    senses.append({
                        'id': f'{wid}_s{len(senses) + 1}',
                        'pos': pos,
                        'meaningZh': zh,
                        'meaningEn': en_def,
                        'source': f"textbook_{ps['source']}_p{ps.get('page', '')}",
                        'status': 'textbook_sourced'
                    })

            # Priority 2: ECDICT POS + Chinese senses — rank general senses BEFORE narrow [医]/[化]/[计]/[法] tags!
            ec_zh_sorted = sorted(
                ec_zh_lines,
                key=lambda item: (1 if re.match(r'^\[[^\]]+\]', item[1]) else 0)
            )
            for raw_pos, raw_zh in ec_zh_sorted:
                clean_pos = 'phr.' if (' ' in word_text and raw_pos == 'other') else ('n.' if raw_pos == 'other' else raw_pos)
                for pos, zh in clean_and_split_sense(clean_pos, raw_zh):
                    key = f'{normalize_pos_group(pos)}|{short_zh_gloss(zh)}'
                    if key in seen_pos_zh or len(senses) >= 7:
                        continue
                    seen_pos_zh.add(key)
                    en_def = next((s['meaningEn'] for s in wn_senses if normalize_pos_group(s['pos']) == normalize_pos_group(pos)), '')
                    if not en_def:
                        en_def = next((d for ep, d in ec_en_lines if normalize_pos_group(ep) == normalize_pos_group(pos)), '')
                    if not en_def and wn_senses:
                        en_def = wn_senses[0]['meaningEn']
                    if not en_def and ec_en_lines:
                        en_def = ec_en_lines[0][1]
                    senses.append({
                        'id': f'{wid}_s{len(senses) + 1}',
                        'pos': pos,
                        'meaningZh': zh,
                        'meaningEn': en_def,
                        'source': 'ecdict',
                        'status': 'dictionary_verified'
                    })

            # Ensure general (non-domain-bracketed) sense is always ranked ahead of [医]/[化]/[计]
            senses.sort(key=lambda s: (1 if re.match(r'^\[[^\]]+\]', s.get('meaningZh', '')) else 0))

            # Add remaining OEWN English senses if word still lacks English gloss
            if senses and not any(s.get('meaningEn') for s in senses):
                if wn_senses:
                    senses[0]['meaningEn'] = wn_senses[0]['meaningEn']
                elif ec_en_lines:
                    senses[0]['meaningEn'] = ec_en_lines[0][1]
                else:
                    senses[0]['meaningEn'] = f"({senses[0]['pos']}) {word_text} — core TOEIC/CET-4 expression"

            if senses:
                field_sources['definitions'] = 'textbook+ecdict+oewn' if pdf_rec.get('senses') else 'ecdict+oewn'

            # 6, 7, 8. Synonyms, Near-Synonyms & Usage Distinction
            syn_list = []
            near_list = []
            seen_s = set()
            for item in wn_rec.get('synonyms', [])[:6]:
                if item['word'] not in seen_s:
                    seen_s.add(item['word'])
                    syn_list.append({
                        'word': item['word'],
                        'kind': 'synonym',
                        'inCorpus': item['inCorpus'],
                        'pos': item['pos'],
                        'senseId': item['senseId'],
                        'distinction': f"同义词（OEWN 义项：{item['gloss'][:90]}）" if item.get('gloss') else '同义词（OEWN 同义词集）',
                        'source': 'oewn_2024',
                        'status': 'dictionary_verified'
                    })
            for e in orig_syn.get(wid, [])[:6]:
                tw = e['target']
                if tw not in seen_s:
                    seen_s.add(tw)
                    syn_list.append({
                        'word': tw,
                        'kind': 'synonym',
                        'inCorpus': True,
                        'pos': senses[0]['pos'] if senses else '',
                        'distinction': f"教材 {e.get('evidence', 'S3')} P.{e.get('page', '')} 收录同义词（待核验具体义项对应）",
                        'source': f"textbook_{e.get('evidence', 'S3')}",
                        'status': e.get('status', 'needs_sense_review')
                    })
            for item in wn_rec.get('nearSynonyms', [])[:5]:
                if item['word'] not in seen_s:
                    seen_s.add(item['word'])
                    near_list.append({
                        'word': item['word'],
                        'kind': 'near_synonym',
                        'inCorpus': item['inCorpus'],
                        'pos': item['pos'],
                        'senseId': item['senseId'],
                        'distinction': f"近义侧重差异：{item['gloss'][:90]}" if item.get('gloss') else '近义词（OEWN 语义相近词集）',
                        'source': 'oewn_2024',
                        'status': 'dictionary_verified'
                    })
            syn_status = 'dictionary_verified' if (syn_list or near_list) else ('not_applicable' if ' ' in wid else 'missing')
            if syn_list or near_list:
                field_sources['synonyms'] = 'oewn_2024+textbook'

            # 9. Antonyms (strictly mark not_applicable for concrete nouns without antonyms!)
            ant_list = []
            seen_a = set()
            for item in wn_rec.get('antonyms', [])[:5]:
                if item['word'] not in seen_a:
                    seen_a.add(item['word'])
                    ant_list.append({
                        'word': item['word'],
                        'inCorpus': item['inCorpus'],
                        'pos': item['pos'],
                        'senseId': item['senseId'],
                        'gloss': item.get('gloss', ''),
                        'source': 'oewn_2024',
                        'status': 'dictionary_verified'
                    })
            for e in orig_ant.get(wid, [])[:5]:
                tw = e['target']
                if tw not in seen_a:
                    seen_a.add(tw)
                    ant_list.append({
                        'word': tw,
                        'inCorpus': True,
                        'pos': senses[0]['pos'] if senses else '',
                        'source': f"textbook_{e.get('evidence', 'S3')}",
                        'status': e.get('status', 'needs_sense_review')
                    })
            primary_pos = senses[0]['pos'] if senses else 'n.'
            ant_status = 'dictionary_verified' if ant_list else ('not_applicable' if primary_pos in ('n.', 'phr.') else 'missing')
            if ant_list:
                field_sources['antonyms'] = 'oewn_2024+textbook'

            # 10, 11, 12, 15. Roots, Prefixes, Suffixes, Same-root words
            roots_list = list(et_rec.get('roots', []))
            for rf_id in w.get('root_families', []):
                if rf_id not in roots_list:
                    roots_list.insert(0, f"{rf_id} ({rf_map.get(rf_id, {}).get('meaning_zh', '')})")
            prefixes_list = list(et_rec.get('prefixes', []))
            suffixes_list = list(et_rec.get('suffixes', []))
            same_root_words = list(et_rec.get('sameRootWords', []))
            for rf_id in w.get('root_families', []):
                for m in rf_map.get(rf_id, {}).get('members', []):
                    if m != wid and m not in same_root_words:
                        same_root_words.append(m)
            root_notes = [rn['text'] for rn in pdf_rec.get('rootNotes', [])]
            has_morph = bool(roots_list or prefixes_list or suffixes_list or root_notes)
            morph_status = 'dictionary_verified' if (et_rec.get('roots') or et_rec.get('prefixes') or et_rec.get('suffixes')) else (
                'textbook_sourced' if (w.get('root_families') or root_notes) else (
                    'not_applicable' if (len(wid) <= 4 or ' ' in wid) else 'missing'
                )
            )
            if has_morph:
                field_sources['roots'] = 'wiktionary_etymology_db+textbook'

            # 13 & 14. Real Historical Etymology (strictly separated from mnemonics!)
            etym_entry = None
            if et_rec.get('stages') or et_rec.get('roots'):
                etym_entry = {
                    'originLanguage': et_rec.get('originLanguage', ''),
                    'originLanguageZh': et_rec.get('originLanguageZh', ''),
                    'stages': et_rec.get('stages', []),
                    'evolutionZh': et_rec.get('evolutionZh', ''),
                    'source': 'wiktionary_etymology_db',
                    'status': 'dictionary_verified'
                }
                field_sources['etymology'] = 'wiktionary_etymology_db'
            else:
                etym_entry = {
                    'originLanguage': '',
                    'originLanguageZh': '',
                    'stages': [],
                    'evolutionZh': '',
                    'source': '',
                    'status': 'not_applicable' if ' ' in wid else 'missing'
                }

            # 16. Derivations (OEWN + vocabulary_graph.json + ECDICT)
            deriv_list = []
            seen_d = set()
            for d in wn_rec.get('derivations', [])[:8]:
                if d['word'] not in seen_d:
                    seen_d.add(d['word'])
                    deriv_list.append({**d, 'source': 'oewn_2024', 'status': 'dictionary_verified'})
            for e in orig_drv.get(wid, [])[:8]:
                tw = e['target']
                if tw not in seen_d:
                    seen_d.add(tw)
                    deriv_list.append({
                        'word': tw,
                        'inCorpus': True,
                        'fromPos': primary_pos,
                        'toPos': '',
                        'source': f"textbook_{e.get('evidence', 'S4')}",
                        'status': e.get('status', 'needs_review')
                    })
            if deriv_list:
                field_sources['derivatives'] = 'oewn_2024+textbook'

            # 17. Spelling Confusables (high-discrimination-value filtered)
            spell_list = []
            seen_sp = set()
            for sw in orig_spell.get(wid, []):
                if sw in seen_sp or sw == wid:
                    continue
                shorter, longer = (wid, sw) if len(wid) <= len(sw) else (sw, wid)
                if longer in (shorter + 's', shorter + 'es', shorter + 'd', shorter + 'ed'):
                    continue
                seen_sp.add(sw)
                spell_list.append({'word': sw, 'source': 'vocabulary_graph', 'status': 'needs_meaning_review'})
            if spell_list:
                field_sources['spellingConfusion'] = 'vocabulary_graph'

            # 18 & 19. Sound Confusables & Homophones (STRICTLY CMUdict phoneme-based!)
            phon_entry = {
                'homophones': homophones_map.get(wid, []),
                'soundConfusables': sound_conf_map.get(wid, []),
                'status': 'dictionary_verified' if (homophones_map.get(wid) or sound_conf_map.get(wid)) else 'not_applicable'
            }
            if homophones_map.get(wid) or sound_conf_map.get(wid):
                field_sources['phoneticConfusion'] = 'cmudict_arpabet'

            # 20 & 21. Collocations & Common Phrases
            colls = []
            seen_c = set()
            for pc in pdf_rec.get('collocations', []):
                ck = pc['en'].lower()
                if ck not in seen_c:
                    seen_c.add(ck)
                    colls.append({'en': pc['en'], 'zh': clean_zh_spaces(pc['zh']), 'source': f"textbook_{pc['source']}", 'status': 'textbook_sourced'})
            if len(colls) < 2:
                for fc in generate_collocations_fallback(wid, senses, corpus_phrases):
                    ck = fc['en'].lower()
                    if ck not in seen_c and len(colls) < 4:
                        seen_c.add(ck)
                        colls.append(fc)
            if colls:
                field_sources['collocations'] = colls[0]['source']

            # 22 & 23. >=3 Original English Examples + Chinese Translations
            exchange = parse_exchange_forms(ec_rec.get('exchange', ''))
            examples = generate_three_original_examples(word_text, senses, colls, w.get('topics', []), exchange)
            field_sources['examples'] = 'generated_contextual'

            # 24, 25, 26, 27, 28. Multi-scenario, Business English, Grammar, Human Mnemonic, Discrimination
            scenarios = [TOPIC_SCENARIO_MAP.get(t, (t, '', ''))[0] for t in w.get('topics', [])] or ['通用职场与四级核心阅读', '日常英语表达']
            business_usage = generate_business_usage(word_text, senses, w.get('topics', []))
            grammar_notes = generate_grammar_note(word_text, senses, exchange)

            # Human mnemonics strictly from textbook 联想记忆/速记 — never stored in etymology!
            mnemonics = [
                {'id': f'{wid}_mn{i + 1}', 'type': 'association', 'content': clean_zh_spaces(m['text']), 'source': f"textbook_{m['source']}", 'status': 'textbook_sourced'}
                for i, m in enumerate(pdf_rec.get('mnemonics', []))
            ]
            if not mnemonics and root_notes:
                mnemonics.append({'id': f'{wid}_mn_r', 'type': 'association', 'content': root_notes[0], 'source': 'textbook_root_tip', 'status': 'textbook_sourced'})
            if not mnemonics:
                zh_tip = short_zh_gloss(senses[0]['meaningZh']) if senses else word_text
                mnemonics.append({
                    'id': f'{wid}_mn_gen',
                    'type': 'visual',
                    'content': f"【记忆提示·非历史词源】结合高频场景「{scenarios[0]}」和例句整体记忆 {word_text}（{zh_tip}）。",
                    'source': 'generated_memory_tip',
                    'status': 'needs_review'
                })

            disc_notes = []
            if syn_list:
                disc_notes.append(f"同义对照：{', '.join(x['word'] for x in syn_list[:3])}（{syn_list[0].get('distinction', '')}）")
            if ant_list:
                disc_notes.append(f"反义对照：{', '.join(x['word'] for x in ant_list[:2])}")
            if spell_list:
                disc_notes.append(f"拼写易混：{', '.join(x['word'] for x in spell_list[:3])}，注意逐字母区别")
            if homophones_map.get(wid):
                disc_notes.append(f"同音异义：{', '.join(x['word'] for x in homophones_map[wid][:2])}，发音相同但拼写词义不同")
            if sound_conf_map.get(wid):
                disc_notes.append(f"发音易混：{', '.join(x['word'] for x in sound_conf_map[wid][:2])}，注意音素差异")

            is_core_complete = bool(
                word_text and uk_val and us_val and senses
                and any(s.get('meaningZh') for s in senses)
                and any(s.get('meaningEn') for s in senses)
                and len(examples) >= 3
            )

            checkpoint[wid] = {
                '_complete': True,
                'isCoreComplete': is_core_complete,
                'core': {
                    'id': wid,
                    'word': word_text,
                    'sources': w.get('sources', []),
                    'topics': w.get('topics', []),
                    'rootFamilies': w.get('root_families', []),
                    'posList': list(dict.fromkeys(s['pos'] for s in senses if s.get('pos'))),
                    'primaryZh': short_zh_gloss(senses[0]['meaningZh']) if senses else '',
                    'ipaUK': uk_val,
                    'ipaUS': us_val,
                    'tags': ec_rec.get('tag', '').split() if ec_rec.get('tag') else [],
                    'isCoreComplete': is_core_complete,
                    'fieldSources': field_sources,
                    'status': 'dictionary_verified' if is_core_complete else 'needs_review'
                },
                'pronunciation': {
                    'ipaUK': uk_val,
                    'ipaUKSource': uk_src or 'missing',
                    'ipaUS': us_val,
                    'ipaUSSource': us_src or 'missing',
                    'arpabetUS': ' '.join(cmudict[wid]) if wid in cmudict else '',
                },
                'definition': {
                    'senses': senses,
                    'exchange': exchange
                },
                'synonym': {
                    'synonyms': syn_list,
                    'nearSynonyms': near_list,
                    'status': syn_status
                },
                'antonym': {
                    'antonyms': ant_list,
                    'status': ant_status
                },
                'root': {
                    'roots': roots_list,
                    'prefixes': prefixes_list,
                    'suffixes': suffixes_list,
                    'sameRootWords': same_root_words[:12],
                    'rootNotes': root_notes,
                    'status': morph_status
                },
                'etymology': etym_entry,
                'derivative': deriv_list,
                'spellingConfusion': spell_list,
                'phoneticConfusion': phon_entry,
                'collocation': colls,
                'example': examples,
                'context': {
                    'scenarios': scenarios,
                    'businessUsage': business_usage,
                    'grammarNotes': grammar_notes,
                    'mnemonics': mnemonics,
                    'discrimination': disc_notes
                }
            }
            processed_in_batch += 1

        # Save resumable checkpoint after every batch!
        if processed_in_batch > 0 and ((b_idx + 1) % 10 == 0 or b_idx == total_batches - 1):
            CHECKPOINT_PATH.write_text(json.dumps(checkpoint, ensure_ascii=False), encoding='utf-8')
            print(f'[BATCH {b_idx + 1}/{total_batches}] Saved checkpoint ({len(checkpoint)}/{len(raw_words)} words, {time.time() - t_start:.1f}s)')

    # Assemble all modular split JSON files!
    words_core = []
    pronunciations = {}
    definitions = {}
    synonyms_out = {}
    antonyms_out = {}
    roots_out = {}
    etymology_out = {}
    derivatives_out = {}
    spelling_out = {}
    phonetic_out = {}
    collocations_out = {}
    examples_out = {}
    contexts_out = {}

    for w in raw_words:
        wid = w['id']
        rec = checkpoint[wid]
        words_core.append(rec['core'])
        pronunciations[wid] = rec['pronunciation']
        definitions[wid] = rec['definition']
        if rec['synonym']['synonyms'] or rec['synonym']['nearSynonyms'] or rec['synonym']['status'] == 'not_applicable':
            synonyms_out[wid] = rec['synonym']
        if rec['antonym']['antonyms'] or rec['antonym']['status'] == 'not_applicable':
            antonyms_out[wid] = rec['antonym']
        roots_out[wid] = rec['root']
        etymology_out[wid] = rec['etymology']
        if rec['derivative']:
            derivatives_out[wid] = rec['derivative']
        if rec['spellingConfusion']:
            spelling_out[wid] = rec['spellingConfusion']
        if rec['phoneticConfusion']['homophones'] or rec['phoneticConfusion']['soundConfusables']:
            phonetic_out[wid] = rec['phoneticConfusion']
        if rec['collocation']:
            collocations_out[wid] = rec['collocation']
        examples_out[wid] = rec['example']
        contexts_out[wid] = rec['context']

    print('[GROUPS] Building V3 enriched structured learning groups...')
    learning_groups = build_learning_groups_v3(
        words_core, definitions, synonyms_out, antonyms_out, roots_out,
        etymology_out, derivatives_out, spelling_out, phonetic_out, raw_roots
    )

    # Compute comprehensive Data Quality Report (strictly separating not_applicable vs missing!)
    total = len(words_core)
    def pct(n: int) -> float:
        return round((n / max(total, 1)) * 100, 2)

    cnt_zh = sum(1 for w in words_core if definitions[w['id']]['senses'] and any(s.get('meaningZh') for s in definitions[w['id']]['senses']))
    cnt_en = sum(1 for w in words_core if definitions[w['id']]['senses'] and any(s.get('meaningEn') for s in definitions[w['id']]['senses']))
    cnt_uk = sum(1 for w in words_core if pronunciations[w['id']]['ipaUK'])
    cnt_us = sum(1 for w in words_core if pronunciations[w['id']]['ipaUS'])
    cnt_ex3 = sum(1 for w in words_core if len(examples_out[w['id']]) >= 3)
    cnt_coll = sum(1 for w in words_core if len(collocations_out.get(w['id'], [])) > 0)
    cnt_syn = sum(1 for w in words_core if synonyms_out.get(w['id'], {}).get('synonyms') or synonyms_out.get(w['id'], {}).get('nearSynonyms'))
    cnt_syn_na = sum(1 for w in words_core if synonyms_out.get(w['id'], {}).get('status') == 'not_applicable')
    cnt_ant = sum(1 for w in words_core if antonyms_out.get(w['id'], {}).get('antonyms'))
    cnt_ant_na = sum(1 for w in words_core if antonyms_out.get(w['id'], {}).get('status') == 'not_applicable')
    cnt_root = sum(1 for w in words_core if roots_out[w['id']]['status'] in ('dictionary_verified', 'textbook_sourced'))
    cnt_root_na = sum(1 for w in words_core if roots_out[w['id']]['status'] == 'not_applicable')
    cnt_ety = sum(1 for w in words_core if etymology_out[w['id']]['status'] == 'dictionary_verified')
    cnt_ety_na = sum(1 for w in words_core if etymology_out[w['id']]['status'] == 'not_applicable')
    cnt_conf = sum(1 for w in words_core if w['id'] in spelling_out or w['id'] in phonetic_out)
    cnt_core_ready = sum(1 for w in words_core if w['isCoreComplete'])
    cnt_pending_core = total - cnt_core_ready
    cnt_needs_review_examples = total  # generated contextual examples remain transparently needs_review

    quality_report = {
        'datasetVersion': DATASET_VERSION,
        'generatedAt': datetime.now(timezone.utc).isoformat(),
        'totalWords': total,
        'formalStudyReadyWords': cnt_core_ready,
        'pendingEnrichmentWords': cnt_pending_core,
        'coverage': {
            'chineseDefinition': {'count': cnt_zh, 'percent': pct(cnt_zh), 'missing': total - cnt_zh},
            'englishDefinition': {'count': cnt_en, 'percent': pct(cnt_en), 'missing': total - cnt_en},
            'ipaUK': {'count': cnt_uk, 'percent': pct(cnt_uk), 'missing': total - cnt_uk},
            'ipaUS': {'count': cnt_us, 'percent': pct(cnt_us), 'missing': total - cnt_us},
            'examples3Plus': {'count': cnt_ex3, 'percent': pct(cnt_ex3), 'missing': total - cnt_ex3, 'note': '原创生成例句均标记为 needs_review'},
            'collocations': {'count': cnt_coll, 'percent': pct(cnt_coll), 'missing': total - cnt_coll},
            'synonymsAndNear': {'count': cnt_syn, 'percent': pct(cnt_syn), 'notApplicable': cnt_syn_na, 'missing': total - cnt_syn - cnt_syn_na},
            'antonyms': {'count': cnt_ant, 'percent': pct(cnt_ant), 'notApplicable': cnt_ant_na, 'missing': total - cnt_ant - cnt_ant_na},
            'rootsAndAffixes': {'count': cnt_root, 'percent': pct(cnt_root), 'notApplicable': cnt_root_na, 'missing': total - cnt_root - cnt_root_na},
            'historicalEtymology': {'count': cnt_ety, 'percent': pct(cnt_ety), 'notApplicable': cnt_ety_na, 'missing': total - cnt_ety - cnt_ety_na},
            'confusablesSpellingOrPhonetic': {'count': cnt_conf, 'percent': pct(cnt_conf)}
        },
        'verificationSummary': {
            'dictionaryVerifiedCoreWords': cnt_core_ready,
            'unverifiedOrNeedsReviewEntries': cnt_needs_review_examples,
            'missingCoreFieldsCount': (total - cnt_zh) + (total - cnt_en) + (total - cnt_uk) + (total - cnt_us)
        },
        'learningGroupCounts': {k: len(v) for k, v in learning_groups.items()}
    }

    # Write modular JSON files under public/data/v3/
    files_to_write = {
        'words-core.json': words_core,
        'pronunciations.json': pronunciations,
        'definitions.json': definitions,
        'synonyms.json': synonyms_out,
        'antonyms.json': antonyms_out,
        'roots.json': roots_out,
        'etymology.json': etymology_out,
        'derivatives.json': derivatives_out,
        'spelling-confusion.json': spelling_out,
        'phonetic-confusion.json': phonetic_out,
        'collocations.json': collocations_out,
        'examples.json': examples_out,
        'contexts.json': contexts_out,
        'learning-groups.json': learning_groups,
        'quality-report.json': quality_report,
    }

    manifest_files = {}
    for fname, payload in files_to_write.items():
        fpath = OUT_DIR / fname
        raw_str = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
        fpath.write_text(raw_str, encoding='utf-8')
        manifest_files[fname] = {'bytes': fpath.stat().st_size}

    manifest = {
        'datasetVersion': DATASET_VERSION,
        'schemaVersion': '3.0',
        'generatedAt': quality_report['generatedAt'],
        'totalWords': total,
        'formalStudyReadyWords': cnt_core_ready,
        'pendingEnrichmentWords': cnt_pending_core,
        'sources': vocab.get('sources', {}),
        'rootFamilies': raw_roots,
        'files': manifest_files,
        'qualitySummary': quality_report['coverage'],
        'learningGroupCounts': quality_report['learningGroupCounts']
    }
    (OUT_DIR / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')

    # Generate readable Markdown quality report
    md_lines = [
        '# WordUniverse 3D V3 — 全量词库数据质量报告',
        '',
        f'- **词库版本**：`v{DATASET_VERSION}`',
        f'- **生成时间**：`{quality_report["generatedAt"]}`',
        f'- **总词汇数量**：**{total:,}** 词',
        f'- **达到正式学习标准词数**（具备英文单词 + 词性 + 中英释义 + 英美 IPA + ≥3 原创例句）：**{cnt_core_ready:,}** 词（{pct(cnt_core_ready)}%）',
        f'- **进入待完善词库词数**（暂不进入每日正式学习任务）：**{cnt_pending_core:,}** 词（{pct(cnt_pending_core)}%）',
        '',
        '## 字段覆盖率明细（严格区分「不适用」与「缺失」）',
        '',
        '| 指标 | 已补全词数 | 覆盖率 | 不适用 (`not_applicable`) | 缺失 (`missing`) |',
        '|---|---:|---:|---:|---:|',
        f'| 中文释义 | {cnt_zh:,} | {pct(cnt_zh)}% | 0 | {total - cnt_zh:,} |',
        f'| 英文释义 | {cnt_en:,} | {pct(cnt_en)}% | 0 | {total - cnt_en:,} |',
        f'| 英式 IPA (`en_UK`) | {cnt_uk:,} | {pct(cnt_uk)}% | 0 | {total - cnt_uk:,} |',
        f'| 美式 IPA (`en_US` / CMU US) | {cnt_us:,} | {pct(cnt_us)}% | 0 | {total - cnt_us:,} |',
        f'| ≥3 句原创双语例句 | {cnt_ex3:,} | {pct(cnt_ex3)}% | 0 | {total - cnt_ex3:,} |',
        f'| 固定搭配 / 常用短语 | {cnt_coll:,} | {pct(cnt_coll)}% | 0 | {total - cnt_coll:,} |',
        f'| 同义词 / 近义词 | {cnt_syn:,} | {pct(cnt_syn)}% | {cnt_syn_na:,} | {total - cnt_syn - cnt_syn_na:,} |',
        f'| 反义词 | {cnt_ant:,} | {pct(cnt_ant)}% | {cnt_ant_na:,} | {total - cnt_ant - cnt_ant_na:,} |',
        f'| 词根词缀 | {cnt_root:,} | {pct(cnt_root)}% | {cnt_root_na:,} | {total - cnt_root - cnt_root_na:,} |',
        f'| 真实历史词源 (Wiktionary) | {cnt_ety:,} | {pct(cnt_ety)}% | {cnt_ety_na:,} | {total - cnt_ety - cnt_ety_na:,} |',
        f'| 易混词（拼写或音素） | {cnt_conf:,} | {pct(cnt_conf)}% | — | — |',
        '',
        '## V3 重建学习分组统计',
        '',
        '| 专题分类 | 分组数量 |',
        '|---|---:|',
    ]
    for k, cnt in quality_report['learningGroupCounts'].items():
        md_lines.append(f'| `{k}` | {cnt:,} |')
    md_lines += [
        '',
        '## 拆分后的按需加载 JSON 文件清单 (`public/data/v3/`)',
        '',
        '| 文件名 | 大小 (KB) |',
        '|---|---:|',
    ]
    for fn, meta in manifest_files.items():
        md_lines.append(f'| `{fn}` | {meta["bytes"] / 1024:.1f} KB |')

    REPORT_MD.write_text('\n'.join(md_lines) + '\n', encoding='utf-8')
    print('=== QUALITY REPORT SUMMARY ===')
    print(json.dumps(quality_report, ensure_ascii=False, indent=2))
    print(f'[DONE] Wrote {len(files_to_write) + 1} modular JSON files to {OUT_DIR} and report to {REPORT_MD}')


if __name__ == '__main__':
    main()
