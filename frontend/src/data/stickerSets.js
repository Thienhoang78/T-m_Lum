// Bộ sticker của shop; mỗi bộ ghi combo nào chọn được (combos): Combo 1 chọn 1 bộ có sẵn trong mọi bộ (Tết, Dễ thương,
// chữ cái, Noel, Ăn vặt, Giáng sinh), Combo 2 chọn 1 bộ đi kèm (Ăn vặt, Giáng sinh); tấm mua thêm in đúng bộ đã chọn.
// Hình cắt từ tấm gốc print/sticker-sets/<bộ>/ bằng scripts/stickers/build_sets.py;
// danh mục (tên, ảnh, cỡ in thật) nằm ở stickerCatalog.json do script tạo ra, không sửa tay.
// Mỗi bộ: { key, name, combos, sheet, sheets: [{ src, w, h }], stickers: [{ id, name, src, w, h, sheet, x, y }] }
// (w, h: cỡ in thật, cm; sheet: tấm thứ mấy; x, y: góc trên trái trên tấm, % bề ngang / cao tấm)
import CATALOG from './stickerCatalog.json'

export const STICKER_SETS = CATALOG

const BY_ID = new Map(CATALOG.flatMap((set) => set.stickers.map((st) => [st.id, { ...st, set: set.key }])))
// Sticker thư viện theo mã (vd. 'an-vat-03'); mã không còn trong danh mục thì null
export const stickerArt = (id) => BY_ID.get(id) ?? null
export const setOf = (key) => CATALOG.find((set) => set.key === key) ?? null
// Các bộ của một combo (theo slug, vd. 'combo-1')
export const setsFor = (comboSlug) => CATALOG.filter((set) => !set.combos || set.combos.includes(comboSlug))
// Khổ giấy của một tấm theo cỡ thật: 'A4' / 'A5'
export const paperOf = (sheet) => (Math.max(sheet.w, sheet.h) > 25 ? 'A4' : 'A5')
