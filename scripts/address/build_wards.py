"""Danh sách phường / xã / đặc khu theo 34 tỉnh, thành phố (sắp xếp đơn vị hành chính từ 1/7/2025, không còn cấp
quận / huyện) cho ô chọn địa chỉ nhận hàng.

Chạy từ thư mục gốc repo:  python scripts/address/build_wards.py [đường-dẫn-file-json-đã-tải]
Không đưa đường dẫn thì tự tải từ API công khai provinces.open-api.vn (bản v2, theo danh mục của Cục Thống kê).

Đầu ra (cùng nội dung, frontend nạp khi mở ô địa chỉ, backend dùng để kiểm tra đơn hàng):
  frontend/src/data/wards.json
  backend/lib/wards.json
Dạng: { "<khoá tỉnh>": [[mã phường / xã, "Tên đầy đủ"], ...], ... }, khoá tỉnh giống PROVINCES trong pricing.js
(vd. "da-nang", "ho-chi-minh"). Script dừng và báo nếu số tỉnh hoặc khoá tỉnh lệch với PROVINCES.
"""
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = 'https://provinces.open-api.vn/api/v2/?depth=2'
OUTPUTS = [ROOT / 'frontend/src/data/wards.json', ROOT / 'backend/lib/wards.json']


def province_keys():
    # Đọc khoá tỉnh trong frontend/src/data/pricing.js để chắc hai bên khớp nhau
    src = (ROOT / 'frontend/src/data/pricing.js').read_text(encoding='utf-8')
    block = src.split('export const PROVINCES = [', 1)[1].split('].map(', 1)[0]
    return re.findall(r"\['([a-z-]+)'", block)


def load(path):
    if path:
        return json.loads(Path(path).read_text(encoding='utf-8'))
    with urllib.request.urlopen(SOURCE, timeout=60) as res:
        return json.loads(res.read().decode('utf-8'))


def main():
    data = load(sys.argv[1] if len(sys.argv) > 1 else None)
    keys = set(province_keys())
    out = {}
    for p in data:
        key = p['codename'].replace('_', '-')
        if key not in keys:
            sys.exit(f'Tỉnh "{p["name"]}" ({key}) không có trong PROVINCES của pricing.js')
        out[key] = [[w['code'], w['name']] for w in p['wards']]
    missing = keys - set(out)
    if missing:
        sys.exit(f'Thiếu danh sách phường / xã của: {", ".join(sorted(missing))}')
    text = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    for f in OUTPUTS:
        f.write_text(text + '\n', encoding='utf-8')
        print(f'{f.relative_to(ROOT)}: {len(out)} tỉnh, {sum(len(v) for v in out.values())} phường / xã')


if __name__ == '__main__':
    main()
