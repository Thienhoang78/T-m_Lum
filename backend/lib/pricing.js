import CATALOG from './stickerCatalog.json'

// Bảng giá: giữ cùng số liệu với frontend/src/data/pricing.js. Đơn hàng luôn được tính lại giá ở đây.
// Bộ kit cơ bản – in chuyển nhiệt: áo 299.000₫ / túi 219.000₫. Sticker không tính tiền riêng; tấm sticker A5 / A4
// mua thêm tính theo tấm; phí giao theo tỉnh. Mã giảm giá: SỐ MẪU. Bộ kit cao cấp in lụa đã ngừng bán.
export const PRICING = {
  items: {
    ao: { 'combo-1': 299000, 'combo-2': 299000 },
    tui: { 'combo-1': 219000, 'combo-2': 219000 },
  },
  // Combo 1: khách chọn 1 trong 3 cách làm sticker: tự vẽ ('ve'), tải hình của mình ('tai-len')
  // hoặc 1 bộ sticker có sẵn của shop ('bo-sticker'). Combo 2: kèm 1 bộ sticker của shop, khách chọn bộ nào.
  choices: { 'combo-1': ['ve', 'tai-len', 'bo-sticker'] },
  chooseIncluded: ['combo-1'], // combo khách được chọn bộ sticker (khi chọn cách 'bo-sticker')
  uploads: ['combo-1'], // combo nhận hình khách tự vẽ / tải lên
  // Tấm sticker mua thêm (mọi combo): in đúng thiết kế sticker của combo (hình vẽ / hình tải lên / bộ sticker) theo khổ
  sheets: {
    a5: { name: 'Tấm sticker A5', price: 20000 },
    a4: { name: 'Tấm sticker A4', price: 30000 },
  },
  maxSheets: 99, // mỗi loại tấm
  // Phí giao hàng (xem shipQuote):
  // - Nhận tại studio: miễn phí.
  // - Giao trong tỉnh của studio: theo khoảng cách đường chim bay từ studio tới vị trí khách ghim trên bản đồ.
  //   Trong freeShipRadiusKm miễn phí; xa hơn tính theo bậc cityShipping (maxKm: null = không giới hạn).
  // - Tỉnh khác: gửi chuyển phát, phí theo vùng (zone trong PROVINCES).
  freeShipRadiusKm: 5,
  cityShipping: [
    { maxKm: 10, fee: 15000 },
    { maxKm: null, fee: 20000 },
  ],
  shipping: { 'mien-trung': 20000, 'con-lai': 25000 },
  freeShipFrom: 500000, // tiền hàng từ mức này được miễn phí vận chuyển
}

// Vị trí studio để tính bán kính miễn phí giao. TẠM đặt ở Cầu Rồng (Đà Nẵng) cho tới khi có toạ độ thật:
// Google Maps → nhấp chuột phải vào studio → bấm dòng số "16.06…, 108.22…" để chép, rồi sửa lat / lng ở đây và
// ở file pricing còn lại, đổi placeholder thành false.
// address: địa chỉ studio cho khách nhận tại studio (để trống thì không hiện).
export const STUDIO = { lat: 16.0612, lng: 108.2272, province: 'da-nang', placeholder: true, address: '' }

// Khoảng cách đường chim bay giữa hai điểm { lat, lng }, đơn vị km (công thức haversine)
export function distanceKm(a, b) {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

// Vị trí nhận hàng khách ghim trên bản đồ: hợp lệ (trong khoảng Việt Nam) thì trả { lat, lng } làm tròn, không thì null
export function geoOf(v) {
  const lat = Number(v?.lat)
  const lng = Number(v?.lng)
  if (!(lat >= 8 && lat <= 24 && lng >= 102 && lng <= 110)) return null
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 }
}

// 34 tỉnh, thành phố (sau sắp xếp đơn vị hành chính năm 2025) và vùng phí giao hàng.
// Sửa vùng của tỉnh nào thì đổi `zone` ở đây và ở backend/lib/pricing.js.
export const PROVINCES = [
  ['ha-noi', 'Hà Nội'],
  ['hue', 'Huế', 'mien-trung'],
  ['hai-phong', 'Hải Phòng'],
  ['da-nang', 'Đà Nẵng', 'noi-thanh'],
  ['ho-chi-minh', 'TP. Hồ Chí Minh'],
  ['can-tho', 'Cần Thơ'],
  ['an-giang', 'An Giang'],
  ['bac-ninh', 'Bắc Ninh'],
  ['ca-mau', 'Cà Mau'],
  ['cao-bang', 'Cao Bằng'],
  ['dak-lak', 'Đắk Lắk', 'mien-trung'],
  ['dien-bien', 'Điện Biên'],
  ['dong-nai', 'Đồng Nai'],
  ['dong-thap', 'Đồng Tháp'],
  ['gia-lai', 'Gia Lai', 'mien-trung'],
  ['ha-tinh', 'Hà Tĩnh', 'mien-trung'],
  ['hung-yen', 'Hưng Yên'],
  ['khanh-hoa', 'Khánh Hòa', 'mien-trung'],
  ['lai-chau', 'Lai Châu'],
  ['lam-dong', 'Lâm Đồng', 'mien-trung'],
  ['lang-son', 'Lạng Sơn'],
  ['lao-cai', 'Lào Cai'],
  ['nghe-an', 'Nghệ An', 'mien-trung'],
  ['ninh-binh', 'Ninh Bình'],
  ['phu-tho', 'Phú Thọ'],
  ['quang-ngai', 'Quảng Ngãi', 'mien-trung'],
  ['quang-ninh', 'Quảng Ninh'],
  ['quang-tri', 'Quảng Trị', 'mien-trung'],
  ['son-la', 'Sơn La'],
  ['tay-ninh', 'Tây Ninh'],
  ['thai-nguyen', 'Thái Nguyên'],
  ['thanh-hoa', 'Thanh Hóa', 'mien-trung'],
  ['tuyen-quang', 'Tuyên Quang'],
  ['vinh-long', 'Vĩnh Long'],
].map(([key, name, zone = 'con-lai']) => ({ key, name, zone }))
export const provinceOf = (key) => PROVINCES.find((p) => p.key === key) ?? null

// Phí giao trong tỉnh của studio theo khoảng cách (km đường chim bay): trong bán kính miễn phí thì 0
export function cityFee(km) {
  if (km <= PRICING.freeShipRadiusKm) return 0
  return PRICING.cityShipping.find((t) => t.maxKm == null || km <= t.maxKm).fee
}

// Phí giao tận nơi tới một địa chỉ, CHƯA tính miễn phí theo giá trị đơn / mã giảm giá.
// Trả { fee, km, nearby, needsPin }; fee null khi chưa đủ thông tin (chưa có tỉnh, hoặc ở tỉnh của studio mà
// chưa ghim vị trí: needsPin).
export function shipQuote(province, geo) {
  const p = provinceOf(province)
  if (!p) return { fee: null }
  if (p.key !== STUDIO.province) return { fee: PRICING.shipping[p.zone] }
  const point = geoOf(geo)
  if (!point) return { fee: null, needsPin: true }
  const raw = distanceKm(STUDIO, point)
  return { fee: cityFee(raw), km: Math.round(raw * 100) / 100, nearby: raw <= PRICING.freeShipRadiusKm }
}

export const VOUCHERS = {
  TUMLUM10: { label: 'Giảm 10% tiền hàng', percent: 10 },
  FREESHIP: { label: 'Miễn phí vận chuyển', freeShip: true },
}

// Bộ sticker của shop (khoá → tên) và mã từng sticker trong bộ: lấy từ stickerCatalog.json, file do
// scripts/stickers/build_sets.py tạo cùng lúc với frontend/src/data/stickerCatalog.json
export const STICKER_SETS = Object.fromEntries(Object.entries(CATALOG).map(([k, v]) => [k, v.name]))
const ART_SET = new Map(Object.entries(CATALOG).flatMap(([k, v]) => v.stickers.map((id) => [id, k])))
export const artSetOf = (id) => ART_SET.get(id) ?? null
// Bộ của một combo (Combo 1: bộ có sẵn để chọn; Combo 2: bộ đi kèm)
export const setsForCombo = (slug) =>
  Object.keys(CATALOG).filter((k) => CATALOG[k].combos?.includes(slug) ?? true)

export const DELIVERY = { 'giao-hang': 'Giao tận nơi', studio: 'Nhận tại studio' }
// Cách thanh toán nhận cho đơn mới: chuyển khoản / ví (cùng quét VietQR). Studio không nhận COD; đơn COD cũ vẫn
// hợp lệ trong models/Order.js và trang quản lý.
export const CHECKOUT_PAYMENTS = ['chuyen-khoan', 'vi-dien-tu']

// Size và màu hợp lệ của từng món nền: áo và túi đều màu trắng
// ('hoa-tiet' = nền trắng in sẵn hoạ tiết đen, chỉ dùng cho combo hoạ tiết)
export const PRODUCT_RULES = {
  ao: { name: 'Áo thun', sizes: ['S', 'M', 'L', 'XL', 'XXL'], colors: ['trang'] },
  tui: { name: 'Túi tote', sizes: ['Một size'], colors: ['trang'] },
}
export const PATTERN_COLOR = 'hoa-tiet'

export const findVoucher = (code) => VOUCHERS[code?.trim().toUpperCase()] ?? null
export const priceOf = (product, combo) => PRICING.items[product]?.[combo] ?? null
export const choosesIncludedSet = (combo) => PRICING.chooseIncluded.includes(combo)
export const allowsUploads = (combo) => PRICING.uploads.includes(combo)
export const choicesOf = (combo) => PRICING.choices[combo] ?? []

// Bảng tính giá: cùng công thức với frontend/src/data/pricing.js.
// sheets: { a5: số tấm, a4: số tấm }; province: tỉnh nhận hàng (giao tận nơi);
// geo: vị trí nhận hàng { lat, lng } khách ghim trên bản đồ (trong bán kính quanh studio thì miễn phí giao)
export function quote({ product, combo, qty, sheets = {}, delivery, province, voucher, geo }) {
  const unit = priceOf(product, combo) ?? 0
  const itemTotal = unit * qty
  const sheetTotal = Object.entries(PRICING.sheets).reduce((n, [k, s]) => n + s.price * (sheets[k] ?? 0), 0)
  const goods = itemTotal + sheetTotal
  const v = findVoucher(voucher)
  const ship = delivery === 'studio' ? { fee: 0 } : shipQuote(province, geo)
  const free = delivery === 'studio' || goods >= PRICING.freeShipFrom || !!v?.freeShip
  const shipping = free ? 0 : (ship.fee ?? 0)
  const discount = v?.percent ? Math.round((goods * v.percent) / 100) : 0
  return {
    unit,
    itemTotal,
    sheetTotal,
    goods,
    shipping,
    // giao tận nơi mà chưa đủ thông tin (chưa có tỉnh / chưa ghim vị trí ở tỉnh của studio) thì chưa biết phí
    shippingPending: !free && ship.fee == null,
    needsPin: !!ship.needsPin, // ở tỉnh của studio: cần ghim vị trí để tính khoảng cách
    discount,
    total: goods + shipping - discount,
    nearby: !!ship.nearby, // nơi nhận trong bán kính miễn phí quanh studio
    distanceKm: ship.km, // khoảng cách đường chim bay nơi nhận → studio (khi đã ghim vị trí ở tỉnh của studio)
  }
}
