// Bảng giá. Backend tính lại giá từ backend/lib/pricing.js, hai file phải giữ cùng số liệu.
// Bộ kit cơ bản – in chuyển nhiệt: áo 299.000₫, túi 219.000₫ (như nhau cho Combo 1 và 2).
// Sticker không tính tiền riêng: bộ sticker đi kèm, hình tự tải lên và hình vẽ tay (Combo 1) đã gồm trong giá combo.
// Mua thêm tấm sticker A5 / A4 (in đúng thiết kế đã chọn của combo theo khổ) thì tính theo tấm. Mã giảm giá: vẫn là SỐ MẪU.
export const PRICING = {
  items: {
    ao: { 'combo-1': 299000, 'combo-2': 299000 },
    tui: { 'combo-1': 219000, 'combo-2': 219000 },
  },
  // Combo 1: khách chọn 1 trong 3 cách làm sticker: tự vẽ ('ve'), tải hình của mình ('tai-len')
  // hoặc 1 bộ sticker có sẵn của shop ('bo-sticker'). Combo 2: bộ sticker đi kèm có sẵn trong kit.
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
// address: địa chỉ studio hiện cho khách chọn "Nhận tại studio" (để trống thì không hiện).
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
// Sửa vùng của tỉnh nào thì đổi `zone` ở đây và ở backend/lib/pricing.js. Tỉnh của studio (zone 'noi-thanh') tính
// phí theo khoảng cách. Phường / xã của từng tỉnh: data/wards.json (scripts/address/build_wards.py).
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
// Bảng phí trong tỉnh của studio để hiện cho khách: [{ from, to (null = trở lên), fee }]
export const cityTiers = () => [
  { from: 0, to: PRICING.freeShipRadiusKm, fee: 0 },
  ...PRICING.cityShipping.map((t, i, all) => ({
    from: i ? all[i - 1].maxKm : PRICING.freeShipRadiusKm,
    to: t.maxKm,
    fee: t.fee,
  })),
]

// Phí giao tận nơi tới một địa chỉ, CHƯA tính miễn phí theo giá trị đơn / mã giảm giá.
// geo: vị trí khách ghim { lat, lng }. Trả { fee, km, nearby, needsPin }; fee null khi chưa đủ thông tin
// (chưa chọn tỉnh, hoặc ở tỉnh của studio mà chưa ghim vị trí: needsPin).
export function shipQuote(province, geo) {
  const p = provinceOf(province)
  if (!p) return { fee: null }
  if (p.key !== STUDIO.province) return { fee: PRICING.shipping[p.zone] }
  const point = geoOf(geo)
  if (!point) return { fee: null, needsPin: true }
  const raw = distanceKm(STUDIO, point)
  return { fee: cityFee(raw), km: Math.round(raw * 100) / 100, nearby: raw <= PRICING.freeShipRadiusKm }
}

// Mã giảm giá MẪU
export const VOUCHERS = {
  TUMLUM10: { label: 'Giảm 10% tiền hàng', percent: 10 },
  FREESHIP: { label: 'Miễn phí vận chuyển', freeShip: true },
}

export const DELIVERY = [
  { key: 'giao-hang', label: 'Giao tận nơi' },
  { key: 'studio', label: 'Nhận tại studio' },
]

// Chuyển khoản và ví điện tử: đặt xong hiện mã VietQR có sẵn số tiền + nội dung (mã đơn), app ngân hàng / MoMo /
// ZaloPay đều quét được (components/PaymentBox.jsx)
// Trang đặt hàng chỉ hiện cách có checkout !== false: chuyển khoản và ví cùng quét một mã VietQR nên gộp làm một;
// studio không nhận COD. 'cod' và 'vi-dien-tu' giữ lại để đơn cũ vẫn hiện đúng tên.
export const PAYMENTS = [
  {
    key: 'cod',
    label: 'Thanh toán khi nhận hàng (COD)',
    hint: 'Trả tiền mặt hoặc chuyển khoản cho shipper.',
    checkout: false,
  },
  {
    key: 'chuyen-khoan',
    label: 'Chuyển khoản ngân hàng (VietQR)',
    // trang thanh toán đổi câu này theo cài đặt thật của studio (paymentHint)
    hint: 'Đặt xong quét mã VietQR bằng app ngân hàng, MoMo hoặc ZaloPay.',
  },
  {
    key: 'vi-dien-tu',
    label: 'Ví MoMo / ZaloPay',
    hint: 'Đặt xong quét mã VietQR bằng MoMo hoặc ZaloPay.',
    checkout: false,
  },
]

// Thông tin dịch vụ hiện cạnh giá trên trang đặt hàng. Để trống thì không hiện; điền khi studio chốt thông tin thật,
// vd. leadTime: 'Làm xong trong 2–3 ngày, giao thêm 2–4 ngày'.
export const SERVICE = {
  leadTime: '',
}

export const findVoucher = (code) => VOUCHERS[code?.trim().toUpperCase()] ?? null
export const priceOf = (product, combo) => PRICING.items[product]?.[combo] ?? null
export const choosesIncludedSet = (combo) => PRICING.chooseIncluded.includes(combo)
export const allowsUploads = (combo) => PRICING.uploads.includes(combo)
export const choicesOf = (combo) => PRICING.choices[combo] ?? []

// Bảng tính giá: cùng công thức với backend/lib/pricing.js.
// sheets: { a5: số tấm, a4: số tấm }; province: tỉnh nhận hàng (giao tận nơi);
// geo: vị trí nhận hàng { lat, lng } khách ghim trên bản đồ (tỉnh của studio: phí theo khoảng cách, xem shipQuote)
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

export const vnd = (n) => `${new Intl.NumberFormat('vi-VN').format(n)}₫`

// Khoảng cách km: 1 số lẻ; sát mép một bậc phí thì 2 số lẻ (không ghi "5,0 km" mà vẫn bị tính phí)
export function fmtKm(km) {
  const edges = [
    PRICING.freeShipRadiusKm,
    ...PRICING.cityShipping.map((t) => t.maxKm).filter((x) => x != null),
  ]
  const d = edges.some((e) => Math.abs(km - e) < 0.1) ? 2 : 1
  return new Intl.NumberFormat('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }).format(km)
}

// Dòng "Phí vận chuyển" của một đơn đã đặt (totals lưu trong đơn): giống nhau ở trang đặt xong, trang theo dõi
// đơn của khách và trang quản lý
export const shipText = (t) =>
  `${t?.shipping ? vnd(t.shipping) : 'Miễn phí'}${
    t?.distanceKm != null ? ` (cách studio ${fmtKm(t.distanceKm)} km)` : ''
  }`
