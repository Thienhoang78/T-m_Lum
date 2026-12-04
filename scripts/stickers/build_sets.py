"""Cắt tấm sticker thành từng sticker nền trong suốt, xuất ảnh cho web và danh mục bộ sticker.

Chạy từ thư mục gốc repo:  python scripts/stickers/build_sets.py
Cần Python 3 với Pillow, numpy, scipy và PyMuPDF (đọc file .ai / .pdf).

Đầu vào: print/sticker-sets/<bộ>/<tấm> (tấm gốc khách / studio gửi, giữ nguyên để in). Mỗi bộ một hay nhiều tấm:
  mode 'white': tấm nền trắng (cắt theo phần không trắng), mode 'alpha': PNG / .ai nền trong suốt (cắt theo kênh alpha).
  File .ai (Illustrator, lưu kèm PDF) được dựng ở 300 dpi nền trong suốt.
Đầu ra:
  print/sticker-sets/<bộ>/NN-<tên>.png         từng sticker đủ độ phân giải gốc, nền trong suốt (để in)
  frontend/public/stickers/<bộ>/NN.webp         bản nhẹ cho web (một nửa độ phân giải)
  frontend/public/stickers/<bộ>/sheet.webp      ảnh xem trước tấm (sheet-2.webp… cho tấm thứ 2 trở đi)
  frontend/src/data/stickerCatalog.json         danh mục cho trang đặt hàng / trình phối (cỡ in thật, cm)
  backend/lib/stickerCatalog.json               danh mục rút gọn để kiểm tra đơn hàng

Cỡ in thật: w_cm là bề ngang thật của tấm (A4 dọc 21, A4 ngang 29,7, A5 dọc 14,8) nên
cm = số pixel × w_cm / bề ngang tấm (pixel). Bộ thuộc combo nào ghi ở 'combos'.
Thứ tự sticker: theo hàng từ trên xuống, trong hàng từ trái sang, hết tấm 1 sang tấm 2. Thêm / đổi tấm thì sửa SETS
bên dưới (số tên phải bằng số sticker cắt được; script dừng và báo nếu lệch).
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np
import fitz  # PyMuPDF: dựng file .ai / .pdf
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[2]
A4_W_CM, A4_H_CM = 21.0, 29.7
A4_LAND = 29.7  # A4 ngang
A5_W_CM = 14.8
WEB_SCALE = 0.5

SETS = [
    # ---------- Combo 1: bộ sticker có sẵn của shop (nền trong suốt / nền trắng) ----------
    # Combo 1 chọn được mọi bộ (cả hai bộ đi kèm của Combo 2 ở cuối danh sách). Thứ tự ở đây là thứ tự hiện trên trang
    # đặt hàng; bộ đầu tiên của Combo 2 là bộ mặc định khi khách chưa chọn.
    {
        'key': 'tet',
        'name': 'Bộ Tết',
        'combos': ['combo-1'],
        # file Illustrator A5 dọc; grow 2: cây quất và bánh chưng nằm sát nhau nhưng là 2 sticker
        'sheets': [{'file': 'lunar_new_year.ai', 'w_cm': A5_W_CM, 'mode': 'alpha', 'grow': 2}],
        'names': [
            'Khay mứt Tết', 'Hộp mứt tròn', 'Bao lì xì', 'Đĩa bánh', 'Nón lá chữ Tết', 'Cành đào', 'Nồi thịt kho trứng',
            'Bánh tét', 'Cành mai', 'Bánh tét và dưa món', 'Quà Tết', 'Cây quất', 'Bánh chưng', 'Mâm ngũ quả',
        ],
    },
    {
        'key': 'de-thuong',
        'name': 'Bộ Dễ thương',
        'combos': ['combo-1'],
        # reach 110: bông hoa nhỏ cạnh chú ong thuộc về chú ong
        'sheets': [{'file': 'sheet.png', 'w_cm': A4_W_CM, 'mode': 'alpha', 'reach': 110}],
        'names': [
            'Chú ong', 'Chuột bóng bay', 'Ngựa quay', 'Thùng rau', 'Hươu kéo xe gấu', 'Bánh macaron', 'Bốt điện thoại',
            'Vịt bánh mì', 'Gấu lái xe', 'Chậu xương rồng', 'Bánh bông lan vòng', 'Kính mắt', 'Chồng tách trà',
            'Ngỗng trắng', 'Bánh waffle', 'Mèo cam', 'Tách nấm', 'Bánh quy xoắn', 'Máy ảnh', 'Đàn guitar',
        ],
    },
    {
        'key': 'chu-cai',
        'name': 'Bộ chữ cái',
        'combos': ['combo-1'],
        # 3 tấm A4 ngang: tấm 1 đủ A–Z; tấm 2 và 3 thêm 52 chữ để ghép tên (tấm 3 có một chữ T in nằm ngang)
        'sheets': [
            {'file': 'sheet.png', 'w_cm': A4_LAND, 'mode': 'alpha'},
            {'file': 'sheet-2.png', 'w_cm': A4_LAND, 'mode': 'alpha'},
            {'file': 'sheet-3.png', 'w_cm': A4_LAND, 'mode': 'alpha'},
        ],
        'names': [f'Chữ {c}' for c in list('ABCDEFGHIJKLMNOPQRSTUVWXYZ') + 'G G G G H H H G G G H H H H D D U U U H O O O O O U N N N N N T N N N N T T A A A A A T I A R S L P Y I'.split()],
    },
    {
        # bộ Giáng sinh cũ của Combo 2 (gấu bông, quả châu…), nay là bộ có sẵn của Combo 1. Giữ khoá 'giang-sinh'
        # để mã sticker trong các đơn đã đặt (giang-sinh-01…) vẫn đúng hình
        'key': 'giang-sinh',
        'name': 'Bộ Noel',
        'combos': ['combo-1'],
        'sheets': [{'file': 'sheet.png', 'w_cm': A4_W_CM, 'mode': 'white'}],
        'names': [
            'Gấu bông áo len', 'Hộp thư Giáng sinh', 'Quả châu hồng', 'Kẹo gậy', 'Quả cầu tuyết', 'Vòng nguyệt quế',
            'Bông tuyết đỏ', 'Nơ chấm bi', 'Găng tay len', 'Chồng quà', 'Bánh gừng', 'Ngựa gỗ',
            'Ông già Noel', 'Tất Noel', 'Nơ đỏ nhỏ', 'Cây thông', 'Chuông vàng', 'Người tuyết',
            'Xe chở cây thông', 'Nơ đỏ', 'Bông tuyết xanh',
        ],
    },
    # ---------- Combo 2: bộ sticker đi kèm (Combo 1 cũng chọn được) ----------
    {
        'key': 'an-vat',
        'name': 'Bộ Ăn vặt',
        'combos': ['combo-1', 'combo-2'],
        # tấm A4 dọc nền trắng; sticker có vùng trắng bên trong là một phần hình (kem trên bánh mì): lấp hết lỗ trắng
        'sheets': [{'file': 'sheet.png', 'w_cm': A4_W_CM, 'mode': 'white', 'fill': [12]}],
        'names': [
            'Kẹo gum', 'Kẹo dẻo dâu', 'Mì ramen', 'Bánh que ly xanh', 'Bỏng ngô', 'Bánh nấm socola',
            'Bánh que socola', 'Socola trà xanh', 'Kem ốc quế', 'Bánh mì gối', 'Cà rốt', 'Bánh mì bơ',
            'Pancake việt quất', 'Bánh que chấm kem', 'Pudding', 'Bánh sừng bò', 'Chai nước', 'Quả đào',
            'Hot dog', 'Bó tulip', 'Lon nước ngọt', 'Bánh kem dâu', 'Sandwich', 'Bánh xốp', 'Bánh quy xoắn',
        ],
    },
    {
        # Giáng sinh phố Việt: 2 tấm A4 dọc nền trong suốt, mỗi tấm lưới 4 × 5 ô, mỗi ô một sticker (có ô gồm nhiều
        # mảnh rời như 3 cây kẹo gậy, 3 bông tuyết: in chung một sticker)
        'key': 'giang-sinh-pho',
        'name': 'Bộ Giáng sinh',
        'combos': ['combo-1', 'combo-2'],
        'sheets': [
            {'file': 'sheet.png', 'w_cm': A4_W_CM, 'mode': 'alpha', 'grid': (4, 5)},
            {'file': 'sheet-2.png', 'w_cm': A4_W_CM, 'mode': 'alpha', 'grid': (4, 5)},
        ],
        'names': [
            # tấm 1
            'Xe bánh mì', 'Xe khoai lang nướng', 'Xe hạt dẻ nướng', 'Xe cà phê',
            'Gánh hoa', 'Xích lô', 'Thuyền chở quà', 'Thúng chai',
            'Chồng quà', 'Hộp quà nơ vàng', 'Vòng nguyệt quế', 'Tất Noel',
            'Cây thông', 'Quả châu', 'Chuông vàng', 'Bánh gừng',
            'Kẹo gậy', 'Hộp quà treo', 'Quả thông', 'Thiên thần, ông già Noel, người tuyết',
            # tấm 2
            'Cô gái cầm cà phê', 'Đôi bạn quàng khăn', 'Cậu bé áo vàng', 'Cô bé bóng bay',
            'Chàng trai chụp ảnh', 'Cô gái áo dài', 'Ông cụ và cún con', 'Chàng trai đàn guitar',
            'Hai bạn chụp selfie', 'Xe đạp chở cây thông', 'Đôi bạn hát mừng', 'Cô gái ôm quà',
            'Ông già Noel', 'Người tuyết đội nón lá', 'Tuần lộc', 'Ngôi sao',
            'Bông tuyết', 'Nơ caro chuông vàng', 'Nơ đỏ', 'Dây đèn',
        ],
    },
]


def slug(s):
    s = unicodedata.normalize('NFD', s.replace('đ', 'd').replace('Đ', 'D'))
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn').lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')


def cut_sheet(path, fill=()):
    """Trả về danh sách (ảnh RGBA đã cắt sát, x, y) theo thứ tự đọc."""
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.int16)
    H, W = a.shape[:2]
    d = 255 - a.min(axis=2)
    # nền tấm là trắng tuyệt đối (255); màu sáng của hình (kem, trắng 254) vẫn tính là hình
    ink = ndi.binary_opening(d >= 1, iterations=1) | (d > 40)
    # gom nhóm sát trước, rồi các mẩu nhỏ (chấm tuyết, vệt màu) nhập vào sticker lớn gần nhất
    lab0, n0 = ndi.label(ndi.binary_dilation(ink, iterations=5))
    area = ndi.sum(ink, lab0, range(1, n0 + 1))
    big = [i + 1 for i in range(n0) if area[i] >= 6000]
    lab = np.where(np.isin(lab0, big), lab0, 0)
    dist, (iy, ix) = ndi.distance_transform_edt(lab == 0, return_indices=True)
    for i in range(n0):
        j = i + 1
        if j in big or area[i] < 40:
            continue
        pts = lab0 == j
        if dist[pts].min() <= 45:
            y, x = np.unravel_index(np.argmin(np.where(pts, dist, np.inf)), dist.shape)
            lab[pts] = lab[iy[y, x], ix[y, x]]
        elif area[i] >= 1500:
            lab[pts] = j  # sticker nhỏ riêng
    found = []
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        if sl is None:
            continue
        comp = (lab[sl] == i) & ink[sl]
        if comp.sum() < 600:
            continue
        ys, xs = np.nonzero(comp)
        found.append((ys.min() + sl[0].start, ys.max() + 1 + sl[0].start,
                      xs.min() + sl[1].start, xs.max() + 1 + sl[1].start, i))
    found.sort(key=lambda t: (t[0] // 160, t[2]))
    out = []
    pad = 3
    for k, (y0, y1, x0, x1, i) in enumerate(found, 1):
        Y0, Y1, X0, X1 = max(0, y0 - pad), min(H, y1 + pad), max(0, x0 - pad), min(W, x1 + pad)
        m = ink[Y0:Y1, X0:X1] & (lab[Y0:Y1, X0:X1] == i)
        m = ndi.binary_closing(m, iterations=2)
        # chỉ lấp lỗ trắng nhỏ (điểm sáng); lỗ lớn (giữa vòng nguyệt quế, lỗ bánh quy xoắn) để trong suốt
        holes = ndi.binary_fill_holes(m) & ~m
        hl, hn = ndi.label(holes)
        if hn:
            sizes = ndi.sum(holes, hl, range(1, hn + 1))
            m |= np.isin(hl, np.nonzero((sizes < 2500) | (k in fill))[0] + 1)
        alpha = ndi.gaussian_filter(m.astype(np.float32), 0.6)  # mép mịn
        alpha = np.where(m, np.maximum(alpha, 0.5), alpha)
        alpha[ndi.binary_erosion(m, iterations=1)] = 1
        alpha[~ndi.binary_dilation(m, iterations=1)] = 0
        rgba = np.dstack([a[Y0:Y1, X0:X1].astype(np.float32), alpha * 255])
        im = Image.fromarray(np.clip(rgba, 0, 255).astype(np.uint8))
        bx = im.getchannel('A').getbbox()  # cắt sát phần có hình
        out.append((im.crop(bx), X0 + bx[0], Y0 + bx[1]))
    return out, (W, H)


def load_sheet(path):
    """Tấm gốc → ảnh RGBA. File .ai / .pdf: dựng trang đầu ở 300 dpi, nền trong suốt."""
    if path.suffix.lower() in ('.ai', '.pdf'):
        pix = fitz.open(path)[0].get_pixmap(dpi=300, alpha=True)
        return Image.frombytes('RGBA', (pix.width, pix.height), pix.samples)
    return Image.open(path).convert('RGBA')


def grid_labels(ink, grow, cols, rows):
    """Tấm xếp lưới cols × rows ô, mỗi ô một sticker (có thể gồm nhiều mảnh rời: 3 cây kẹo gậy, 3 bông tuyết…).
    Hàng tách theo dải trống nằm ngang; mỗi mảnh vào cột theo tâm của nó (ô rộng đều). Nhãn 1… theo thứ tự đọc."""
    H, W = ink.shape
    on = ink.any(axis=1)
    edges = np.flatnonzero(np.diff(np.r_[0, on.astype(np.int8), 0]))
    bands = [list(b) for b in edges.reshape(-1, 2)]
    while len(bands) > rows:  # mẩu nhỏ đứng riêng một dải: nhập vào dải gần nhất
        g = int(np.argmin([bands[i + 1][0] - bands[i][1] for i in range(len(bands) - 1)]))
        bands[g:g + 2] = [[bands[g][0], bands[g + 1][1]]]
    if len(bands) != rows:
        sys.exit(f'tấm lưới: thấy {len(bands)} hàng, cần {rows}')
    lab0, n0 = ndi.label(ndi.binary_dilation(ink, iterations=grow))
    lab = np.zeros_like(lab0)
    for i, sl in enumerate(ndi.find_objects(lab0), 1):
        ys, xs = np.nonzero((lab0[sl] == i) & ink[sl])
        if not len(ys):
            continue
        cy, cx = ys.mean() + sl[0].start, xs.mean() + sl[1].start
        r = next(j for j, (y0, y1) in enumerate(bands) if cy < y1 or j == rows - 1)
        c = min(cols - 1, int(cx / (W / cols)))
        lab[sl][lab0[sl] == i] = r * cols + c + 1
    return lab


def cut_alpha(im, grow=4, reach_px=45, grid=None):
    """Tấm nền trong suốt → [(ảnh RGBA cắt sát, x, y)] theo thứ tự đọc; giữ nguyên kênh alpha gốc (mép mịn).
    grid=(cột, hàng): tấm xếp lưới, mỗi ô là một sticker (xem grid_labels)."""
    a = np.asarray(im)
    H, W = a.shape[:2]
    k = (W * H) / (1748 * 2481)  # thang diện tích so với tấm A4 1748 px
    ink = a[..., 3] > 10
    if grid:
        lab = grid_labels(ink, grow, *grid)
        out = []
        for i, sl in enumerate(ndi.find_objects(lab), 1):
            if sl is None:
                sys.exit(f'tấm lưới: ô {i} trống')
            m = ndi.binary_dilation(lab[sl] == i, iterations=2)
            piece = a[sl].copy()
            piece[..., 3] = np.where(m, piece[..., 3], 0)
            p = Image.fromarray(piece)
            bx = p.getchannel('A').getbbox()
            out.append((p.crop(bx), sl[1].start + bx[0], sl[0].start + bx[1]))
        return out, (W, H)
    lab0, n0 = ndi.label(ndi.binary_dilation(ink, iterations=grow))
    area = ndi.sum(ink, lab0, range(1, n0 + 1))
    big = [i + 1 for i in range(n0) if area[i] >= 4000 * k]
    lab = np.where(np.isin(lab0, big), lab0, 0)
    dist, (iy, ix) = ndi.distance_transform_edt(lab == 0, return_indices=True)
    reach = reach_px * (W / 1748)
    for i in range(n0):
        j = i + 1
        if j in big or area[i] < 20:
            continue
        pts = lab0 == j
        if dist[pts].min() <= reach:
            y, x = np.unravel_index(np.argmin(np.where(pts, dist, np.inf)), dist.shape)
            lab[pts] = lab[iy[y, x], ix[y, x]]
        elif area[i] >= 1200 * k:
            lab[pts] = j  # sticker nhỏ riêng
    found = []
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        if sl is None:
            continue
        comp = (lab[sl] == i) & ink[sl]
        if comp.sum() < 400 * k:
            continue
        ys, xs = np.nonzero(comp)
        found.append((ys.min() + sl[0].start, ys.max() + 1 + sl[0].start,
                      xs.min() + sl[1].start, xs.max() + 1 + sl[1].start, i))
    # thứ tự đọc: cùng hàng nếu tâm dọc lệch < 40% chiều cao trung bình của hàng, trong hàng từ trái sang
    found.sort(key=lambda t: (t[0] + t[1]) / 2)
    rows, cur = [], []
    for t in found:
        cy = (t[0] + t[1]) / 2
        if cur and abs(cy - np.mean([(u[0] + u[1]) / 2 for u in cur])) > 0.4 * np.mean([u[1] - u[0] for u in cur]):
            rows.append(cur)
            cur = []
        cur.append(t)
    if cur:
        rows.append(cur)
    out = []
    for y0, y1, x0, x1, i in [t for r in rows for t in sorted(r, key=lambda t: t[2])]:
        m = ndi.binary_dilation(lab[y0:y1, x0:x1] == i, iterations=2)
        piece = a[y0:y1, x0:x1].copy()
        piece[..., 3] = np.where(m, piece[..., 3], 0)  # bỏ phần của sticker bên cạnh lọt vào khung
        p = Image.fromarray(piece)
        bx = p.getchannel('A').getbbox()
        out.append((p.crop(bx), x0 + bx[0], y0 + bx[1]))
    return out, (W, H)


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    web_sets, api_sets = [], {}
    for s in SETS:
        print_dir = ROOT / 'print' / 'sticker-sets' / s['key']
        web_dir = ROOT / 'frontend' / 'public' / 'stickers' / s['key']
        web_dir.mkdir(parents=True, exist_ok=True)
        cut = []  # (ảnh, x, y, chỉ số tấm, cm / px, W, H)
        sheets = []
        for si, sh in enumerate(s['sheets']):
            src = print_dir / sh['file']
            if sh['mode'] == 'white':
                pieces, (W, H) = cut_sheet(src, set(sh.get('fill', [])))
                preview = Image.open(src).convert('RGB')
            else:
                im = load_sheet(src)
                pieces, (W, H) = cut_alpha(im, sh.get('grow', 4), sh.get('reach', 45), sh.get('grid'))
                preview = Image.new('RGB', im.size, (255, 255, 255))
                preview.paste(im, mask=im.getchannel('A'))
            cm = sh['w_cm'] / W
            cut += [(p, x, y, si, cm, W, H) for p, x, y in pieces]
            name = 'sheet.webp' if si == 0 else f'sheet-{si + 1}.webp'
            preview.resize((700, round(700 * H / W)), Image.LANCZOS).save(web_dir / name, quality=82, method=6)
            sheets.append({'src': f"/stickers/{s['key']}/{name}", 'w': round(sh['w_cm'], 2),
                           'h': round(sh['w_cm'] * H / W, 2)})
        if len(cut) != len(s['names']):
            sys.exit(f"{s['key']}: cắt được {len(cut)} sticker nhưng có {len(s['names'])} tên")
        for f in print_dir.glob('[0-9][0-9]-*.png'):
            f.unlink()
        for f in web_dir.glob('[0-9][0-9].webp'):
            f.unlink()
        items = []
        for n, ((im, x, y, si, cm, W, H), name) in enumerate(zip(cut, s['names']), 1):
            im.save(print_dir / f'{n:02d}-{slug(name)}.png', optimize=True)
            small = im.resize((max(1, round(im.width * WEB_SCALE)), max(1, round(im.height * WEB_SCALE))),
                              Image.LANCZOS)
            small.save(web_dir / f'{n:02d}.webp', quality=86, method=6)
            items.append({
                'id': f"{s['key']}-{n:02d}",
                'name': name,
                'src': f"/stickers/{s['key']}/{n:02d}.webp",
                'w': round(im.width * cm, 2),  # cỡ in thật (cm)
                'h': round(im.height * cm, 2),
                'sheet': si,  # nằm trên tấm thứ mấy của bộ
                'x': round(x / W * 100, 2),  # vị trí trên tấm (% bề ngang / cao tấm)
                'y': round(y / H * 100, 2),
            })
        web_sets.append({
            'key': s['key'],
            'name': s['name'],
            'combos': s['combos'],
            'sheet': sheets[0],
            'sheets': sheets,
            'stickers': items,
        })
        api_sets[s['key']] = {'name': s['name'], 'combos': s['combos'], 'stickers': [it['id'] for it in items]}
        print(f"{s['name']}: {len(items)} sticker, {len(sheets)} tấm")
    # ghi xuống dòng LF (như .gitattributes) cả khi chạy trên Windows
    dump = lambda p, v: p.write_text(json.dumps(v, ensure_ascii=False, indent=1) + '\n', encoding='utf-8',
                                     newline='\n')
    dump(ROOT / 'frontend' / 'src' / 'data' / 'stickerCatalog.json', web_sets)
    dump(ROOT / 'backend' / 'lib' / 'stickerCatalog.json', api_sets)


if __name__ == '__main__':
    main()
