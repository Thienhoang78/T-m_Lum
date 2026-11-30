// Địa chỉ nhận hàng: kiểm tra từng ô và lưu địa chỉ trên máy này (localStorage) cho lần đặt sau.

export const PHONE_RE = /^0\d{9}$/
const STORE_KEY = 'tl-address'

// Địa chỉ đã lưu trên máy: { name, phone, province, address } hoặc null
export function loadSavedAddress() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY))
    return v && typeof v === 'object' ? v : null
  } catch {
    return null
  }
}
export function saveAddress(v) {
  try {
    if (v) localStorage.setItem(STORE_KEY, JSON.stringify(v))
    else localStorage.removeItem(STORE_KEY)
  } catch {
    // trình duyệt chặn lưu trữ: bỏ qua
  }
}

// Lỗi của từng ô (giống kiểm tra khi đặt hàng)
export function addressErrors({ name, phone, province, address }, delivery) {
  const e = {}
  if (!name.trim()) e.name = 'Nhập họ tên người nhận.'
  if (!PHONE_RE.test(phone.replace(/\s/g, ''))) e.phone = 'Số điện thoại gồm 10 số, bắt đầu bằng 0.'
  if (delivery === 'giao-hang' && !province) e.province = 'Chọn tỉnh / thành phố nhận hàng.'
  if (delivery === 'giao-hang' && !address.trim()) e.address = 'Nhập địa chỉ nhận hàng.'
  return e
}
