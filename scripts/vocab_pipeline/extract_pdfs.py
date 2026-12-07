#!/usr/bin/env python3
"""
WordUniverse 3D V3 — Original PDF Textbook Extractor (S1–S4)
Extracts POS, Chinese definitions, phonetics, collocations, textbook root notes,
human mnemonics (kept strictly separate from etymology), and textbook examples
from the 4 original PDF textbooks referenced by vocabulary_graph.json.
"""
import json
import re
from pathlib import Path
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[2]
VOCAB_PATH = ROOT / 'public' / 'data' / 'vocabulary_graph.json'
CACHE_DIR = ROOT / '.cache' / 'vocab_sources'
CACHE_DIR.mkdir(parents=True, exist_ok=True)
OUT_PATH = CACHE_DIR / 'pdf_extracted.json'

PDF_PATHS = {
    'S1': Path(r'C:\Users\seki9\Desktop\100个句子记完4500个四级单词-俞敏洪.pdf'),
    'S2': Path(r'C:\Users\seki9\Desktop\3500词搞定托业考试-_朱德光.pdf'),
    'S3': Path(r'C:\Users\seki9\Desktop\TOEIC-990分核心词汇-_吴亮-胡凤苇.pdf'),
    'S4': Path(r'C:\Users\seki9\Desktop\托业词汇词根-联想记忆法_新东方.pdf'),
}

POS_RE = re.compile(
    r'\b(vt\.|vi\.|v\.|n\.|adj\.|adv\.|a\.|prep\.|conj\.|pron\.|int\.|num\.|art\.|aux\.|phr\.)\s*([^\n【\[\r]+?)(?=(?:\b(?:vt\.|vi\.|v\.|n\.|adj\.|adv\.|a\.|prep\.|conj\.|pron\.|int\.)\s)|记忆|【记】|记\s|速记|搭配|【搭】|搭\s|例句|【例】|例\s|同\s|反\s|\n|$)'
)


def normalize_pos(pos: str) -> str:
    p = pos.strip().lower()
    if p == 'a.':
        return 'adj.'
    return p


def clean_text(s: str) -> str:
    s = re.sub(r'\s+', ' ', s).strip()
    return s.strip('；;，,。:： ')


def extract_block_for_word(page_text: str, word: str) -> dict:
    """Finds the entry block for `word` on a textbook page and parses structured fields."""
    escaped = re.escape(word)
    # Match headword at line start or followed by phonetic bracket
    m = re.search(rf'(?:^|\n)\s*{escaped}\s*(?:[\[［/][^\]］/\n]{{1,45}}[\]］/]|(?:\s+(?:vt|vi|v|n|adj|adv|a|prep|conj)\.))', page_text, re.IGNORECASE)
    if not m:
        m = re.search(rf'\b{escaped}\b\s*[\[［/][^\]］/\n]{{1,45}}[\]］/]', page_text, re.IGNORECASE)
    if not m:
        return {}

    start = m.start()
    tail = page_text[start:start + 950]

    # Stop at the next distinct headword line (word + phonetic bracket)
    next_head = re.search(r'\n\s*[a-zA-Z][a-zA-Z\-\s]{1,28}\s*[\[［/][^\]］/\n]{1,40}[\]］/]', tail[len(word) + 4:])
    if next_head:
        block = tail[:len(word) + 4 + next_head.start()]
    else:
        block = tail[:700]

    flat = re.sub(r'\r', '', block)
    joined = re.sub(r'\n(?![【记搭例同反速])', ' ', flat)

    res = {}

    # Phonetic printed in textbook
    ph = re.search(r'[\[［/]([^\]］/\n]{1,42})[\]］/]', block)
    if ph:
        res['textbookPhonetic'] = ph.group(1).strip()

    # POS + Chinese glosses
    def_region = re.split(r'(?:记忆|【记】|(?:\n|\s)记\s|速记|搭配|【搭】|(?:\n|\s)搭\s|例句|【例】|(?:\n|\s)例\s|(?:\n|\s)同\s|(?:\n|\s)反\s)', joined, maxsplit=1)[0]
    senses = []
    for pm in POS_RE.finditer(def_region):
        pos = normalize_pos(pm.group(1))
        zh = clean_text(pm.group(2))
        # Remove trailing phonetic/stray English fragments
        zh = re.sub(r'^[\[［/][^\]］/]+[\]］/]\s*', '', zh)
        if zh and any('\u4e00' <= ch <= '\u9fff' for ch in zh) and len(zh) <= 120:
            senses.append({'pos': pos, 'meaningZh': zh})
    if senses:
        res['senses'] = senses

    # Memory / Root notes — strictly separate 词根记忆 vs 联想记忆/速记!
    mem = re.search(r'(?:记忆|【记】|(?:^|\n|\s)记\s+|速记\s+)([^\n]+(?:\n(?!(?:搭配|【搭】|搭\s|例句|【例】|例\s|同\s|反\s))[^\n]+){0,2})', flat)
    if mem:
        note = clean_text(mem.group(1))
        if note and len(note) <= 220:
            if '词根' in note or '前缀' in note or '后缀' in note:
                res['rootNote'] = note
            else:
                res['mnemonic'] = note

    # Collocations
    col = re.search(r'(?:搭配|【搭】|(?:^|\n|\s)搭\s+)([^\n]+(?:\n(?!(?:例句|【例】|例\s|记忆|【记】|记\s|同\s|反\s))[^\n]+){0,2})', flat)
    if col:
        raw_col = clean_text(col.group(1))
        parts = [clean_text(p) for p in re.split(r'[/；;]', raw_col) if clean_text(p)]
        colls = []
        for p in parts[:5]:
            cm = re.match(r'^([a-zA-Z][a-zA-Z\s\'’\-\(\)\.\…/]{2,55}?)\s*([\u4e00-\u9fff].{1,45})$', p)
            if cm:
                colls.append({'en': clean_text(cm.group(1)), 'zh': clean_text(cm.group(2))})
        if colls:
            res['collocations'] = colls

    # Example sentence + Chinese translation
    ex = re.search(r'(?:例句|【例】|(?:^|\n|\s)例\s+)([^\n]+(?:\n(?!(?:搭配|【搭】|记忆|【记】|同\s|反\s))[^\n]+){0,3})', flat)
    if ex:
        raw_ex = clean_text(ex.group(1))
        em = re.match(r'^([A-Z"\'“][^。！？\u4e00-\u9fff]{12,180}[.!?])\s*([\u4e00-\u9fff].{4,120})$', raw_ex)
        if em:
            res['example'] = {'en': clean_text(em.group(1)), 'zh': clean_text(em.group(2))}

    return res


def main():
    if OUT_PATH.exists() and OUT_PATH.stat().st_size > 50_000:
        print(f'[SKIP] PDF extraction cache already exists: {OUT_PATH} ({OUT_PATH.stat().st_size:,} bytes)')
        return

    vocab = json.loads(VOCAB_PATH.read_text(encoding='utf-8'))
    words = vocab['words']

    # Group required (word, page) lookups per PDF so each page is extracted at most ONCE!
    needed_pages = {code: set() for code in PDF_PATHS}
    word_refs = {}
    for w in words:
        wid = w['id']
        refs = w.get('sources') or []
        if refs:
            word_refs[wid] = (w['word'], refs)
            for r in refs:
                src = r.get('source')
                pg = r.get('page')
                if src in needed_pages and isinstance(pg, int) and pg >= 1:
                    needed_pages[src].add(pg)
                    needed_pages[src].add(pg + 1)

    page_text_cache = {code: {} for code in PDF_PATHS}
    for code, pdf_path in PDF_PATHS.items():
        if not pdf_path.exists():
            print(f'[WARN] Missing PDF for {code}: {pdf_path}')
            continue
        print(f'[PDF] Loading {code}: {pdf_path.name} ({len(needed_pages[code])} pages to read)...')
        reader = PdfReader(str(pdf_path))
        total_pages = len(reader.pages)
        for pg in sorted(needed_pages[code]):
            idx = pg - 1
            if 0 <= idx < total_pages:
                try:
                    page_text_cache[code][pg] = reader.pages[idx].extract_text() or ''
                except Exception:
                    page_text_cache[code][pg] = ''
        print(f'[PDF] Extracted {len(page_text_cache[code])} pages from {code}')

    extracted = {}
    stats = {'words_matched': 0, 'with_senses': 0, 'with_collocations': 0, 'with_mnemonic': 0, 'with_root_note': 0, 'with_example': 0}

    for wid, (word_text, refs) in word_refs.items():
        merged = {
            'senses': [],
            'collocations': [],
            'mnemonics': [],
            'rootNotes': [],
            'examples': [],
            'textbookPhonetics': []
        }
        seen_senses = set()
        seen_colls = set()

        for r in refs:
            src = r.get('source')
            pg = r.get('page')
            if src not in page_text_cache or not isinstance(pg, int):
                continue
            combined_text = page_text_cache[src].get(pg, '') + '\n' + page_text_cache[src].get(pg + 1, '')
            parsed = extract_block_for_word(combined_text, word_text)
            if not parsed:
                continue
            if parsed.get('textbookPhonetic'):
                merged['textbookPhonetics'].append({'source': src, 'page': pg, 'ipa': parsed['textbookPhonetic']})
            for s in parsed.get('senses', []):
                key = f"{s['pos']}|{s['meaningZh']}"
                if key not in seen_senses:
                    seen_senses.add(key)
                    merged['senses'].append({**s, 'source': src, 'page': pg})
            for c in parsed.get('collocations', []):
                ck = c['en'].lower()
                if ck not in seen_colls:
                    seen_colls.add(ck)
                    merged['collocations'].append({**c, 'source': src, 'page': pg})
            if parsed.get('mnemonic'):
                merged['mnemonics'].append({'text': parsed['mnemonic'], 'source': src, 'page': pg})
            if parsed.get('rootNote'):
                merged['rootNotes'].append({'text': parsed['rootNote'], 'source': src, 'page': pg})
            if parsed.get('example'):
                merged['examples'].append({**parsed['example'], 'source': src, 'page': pg})

        if any(merged[k] for k in merged):
            extracted[wid] = merged
            stats['words_matched'] += 1
            if merged['senses']:
                stats['with_senses'] += 1
            if merged['collocations']:
                stats['with_collocations'] += 1
            if merged['mnemonics']:
                stats['with_mnemonic'] += 1
            if merged['rootNotes']:
                stats['with_root_note'] += 1
            if merged['examples']:
                stats['with_example'] += 1

    OUT_PATH.write_text(json.dumps(extracted, ensure_ascii=False), encoding='utf-8')
    print('[DONE] PDF Extraction Stats:', stats)
    print(f'[SAVED] {OUT_PATH} ({OUT_PATH.stat().st_size:,} bytes)')


if __name__ == '__main__':
    main()
