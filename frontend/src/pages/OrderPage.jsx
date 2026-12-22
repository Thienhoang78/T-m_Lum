import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { createOrder, paymentConfig, uploadSticker } from '../api.js'
import { CHOICES, tierOf } from '../data/combos.js'
import { A4, PRODUCTS, contentsOf, printArea, productFor } from '../data/products.js'
import {
  DELIVERY,
  PAYMENTS,
  PRICING,
  PROVINCES,
  SERVICE,
  STUDIO,
  choicesOf,
  cityTiers,
  findVoucher,
  fmtKm,
  provinceOf,
  quote,
  shipText,
  vnd,
} from '../data/pricing.js'
import { formatAddress, isAddressOk, useAddressBook } from '../data/address.js'
import { AddressSection } from '../components/AddressBook.jsx'
import { STICKER_SETS, paperOf, setsFor, stickerArt } from '../data/stickerSets.js'
import { patternFor } from '../data/patterns.js'
import { WAIVER_VERSION } from '../data/consent.js'
import { keepInArea, normalizeDesign, normalizeItem, onSide } from '../data/design.js'
import { useCustomStickers } from '../data/useCustomStickers.js'
import { SizeChart, Stepper } from '../components/ProductParts.jsx'
import Sticker from '../components/Sticker.jsx'
import PaymentBox from '../components/PaymentBox.jsx'
import ProductVisual from '../components/ProductVisual.jsx'
import DesignStudio from '../components/DesignStudio.jsx'
import LiveTryOn from '../components/LiveTryOn.jsx'
import { renderMockup } from '../data/mockup.js'
import AiTryOn from '../components/AiTryOn.jsx'
import CustomStickers from '../components/CustomStickers.jsx'

// Trang đặt hàng áo hoặc túi (trắng) trong bộ kit cơ bản – in chuyển nhiệt (Combo 1 / Combo 2).
// Món và combo khách đã chọn ở trang chủ (bảng giá bộ kit → /basic/<món>?combo=…), trang này không cho chọn lại.
// Tên + giá, ảnh món (xem mặt trước / mặt sau, tự xếp thử sticker của bộ đang chọn) rồi 4 bước đánh số:
// 1 Size & số lượng → 2 Chọn sticker (Combo 1: 1 trong 3 cách; Combo 2: bộ đi kèm; kèm tấm mua thêm A5 / A4)
// → 3 Thiết kế của bạn (mở trình phối; Mặc thử live chỉ có trong trình phối) → 4 Nhận hàng & thanh toán → Đặt hàng.
// Điện thoại: thanh dính đáy với tạm tính và việc tiếp theo.
// Sticker không tính tiền riêng; phí giao theo tỉnh (xem data/pricing.js).
const PHONE_RE = /^0\d{9}$/
const EMPTY_CUSTOMER = { name: '', phone: '', address: '', note: '' }
const clampInt = (n, lo, hi) => Math.min(hi, Math.max(lo, Math.floor(Number(n)) || lo))
const SIDES = [
  ['front', 'Mặt trước'],
  ['back', 'Mặt sau'],
]

// Bản phối của từng món (áo / túi) lưu trong sessionStorage theo gói, để tải lại trang không mất.
// Hình khách tự tải lên / tự vẽ không lưu được (ảnh chỉ nằm trong trình duyệt), nên chỉ lưu sticker thư viện.
const designKey = (tier) => `tl-design:${tier}`
function loadDesigns(tier) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(designKey(tier))) ?? {}
    return Object.fromEntries(Object.entries(saved).map(([k, list]) => [k, normalizeDesign(list, k)]))
  } catch {
    return {}
  }
}

// Khung in A4 (dọc / ngang) từng mặt của từng món, lưu cùng chỗ với bản phối
const framesKey = (tier) => `tl-frames:${tier}`
function loadFrames(tier) {
  try {
    return JSON.parse(sessionStorage.getItem(framesKey(tier))) ?? {}
  } catch {
    return {}
  }
}

// Phiên đặt hàng (lựa chọn, bản phối, khung A4) chỉ khôi phục khi quay lại đúng mục lịch sử của phiên đó: tải lại
// trang, Back / Forward. Vào từ trang khác bằng link (vd. từ trang chủ) là một lần đặt mới, bỏ hết thay đổi cũ.
// Lưu danh sách mã mục lịch sử (location.key) của phiên đang làm.
const entriesKey = (tier) => `tl-entries:${tier}`
function loadEntries(tier) {
  try {
    const v = JSON.parse(sessionStorage.getItem(entriesKey(tier)))
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

// Lựa chọn ở trang thiết kế (size, số lượng, cách làm sticker, bộ, tấm mua thêm) lưu theo gói, để tải lại trang
// (cả trang thanh toán) không mất. Dữ liệu cũ / sai kiểu thì bỏ qua.
const EMPTY_DRAFT = { size: null, qty: 1, choice: null, sets: {}, sheets: {}, sheetSets: {} }
const draftKey = (tier) => `tl-draft:${tier}`
function loadDraft(tier) {
  try {
    const d = JSON.parse(sessionStorage.getItem(draftKey(tier))) ?? {}
    const counts = (m, max) =>
      Object.fromEntries(
        Object.entries(m && typeof m === 'object' ? m : {}).filter(
          ([, n]) => Number.isInteger(n) && n >= 0 && n <= max
        )
      )
    return {
      size: typeof d.size === 'string' ? d.size : null,
      qty: Number.isInteger(d.qty) && d.qty >= 1 && d.qty <= 999 ? d.qty : 1,
      choice: typeof d.choice === 'string' ? d.choice : null,
      sets: counts(d.sets, 999),
      sheets: Object.fromEntries(
        Object.entries(counts(d.sheets, PRICING.maxSheets)).filter(([k]) => k in PRICING.sheets)
      ),
      sheetSets: d.sheetSets && typeof d.sheetSets === 'object' ? d.sheetSets : {},
    }
  } catch {
    return EMPTY_DRAFT
  }
}

// Trang thanh toán. Giao tận nơi: cần một địa chỉ đủ thông tin trong sổ (người nhận, SĐT, tỉnh, phường / xã, số
// nhà, vị trí ghim ở tỉnh của studio). Nhận tại studio: chỉ cần họ tên + số điện thoại người đến lấy.
function validate({ customer, delivery, address }) {
  const e = {}
  if (delivery === 'giao-hang') {
    if (!address) e.address = 'Thêm địa chỉ nhận hàng.'
    else if (!isAddressOk(address))
      e.address = 'Địa chỉ này còn thiếu thông tin: bấm Thay đổi → Sửa để bổ sung.'
    return e
  }
  if (!customer.name.trim()) e.name = 'Nhập họ tên người nhận.'
  if (!PHONE_RE.test(customer.phone.replace(/\s/g, ''))) e.phone = 'Số điện thoại gồm 10 số, bắt đầu bằng 0.'
  return e
}

// Xếp thử tối đa 4 sticker của một bộ lên mặt trước, trong khung in A4, đúng cỡ in thật, không chồng lên nhau và
// (Combo 2) không chồng lên hoạ tiết in sẵn. Khung A4 chia lưới GRID ô; mask: ô đã có hoạ tiết (1) / trống (0).
// Hoạ tiết phủ gần kín khung (vd. phố Giáng sinh Đà Nẵng) chỉ còn chỗ cho 1, 2 sticker lẻ loi, trông như một phần
// hoạ tiết: khi đó không xếp thử (trả về rỗng), món chỉ hiện hoạ tiết. seed đổi khi bấm "Tự xếp lại".
const GRID = { cols: 42, rows: 60 }
const PREVIEW_MIN = 3
function autoLayout(set, productKey, seed, mask) {
  const area = printArea(productKey, 'front', 'doc')
  const { cols, rows } = GRID
  const used = mask ? mask.slice() : new Uint8Array(cols * rows)
  let r = (seed * 7919 + set.key.length * 104729 + 17) % 233280
  const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280
  const pool = set.stickers.filter((st) => st.w >= 2 && st.w <= 8 && st.h <= 9)
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  const free = (r0, c0, wc, hc) => {
    for (let y = r0; y < r0 + hc; y++) for (let x = c0; x < c0 + wc; x++) if (used[y * cols + x]) return false
    return true
  }
  const placed = []
  for (const st of pool) {
    if (placed.length === 4) break
    const wc = Math.ceil((st.w / A4.w) * cols) + 1
    const hc = Math.ceil((st.h / A4.h) * rows) + 1
    const spots = []
    for (let y = 0; y <= rows - hc; y++)
      for (let x = 0; x <= cols - wc; x++) if (free(y, x, wc, hc)) spots.push([y, x])
    if (!spots.length) continue
    // trong vài chỗ trống ngẫu nhiên, lấy chỗ xa các sticker đã đặt nhất cho thoáng
    let best = null
    let bestD = -1
    for (let k = 0; k < 40; k++) {
      const [y, x] = spots[Math.floor(rnd() * spots.length)]
      const cx = x + wc / 2
      const cy = y + hc / 2
      const d = placed.length ? Math.min(...placed.map((p) => Math.hypot(p.cx - cx, p.cy - cy))) : rnd()
      if (d > bestD) [best, bestD] = [{ y, x, cx, cy }, d]
    }
    for (let y = Math.max(0, best.y - 1); y < Math.min(rows, best.y + hc + 1); y++)
      for (let x = Math.max(0, best.x - 1); x < Math.min(cols, best.x + wc + 1); x++) used[y * cols + x] = 1
    placed.push({ st, cx: best.cx, cy: best.cy })
  }
  if (placed.length < Math.min(PREVIEW_MIN, pool.length)) return []
  return placed.map(({ st, cx, cy }) => {
    const base = normalizeItem(
      {
        art: st.id,
        side: 'front',
        x: area.x + (area.w * cx) / cols,
        y: area.y + (area.h * cy) / rows,
        r: Math.round((rnd() - 0.5) * 12),
      },
      productKey
    )
    return { ...keepInArea(base, area), src: st.src }
  })
}

// Ô lưới nào của khung A4 đã có nét hoạ tiết in sẵn: đọc kênh alpha của ảnh hoạ tiết (nền trong suốt, khít khung
// A4 dọc mặt trước), nới thêm 1 ô quanh nét. Không có hoạ tiết thì null.
function usePatternMask(src) {
  const [mask, setMask] = useState({ src: null, cells: null })
  useEffect(() => {
    if (!src) return
    let alive = true
    const im = new Image()
    im.onload = () => {
      const { cols, rows } = GRID
      const c = document.createElement('canvas')
      c.width = cols
      c.height = rows
      const g = c.getContext('2d', { willReadFrequently: true })
      g.drawImage(im, 0, 0, cols, rows)
      const d = g.getImageData(0, 0, cols, rows).data
      const cells = new Uint8Array(cols * rows)
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          if (d[(y * cols + x) * 4 + 3] <= 8) continue
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const yy = y + dy
              const xx = x + dx
              if (yy >= 0 && yy < rows && xx >= 0 && xx < cols) cells[yy * cols + xx] = 1
            }
        }
      if (alive) setMask({ src, cells })
    }
    im.onerror = () => alive && setMask({ src, cells: null })
    im.src = src
    return () => {
      alive = false
    }
  }, [src])
  // đang tải mask của hoạ tiết khác: chưa xếp (tránh xếp đè lên hoạ tiết rồi nhảy chỗ)
  return { ready: !src || mask.src === src, cells: src && mask.src === src ? mask.cells : null }
}

// Ảnh mockup một mặt (khối ẩn trong trang) → id ảnh đã tải lên, hoặc undefined
async function uploadMockup(el, items, name) {
  if (!el || !items.length) return undefined
  try {
    const blob = await renderMockup(el.querySelector('.tee-visual'), items, 1000)
    return blob ? (await uploadSticker(new File([blob], name, { type: 'image/png' }))).id : undefined
  } catch {
    return undefined
  }
}

// checkout: trang thanh toán (/basic/<món>/thanh-toan). Cùng một component với trang thiết kế (/basic/<món>) nên
// chuyển qua lại giữ nguyên lựa chọn, bản phối và hình đã tải lên.
export default function OrderPage({ combo, productKey, user, checkout = false }) {
  const navigate = useNavigate()
  const location = useLocation()
  const designPath = location.pathname.replace(/\/thanh-toan\/?$/, '')
  const designHref = `${designPath}${location.search}`
  const tier = tierOf(combo)
  const product = productFor(PRODUCTS[productKey], combo)
  const hasSizes = product.sizes.length > 1
  const unit = product.unit
  // mô tả đã nằm ngay dưới tên món, tab chỉ còn thông tin thêm
  const tabs = [hasSizes ? 'Bảng size' : 'Kích thước', 'Bảo quản']
  const uid = useId()
  const choices = choicesOf(combo.slug) // Combo 1: 3 cách làm sticker, chọn đúng 1
  const comboSets = setsFor(combo.slug) // bộ sticker của combo này (Combo 1: mọi bộ; Combo 2: Ăn vặt, Giáng sinh)

  // tải lại / Back về đúng phiên thì khôi phục; vào mới (vd. từ trang chủ) thì bắt đầu trống, các effect lưu bên dưới
  // ghi đè phiên cũ
  const [restore] = useState(() => loadEntries(tier.key).includes(location.key))
  const entriesRef = useRef(null)
  useEffect(() => {
    const list = entriesRef.current ?? (restore ? loadEntries(tier.key) : [])
    const next = list.includes(location.key) ? list : [...list, location.key].slice(-30)
    entriesRef.current = next
    try {
      sessionStorage.setItem(entriesKey(tier.key), JSON.stringify(next))
    } catch {
      // trình duyệt chặn lưu trữ: bỏ qua
    }
  }, [location.key, tier.key, restore])
  const [draft0] = useState(() => (restore ? loadDraft(tier.key) : EMPTY_DRAFT))
  const [sizeOpen, setSizeOpen] = useState(false)
  const [sizeChoice, setSize] = useState(draft0.size)
  // Đổi áo ↔ túi ngay trên trang: size cũ không hợp lệ thì phải chọn lại, túi chỉ có một size
  const size = hasSizes ? (product.sizes.includes(sizeChoice) ? sizeChoice : null) : product.sizes[0]
  const color = product.colors[0] // áo và túi đều màu trắng
  const [qty, setQty] = useState(draft0.qty)
  const [sets, setSets] = useState(draft0.sets) // bộ sticker đi kèm đã chọn (Combo 1): { [key]: số bộ }
  const [sheets, setSheets] = useState(draft0.sheets) // tấm sticker mua thêm: { a5, a4 }
  // Combo 2: nội dung tấm mua thêm theo khổ: 'combo' (bộ đi kèm) hoặc khoá một bộ sticker của shop
  const [sheetSets, setSheetSets] = useState(draft0.sheetSets)
  const [choiceKey, setChoice] = useState(draft0.choice) // cách làm sticker của Combo 1
  useEffect(() => {
    try {
      sessionStorage.setItem(
        draftKey(tier.key),
        JSON.stringify({ size: sizeChoice, qty, sets, sheets, sheetSets, choice: choiceKey })
      )
    } catch {
      // trình duyệt chặn lưu trữ: bỏ qua
    }
  }, [tier.key, sizeChoice, qty, sets, sheets, sheetSets, choiceKey])
  const [side, setSide] = useState('front') // mặt đang xem
  const [customer, setCustomer] = useState(() => ({
    ...EMPTY_CUSTOMER,
    name: user?.name ?? '',
    phone: user?.phone ?? '',
  }))
  const [delivery, setDelivery] = useState('giao-hang')
  // Sổ địa chỉ (tài khoản / trình duyệt) và địa chỉ đang chọn; chưa chọn thì dùng địa chỉ mặc định
  const book = useAddressBook(user)
  const [addrId, setAddrId] = useState(null)
  const address = book.list.find((a) => a.id === addrId) ?? book.list.find((a) => a.isDefault) ?? null
  const shipTo = delivery === 'giao-hang' ? address : null
  // Studio không nhận COD: đơn mới chỉ thanh toán chuyển khoản (VietQR)
  const [payment, setPayment] = useState('chuyen-khoan')
  // Cài đặt nhận chuyển khoản thật của studio (tải khi mở trang thanh toán): câu mô tả nói đúng có mã QR, có tự
  // xác nhận khi tiền về hay không
  const [payCfg, setPayCfg] = useState(null)
  useEffect(() => {
    if (!checkout || payCfg) return
    let alive = true
    paymentConfig().then((c) => {
      if (alive) setPayCfg(c)
    })
    return () => {
      alive = false
    }
  }, [checkout, payCfg])
  const payList = PAYMENTS.filter((p) => p.checkout !== false)
  const paymentHint = (p) =>
    p.key !== 'chuyen-khoan' || !payCfg
      ? p.hint
      : !payCfg.transfer
        ? 'Studio gửi số tài khoản qua điện thoại / Zalo khi xác nhận đơn.'
        : payCfg.autoConfirm
          ? 'Quét mã VietQR bằng app của hơn 40 ngân hàng, MoMo hoặc ZaloPay. Đơn được xác nhận tự động ngay khi tiền về.'
          : 'Quét mã VietQR bằng app ngân hàng, MoMo hoặc ZaloPay; studio xác nhận khi nhận được tiền.'
  const qrPay = payment === 'chuyen-khoan' && !!payCfg?.transfer
  const [voucherInput, setVoucherInput] = useState('')
  const [voucher, setVoucher] = useState(null)
  const [voucherMsg, setVoucherMsg] = useState(null) // { type: 'ok' | 'error', text }
  const [voucherOpen, setVoucherOpen] = useState(false) // ô mã giảm giá mở sau "Có mã giảm giá?"
  const [shuffle, setShuffle] = useState(0) // "Tự xếp lại" ảnh xếp thử
  const [zoomSet, setZoomSet] = useState(null) // bộ sticker đang phóng to xem cả tấm
  const [errors, setErrors] = useState({})
  const [designs, setDesigns] = useState(() => (restore ? loadDesigns(tier.key) : {}))
  const [frames, setFramesAll] = useState(() => (restore ? loadFrames(tier.key) : {}))
  const [studio, setStudio] = useState(false)
  const [live, setLive] = useState(false) // mặc thử áo bằng camera: false | 'ai' (Anywear Studio) | '3d' (tự làm)
  const visualRef = useRef(null)
  const exportRefs = { front: useRef(null), back: useRef(null) } // khối ẩn để xuất mockup từng mặt
  const [busy, setBusy] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [placed, setPlaced] = useState(null)
  const [tab, setTab] = useState(0)
  const placedRef = useRef(null)
  const custom = useCustomStickers() // hình khách tự tải lên / tự vẽ
  const [waiver, setWaiver] = useState({ accepted: false, signedName: '' })

  // Đăng nhập sau khi đã mở trang: điền tên và số điện thoại vào ô còn trống
  useEffect(() => {
    if (!user) return
    setCustomer((c) => ({ ...c, name: c.name || user.name || '', phone: c.phone || user.phone || '' }))
  }, [user])

  useEffect(() => {
    if (!placed) return
    // trang thanh toán ngắn lại sau khi đặt: đưa đầu khung kết quả (mã QR / mã đơn) lên đầu màn hình
    placedRef.current?.focus({ preventScroll: true })
    placedRef.current?.scrollIntoView({ block: 'start' })
  }, [placed])

  // Bản phối của món đang xem; lưu sticker thư viện vào sessionStorage
  const design = designs[productKey] ?? []
  const setDesign = useCallback(
    (d) => setDesigns((m) => ({ ...m, [productKey]: typeof d === 'function' ? d(m[productKey] ?? []) : d })),
    [productKey]
  )
  useEffect(() => {
    try {
      const keep = Object.fromEntries(
        Object.entries(designs).map(([k, list]) => [k, list.filter((it) => !it.custom)])
      )
      sessionStorage.setItem(designKey(tier.key), JSON.stringify(keep))
    } catch {
      // trình duyệt chặn lưu trữ: bỏ qua
    }
  }, [designs, tier.key])

  const printFrame = frames[productKey]
  const setPrintFrame = useCallback((f) => setFramesAll((m) => ({ ...m, [productKey]: f })), [productKey])
  useEffect(() => {
    try {
      sessionStorage.setItem(framesKey(tier.key), JSON.stringify(frames))
    } catch {
      // trình duyệt chặn lưu trữ: bỏ qua
    }
  }, [frames, tier.key])

  // Combo 1: chọn 1 trong 3 (đổi cách thì các lớp của cách khác bị ẩn, không mất; đổi lại thì hiện lại)
  const choice = choices.includes(choiceKey) ? choiceKey : null
  const pickSet = choice === 'bo-sticker'
  const allowDraw = choice === 've'
  const allowUpload = choice === 'tai-len'
  // Bộ sticker của shop: Combo 1 (cách bộ có sẵn) chọn đúng 1 bộ; Combo 2 kèm 1 bộ, mặc định bộ đầu tiên.
  // Mỗi áo / túi 1 bộ
  const setsOn = pickSet || !choices.length
  // bộ đã chọn phải thuộc combo đang xem (đổi Combo 1 ↔ 2 thì chọn lại)
  const pickedKey = Object.keys(sets).find((k) => comboSets.some((st) => st.key === k)) ?? null
  const setKey = setsOn ? (pickedKey ?? (choices.length ? null : (comboSets[0]?.key ?? null))) : null
  const chosenSets = setKey ? comboSets.filter((st) => st.key === setKey) : []
  const setsQty = chosenSets.length ? qty : 0
  const chooseOneSet = (key) => setSets({ [key]: 1 })
  // Dùng sticker của một bộ trong trình phối: bộ đó thành bộ được chọn (Combo 1, cách bộ sticker có sẵn)
  const useSet = useCallback((key) => setSets((m) => (m[key] ? m : { [key]: 1 })), [])
  // Hình tự tạo đúng loại với cách đã chọn: tự vẽ → hình vẽ; tải hình → hình tải lên
  const ofChoice = (c) => (allowDraw ? !!c.drawn : allowUpload ? !c.drawn : false)
  const myActive = custom.active.filter(ofChoice)
  const myDone = custom.done.filter(ofChoice)
  const sheetCount = Object.values(sheets).reduce((n, x) => n + (x || 0), 0)
  const q = quote({
    product: productKey,
    combo: combo.slug,
    qty,
    sheets,
    delivery,
    province: shipTo?.province,
    voucher,
    geo: shipTo?.geo,
  })
  // Có hình tự tải lên / tự vẽ thì phải ký cam kết bản quyền; đang tải hình thì chưa cho đặt
  const needsWaiver = (allowDraw || allowUpload) && myActive.length > 0
  const waiverOk = waiver.accepted && waiver.signedName.trim() !== ''
  const blockReason = !(allowDraw || allowUpload)
    ? null
    : custom.uploading
      ? 'Đang tải hình của bạn lên, chờ một chút…'
      : needsWaiver && !waiverOk
        ? 'Cần tick đồng ý và ký tên vào cam kết bản quyền ở phần “Sticker của riêng bạn” để đặt hàng.'
        : null
  // Hình tự tải lên đã bị bỏ thì không hiện trên bản phối nữa; ảnh lấy theo bản đang chọn (gốc / tách nền)
  const customOf = (key) => custom.items.find((c) => c.key === key && c.status !== 'error' && ofChoice(c))
  // Chỉ hiện các lớp của cách làm sticker đang chọn: Combo 1 theo 1 trong 3; Combo 2 chỉ sticker có sẵn
  // Sticker thư viện chỉ hiện khi thuộc bộ đang chọn (cả Combo 1 lẫn Combo 2)
  const libraryOk = (it) => setsOn && (!setKey || it.set === setKey)
  const shownDesign = design
    .filter((it) => (it.custom ? !!customOf(it.custom) : libraryOk(it)))
    .map((it) =>
      it.custom
        ? { ...it, src: customOf(it.custom).url }
        : it.art
          ? { ...it, src: stickerArt(it.art)?.src }
          : it
    )
  const visibleDesign = shownDesign.filter((it) => !it.hidden)
  const sideItems = (s) => onSide(visibleDesign, s)
  // Combo 2: áo / túi in sẵn hoạ tiết theo bộ sticker đi kèm (Bộ Ăn vặt → xe đẩy, Bộ Giáng sinh → phố Giáng sinh Đà Nẵng)
  const patternArt = patternFor(combo, productKey, setKey)
  // Live mặc thử áo (chỉ mở trong trình phối): AI của Anywear Studio nếu backend đã bật, không thì áo 3D tự làm
  const hasFront = !!patternArt || sideItems('front').length > 0
  const v = findVoucher(voucher)
  const visual = { productKey, color, pattern: combo.patterned, patternArt }

  // Ảnh món tự xếp thử 4 sticker của bộ khách vừa tự bấm chọn khi chưa phối (chỉ để xem, không vào đơn;
  // mở Phối thử thì các sticker này thành bản phối để khách sửa / giữ).
  // Mới vào trang (chưa tự chọn bộ, kể cả bộ mặc định của Combo 2) thì áo / túi trắng trơn, không xếp ví dụ.
  const previewSet = pickedKey && setKey ? comboSets.find((st) => st.key === setKey) : null
  const patternMask = usePatternMask(patternArt?.src ?? null)
  const autoPreview = useMemo(
    () =>
      previewSet && !visibleDesign.length && patternMask.ready
        ? autoLayout(previewSet, productKey, shuffle, patternMask.cells)
        : [],
    [previewSet, productKey, shuffle, visibleDesign.length, patternMask.ready, patternMask.cells]
  )
  const galleryDesign = visibleDesign.length ? shownDesign : autoPreview
  const designSide = sideItems('front').length ? 'front' : 'back'
  function openStudio() {
    if (!design.length && autoPreview.length) setDesign(autoPreview.map(({ src: _src, ...it }) => it))
    setStudio(true)
  }

  // Bước 2 (Combo 1): chọn cách xong thì tải hình / chọn bộ / vẽ đều làm trong trình phối; ở đây chỉ báo đã có gì
  const methodStatus = pickSet
    ? chosenSets[0]
      ? `Đã chọn ${chosenSets[0].name}`
      : 'Chưa chọn bộ sticker'
    : allowUpload
      ? myActive.length
        ? `Đã tải ${myActive.length} hình`
        : 'Chưa có hình nào'
      : myActive.length
        ? `Đã vẽ ${myActive.length} hình`
        : 'Chưa có hình vẽ'
  const methodHint = pickSet
    ? `${
        chosenSets[0]
          ? `Xếp sticker lên ${unit} hoặc đổi bộ trong trình phối`
          : `Chọn 1 trong ${comboSets.length} bộ của shop rồi xếp lên ${unit} trong trình phối`
      }${qty > 1 ? `, mỗi ${unit} kèm 1 bộ` : ''}.`
    : allowUpload
      ? myActive.length
        ? `Tải thêm hoặc xếp lại hình trên ${unit} trong trình phối.`
        : `Tải hình lên, tách nền rồi xếp lên ${unit} trong trình phối.`
      : myActive.length
        ? `Vẽ thêm hoặc sửa hình trên ${unit} trong trình phối.`
        : `Vẽ thẳng lên ${unit} trong trình phối.`
  const methodCta = pickSet
    ? chosenSets[0]
      ? 'Mở trình phối'
      : 'Chọn bộ trong trình phối'
    : allowUpload
      ? myActive.length
        ? 'Mở trình phối'
        : 'Tải hình trong trình phối'
      : myActive.length
        ? 'Mở trình phối'
        : 'Vẽ trong trình phối'

  // Dấu ✓ của từng bước
  const stickerDone = choices.length
    ? !!choice && (!pickSet || !!setKey) && (!(allowDraw || allowUpload) || myDone.length > 0)
    : !!setKey
  const checkoutDone =
    delivery === 'giao-hang'
      ? isAddressOk(address)
      : !!customer.name.trim() && PHONE_RE.test(customer.phone.replace(/\s/g, ''))

  // Thanh dính đáy (điện thoại): nút dẫn tới việc còn thiếu theo thứ tự các bước, đủ hết thì là Đặt hàng
  const stickerTodo =
    choices.length && !choice
      ? 'Chọn cách làm sticker'
      : setsOn && !setKey
        ? 'Chọn bộ sticker'
        : allowUpload && !myDone.length
          ? 'Tải hình của bạn'
          : allowDraw && !myDone.length
            ? 'Vẽ hình của bạn'
            : needsWaiver && !waiverOk
              ? 'Ký cam kết bản quyền'
              : null
  // trang thiết kế: size → sticker; trang thanh toán: người nhận / địa chỉ
  const nextTodo = checkout
    ? !checkoutDone
      ? {
          label:
            delivery === 'studio'
              ? 'Điền người lấy hàng'
              : address
                ? 'Bổ sung địa chỉ'
                : 'Thêm địa chỉ nhận hàng',
          target: `${uid}-co-form`,
        }
      : null
    : hasSizes && !size
      ? { label: 'Chọn size', target: `${uid}-step-size` }
      : stickerTodo
        ? { label: stickerTodo, target: `${uid}-step-sticker` }
        : null
  const goTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  // Thanh dính đáy (điện thoại) ẩn khi nút chính thật (Tiếp tục / Đặt hàng) đang hiện trên màn hình
  const actionsRef = useRef(null)
  const [actionsVisible, setActionsVisible] = useState(false)
  useEffect(() => {
    const el = actionsRef.current
    setActionsVisible(false)
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setActionsVisible(e.isIntersecting), { threshold: 0.2 })
    io.observe(el)
    return () => io.disconnect()
  }, [placed, checkout])

  // ---------- Trang thiết kế → trang thanh toán ----------
  // Lỗi phần thiết kế (bước 1–2): size, cách làm sticker / bộ / hình, cam kết bản quyền
  const DESIGN_KEYS = ['size', 'choice', 'waiver']
  function designErrors() {
    const e = {}
    if (!size) e.size = 'Chọn size.'
    if (choices.length && !choice) e.choice = `${combo.name}: chọn 1 trong 3 cách làm sticker.`
    else if (pickSet && !setsQty) e.choice = 'Chọn 1 bộ sticker có sẵn trong trình phối.'
    else if (allowDraw && !myDone.length) e.choice = 'Vẽ ít nhất 1 hình trong trình phối.'
    else if (allowUpload && !myDone.length) e.choice = 'Tải lên ít nhất 1 hình trong trình phối.'
    if (needsWaiver && !waiverOk) e.waiver = 'Hãy tick đồng ý và ghi họ tên để ký cam kết.'
    return e
  }
  // Cuộn tới và đặt con trỏ vào ô / nút đầu tiên còn thiếu; đã chọn cách làm mà còn thiếu bộ / hình thì trỏ về
  // nút mở trình phối ở bước 2
  function focusFirst(e, keys) {
    const first = keys.find((k) => e[k])
    if (!first) return false
    const el = document.getElementById(first === 'choice' && choice ? `${uid}-choice-go` : `${uid}-${first}`)
    const target = el?.matches('input, select, textarea, button')
      ? el
      : el?.querySelector('input, select, textarea, button')
    ;(target ?? el)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    target?.focus({ preventScroll: true })
    return true
  }
  function goCheckout({ replace = false } = {}) {
    const e = designErrors()
    setErrors(e)
    setSubmitError(null)
    if (focusFirst(e, DESIGN_KEYS)) return
    navigate(`${designPath}/thanh-toan${location.search}`, { replace, state: { fromDesign: true } })
  }
  // Về trang thiết kế: vừa từ đó sang thì lùi lịch sử (giữ vị trí cuộn); thiếu thông tin thì báo lỗi ở đó
  function backToDesign(needsDesign = false) {
    if (location.state?.fromDesign && !needsDesign) navigate(-1)
    else navigate(designHref, { replace: true, state: needsDesign ? { needsDesign: true } : undefined })
  }
  // Mở thẳng trang thanh toán (tải lại, link) mà phần thiết kế chưa đủ (hình tải lên không giữ qua lần tải lại)
  useEffect(() => {
    if (!checkout || placed) return
    const e = designErrors()
    if (!Object.keys(e).length) return
    setErrors(e)
    backToDesign(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkout])
  useEffect(() => {
    if (checkout || !location.state?.needsDesign) return
    // chờ trang cuộn lên đầu (ScrollManager) rồi mới trỏ tới chỗ còn thiếu
    const t = setTimeout(() => focusFirst(designErrors(), DESIGN_KEYS), 120)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkout, location.key])
  // Rời trang thanh toán sau khi đặt xong: trang thiết kế bắt đầu đơn mới
  useEffect(() => {
    if (!checkout && placed) setPlaced(null)
  }, [checkout, placed])
  function orderAgain() {
    setPlaced(null)
    navigate(designHref)
  }

  function setField(k, value) {
    setCustomer((c) => ({ ...c, [k]: value }))
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }))
  }

  function applyVoucher() {
    const code = voucherInput.trim().toUpperCase()
    if (!code) return setVoucherMsg({ type: 'error', text: 'Nhập mã giảm giá.' })
    const found = findVoucher(code)
    if (!found) return setVoucherMsg({ type: 'error', text: `Mã ${code} không tồn tại.` })
    setVoucher(code)
    setVoucherInput('')
    setVoucherMsg({ type: 'ok', text: `Đã áp dụng ${code}: ${found.label}.` })
  }

  function removeVoucher() {
    setVoucher(null)
    setVoucherMsg(null)
  }

  async function placeOrder() {
    // phần thiết kế bị sửa thiếu (vd. trong trình phối bỏ hết hình) thì quay về trang thiết kế báo lỗi
    const de = designErrors()
    if (Object.keys(de).length) {
      setErrors(de)
      return backToDesign(true)
    }
    const e = validate({ customer, delivery, address })
    setErrors(e)
    setSubmitError(null)
    if (focusFirst(e, ['address', 'name', 'phone'])) return
    setBusy(true)
    try {
      // Ảnh mockup mặt trước / mặt sau kèm sticker gửi kèm đơn để studio xem bản phối (lỗi vẫn đặt hàng được)
      const preview = await uploadMockup(
        exportRefs.front.current,
        sideItems('front'),
        `mockup-${productKey}.png`
      )
      const previewBack = await uploadMockup(
        exportRefs.back.current,
        sideItems('back'),
        `mockup-${productKey}-sau.png`
      )
      // Bản phối gửi lên: sticker thư viện theo hình + bộ, hình tự tải lên theo vị trí trong customStickers
      const sent = visibleDesign
        .filter((it) => !it.custom || myDone.some((c) => c.key === it.custom))
        .map(({ id: _id, custom: key, src: _src, hidden: _h, locked: _l, drawing: _d, ar: _ar, ...it }) =>
          key
            ? {
                side: it.side,
                x: it.x,
                y: it.y,
                r: it.r,
                s: it.s,
                upload: myDone.findIndex((c) => c.key === key),
              }
            : it
        )
      const res = await createOrder({
        combo: combo.slug,
        product: productKey,
        color: color.key,
        size,
        qty,
        choice: choice ?? undefined,
        stickerSets: chosenSets.map((st) => ({ key: st.key, qty })),
        sheets,
        sheetSets: choices.length ? undefined : sheetSets,
        delivery,
        province: shipTo?.province,
        geo: shipTo?.geo ?? undefined,
        payment,
        voucher,
        // giao tận nơi: người nhận + địa chỉ lấy từ sổ địa chỉ; nhận tại studio: người đến lấy
        customer: shipTo
          ? {
              name: shipTo.name,
              phone: shipTo.phone,
              ward: shipTo.ward,
              street: shipTo.street,
              note: customer.note,
            }
          : { name: customer.name, phone: customer.phone.replace(/\s/g, ''), note: customer.note },
        customStickers: needsWaiver
          ? myDone.map((c) => ({ id: c.id, cut: !!(c.useCut && c.cut), drawn: !!c.drawn }))
          : [],
        waiver: needsWaiver
          ? { accepted: true, signedName: waiver.signedName.trim(), version: WAIVER_VERSION }
          : undefined,
        design: sent,
        printFrame: { front: printFrame?.front ?? 'doc', back: printFrame?.back ?? 'doc' },
        preview,
        previewBack,
      })
      setPlaced({
        code: res.code,
        key: res.key,
        pay: res.pay,
        totals: res.totals,
        comboName: combo.name,
        productName: product.name,
        hasSizes,
        size,
        qty,
        choiceName: choice ? CHOICES[choice].name : null,
        stickerSets: chosenSets.map((st) => ({ name: st.name, qty })),
        sheets: Object.entries(PRICING.sheets)
          .filter(([k]) => sheets[k])
          .map(([k, s]) => {
            const v = choices.length ? null : (sheetSets[k] ?? 'combo')
            const content = v && (v === 'combo' ? chosenSets[0] : STICKER_SETS.find((st) => st.key === v))
            return { name: content ? `${s.name} · ${content.name}` : s.name, qty: sheets[k] }
          }),
        customCount: needsWaiver ? myDone.length : 0,
        delivery: shipTo
          ? `${DELIVERY.find((d) => d.key === delivery).label} · ${shipTo.name}, ${formatAddress(shipTo)}`
          : `${DELIVERY.find((d) => d.key === delivery).label} · ${customer.name}`,
        payment: PAYMENTS.find((p) => p.key === payment).label,
        phone: shipTo?.phone ?? customer.phone,
      })
      // Hình đã gắn vào đơn này, đơn sau phải tải và ký lại
      custom.reset()
      setWaiver({ accepted: false, signedName: '' })
      setDesign((d) => d.filter((it) => !it.custom))
    } catch (err) {
      setSubmitError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const field = (k, label, props = {}) => {
    const Tag = props.as ?? 'input'
    const { as: _as, ...rest } = props
    return (
      <div className="field">
        <label htmlFor={`${uid}-${k}`}>{label}</label>
        <Tag
          id={`${uid}-${k}`}
          value={customer[k]}
          onChange={(ev) => setField(k, ev.target.value)}
          aria-invalid={!!errors[k]}
          aria-describedby={errors[k] ? `${uid}-${k}-err` : undefined}
          {...rest}
        />
        {errors[k] && (
          <p className="field-err" id={`${uid}-${k}-err`}>
            {errors[k]}
          </p>
        )}
      </div>
    )
  }

  // Phí giao: đã có địa chỉ thì nói đúng phí tới địa chỉ đó, chưa có thì nói cách tính
  const shipMax = Math.max(...Object.values(PRICING.shipping), ...PRICING.cityShipping.map((t) => t.fee))
  const toName = shipTo ? (provinceOf(shipTo.province)?.name ?? '') : ''
  const shipText =
    !shipTo || q.shippingPending
      ? `Miễn phí trong ${PRICING.freeShipRadiusKm} km quanh studio; xa hơn tính theo khoảng cách / tỉnh.`
      : q.shipping === 0
        ? q.nearby
          ? `Cách studio ${fmtKm(q.distanceKm)} km: miễn phí giao.`
          : 'Miễn phí giao cho đơn này.'
        : q.distanceKm != null
          ? `Cách studio ${fmtKm(q.distanceKm)} km: ${vnd(q.shipping)}.`
          : `Giao tới ${toName}: ${vnd(q.shipping)}.`

  // Trang thanh toán, thẻ "Đơn hàng của bạn": sticker gì, in mặt nào
  const stickerLine = chosenSets[0]
    ? `${chosenSets[0].name}${qty > 1 ? ` × ${qty}` : ''}`
    : choice
      ? `${CHOICES[choice].name}${myDone.length ? ` · ${myDone.length} hình` : ''}`
      : '—'
  const printSides =
    sideItems('front').length && sideItems('back').length
      ? 'Mặt trước + mặt sau'
      : sideItems('back').length
        ? 'Mặt sau'
        : sideItems('front').length
          ? 'Mặt trước'
          : 'Chưa xếp sticker'

  return (
    <div className={`page product tee-page${checkout ? ' co-page' : ''}`}>
      {checkout ? (
        <div className="pp-grid co-grid">
          <header className="co-head">
            <nav className="crumbs" aria-label="Đường dẫn">
              <Link to="/">Trang chủ</Link>
              <span aria-hidden="true">›</span>
              <Link to="/#combo">{tier.name}</Link>
              <span aria-hidden="true">›</span>
              <Link to={designHref}>{product.name}</Link>
              <span aria-hidden="true">›</span>
              <span aria-current="page">Thanh toán</span>
            </nav>
            {!placed && (
              <button type="button" className="co-back" onClick={() => backToDesign()}>
                <span aria-hidden="true">←</span> Quay lại thiết kế
              </button>
            )}
          </header>
          {placed ? (
            <div className="co-placed">
              <OrderPlaced placed={placed} panelRef={placedRef} onAgain={orderAgain} />
            </div>
          ) : (
            <>
              {/* Trái: thông tin nhận hàng */}
              <section className="co-card co-form" id={`${uid}-co-form`} aria-labelledby={`${uid}-co-form-h`}>
                <h1 className="co-h" id={`${uid}-co-form-h`}>
                  Thông tin nhận hàng
                </h1>
                <p className="co-notice">
                  <strong>Lưu ý:</strong> nhập địa chỉ theo đơn vị hành chính mới (tỉnh / thành phố → phường /
                  xã, không còn quận / huyện). Chưa chắc địa chỉ mới thì ghi thêm địa chỉ cũ vào ô Ghi chú đơn
                  hàng.
                </p>
                <fieldset className="tee-fieldset">
                  <legend className="opt-label">Hình thức nhận</legend>
                  <div className="tee-radios tee-radios-2">
                    {DELIVERY.map((d) => (
                      <label key={d.key} className="tee-radio">
                        <input
                          type="radio"
                          name={`${uid}-delivery`}
                          checked={delivery === d.key}
                          onChange={() => setDelivery(d.key)}
                        />
                        <span>
                          {d.label}
                          <small>
                            {d.key === 'giao-hang'
                              ? shipText
                              : STUDIO.address
                                ? `Miễn phí · ${STUDIO.address}`
                                : 'Miễn phí · studio gọi hẹn giờ lấy hàng.'}
                          </small>
                        </span>
                      </label>
                    ))}
                  </div>
                  <ShipTable />
                </fieldset>

                {/* Địa chỉ nhận hàng tách riêng như sổ địa chỉ (Shopee); nhận tại studio thì chỉ cần người lấy hàng */}
                {delivery === 'giao-hang' ? (
                  <div className="tee-fieldset">
                    <p className="opt-label" id={`${uid}-address-label`}>
                      Địa chỉ nhận hàng
                    </p>
                    <AddressSection
                      id={`${uid}-address`}
                      book={book}
                      selected={address}
                      onSelect={(id) => {
                        setAddrId(id)
                        if (errors.address) setErrors((e) => ({ ...e, address: undefined }))
                      }}
                      error={errors.address}
                      errorId={`${uid}-address-err`}
                      prefill={{ name: customer.name, phone: customer.phone }}
                    />
                  </div>
                ) : (
                  <fieldset className="tee-fieldset">
                    <legend className="opt-label">Người đến lấy hàng</legend>
                    {field('name', 'Họ tên', { autoComplete: 'name' })}
                    {field('phone', 'Số điện thoại', { type: 'tel', inputMode: 'tel', autoComplete: 'tel' })}
                  </fieldset>
                )}
                {field('note', 'Ghi chú đơn hàng (không bắt buộc)', {
                  as: 'textarea',
                  rows: 3,
                  placeholder: 'Vd. giờ nhận hàng, địa chỉ cũ trước khi sáp nhập…',
                })}
              </section>

              {/* Phải: đơn hàng của bạn + thanh toán */}
              <aside className="co-side" aria-labelledby={`${uid}-co-sum-h`}>
                <div className="co-card co-summary">
                  <h2 className="co-h" id={`${uid}-co-sum-h`}>
                    Đơn hàng của bạn
                  </h2>
                  <div className="co-item">
                    <div className="co-thumb" aria-hidden="true">
                      <ProductVisual {...visual} side={designSide} design={visibleDesign} />
                    </div>
                    <div className="co-item-main">
                      <p className="co-item-name">
                        {product.title}
                        <small>{combo.name}</small>
                      </p>
                      <p className="co-item-price">
                        {vnd(q.unit)} <small>/ {unit}</small>
                      </p>
                      <Stepper
                        value={qty}
                        min={1}
                        label={`Số lượng ${unit}`}
                        onChange={(n) => setQty(clampInt(n, 1, 999))}
                      />
                    </div>
                  </div>
                  <dl className="co-specs">
                    {hasSizes && (
                      <div>
                        <dt>Size</dt>
                        <dd>{size}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Màu {unit}</dt>
                      <dd>{color.name}</dd>
                    </div>
                    {patternArt && (
                      <div>
                        <dt>Hoạ tiết in sẵn</dt>
                        <dd>{patternArt.name}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Sticker</dt>
                      <dd>{stickerLine}</dd>
                    </div>
                    <div>
                      <dt>Vị trí in</dt>
                      <dd>{printSides}</dd>
                    </div>
                    <div>
                      <dt>Cách in</dt>
                      <dd>In chuyển nhiệt</dd>
                    </div>
                  </dl>
                  <div className="co-item-actions">
                    <button type="button" className="btn btn-dark btn-sm" onClick={openStudio}>
                      Chỉnh sửa thiết kế
                    </button>
                    <button type="button" className="link" onClick={() => backToDesign()}>
                      Đổi size, sticker
                    </button>
                  </div>
                  <div className="tee-voucher">
                    {voucher ? (
                      <p className="tee-voucher-on">
                        Mã <strong>{voucher}</strong> · {v.label}
                        <button type="button" className="link" onClick={removeVoucher}>
                          Bỏ mã
                        </button>
                      </p>
                    ) : voucherOpen ? (
                      <>
                        <label className="opt-label" htmlFor={`${uid}-voucher`}>
                          Mã giảm giá
                        </label>
                        <div className="tee-voucher-row">
                          <input
                            id={`${uid}-voucher`}
                            // vừa bấm "Có mã giảm giá?" thì con trỏ vào luôn ô nhập
                            autoFocus
                            value={voucherInput}
                            placeholder="Nhập mã"
                            autoCapitalize="characters"
                            autoComplete="off"
                            onChange={(ev) => setVoucherInput(ev.target.value)}
                            onKeyDown={(ev) => {
                              if (ev.key === 'Enter') {
                                ev.preventDefault()
                                applyVoucher()
                              }
                            }}
                          />
                          <button type="button" className="btn btn-glass btn-sm" onClick={applyVoucher}>
                            Áp dụng
                          </button>
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          setVoucherOpen(true)
                        }}
                      >
                        Có mã giảm giá?
                      </button>
                    )}
                    {voucherMsg && (
                      <p className={voucherMsg.type === 'ok' ? 'tee-voucher-ok' : 'field-err'} role="status">
                        {voucherMsg.text}
                      </p>
                    )}
                  </div>

                  {/* Bảng tính giá */}
                  <div className="tee-bill-wrap">
                    <table className="tee-bill">
                      <caption className="opt-label">Tạm tính</caption>
                      <thead>
                        <tr>
                          <th scope="col">Mục</th>
                          <th scope="col">SL</th>
                          <th scope="col">Thành tiền</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <th scope="row">
                            {product.name} {combo.name}
                            {hasSizes && size && ` · size ${size}`}
                            <small>
                              {vnd(q.unit)} / {unit}
                            </small>
                          </th>
                          <td>{qty}</td>
                          <td>{vnd(q.itemTotal)}</td>
                        </tr>
                        {(choices.length ? !!choice : true) && (
                          <tr>
                            <th scope="row">
                              {chosenSets[0] ? chosenSets[0].name : CHOICES[choice]?.name}
                              <small>sticker đã gồm trong combo</small>
                            </th>
                            <td>{choices.length && !pickSet ? myActive.length : qty}</td>
                            <td className="tee-bill-free">Đã gồm</td>
                          </tr>
                        )}
                        {Object.entries(PRICING.sheets)
                          .filter(([k]) => sheets[k])
                          .map(([k, sh]) => (
                            <tr key={k}>
                              <th scope="row">
                                {sh.name}
                                <small>{vnd(sh.price)} / tấm</small>
                              </th>
                              <td>{sheets[k]}</td>
                              <td>{vnd(sh.price * sheets[k])}</td>
                            </tr>
                          ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <th scope="row" colSpan={2}>
                            Phí vận chuyển
                            {q.shippingPending ? (
                              <small>0₫–{vnd(shipMax)} tuỳ địa chỉ</small>
                            ) : (
                              q.distanceKm != null && <small>cách studio {fmtKm(q.distanceKm)} km</small>
                            )}
                          </th>
                          <td>
                            {q.shippingPending
                              ? q.needsPin
                                ? 'Ghim vị trí'
                                : 'Chọn địa chỉ'
                              : q.shipping === 0
                                ? 'Miễn phí'
                                : vnd(q.shipping)}
                          </td>
                        </tr>
                        {q.discount > 0 && (
                          <tr className="tee-bill-discount">
                            <th scope="row" colSpan={2}>
                              Giảm giá ({voucher})
                            </th>
                            <td>−{vnd(q.discount)}</td>
                          </tr>
                        )}
                        <tr className="tee-bill-total">
                          <th scope="row" colSpan={2}>
                            {q.shippingPending ? (
                              <>
                                Tạm tính <small>chưa gồm phí giao</small>
                              </>
                            ) : (
                              'Tổng cộng'
                            )}
                          </th>
                          <td>{vnd(q.total)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <p className="tee-bill-note">
                    Sticker đi kèm và hình bạn tự tạo đã gồm trong giá combo
                    {sheetCount > 0 ? '; tấm sticker mua thêm tính theo tấm' : ''}.
                  </p>
                </div>

                <div className="co-card co-pay">
                  <fieldset className="tee-fieldset">
                    <legend className="opt-label">Thanh toán</legend>
                    <div className="tee-radios">
                      {payList.map((p) => (
                        <label key={p.key} className="tee-radio">
                          <input
                            type="radio"
                            name={`${uid}-payment`}
                            checked={payment === p.key}
                            onChange={() => setPayment(p.key)}
                          />
                          <span>
                            {p.label}
                            <small>{paymentHint(p)}</small>
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <p className="co-privacy">
                    Studio dùng họ tên, số điện thoại và địa chỉ bạn nhập để xác nhận và giao đơn này.
                  </p>
                  <div className="co-promise">
                    <Check />
                    <p>
                      <strong>Studio gọi xác nhận trước khi in</strong>
                      <span>
                        Đặt xong, studio liên hệ số điện thoại của bạn để xác nhận đơn rồi mới in sticker.
                        Nhận bộ kit, bạn tự ủi sticker lên theo bản phối đã xếp.
                      </span>
                    </p>
                  </div>
                  <div className="tee-actions tee-actions-single" ref={actionsRef}>
                    <button
                      type="button"
                      className="btn btn-sun btn-shine btn-block"
                      onClick={placeOrder}
                      disabled={busy || !!blockReason}
                      aria-describedby={blockReason ? `${uid}-block` : undefined}
                    >
                      {busy
                        ? 'Đang gửi đơn…'
                        : `${qrPay ? 'Đặt hàng & lấy mã QR' : 'Đặt hàng'} · ${vnd(q.total)}${q.shippingPending ? ' + phí giao' : ''}`}
                    </button>
                  </div>
                  {blockReason && (
                    <p className="tee-block" id={`${uid}-block`}>
                      {blockReason}
                    </p>
                  )}
                  {submitError && (
                    <p className="auth-status error" role="alert">
                      {submitError}
                    </p>
                  )}
                </div>
              </aside>
            </>
          )}
        </div>
      ) : (
        <div className="pp-grid">
          {/* ---------- Đầu trang: tên, giá (điện thoại: hiện trước ảnh) ---------- */}
          <header className="pp-head">
            <nav className="crumbs" aria-label="Đường dẫn">
              <Link to="/">Trang chủ</Link>
              <span aria-hidden="true">›</span>
              <Link to="/#combo">{tier.name}</Link>
              <span aria-hidden="true">›</span>
              <span aria-current="page">{product.name}</span>
            </nav>
            <p className="pp-eyebrow">{combo.name}</p>
            <h1 className="pp-title">{product.title}</h1>
            <p className="pp-price">
              {vnd(q.unit)} <small>/ {unit}</small>
              <span className="pp-price-tag">Đã gồm sticker</span>
            </p>
            <p className="pp-blurb">{product.blurb}</p>
            <ul className="pp-proof">
              <li>
                <Check /> Xem trước bản phối trước khi đặt
              </li>
              <li>
                <Check /> Studio gọi xác nhận đơn trước khi in
              </li>
              <li>
                <Check /> Miễn phí giao từ {vnd(PRICING.freeShipFrom)}
              </li>
              {SERVICE.leadTime && (
                <li>
                  <Check /> {SERVICE.leadTime}
                </li>
              )}
            </ul>
          </header>

          {/* ---------- Ảnh món, xem mặt trước / mặt sau ---------- */}
          <div className="pp-gallery">
            <div className="pp-main tee-main" ref={visualRef}>
              <ProductVisual
                {...visual}
                side={side}
                design={galleryDesign}
                alt={`${product.title}, ${side === 'back' ? 'mặt sau' : 'mặt trước'}`}
              />
              {combo.patterned && (
                <span className="tee-badge">
                  <span className="tee-badge-swatch" aria-hidden="true" />
                  In sẵn hoạ tiết {patternArt ? patternArt.name : 'đen trắng'}
                </span>
              )}
              {visibleDesign.length > 0 ? (
                <span className="pp-view-tag">Bản phối của bạn</span>
              ) : (
                autoPreview.length > 0 &&
                side === 'front' && <span className="pp-view-tag">Xếp thử {previewSet.name}</span>
              )}
              <div className="side-switch" role="group" aria-label="Xem mặt">
                {SIDES.map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={side === k} onClick={() => setSide(k)}>
                    {label}
                    {sideItems(k).length > 0 && <b>{sideItems(k).length}</b>}
                  </button>
                ))}
              </div>
            </div>
            <div className="pp-under">
              <p className="pp-kit-line">
                <strong>Trong bộ kit:</strong> {contentsOf(combo, productKey).join(' + ')}
              </p>
              {autoPreview.length > 0 && (
                <button type="button" className="link" onClick={() => setShuffle((n) => n + 1)}>
                  Tự xếp lại
                </button>
              )}
            </div>
          </div>

          {/* ---------- Các bước đặt hàng ---------- */}
          <div className="pp-info">
            <>
              {/* 1. Size & số lượng */}
              <Step
                n={1}
                id={`${uid}-step-size`}
                title={hasSizes ? 'Size & số lượng' : 'Số lượng'}
                done={!hasSizes || !!size}
              >
                {hasSizes && (
                  <div className="tee-size">
                    <div className="opt-head">
                      <p className="opt-label" id={`${uid}-size-label`}>
                        Size
                      </p>
                      <button
                        type="button"
                        className="link"
                        aria-expanded={sizeOpen}
                        aria-controls={`${uid}-guide`}
                        onClick={() => setSizeOpen(!sizeOpen)}
                      >
                        Hướng dẫn chọn size
                      </button>
                    </div>
                    <div
                      className="pills"
                      id={`${uid}-size`}
                      role="group"
                      aria-labelledby={`${uid}-size-label`}
                    >
                      {product.sizes.map((s) => (
                        <button
                          key={s}
                          type="button"
                          className="pill"
                          aria-pressed={size === s}
                          aria-describedby={errors.size ? `${uid}-size-err` : undefined}
                          onClick={() => {
                            setSize(s)
                            setErrors((e) => ({ ...e, size: undefined }))
                          }}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                    {errors.size && (
                      <p className="field-err" id={`${uid}-size-err`}>
                        {errors.size}
                      </p>
                    )}
                    <div id={`${uid}-guide`} className="tee-guide-panel" hidden={!sizeOpen}>
                      <SizeChart chart={product.sizeChart} />
                    </div>
                  </div>
                )}
                {!hasSizes && (
                  <div className="tee-size">
                    <button
                      type="button"
                      className="link"
                      aria-expanded={sizeOpen}
                      aria-controls={`${uid}-guide`}
                      onClick={() => setSizeOpen(!sizeOpen)}
                    >
                      Kích thước {unit}
                    </button>
                    <div id={`${uid}-guide`} className="tee-guide-panel" hidden={!sizeOpen}>
                      <SizeChart chart={product.sizeChart} />
                    </div>
                  </div>
                )}
                <div className="tee-qty">
                  <span className="opt-label">Số lượng</span>
                  <Stepper
                    value={qty}
                    min={1}
                    label={`Số lượng ${unit}`}
                    onChange={(n) => setQty(clampInt(n, 1, 999))}
                  />
                  <span>{unit}</span>
                </div>
              </Step>

              {/* 2. Chọn sticker: Combo 1 chọn 1 trong 3 cách; Combo 2 chọn bộ đi kèm. Kèm tấm mua thêm */}
              <Step
                n={2}
                id={`${uid}-step-sticker`}
                title={choices.length ? 'Chọn cách làm sticker' : 'Chọn bộ sticker đi kèm'}
                done={stickerDone}
                note={choices.length ? 'chọn 1 trong 3' : `mỗi ${unit} kèm 1 bộ`}
              >
                {choices.length ? (
                  <>
                    <div className="choice-cards" role="radiogroup" aria-label="Cách làm sticker">
                      {choices.map((k, i) => (
                        <label key={k} className="choice-card">
                          <input
                            type="radio"
                            id={i === 0 ? `${uid}-choice` : undefined}
                            name={`${uid}-choice-r`}
                            checked={choice === k}
                            aria-describedby={errors.choice ? `${uid}-choice-err` : undefined}
                            onChange={() => {
                              setChoice(k)
                              if (errors.choice) setErrors((e) => ({ ...e, choice: undefined }))
                            }}
                          />
                          <ChoiceThumb kind={k} />
                          <strong>{CHOICES[k].name}</strong>
                          <small>{CHOICES[k].body}</small>
                        </label>
                      ))}
                    </div>
                    {/* Chọn cách xong: tải hình / chọn bộ / vẽ đều làm trong trình phối; ở đây chỉ báo đã có gì */}
                    {choice && (
                      <div
                        className={`tee-method${errors.choice ? ' has-error' : ''}${stickerDone ? ' is-done' : ''}`}
                      >
                        <p>
                          <strong>{methodStatus}</strong>
                          <span>{methodHint}</span>
                        </p>
                        <button
                          type="button"
                          id={`${uid}-choice-go`}
                          className="btn btn-brand"
                          aria-describedby={errors.choice ? `${uid}-choice-err` : undefined}
                          onClick={openStudio}
                        >
                          {methodCta}
                        </button>
                      </div>
                    )}
                    {errors.choice && (
                      <p className="field-err" id={`${uid}-choice-err`}>
                        {errors.choice}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <SetPicker sets={comboSets} value={setKey} onPick={chooseOneSet} onZoom={setZoomSet} />
                  </>
                )}

                {/* Hình tự tải lên / tự vẽ + cam kết bản quyền (Combo 1, theo cách đã chọn) */}
                {(allowUpload || allowDraw) && (
                  <CustomStickers
                    uid={uid}
                    custom={custom}
                    kind={allowDraw ? 'draw' : 'upload'}
                    manage
                    onDraw={openStudio}
                    waiver={waiver}
                    onWaiver={(w) => {
                      setWaiver(w)
                      if (errors.waiver) setErrors((e) => ({ ...e, waiver: undefined }))
                    }}
                    waiverError={errors.waiver}
                  />
                )}

                {/* Tấm sticker mua thêm (mọi combo) */}
                <div className="tee-extra">
                  <p className="opt-label">
                    Mua thêm tấm sticker <small>(không bắt buộc)</small>
                  </p>
                  <p className="upl-hint sheet-note">
                    {choices.length
                      ? choice
                        ? pickSet && chosenSets[0]
                          ? `In lại ${chosenSets[0].name} trên khổ A5 / A4.`
                          : `In lại nội dung bạn đã chọn (${CHOICES[choice].name.toLowerCase()}) trên khổ A5 / A4.`
                        : 'In lại nội dung bạn chọn ở trên, khổ A5 hoặc A4.'
                      : 'Mặc định in bộ đi kèm; đổi sang bộ khác cho từng khổ nếu thích.'}
                  </p>
                  <div className="sheet-rows">
                    {Object.entries(PRICING.sheets).map(([k, sh]) => (
                      <div key={k} className="sheet-row">
                        <span className="sheet-name">
                          <strong>{sh.name}</strong>
                          <small>{vnd(sh.price)} / tấm</small>
                        </span>
                        <Stepper
                          value={sheets[k] ?? 0}
                          min={0}
                          label={`Số ${sh.name.toLowerCase()}`}
                          onChange={(n) =>
                            setSheets((m) => ({ ...m, [k]: clampInt(n, 0, PRICING.maxSheets) }))
                          }
                        />
                        {!choices.length && sheets[k] > 0 && (
                          <select
                            className="sheet-set"
                            aria-label={`Nội dung ${sh.name.toLowerCase()}`}
                            value={sheetSets[k] ?? 'combo'}
                            onChange={(ev) => setSheetSets((m) => ({ ...m, [k]: ev.target.value }))}
                          >
                            <option value="combo">
                              Bộ đi kèm{chosenSets[0] ? ` (${chosenSets[0].name})` : ` ${combo.name}`}
                            </option>
                            {comboSets.map((st) => (
                              <option key={st.key} value={st.key}>
                                {st.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </Step>

              {/* 3. Thiết kế của bạn: tóm tắt bản phối, mở trình phối (Mặc thử live nằm trong đó) */}
              <Step n={3} title="Thiết kế của bạn" done={visibleDesign.length > 0} note="không bắt buộc">
                <div className="tee-design">
                  {visibleDesign.length > 0 ? (
                    <div className="tee-design-state has-thumb">
                      <div className="tee-design-thumb" aria-hidden="true">
                        <ProductVisual {...visual} side={designSide} design={visibleDesign} />
                      </div>
                      <p>
                        <strong>
                          {visibleDesign.length} lớp trên{' '}
                          {sideItems('front').length && sideItems('back').length
                            ? '2 mặt'
                            : sideItems('back').length
                              ? 'mặt sau'
                              : 'mặt trước'}
                        </strong>
                        <span>Nhận bộ kit, bạn tự ủi theo đúng vị trí đã xếp.</span>
                      </p>
                      <button type="button" className="btn btn-dark btn-sm" onClick={openStudio}>
                        Sửa thiết kế
                      </button>
                    </div>
                  ) : (
                    <div className="tee-design-state is-empty">
                      <p>
                        <strong>Chưa có thiết kế</strong>
                        <span>
                          {/* Combo 1: nút mở trình phối nằm ở bước 2 (ngay dưới cách đã chọn), không lặp lại ở đây */}
                          {choices.length
                            ? choice
                              ? `Bấm “${methodCta}” ở bước 2 để ${
                                  pickSet
                                    ? setKey
                                      ? `xếp sticker ${chosenSets[0].name}`
                                      : 'chọn bộ và xếp sticker'
                                    : allowUpload
                                      ? 'đặt hình của bạn'
                                      : 'vẽ'
                                } lên ${unit}.`
                              : `Chọn cách làm sticker ở bước 2 rồi xếp lên ${unit} trong trình phối.`
                            : `Xếp sticker ${chosenSets[0]?.name ?? ''} lên ${unit}, xem trước khi đặt.`}
                        </span>
                      </p>
                      {!choices.length && (
                        <button type="button" className="btn btn-dark" onClick={openStudio}>
                          Mở trình phối
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </Step>

              {/* Hết phần thiết kế: sang trang thông tin nhận hàng & thanh toán */}
              <div className="tee-next" ref={actionsRef}>
                <p className="tee-next-sum">
                  <span>
                    Tạm tính
                    <small>
                      {qty} {unit}
                      {sheetCount > 0 ? ` + ${sheetCount} tấm sticker` : ''} · chưa gồm phí giao
                    </small>
                  </span>
                  <strong>{vnd(q.goods)}</strong>
                </p>
                <button
                  type="button"
                  className="btn btn-sun btn-shine btn-block"
                  onClick={goCheckout}
                  disabled={custom.uploading}
                  aria-describedby={custom.uploading ? `${uid}-block` : `${uid}-next-sub`}
                >
                  Tiếp tục đặt hàng
                  <span className="btn-arrow" aria-hidden="true">
                    →
                  </span>
                </button>
                {custom.uploading ? (
                  <p className="tee-block" id={`${uid}-block`}>
                    Đang tải hình của bạn lên, chờ một chút…
                  </p>
                ) : (
                  <p className="tee-next-sub" id={`${uid}-next-sub`}>
                    Tiếp theo: địa chỉ nhận hàng và thanh toán.
                  </p>
                )}
              </div>
            </>
          </div>
        </div>
      )}

      {/* Điện thoại: thanh dính đáy với tạm tính và việc tiếp theo; ẩn khi nút chính thật đang hiện.
          Trang thiết kế: Chọn size / sticker rồi Tiếp tục; trang thanh toán: địa chỉ rồi Đặt hàng */}
      {!placed && (
        <div
          className={`tee-mbar${actionsVisible ? ' is-hidden' : ''}`}
          aria-hidden={actionsVisible || undefined}
        >
          <p>
            <small>
              {!checkout
                ? 'Tạm tính · chưa gồm phí giao'
                : q.shippingPending
                  ? 'Tạm tính · chưa gồm phí giao'
                  : 'Tổng cộng'}
            </small>
            <strong>{vnd(checkout ? q.total : q.goods)}</strong>
          </p>
          {nextTodo ? (
            <button
              type="button"
              className="btn btn-sun"
              tabIndex={actionsVisible ? -1 : undefined}
              onClick={() => goTo(nextTodo.target)}
            >
              {nextTodo.label}
              <span className="btn-arrow" aria-hidden="true">
                ↓
              </span>
            </button>
          ) : checkout ? (
            <button
              type="button"
              className="btn btn-sun"
              tabIndex={actionsVisible ? -1 : undefined}
              onClick={placeOrder}
              disabled={busy || !!blockReason}
            >
              {busy ? 'Đang gửi…' : 'Đặt hàng'}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-sun"
              tabIndex={actionsVisible ? -1 : undefined}
              onClick={goCheckout}
              disabled={custom.uploading}
            >
              Tiếp tục
              <span className="btn-arrow" aria-hidden="true">
                →
              </span>
            </button>
          )}
        </div>
      )}

      {/* ---------- Tab thông tin (trang thiết kế) ---------- */}
      {!checkout && (
        <section className="pp-tabs">
          <div className="auth-tabs" role="tablist" aria-label="Thông tin sản phẩm">
            {tabs.map((t, i) => (
              <button
                key={t}
                type="button"
                role="tab"
                id={`${uid}-tab-${i}`}
                aria-selected={tab === i}
                aria-controls={`${uid}-panel`}
                tabIndex={tab === i ? 0 : -1}
                onClick={() => setTab(i)}
                onKeyDown={(e) => {
                  const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
                  if (!d) return
                  const next = (i + d + tabs.length) % tabs.length
                  setTab(next)
                  document.getElementById(`${uid}-tab-${next}`)?.focus()
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="pp-panel" role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${tab}`}>
            {tab === 0 && <SizeChart chart={product.sizeChart} />}
            {tab === 1 && (
              <ul className="care-list">
                <li>Sticker in chuyển nhiệt bám chắc lên vải, không bong khi mặc và giặt đúng cách.</li>
                <li>Lộn trái khi giặt để bảo vệ hình in.</li>
                <li>Giặt bằng nước lạnh, không dùng chất tẩy mạnh.</li>
                <li>Không ủi trực tiếp lên hình in.</li>
              </ul>
            )}
          </div>
        </section>
      )}

      {/* Khối ẩn để xuất mockup PNG từng mặt gửi kèm đơn */}
      <div className="studio-export" aria-hidden="true">
        {SIDES.map(([k]) => (
          <div key={k} ref={exportRefs[k]}>
            <ProductVisual {...visual} side={k} design={visibleDesign} />
          </div>
        ))}
      </div>

      {live === 'ai' && (
        <AiTryOn
          hasDesign={hasFront}
          makeImage={() =>
            renderMockup(exportRefs.front.current.querySelector('.tee-visual'), sideItems('front'), 1000, {
              baseSrc: product.cutout,
              type: 'image/jpeg',
              quality: 0.9,
            })
          }
          onFallback={() => setLive('3d')}
          onClose={() => setLive(false)}
        />
      )}
      {live === '3d' && (
        <LiveTryOn
          makeTexture={(opts) =>
            renderMockup(exportRefs.front.current.querySelector('.tee-visual'), sideItems('front'), 800, {
              transparent: true,
              baseSrc: product.cutout,
              ...opts,
            })
          }
          color={color?.fill}
          onClose={() => setLive(false)}
        />
      )}
      {studio && (
        <DesignStudio
          productKey={productKey}
          combo={combo}
          color={color}
          patternArt={patternArt}
          stickerSets={comboSets}
          chosenSets={setKey ? { [setKey]: qty } : {}}
          onUseSet={useSet}
          custom={custom}
          allowUpload={allowUpload}
          allowDraw={allowDraw}
          libraryOn={setsOn}
          librarySets={setKey ? [setKey] : null}
          pickSet={pickSet}
          activeSet={setKey}
          onPickSet={(key) => {
            chooseOneSet(key)
            if (errors.choice) setErrors((e) => ({ ...e, choice: undefined }))
          }}
          onZoomSet={setZoomSet}
          initial={design}
          onChange={setDesign}
          initialFrames={printFrame}
          onFrames={setPrintFrame}
          total={q.total}
          onLive={() => setLive('ai')}
          choices={choices.map((k) => ({ key: k, name: CHOICES[k].name }))}
          onChoice={(k) => {
            setChoice(k)
            if (errors.choice) setErrors((e) => ({ ...e, choice: undefined }))
          }}
          // trang thiết kế: sang trang thanh toán; đang ở trang thanh toán thì chỉ đóng trình phối
          onOrder={({ leave, inHistory }) => {
            if (checkout) return leave(() => setStudio(false))
            if (Object.keys(designErrors()).length)
              // còn thiếu: lùi khỏi mục lịch sử của trình phối, đóng, rồi trỏ tới chỗ thiếu (sau khi trình duyệt
              // khôi phục vị trí cuộn của lần lùi đó)
              return leave(() => {
                setStudio(false)
                setTimeout(goCheckout, 0)
              })
            // đủ: trang thanh toán thay chỗ mục lịch sử của trình phối (lùi rồi mới chuyển trang thì trình duyệt
            // kéo vị trí cuộn cũ sang trang thanh toán)
            setStudio(false)
            goCheckout({ replace: inHistory })
          }}
          onClose={() => setStudio(false)}
        />
      )}
      {zoomSet && <SheetZoom set={zoomSet} onClose={() => setZoomSet(null)} />}
    </div>
  )
}

// Một bước đặt hàng, cùng kiểu thẻ "Bước 01" của mục Cách làm trên trang chủ: nhãn bước chữ chuyển màu + vạch mảnh,
// xong thì thêm nhãn ✓ Xong; dưới là tiêu đề và ghi chú nhỏ
function Step({ n, title, done, note, id, children }) {
  const hid = useId()
  return (
    <section className={`tee-step${done ? ' is-done' : ''}`} id={id} aria-labelledby={hid}>
      <div className="tee-step-meta" aria-hidden="true">
        <span className="tee-step-no">Bước {String(n).padStart(2, '0')}</span>
        <span className="tee-step-line" />
        {done && <span className="tee-step-ok">✓ Xong</span>}
      </div>
      <h2 className="tee-step-h" id={hid}>
        <span>
          <span className="sr-only">Bước {n}: </span>
          {title}
          {done && <span className="sr-only"> (đã xong)</span>}
        </span>
        {note && <small>{note}</small>}
      </h2>
      <div className="tee-step-body">{children}</div>
    </section>
  )
}

// Bảng phí giao (bấm để mở): cùng số liệu với PRICING. Vùng "miền Trung" ghi rõ tên từng tỉnh (theo PROVINCES).
const CENTRAL = PROVINCES.filter((p) => p.zone === 'mien-trung')
  .map((p) => p.name)
  .join(', ')
function ShipTable() {
  const home = provinceOf(STUDIO.province)?.name
  const range = (t) =>
    t.to == null ? `trên ${t.from} km` : t.from === 0 ? `trong ${t.to} km` : `${t.from}–${t.to} km`
  const fee = (n) => (n ? vnd(n) : 'Miễn phí')
  return (
    <details className="ship-table">
      <summary>Xem bảng phí giao</summary>
      <table>
        <tbody>
          <tr>
            <th scope="row">Nhận tại studio</th>
            <td>Miễn phí</td>
          </tr>
          {cityTiers().map((t) => (
            <tr key={t.from}>
              <th scope="row">
                {home}, {range(t)} quanh studio
              </th>
              <td>{fee(t.fee)}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">
              Miền Trung, Tây Nguyên
              <small>{CENTRAL}</small>
            </th>
            <td>{fee(PRICING.shipping['mien-trung'])}</td>
          </tr>
          <tr>
            <th scope="row">Tỉnh, thành còn lại</th>
            <td>{fee(PRICING.shipping['con-lai'])}</td>
          </tr>
          <tr>
            <th scope="row">Đơn từ {vnd(PRICING.freeShipFrom)}</th>
            <td>Miễn phí</td>
          </tr>
        </tbody>
      </table>
      <p>
        Ở {home}, khoảng cách tính theo đường chim bay từ studio tới vị trí bạn ghim trên bản đồ khi thêm địa
        chỉ.
      </p>
    </details>
  )
}

// Dấu ✓ tròn như danh sách lợi ích ở đầu trang chủ
const Check = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
    <circle cx="10" cy="10" r="10" fill="currentColor" opacity=".16" />
    <path
      d="M6 10.4l2.6 2.6L14.2 7.4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

// Hình nhỏ cho 3 cách làm sticker của Combo 1, dựng từ hình có sẵn của shop
function ChoiceThumb({ kind }) {
  if (kind === 've')
    return (
      <span className="choice-thumb is-draw" aria-hidden="true">
        <svg viewBox="0 0 64 48">
          <path
            d="M8 34c6-14 12-20 16-14s-2 14 6 12 8-18 14-20 6 10 12 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="50" cy="12" r="4" fill="var(--sun)" />
        </svg>
      </span>
    )
  if (kind === 'tai-len')
    return (
      <span className="choice-thumb is-photo" aria-hidden="true">
        <img src="/stickers/giang-sinh/01.webp" alt="" loading="lazy" />
      </span>
    )
  return (
    <span className="choice-thumb is-sheet" aria-hidden="true">
      <img src={setsFor('combo-1')[0]?.sheet.src} alt="" loading="lazy" />
    </span>
  )
}

// Chọn 1 bộ sticker của shop (Combo 2): mỗi thẻ là ảnh xem trước cả tấm của bộ; nút kính lúp để xem to
function SetPicker({ sets, value, onPick, onZoom }) {
  return (
    <div className="tee-sets" role="radiogroup" aria-label="Bộ sticker">
      {sets.map((st) => (
        <div key={st.key} className="tee-set-card">
          <button
            type="button"
            role="radio"
            className="tee-set"
            aria-checked={value === st.key}
            onClick={() => onPick(st.key)}
          >
            {/* thẻ chỉ hiện tấm đầu cho mọi thẻ cùng cỡ; bộ nhiều tấm có mép giấy phía sau, xem đủ các tấm ở kính lúp */}
            <span className={`tee-set-sheets${st.sheets.length > 1 ? ' is-stack' : ''}`}>
              <img
                className="tee-set-sheet"
                src={st.sheet.src}
                alt={
                  st.sheets.length > 1
                    ? `${st.name}, tấm 1 trong ${st.sheets.length} tấm`
                    : `Cả tấm ${st.name}`
                }
                width="700"
                height={Math.round((700 * st.sheet.h) / st.sheet.w)}
                style={{ aspectRatio: `${st.sheet.w} / ${st.sheet.h}` }}
                loading="lazy"
                draggable={false}
              />
            </span>
            <span className="tee-set-name">{st.name}</span>
            <span className="tee-set-price">{setSizeText(st)}</span>
            <span className="tee-set-pick">{value === st.key ? '✓ Đã chọn' : 'Chọn bộ này'}</span>
          </button>
          <button
            type="button"
            className="tee-set-zoom"
            aria-label={`Xem to ${st.name} và cỡ từng sticker`}
            title="Xem to"
            onClick={() => onZoom(st)}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path
                d="M10.5 4a6.5 6.5 0 104.1 11.5L20 21M10.5 7.5v6M7.5 10.5h6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      ))}
    </div>
  )
}

// "25 sticker · tấm A4", "78 sticker · 3 tấm A4"
// (khoảng trắng không ngắt dòng: "2 tấm A4" luôn nằm cùng một dòng trên thẻ hẹp)
const setSizeText = (st) =>
  `${st.stickers.length}\u00a0sticker · ${st.sheets.length > 1 ? `${st.sheets.length}\u00a0tấm` : 'tấm'}\u00a0${paperOf(st.sheet)}`

const cm = (v) => v.toFixed(1).replace('.', ',')
// Xem to cả tấm (hoặc các tấm) của một bộ, kèm cỡ in thật của từng sticker
function SheetZoom({ set, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className="sheet-zoom"
      aria-label={`${set.name}, cả tấm`}
      // chỉ nhận sự kiện đóng của chính hộp này (React chuyền sự kiện close của hộp con lên)
      onClose={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-zoom-head">
        <h2>
          {set.name}{' '}
          <small>
            {set.sheets.map((sh) => `${paperOf(sh)} ${cm(sh.w)} × ${cm(sh.h)} cm`).join(' + ')} ·{' '}
            {set.stickers.length} sticker
          </small>
        </h2>
        <button type="button" className="btn btn-dark btn-sm" onClick={() => ref.current.close()}>
          Đóng
        </button>
      </div>
      <div className="sheet-zoom-body">
        <div className="sheet-zoom-sheets">
          {set.sheets.map((sh, i) => (
            <img
              key={sh.src}
              className="sheet-zoom-sheet"
              src={sh.src}
              alt={set.sheets.length > 1 ? `${set.name}, tấm ${i + 1}` : `Cả tấm ${set.name}`}
              width="700"
              height={Math.round((700 * sh.h) / sh.w)}
            />
          ))}
        </div>
        <ul className="sheet-zoom-list">
          {set.stickers.map((st) => (
            <li key={st.id}>
              <img src={st.src} alt="" loading="lazy" />
              <span>
                {st.name}
                <small>
                  {cm(st.w)} × {cm(st.h)} cm
                </small>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  )
}

// Đặt xong. Chuyển khoản (đã cài tài khoản): đơn được giữ, mã VietQR lên đầu, trang tự kiểm tra tới khi tiền về
// rồi đổi sang "Đã thanh toán". Chưa cài tài khoản (hoặc đơn COD cũ): báo đặt thành công như cũ.
function OrderPlaced({ placed, panelRef, onAgain }) {
  const t = placed.totals
  const access = useMemo(() => ({ k: placed.key }), [placed.key])
  const [payStatus, setPayStatus] = useState(placed.pay?.status)
  const qr = placed.pay?.transfer && !placed.pay.transfer.missing ? placed.pay.transfer : null
  const paid = payStatus === 'da-thanh-toan'
  const awaiting = !!qr && !paid
  const trackLink = (
    <Link to={`/don-hang/${placed.code}?k=${encodeURIComponent(placed.key ?? '')}`}>link theo dõi đơn</Link>
  )
  return (
    <div className="tee-placed" ref={panelRef} tabIndex={-1} role="status">
      <Sticker shape="star" color="var(--sun)" className="tee-placed-star" style={{ width: 56 }} />
      <p className="eyebrow">
        {awaiting ? 'Đã giữ đơn · chờ thanh toán' : paid && qr ? 'Đã thanh toán' : 'Đặt hàng thành công'}
      </p>
      <h2 className="display-sm">
        {awaiting ? 'Quét mã để thanh toán' : 'Mã đơn'} <em>{awaiting ? vnd(qr.amount) : placed.code}</em>
      </h2>
      <p className="tee-placed-sub">
        {awaiting ? (
          <>
            Đơn <strong>{placed.code}</strong> đã được giữ. Mở app ngân hàng, MoMo hoặc ZaloPay quét mã bên
            dưới: số tiền và nội dung có sẵn.{' '}
            {placed.pay.autoConfirm
              ? 'Trang tự cập nhật khi tiền về, thường dưới 1 phút.'
              : 'Studio xác nhận khi nhận được tiền và báo lại cho bạn.'}{' '}
            Chưa tiện thì thanh toán sau qua {trackLink}.
          </>
        ) : (
          <>
            {paid && qr ? 'Studio đã nhận tiền và bắt đầu chuẩn bị đơn của bạn. ' : ''}Studio sẽ liên hệ số{' '}
            {placed.phone} để xác nhận đơn. Lưu lại {trackLink} để xem trạng thái bất cứ lúc nào.
          </>
        )}
      </p>
      {placed.pay && (
        <PaymentBox
          code={placed.code}
          access={access}
          pay={placed.pay}
          onUpdate={(o) => setPayStatus(o.pay?.status)}
        />
      )}
      <dl className="tee-placed-sum">
        <div>
          <dt>
            {placed.productName} {placed.comboName}
          </dt>
          <dd>
            {placed.hasSizes ? `Size ${placed.size} × ` : '× '}
            {placed.qty}
          </dd>
        </div>
        {placed.choiceName && (
          <div>
            <dt>Sticker</dt>
            <dd>{placed.choiceName}</dd>
          </div>
        )}
        {placed.customCount > 0 && (
          <div>
            <dt>Hình bạn tự tạo (đã ký cam kết)</dt>
            <dd>× {placed.customCount}</dd>
          </div>
        )}
        {placed.stickerSets.map((st) => (
          <div key={st.name}>
            <dt>{st.name}</dt>
            <dd>× {st.qty}</dd>
          </div>
        ))}
        {placed.sheets.map((st) => (
          <div key={st.name}>
            <dt>{st.name}</dt>
            <dd>× {st.qty}</dd>
          </div>
        ))}
        <div>
          <dt>Nhận hàng</dt>
          <dd>{placed.delivery}</dd>
        </div>
        <div>
          <dt>Thanh toán</dt>
          <dd>{placed.payment}</dd>
        </div>
        <div>
          <dt>Phí vận chuyển</dt>
          <dd>{shipText(t)}</dd>
        </div>
        {t.discount > 0 && (
          <div>
            <dt>Giảm giá</dt>
            <dd>−{vnd(t.discount)}</dd>
          </div>
        )}
        <div className="tee-placed-total">
          <dt>Tổng cộng</dt>
          <dd>{vnd(t.total)}</dd>
        </div>
      </dl>
      <div className="tee-actions">
        <Link
          to={`/don-hang/${placed.code}?k=${encodeURIComponent(placed.key ?? '')}`}
          className="btn btn-glass"
        >
          Theo dõi đơn
        </Link>
        <button type="button" className="btn btn-brand" onClick={onAgain}>
          Đặt thêm đơn
        </button>
      </div>
    </div>
  )
}
