#!/usr/bin/env python3
"""Build the single-character reading table from the pinned libhangul snapshot.

hanja.tsv.gz keeps only 2+ character words. This table keeps the one-character
entries, so a character the word table never spells still has a Korean reading.
"""

import gzip
import hashlib
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / 'src' / 'data'
HANJA_SHA256 = 'b1004034589f1357daaea3534a6136f6b5ef825afa8779886b20f0b7908bbe3b'
HANGUL = re.compile(r'[가-힣]{1,16}')
SEP = '\u0001'


def verify(path, expected):
    with path.open('rb') as source:
        if hashlib.file_digest(source, 'sha256').hexdigest() != expected:
            raise SystemExit(f'Wrong source snapshot: {path.name}')


def char_rows(path):
    readings = defaultdict(set)
    for line in path.read_text(encoding='utf-8').splitlines():
        if line.startswith('#'):
            continue
        reading, _, rest = line.partition(':')
        source = unicodedata.normalize('NFKC', rest.partition(':')[0])
        if len(source) != 1 or not HANGUL.fullmatch(reading):
            continue
        if not unicodedata.name(source, '').startswith('CJK UNIFIED IDEOGRAPH-'):
            continue
        readings[source].add(reading)
    # The most frequent reading is unknown here, so the first line wins: libhangul
    # lists a character's readings in its own order.
    for char, values in readings.items():
        yield char, SEP.join(sorted(values))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python3 scripts/build-hanja-chars.py HANJA_TXT')
    hanja = Path(sys.argv[1])
    verify(hanja, HANJA_SHA256)
    DATA.mkdir(parents=True, exist_ok=True)
    rows = sorted(set(char_rows(hanja)))
    text = ''.join(f'{char}\t{readings}\n' for char, readings in rows)
    output = DATA / 'hanja-chars.tsv.gz'
    output.write_bytes(gzip.compress(text.encode(), compresslevel=9, mtime=0))
    print(f'hanja-chars.tsv.gz: {len(rows)} rows, {output.stat().st_size} bytes')
