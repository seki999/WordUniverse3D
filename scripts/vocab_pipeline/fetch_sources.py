#!/usr/bin/env python3
"""
WordUniverse 3D V3 — Open-Licensed Dictionary Source Downloader
Downloads and caches open-licensed lexical resources into .cache/vocab_sources/
(gitignored). Records exact license metadata for full compliance.
"""
import os
import sys
import urllib.request
from pathlib import Path

CACHE_DIR = Path(__file__).resolve().parents[2] / '.cache' / 'vocab_sources'
CACHE_DIR.mkdir(parents=True, exist_ok=True)

SOURCES = [
    {
        'name': 'ipa_uk',
        'filename': 'en_UK.txt',
        'url': 'https://raw.githubusercontent.com/open-dict-data/ipa-dict/master/data/en_UK.txt',
        'license': 'MIT License (open-dict-data/ipa-dict)'
    },
    {
        'name': 'ipa_us',
        'filename': 'en_US.txt',
        'url': 'https://raw.githubusercontent.com/open-dict-data/ipa-dict/master/data/en_US.txt',
        'license': 'MIT License (open-dict-data/ipa-dict)'
    },
    {
        'name': 'cmudict',
        'filename': 'cmudict.dict',
        'url': 'https://raw.githubusercontent.com/cmusphinx/cmudict/master/cmudict.dict',
        'license': 'BSD 2-Clause (CMU Pronouncing Dictionary — US ARPABET only)'
    },
    {
        'name': 'ecdict',
        'filename': 'ecdict.csv',
        'url': 'https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv',
        'license': 'MIT License (skywind3000/ECDICT)'
    },
    {
        'name': 'oewn_2024',
        'filename': 'english-wordnet-2024.xml.gz',
        'url': 'https://en-word.net/static/english-wordnet-2024.xml.gz',
        'license': 'CC BY 4.0 (Open English WordNet 2024)'
    },
    {
        'name': 'etymology_db',
        'filename': 'etymology.csv.gz',
        'url': 'https://github.com/droher/etymology-db/releases/download/2023-12/etymology.csv.gz',
        'license': 'CC BY-SA 3.0 / Apache-2.0 (droher/etymology-db from Wiktionary)'
    }
]


def download_file(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 1000:
        print(f'[SKIP] Already cached: {dest.name} ({dest.stat().st_size:,} bytes)')
        return
    tmp = dest.with_suffix(dest.suffix + '.part')
    print(f'[DOWNLOAD] {dest.name} <- {url}')
    req = urllib.request.Request(url, headers={'User-Agent': 'WordUniverse3D-V3-Pipeline/1.0'})
    with urllib.request.urlopen(req, timeout=120) as resp, open(tmp, 'wb') as out:
        total = int(resp.headers.get('Content-Length') or 0)
        done = 0
        while True:
            chunk = resp.read(256 * 1024)
            if not chunk:
                break
            out.write(chunk)
            done += len(chunk)
        print(f'[OK] {dest.name}: {done:,} bytes' + (f' / {total:,}' if total else ''))
    os.replace(tmp, dest)


def main():
    only = set(sys.argv[1:])
    for s in SOURCES:
        if only and s['name'] not in only:
            continue
        download_file(s['url'], CACHE_DIR / s['filename'])
    print('[DONE] All requested open-licensed dictionary sources are cached in:', CACHE_DIR)


if __name__ == '__main__':
    main()
