import { PLACEHOLDER_COMBOS } from './data/combos.js'

const API = import.meta.env.VITE_API_URL ?? ''

// Lấy combo từ backend Next.js; nếu backend chưa chạy thì dùng dữ liệu mẫu.
export async function fetchCombos() {
  try {
    const res = await fetch(`${API}/api/combos`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    return data.length ? data : PLACEHOLDER_COMBOS
  } catch {
    return PLACEHOLDER_COMBOS
  }
}

// ---------- Tài khoản ----------
export class OfflineError extends Error {}

async function authRequest(path, body) {
  let res
  try {
    res = await fetch(`${API}/api/auth/${path}`, {
      method: body ? 'POST' : 'GET',
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new OfflineError('Chưa kết nối được máy chủ.')
  }
  const data = await res.json().catch(() => {
    throw new OfflineError('Chưa kết nối được máy chủ.')
  })
  if (!res.ok) throw new Error(data.error || 'Có lỗi xảy ra, thử lại sau.')
  return data
}

export const register = (form) => authRequest('register', form).then((d) => d.user)
export const login = (form) => authRequest('login', form).then((d) => d.user)
export const logout = () => authRequest('logout', {})
export const getMe = () =>
  authRequest('me')
    .then((d) => d.user)
    .catch(() => null)

// ---------- Đơn hàng ----------
export async function createOrder(order) {
  let res
  try {
    res = await fetch(`${API}/api/orders`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(order),
    })
  } catch {
    throw new OfflineError('Chưa kết nối được máy chủ, đơn chưa được gửi.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Chưa đặt được hàng, thử lại sau.')
  return data
}

// Gọi API kèm cookie đăng nhập; lỗi có status để biết chưa đăng nhập (401) / không có quyền (403)
async function request(path, { method = 'GET', body } = {}) {
  let res
  try {
    res = await fetch(`${API}${path}`, {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new OfflineError('Chưa kết nối được máy chủ.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || 'Có lỗi xảy ra, thử lại sau.')
    err.status = res.status
    err.field = data.field // ô bị lỗi (vd. sổ địa chỉ)
    throw err
  }
  return data
}

// Khách xem đơn: bằng mã bí mật trong link (k), số điện thoại đặt hàng, hoặc khi đăng nhập đúng tài khoản
export function getOrder(code, { k, phone } = {}) {
  const q = new URLSearchParams()
  if (k) q.set('k', k)
  if (phone) q.set('phone', phone)
  const qs = q.toString()
  return request(`/api/orders/${encodeURIComponent(code)}${qs ? `?${qs}` : ''}`).then((d) => d.order)
}
export const myOrders = () => request('/api/orders/mine').then((d) => d.orders)

// Sổ địa chỉ nhận hàng của tài khoản đang đăng nhập; mỗi hàm trả về cả danh sách mới (mặc định đứng đầu)
export const addressApi = {
  list: () => request('/api/addresses').then((d) => d.addresses),
  add: (a) => request('/api/addresses', { method: 'POST', body: a }), // { address, addresses }
  update: (id, a) => request(`/api/addresses/${id}`, { method: 'PATCH', body: a }).then((d) => d.addresses),
  makeDefault: (id) =>
    request(`/api/addresses/${id}`, { method: 'PATCH', body: { isDefault: true } }).then((d) => d.addresses),
  remove: (id) => request(`/api/addresses/${id}`, { method: 'DELETE' }).then((d) => d.addresses),
}
// Cài đặt nhận chuyển khoản của studio: { transfer: { bankName } | null, autoConfirm }; lỗi mạng thì coi như chưa cài
export const paymentConfig = () =>
  request('/api/payments/config').catch(() => ({ transfer: null, autoConfirm: false }))
// Link theo dõi đơn gửi cho khách
export const trackUrl = (code, key) =>
  `${location.origin}/don-hang/${code}${key ? `?k=${encodeURIComponent(key)}` : ''}`

// API trang quản lý (tài khoản role admin)
export const adminApi = {
  get: (path) => request(`/api/admin/${path}`),
  patch: (path, body) => request(`/api/admin/${path}`, { method: 'PATCH', body }),
  post: (path, body) => request(`/api/admin/${path}`, { method: 'POST', body: body ?? {} }),
}
// Ảnh khách tải lên / mockup đơn (chỉ tài khoản quản lý xem được)
export const uploadUrl = (id) => `${API}/api/uploads/${id}`

// Mặc thử AI (Anywear Studio): { enabled, seconds, perDay, left }; lỗi mạng thì coi như tắt (dùng áo 3D)
export const tryOnConfig = () =>
  fetch(`${API}/api/tryon/live`, { credentials: 'include' })
    .then((res) => res.json())
    .catch(() => ({ enabled: false, seconds: 0, perDay: 0, left: 0 }))

// Mở một lượt mặc thử AI với ảnh mặt trước áo (Blob). Trả về { liveId, seconds, token, renderUid, clientSecret,
// left }. Lỗi có .code: off | limit | shop-limit | busy | credits | error | bad | offline
export async function startTryOnLive(blob) {
  const body = new FormData()
  body.append('file', blob, 'ao.jpg')
  let res
  try {
    res = await fetch(`${API}/api/tryon/live`, { method: 'POST', credentials: 'include', body })
  } catch {
    throw Object.assign(new OfflineError('Chưa kết nối được máy chủ.'), { code: 'offline' })
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok)
    throw Object.assign(new Error(data.error || 'Phòng thử AI tạm nghỉ.'), { code: data.code || 'error' })
  return data
}

// Tải 1 sticker khách tự làm lên server, trả về { id, name, size, type }
export async function uploadSticker(file) {
  const body = new FormData()
  body.append('file', file)
  let res
  try {
    res = await fetch(`${API}/api/uploads`, { method: 'POST', credentials: 'include', body })
  } catch {
    throw new OfflineError('Chưa kết nối được máy chủ.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Tải hình lên chưa được, thử lại sau.')
  return data
}
