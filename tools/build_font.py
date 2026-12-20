# 화면에 쓰는 글자만 골라 작은 글꼴 파일을 만든다. 어느 기기에서나 글자 모양과 줄바꿈이 같게 하려는 것이다.
#   python tools/build_font.py <PretendardVariable.ttf>   (Pretendard, SIL OFL 1.1: fonts/OFL.txt)
# 결과: fonts/alley-sans.woff, fonts/chars.txt (들어 있는 글자 목록. tests/font.test.js가 빠진 글자가 없는지 본다)
# 문구를 고쳐 새 글자가 생기면 다시 돌린다. fontTools가 필요하다.
import io
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
TEXTS = ['index.html', 'js/brand.js', 'js/copy.js', 'js/nights.js', 'js/sources.js', 'js/survey.js', 'js/suggest.js', 'js/alley.js', 'js/ui.js', 'js/main.js', 'js/report.js', 'js/charts.js', 'js/about.js', 'js/range.js', 'js/guest.js', 'js/effect.js', 'js/together.js', 'js/mapview.js', 'js/buyer.js', 'js/towns.js', 'data/map/seongsu.js']
FAMILY = 'Alley Sans'


def used_chars():
    chars = {chr(c) for c in range(0x20, 0x7F)} | set('·…‘’“”–—−×÷±%°~→←↑↓≥≤')
    for name in TEXTS:
        text = (ROOT / name).read_text(encoding='utf-8')
        if name.endswith('.js'):
            # 설명 줄은 화면에 나오지 않는다
            text = re.sub(r'^\s*//.*$', '', text, flags=re.M)
        chars |= {c for c in text if c.isprintable()}
    return ''.join(sorted(chars))


def main(source):
    chars = used_chars()
    font = TTFont(source)
    options = subset.Options()
    options.layout_features = ['kern', 'liga', 'calt', 'ccmp', 'locl', 'mark', 'mkmk', 'tnum', 'palt']
    options.name_IDs = [0, 13, 14]
    options.notdef_outline = True
    options.hinting = False
    cutter = subset.Subsetter(options)
    cutter.populate(text=chars)
    cutter.subset(font)
    font = instancer.instantiateVariableFont(font, {'wght': (400, 400, 700)})
    for name_id, value in ((1, FAMILY), (2, 'Regular'), (4, FAMILY), (6, FAMILY.replace(' ', ''))):
        font['name'].setName(value, name_id, 3, 1, 0x409)
    font.flavor = 'woff'
    out = ROOT / 'fonts'
    out.mkdir(exist_ok=True)
    buffer = io.BytesIO()
    font.save(buffer)
    (out / 'alley-sans.woff').write_bytes(buffer.getvalue())
    have = set(TTFont(io.BytesIO(buffer.getvalue())).getBestCmap())
    kept = ''.join(c for c in chars if ord(c) in have)
    (out / 'chars.txt').write_text(kept + '\n', encoding='utf-8', newline='\n')
    missing = ''.join(c for c in chars if ord(c) not in have)
    print(f'{len(kept)} characters, {len(buffer.getvalue()) // 1024} KB, not in the source font: {missing!r}')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('usage: python tools/build_font.py <PretendardVariable.ttf>')
    main(sys.argv[1])
