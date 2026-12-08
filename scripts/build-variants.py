#!/usr/bin/env python3
"""Build the simplified-to-traditional character table from the pinned OpenCC source."""

import gzip
import hashlib
import re
import sys
from pathlib import Path


DATA = Path(__file__).resolve().parents[1] / 'src' / 'data'
ST_SHA256 = 'a0ca1601c70648cf48b33c3c6210ccbecc5c7eead4b4c3daf76587ba2c03582b'
HAN = re.compile(r'[\u3400-\u9fff]')
SEP = '\u0001'


def verify(path, expected):
    with path.open('rb') as source:
        if hashlib.file_digest(source, 'sha256').hexdigest() != expected:
            raise SystemExit(f'Wrong source snapshot: {path.name}')


def variant_rows(path):
    for line in path.read_text(encoding='utf-8').splitlines():
        if not line or line.startswith('#'):
            continue
        key, _, values = line.partition('\t')
        if not HAN.fullmatch(key) or len(key) != 1:
            continue
        # The key itself is already a candidate at runtime, so keep only real variants.
        variants = [v for v in values.split(' ') if HAN.fullmatch(v) and len(v) == 1 and v != key]
        if variants:
            yield key, SEP.join(sorted(set(variants)))


def write_table(name, rows):
    table = sorted(set(rows))
    if not table:
        raise SystemExit(f'Empty table: {name}')
    text = ''.join(f'{left}\t{right}\n' for left, right in table)
    output = DATA / name
    output.write_bytes(gzip.compress(text.encode(), compresslevel=9, mtime=0))
    print(f'{name}: {len(table)} rows, {output.stat().st_size} bytes')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python3 scripts/build-variants.py STCHARACTERS_TXT')
    source = Path(sys.argv[1])
    verify(source, ST_SHA256)
    DATA.mkdir(parents=True, exist_ok=True)
    write_table('hanzi-simplified.tsv.gz', variant_rows(source))
