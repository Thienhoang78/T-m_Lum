import { useCallback, useEffect, useState } from 'react'
import { addressApi } from '../api.js'
import { STUDIO, provinceOf } from './pricing.js'

// Địa chỉ nhận hàng kiểu sổ địa chỉ (Shopee): người nhận + số điện thoại + tỉnh → phường / xã (sau sắp xếp 2025,
// không còn quận / huyện) → số nhà, tên đường, kèm vị trí ghim trên bản đồ (bắt buộc ở tỉnh của studio vì phí giao
// tính theo khoảng cách). Cùng quy tắc với backend/lib/address.js.
// { id, name, phone, province, ward (mã), wardName, street, geo: { lat, lng } | null, label, isDefault }

export const ADDRESS_LABELS = { 'nha-rieng': 'Nhà riêng', 'van-phong': 'Văn phòng' }
export const MAX_ADDRESSES = 10
const PHONE_RE = /^0\d{9}$/

// Danh sách phường / xã (~90 KB) chỉ nạp khi mở ô địa chỉ: { [tỉnh]: [[mã, tên], ...] }
let wardsPromise = null
export const loadWards = () => (wardsPromise ??= import('./wards.json').then((m) => m.default))

export const needsPin = (province) => province === STUDIO.province

// "12 Lê Duẩn, Phường Hải Châu, Đà Nẵng"
export const formatAddress = (a) =>
  a ? [a.street, a.wardName, provinceOf(a.province)?.name].filter(Boolean).join(', ') : ''

// Lỗi từng ô của một địa chỉ ({} = hợp lệ)
export function addressErrors(a) {
  const e = {}
  if (!a?.name?.trim()) e.name = 'Nhập họ tên người nhận.'
  if (!PHONE_RE.test((a?.phone ?? '').replace(/\s/g, '')))
    e.phone = 'Số điện thoại gồm 10 số, bắt đầu bằng 0.'
  if (!provinceOf(a?.province)) e.province = 'Chọn tỉnh / thành phố.'
  else if (!a.ward) e.ward = 'Chọn phường / xã.'
  if (!a?.street?.trim()) e.street = 'Nhập số nhà, tên đường.'
  if (needsPin(a?.province) && !a?.geo)
    e.geo = `Ghim vị trí trên bản đồ: địa chỉ ở ${provinceOf(a.province).name} tính phí giao theo khoảng cách.`
  return e
}
export const isAddressOk = (a) => !!a && Object.keys(addressErrors(a)).length === 0

// Mặc định đứng đầu, còn lại mới thêm trước (giống backend)
const sortBook = (list) =>
  [...list].sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault) || (b.createdAt ?? 0) - (a.createdAt ?? 0)
  )

// ---------- Sổ địa chỉ của khách chưa đăng nhập: lưu trên trình duyệt này ----------
const LOCAL_KEY = 'tl-addresses'
function readLocal() {
  try {
    const list = JSON.parse(localStorage.getItem(LOCAL_KEY))
    return Array.isArray(list) ? sortBook(list.filter((a) => a && a.id)) : []
  } catch {
    return []
  }
}
function writeLocal(list) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(list))
  } catch {
    // trình duyệt chặn lưu trữ: sổ chỉ còn trong phiên này
  }
  return sortBook(list)
}
const clean = (a) => ({
  name: a.name.trim(),
  phone: a.phone.replace(/\s/g, ''),
  province: a.province,
  ward: a.ward,
  wardName: a.wardName,
  street: a.street.trim(),
  geo: needsPin(a.province) ? (a.geo ?? null) : null,
  label: a.label in ADDRESS_LABELS ? a.label : 'nha-rieng',
  isDefault: !!a.isDefault,
})
const local = {
  add(list, a) {
    const item = {
      ...clean(a),
      id: `local-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
    }
    const first = list.length === 0
    if (item.isDefault || first) item.isDefault = true
    const rest = item.isDefault ? list.map((x) => ({ ...x, isDefault: false })) : list
    return { list: writeLocal([...rest, item]), item }
  },
  update(list, id, a) {
    const cur = list.find((x) => x.id === id)
    const isDefault = !!a.isDefault || !!cur?.isDefault
    const next = list.map((x) =>
      x.id === id ? { ...x, ...clean(a), isDefault } : isDefault ? { ...x, isDefault: false } : x
    )
    return writeLocal(next)
  },
  makeDefault(list, id) {
    return writeLocal(list.map((x) => ({ ...x, isDefault: x.id === id })))
  },
  remove(list, id) {
    const gone = list.find((x) => x.id === id)
    let next = list.filter((x) => x.id !== id)
    if (gone?.isDefault && next.length) {
      const top = sortBook(next)[0]
      next = next.map((x) => ({ ...x, isDefault: x.id === top.id }))
    }
    return writeLocal(next)
  },
}

// Sổ địa chỉ: đã đăng nhập thì lưu trong tài khoản (api/addresses), chưa thì lưu trên trình duyệt này.
// Mọi hàm ghi trả về địa chỉ / danh sách mới; lỗi ném ra Error (có .field nếu do một ô).
export function useAddressBook(user) {
  const remote = !!user
  const userId = user?.id
  const [list, setList] = useState(() => (remote ? [] : readLocal()))
  const [loading, setLoading] = useState(remote)
  const [loadError, setLoadError] = useState(null)

  useEffect(() => {
    if (!remote) {
      setList(readLocal())
      setLoading(false)
      setLoadError(null)
      return
    }
    let alive = true
    setLoading(true)
    setLoadError(null)
    addressApi
      .list()
      .then((l) => alive && setList(l))
      .catch((e) => alive && setLoadError(e.message))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [remote, userId])

  const add = useCallback(
    async (a) => {
      if (!remote) {
        const { list: next, item } = local.add(list, a)
        setList(next)
        return item
      }
      const { address, addresses } = await addressApi.add(clean(a))
      setList(addresses)
      return address
    },
    [remote, list]
  )
  const update = useCallback(
    async (id, a) => setList(remote ? await addressApi.update(id, clean(a)) : local.update(list, id, a)),
    [remote, list]
  )
  const makeDefault = useCallback(
    async (id) => setList(remote ? await addressApi.makeDefault(id) : local.makeDefault(list, id)),
    [remote, list]
  )
  const remove = useCallback(
    async (id) => setList(remote ? await addressApi.remove(id) : local.remove(list, id)),
    [remote, list]
  )

  return { list, loading, loadError, remote, add, update, makeDefault, remove }
}
