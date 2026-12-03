import WARDS from './wards.json'
import { STUDIO, geoOf, provinceOf } from './pricing'
import { str } from './text'

// Địa chỉ nhận hàng kiểu sổ địa chỉ: người nhận + số điện thoại + tỉnh → phường / xã (sau sắp xếp 2025, không còn
// quận / huyện) → số nhà, tên đường; kèm vị trí ghim trên bản đồ (bắt buộc ở tỉnh của studio vì phí giao tính theo
// khoảng cách). Dùng chung cho sổ địa chỉ trong tài khoản và đơn hàng. Danh sách phường / xã: wards.json
// (scripts/address/build_wards.py), giữ cùng nội dung với frontend/src/data/wards.json.

const PHONE_RE = /^0\d{9}$/
export const ADDRESS_LABELS = { 'nha-rieng': 'Nhà riêng', 'van-phong': 'Văn phòng' }
export const MAX_ADDRESSES = 10

export function wardOf(province, code) {
  const w = WARDS[province]?.find(([c]) => c === Number(code))
  return w ? { code: w[0], name: w[1] } : null
}

// Địa chỉ trình duyệt gửi lên → { value } đã chuẩn hoá, hoặc { error, field } để báo đúng ô
export function parseAddress(b) {
  const name = str(b?.name, 80)
  const phone = str(b?.phone, 20).replace(/\s/g, '')
  const province = provinceOf(b?.province)
  const ward = province ? wardOf(province.key, b?.ward) : null
  const street = str(b?.street, 200)
  const geo = geoOf(b?.geo)
  if (!name) return { error: 'Nhập họ tên người nhận.', field: 'name' }
  if (!PHONE_RE.test(phone)) return { error: 'Số điện thoại gồm 10 số, bắt đầu bằng 0.', field: 'phone' }
  if (!province) return { error: 'Chọn tỉnh / thành phố.', field: 'province' }
  if (!ward) return { error: 'Chọn phường / xã.', field: 'ward' }
  if (!street) return { error: 'Nhập số nhà, tên đường.', field: 'street' }
  if (province.key === STUDIO.province && !geo)
    return {
      error: `Ghim vị trí trên bản đồ: địa chỉ ở ${province.name} tính phí giao theo khoảng cách tới studio.`,
      field: 'geo',
    }
  return {
    value: {
      name,
      phone,
      province: province.key,
      ward: ward.code,
      wardName: ward.name,
      street,
      geo: geo ?? undefined,
      label: b?.label in ADDRESS_LABELS ? b.label : 'nha-rieng',
      isDefault: b?.isDefault === true,
    },
  }
}

// "12 Lê Duẩn, Phường Hải Châu, Đà Nẵng"
export const formatAddress = (a, withProvince = true) =>
  [a.street, a.wardName, withProvince ? provinceOf(a.province)?.name : null].filter(Boolean).join(', ')

// Địa chỉ trong sổ gửi cho trình duyệt
export const publicAddress = (a) => ({
  id: String(a._id),
  name: a.name,
  phone: a.phone,
  province: a.province,
  ward: a.ward,
  wardName: a.wardName,
  street: a.street,
  geo: a.geo?.lat != null ? { lat: a.geo.lat, lng: a.geo.lng } : null,
  label: a.label ?? 'nha-rieng',
  isDefault: !!a.isDefault,
})
