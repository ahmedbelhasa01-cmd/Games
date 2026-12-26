"""Cuts Shippori Mincho down to what the game can print: kana, punctuation, JIS level 1 kanji and every CJK character found in src/.
usage: python -I subset-fonts.py <shippori-mincho-japanese-500-normal.woff2> <out.woff2> <src dir>   (needs fonttools, brotli)"""
import re, subprocess, sys
from pathlib import Path
src, out, root = sys.argv[1:4]
chars = set(range(0x3000, 0x3100)) | set(range(0xFF01, 0xFF66)) | {ord(c) for c in '―…‥—“”‘’・ー〜'} | set(range(0x20, 0x7F))
for row in range(16, 48):
    for cell in range(1, 95):
        try: chars.add(ord(bytes([0xA0 + row, 0xA0 + cell]).decode('euc_jp')))
        except UnicodeDecodeError: pass
for f in Path(root).rglob('*'):
    if f.suffix in ('.ts', '.json'): chars |= {ord(c) for c in re.findall(r'[\u3000-\u9fff\uff00-\uffef]', f.read_text('utf8'))}
u = ','.join(f'{c:X}' for c in sorted(chars))
subprocess.run([sys.executable, '-m', 'fontTools.subset', src, f'--unicodes={u}', '--flavor=woff2', f'--output-file={out}', '--layout-features=ccmp,liga,vert,vrt2,palt'], check=True)
