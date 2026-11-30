import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { createOrder, uploadSticker } from '../api.js'
import { CHOICES, tierOf } from '../data/combos.js'
import { A4, PRODUCTS, contentsOf, printArea, productFor } from '../data/products.js'
import {
  DELIVERY,
  PAYMENTS,
  PRICING,
  PROVINCES,
  STUDIO,
  choicesOf,
  findVoucher,
  priceOf,
  quote,
  shipFee,
  vnd,
} from '../data/pricing.js'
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
import { ANYWEAR_PRIVACY_URL, anywearEnabled, useAnywearTryOn } from '../data/anywear.js'
import CustomStickers from '../components/CustomStickers.jsx'
import { AddressCard } from '../components/AddressBox.jsx'
import { PHONE_RE, addressErrors, loadSavedAddress } from '../data/address.js'

// Trang đặt hàng áo hoặc túi (trắng) trong bộ kit cơ bản – in chuyển nhiệt (Combo 1 / Combo 2).
// Tên + giá, ảnh món (xem mặt trước / mặt sau, tự xếp thử sticker của bộ đang chọn) rồi 5 bước đánh số:
// 1 Chọn combo → 2 Size & số lượng → 3 Chọn sticker (Combo 1: 1 trong 3 cách; Combo 2: bộ đi kèm; kèm tấm
// mua thêm A5 / A4) → 4 Thiết kế của bạn (Phối thử, Live mặc thử) → 5 Nhận hàng & thanh toán → Đặt hàng.
// Điện thoại: thanh dính đáy với tạm tính và việc tiếp theo.
// Sticker không tính tiền riêng; phí giao theo tỉnh (xem data/pricing.js).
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

function validate({ size }) {
  const e = {}
  if (!size) e.size = 'Chọn size.'
  return e
}

// Xếp thử tối đa 4 sticker của một bộ lên mặt trước, trong khung in A4, đúng cỡ in thật, không chồng lên nhau và
// (Combo 2) không chồng lên hoạ tiết in sẵn. Khung A4 chia lưới GRID ô; mask: ô đã có hoạ tiết (1) / trống (0).
// seed đổi khi bấm "Tự xếp lại".
const GRID = { cols: 42, rows: 60 }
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

const cap = (t) => `${t[0].toUpperCase()}${t.slice(1)}`
// Thẻ combo: một dòng ngắn + tối đa 2 ý không lặp lại (giá nói một lần ở đầu bước nếu hai combo cùng giá)
function comboCard(c, productKey, unit) {
  if (choicesOf(c.slug).length)
    return {
      line: `${cap(unit)} trắng trơn, sticker do bạn quyết định`,
      bullets: ['Tự vẽ, tải hình của bạn hoặc chọn 1 bộ sticker của shop', 'Hình tự tạo đã gồm trong giá'],
    }
  if (c.patterned)
    return {
      line: `${cap(unit)} in sẵn hoạ tiết đen trắng + 1 bộ sticker`,
      bullets: [
        `Chọn ${setsFor(c.slug)
          .map((st) => st.name)
          .join(' hoặc ')}`,
        'Hoạ tiết in sẵn đổi theo bộ bạn chọn',
      ],
    }
  return { line: c.tagline, bullets: contentsOf(c, productKey).slice(0, 2) }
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

export default function OrderPage({ combos, combo, productKey, products, onProduct, user }) {
  const [, setSearchParams] = useSearchParams()
  const tier = tierOf(combo)
  const product = productFor(PRODUCTS[productKey], combo)
  const hasSizes = product.sizes.length > 1
  const unit = product.unit
  const tabs = ['Mô tả', hasSizes ? 'Bảng size' : 'Kích thước', 'Bảo quản']
  const uid = useId()
  const choices = choicesOf(combo.slug) // Combo 1: 3 cách làm sticker, chọn đúng 1
  const comboSets = setsFor(combo.slug) // bộ sticker của combo này

  const [sizeOpen, setSizeOpen] = useState(false)
  const [sizeChoice, setSize] = useState(null)
  // Đổi áo ↔ túi ngay trên trang: size cũ không hợp lệ thì phải chọn lại, túi chỉ có một size
  const size = hasSizes ? (product.sizes.includes(sizeChoice) ? sizeChoice : null) : product.sizes[0]
  const color = product.colors[0] // áo và túi đều màu trắng
  const [qty, setQty] = useState(1)
  const [sets, setSets] = useState({}) // bộ sticker đi kèm đã chọn (Combo 1): { [key]: số bộ }
  const [sheets, setSheets] = useState({}) // tấm sticker mua thêm: { a5, a4 }
  // Combo 2: nội dung tấm mua thêm theo khổ: 'combo' (bộ đi kèm) hoặc khoá một bộ sticker của shop
  const [sheetSets, setSheetSets] = useState({})
  const [choiceKey, setChoice] = useState(null) // cách làm sticker của Combo 1
  const [side, setSide] = useState('front') // mặt đang xem
  // địa chỉ đã lưu trên máy này (Lưu cho lần sau) điền sẵn; tài khoản đăng nhập điền tên / SĐT còn trống
  const [saved] = useState(loadSavedAddress)
  const [customer, setCustomer] = useState(() => ({
    ...EMPTY_CUSTOMER,
    name: saved?.name || user?.name || '',
    phone: saved?.phone || user?.phone || '',
    address: saved?.address || '',
  }))
  const [delivery, setDelivery] = useState('giao-hang')
  const [province, setProvince] = useState(() =>
    PROVINCES.some((p) => p.key === saved?.province) ? saved.province : ''
  )
  const [addrOpen, setAddrOpen] = useState(false) // hộp địa chỉ đang mở: ẩn thanh dính đáy
  const [geo, setGeo] = useState(null) // nơi nhận khách ghim trên bản đồ (miễn phí giao gần studio)
  const [payment, setPayment] = useState('cod')
  const [voucherInput, setVoucherInput] = useState('')
  const [voucher, setVoucher] = useState(null)
  const [voucherMsg, setVoucherMsg] = useState(null) // { type: 'ok' | 'error', text }
  const [voucherOpen, setVoucherOpen] = useState(false) // ô mã giảm giá mở sau "Có mã giảm giá?"
  const [shuffle, setShuffle] = useState(0) // "Tự xếp lại" ảnh xếp thử
  const [zoomSet, setZoomSet] = useState(null) // bộ sticker đang phóng to xem cả tấm
  const [errors, setErrors] = useState({})
  const [designs, setDesigns] = useState(() => loadDesigns(tier.key))
  const [frames, setFramesAll] = useState(() => loadFrames(tier.key))
  const [studio, setStudio] = useState(false)
  const [live, setLive] = useState(false) // live mặc thử áo bằng camera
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
    if (placed) placedRef.current?.focus()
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
  const q = quote({ product: productKey, combo: combo.slug, qty, sheets, delivery, province, voucher, geo })
  const nearStudio = delivery === 'giao-hang' && province === STUDIO.province // hiện ô ghim vị trí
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
  // Combo 2: áo / túi in sẵn hoạ tiết theo bộ sticker đi kèm (Bộ Ăn vặt → xe đẩy, Bộ Giáng sinh → cây thông)
  const patternArt = patternFor(combo, productKey, setKey)
  // Live mặc thử áo: Anywear (AI của Decart) nếu nạp được widget, không thì áo 3D tự làm
  const tryOn = useAnywearTryOn({
    enabled: productKey === 'ao',
    hasDesign: !!patternArt || sideItems('front').length > 0,
    makeImage: () =>
      renderMockup(exportRefs.front.current.querySelector('.tee-visual'), sideItems('front'), 1000, {
        baseSrc: product.cutout,
        type: 'image/jpeg',
        quality: 0.9,
      }),
    onFallback: () => setLive(true),
  })
  const v = findVoucher(voucher)
  const visual = { productKey, color, pattern: combo.patterned, patternArt }

  // Ảnh món tự xếp thử 4 sticker của bộ đang chọn khi khách chưa phối (chỉ để xem, không vào đơn;
  // mở Phối thử thì các sticker này thành bản phối để khách sửa / giữ)
  const previewSet = setKey ? comboSets.find((st) => st.key === setKey) : null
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

  // Bước 3 (Combo 1): đã chọn gì trong trang thiết kế
  const methodStatus = pickSet
    ? chosenSets[0]
      ? `Đã chọn ${chosenSets[0].name}`
      : 'Chưa chọn bộ sticker'
    : allowUpload
      ? myActive.length
        ? `Đã tải ${myActive.length} hình`
        : 'Chưa có hình nào'
      : allowDraw
        ? myActive.length
          ? `Đã vẽ ${myActive.length} hình`
          : 'Chưa có hình vẽ'
        : ''
  const methodHint = pickSet
    ? `Chọn bộ và xếp sticker trong trang thiết kế${qty > 1 ? `, mỗi ${unit} kèm 1 bộ` : ''}.`
    : allowUpload
      ? 'Tải hình lên và xếp lên ' + unit + ' trong trang thiết kế.'
      : 'Vẽ thẳng lên ' + unit + ' trong trang thiết kế.'

  // Dấu ✓ của từng bước
  const samePrice = new Set(combos.map((c) => priceOf(productKey, c.slug))).size === 1
  const stickerDone = choices.length
    ? !!choice && (!pickSet || !!setKey) && (!(allowDraw || allowUpload) || myDone.length > 0)
    : !!setKey
  const checkoutDone =
    !!customer.name.trim() &&
    PHONE_RE.test(customer.phone.replace(/\s/g, '')) &&
    (delivery === 'studio' || (!!province && !!customer.address.trim()))

  // Thanh dính đáy (điện thoại) ẩn khi nút Đặt hàng thật đang hiện trên màn hình
  const actionsRef = useRef(null)
  const [actionsVisible, setActionsVisible] = useState(false)
  useEffect(() => {
    const el = actionsRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setActionsVisible(e.isIntersecting), { threshold: 0.2 })
    io.observe(el)
    return () => io.disconnect()
  }, [placed])

  // Combo lưu trên URL (?combo=combo-2), combo đầu tiên của gói thì để URL gọn
  function pickCombo(slug) {
    setSearchParams(slug === combos[0].slug ? {} : { combo: slug }, {
      replace: true,
      state: { keepScroll: true },
    })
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
    const e = validate({ size })
    const addrErr = addressErrors({ ...customer, province }, delivery)
    if (Object.keys(addrErr).length)
      e.addr =
        Object.values(addrErr).length > 1
          ? delivery === 'giao-hang'
            ? 'Thêm địa chỉ nhận hàng (họ tên, số điện thoại, tỉnh, địa chỉ) để đặt hàng.'
            : 'Thêm người nhận (họ tên, số điện thoại) để đặt hàng.'
          : Object.values(addrErr)[0]
    if (choices.length && !choice) e.choice = `${combo.name}: chọn 1 trong 3 cách làm sticker.`
    else if (pickSet && !setsQty) e.choice = 'Chọn 1 bộ sticker có sẵn trong trang thiết kế.'
    else if (allowDraw && !myDone.length) e.choice = 'Vẽ ít nhất 1 hình trong trang thiết kế.'
    else if (allowUpload && !myDone.length) e.choice = 'Tải lên ít nhất 1 hình trong trang thiết kế.'
    if (needsWaiver && !waiverOk) e.waiver = 'Hãy tick đồng ý và ghi họ tên để ký cam kết.'
    setErrors(e)
    setSubmitError(null)
    const first = ['size', 'choice', 'waiver', 'addr'].find((k) => e[k])
    if (first) {
      // cuộn tới và đặt con trỏ vào ô / nút đầu tiên còn thiếu
      // đã chọn cách làm mà còn thiếu: trỏ về nút Vào trang thiết kế
      const el = document.getElementById(
        first === 'choice' && choice ? `${uid}-choice-go` : `${uid}-${first}`
      )
      const target = el?.matches('input, select, textarea, button')
        ? el
        : el?.querySelector('input, select, textarea, button')
      ;(target ?? el)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      target?.focus({ preventScroll: true })
      return
    }
    setBusy(true)
    try {
      // Ảnh mockup mặt trước / mặt sau kèm sticker gửi kèm đơn để studio biết vị trí ép (lỗi vẫn đặt hàng được)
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
        province: delivery === 'giao-hang' ? province : undefined,
        geo: nearStudio && geo ? geo : undefined,
        payment,
        voucher,
        customer: { ...customer, phone: customer.phone.replace(/\s/g, '') },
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
        delivery:
          DELIVERY.find((d) => d.key === delivery).label +
          (delivery === 'giao-hang' ? ` · ${PROVINCES.find((p) => p.key === province)?.name}` : ''),
        payment: PAYMENTS.find((p) => p.key === payment).label,
        phone: customer.phone,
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

  // Phí giao: chọn tỉnh rồi thì nói đúng phí tới tỉnh đó, chưa chọn thì chỉ nói phí theo tỉnh
  const provinceName = PROVINCES.find((p) => p.key === province)?.name
  const shipText = !province
    ? `Phí theo tỉnh, chọn tỉnh bên dưới. Miễn phí cho đơn từ ${vnd(PRICING.freeShipFrom)}.`
    : q.shipping === 0
      ? `Giao tới ${provinceName}: miễn phí cho đơn này.`
      : `Giao tới ${provinceName}: ${vnd(shipFee(province))}. Miễn phí cho đơn từ ${vnd(PRICING.freeShipFrom)}.`

  return (
    <div className="page product tee-page">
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
          <p className="pp-combo-tag">{combo.name}</p>
          <h1 className="pp-title">{product.title}</h1>
          <p className="pp-price">
            {vnd(q.unit)} <small>/ {unit}</small>
            <span className="pp-price-tag">Đã gồm sticker</span>
          </p>
          <p className="pp-blurb">{product.blurb}</p>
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
            {productKey === 'ao' && (
              <button
                type="button"
                className="pp-try"
                onClick={() => tryOn.start()}
                disabled={tryOn.busy}
                title={anywearEnabled ? 'Live mặc thử do Anywear của Decart cung cấp' : undefined}
              >
                <CameraIcon />
                {tryOn.busy ? 'Đang mở…' : 'Thử mặc'}
              </button>
            )}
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
          {placed ? (
            <OrderPlaced placed={placed} panelRef={placedRef} onAgain={() => setPlaced(null)} />
          ) : (
            <>
              {/* 1. Chọn combo */}
              <Step
                n={1}
                title="Chọn combo"
                done
                note={samePrice ? `Hai combo cùng giá ${vnd(q.unit)} / ${unit}` : null}
              >
                <div className="tee-combos" role="radiogroup" aria-label="Combo">
                  {combos.map((c) => {
                    const card = comboCard(c, productKey, unit)
                    return (
                      <label key={c.slug} className="tee-combo">
                        <input
                          type="radio"
                          name={`${uid}-combo`}
                          value={c.slug}
                          checked={c.slug === combo.slug}
                          onChange={() => pickCombo(c.slug)}
                        />
                        <span className="tee-combo-head">
                          <strong>{c.name}</strong>
                          {!samePrice && <span>{vnd(priceOf(productKey, c.slug) ?? 0)}</span>}
                        </span>
                        <span className="tee-combo-tag">{card.line}</span>
                        <ul>
                          {card.bullets.map((it) => (
                            <li key={it}>{it}</li>
                          ))}
                        </ul>
                      </label>
                    )
                  })}
                </div>
              </Step>

              {/* 2. Size & số lượng */}
              <Step n={2} title={hasSizes ? 'Size & số lượng' : 'Số lượng'} done={!hasSizes || !!size}>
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

              {/* 3. Chọn sticker: Combo 1 chọn 1 trong 3 cách; Combo 2 chọn bộ đi kèm. Kèm tấm mua thêm */}
              <Step
                n={3}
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
                    {/* Chọn cách xong: chỉ một nút vào trang thiết kế; tải hình / chọn bộ làm trong đó */}
                    {choice ? (
                      <div className={`tee-method${errors.choice ? ' has-error' : ''}`}>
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
                          Vào trang thiết kế
                        </button>
                      </div>
                    ) : null}
                    {errors.choice && (
                      <p className="field-err" id={`${uid}-choice-err`}>
                        {errors.choice}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <SetPicker sets={comboSets} value={setKey} onPick={chooseOneSet} onZoom={setZoomSet} />
                    {combos.some((c) => choicesOf(c.slug).length) && (
                      <p className="kit-upload-off">
                        Muốn tự vẽ hay in hình của riêng bạn?{' '}
                        <button
                          type="button"
                          className="link"
                          onClick={() => pickCombo(combos.find((c) => choicesOf(c.slug).length).slug)}
                        >
                          Chọn Combo 1
                        </button>
                      </p>
                    )}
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
                        : 'In lại nội dung bạn chọn ở trên trên khổ A5 / A4.'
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

              {/* 4. Thiết kế của bạn: Phối thử + Live mặc thử */}
              <Step n={4} title="Thiết kế của bạn" done={visibleDesign.length > 0} note="không bắt buộc">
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
                        <span>Studio ép đúng vị trí bạn xếp.</span>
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
                          {allowDraw
                            ? `Bấm “Vào trang thiết kế” ở bước 3 để vẽ lên ${unit}.`
                            : allowUpload
                              ? `Bấm “Vào trang thiết kế” ở bước 3 để đặt hình của bạn lên ${unit}.`
                              : setKey
                                ? `Xếp sticker ${chosenSets[0]?.name ?? ''} lên ${unit}, xem trước khi đặt.`
                                : `Chọn cách làm sticker ở bước 3 rồi xếp lên ${unit}.`}
                        </span>
                      </p>
                      {!choices.length && (
                        <button type="button" className="btn btn-dark" onClick={openStudio}>
                          Mở Phối thử
                        </button>
                      )}
                    </div>
                  )}
                  {productKey === 'ao' && (
                    <div className="tee-live-row">
                      <button
                        type="button"
                        className="btn btn-glass btn-sm tee-live"
                        onClick={() => tryOn.start()}
                        disabled={tryOn.busy}
                        aria-busy={tryOn.busy}
                      >
                        <CameraIcon />
                        {tryOn.busy ? 'Đang mở phòng thử…' : 'Live mặc thử áo'}
                      </button>
                      {anywearEnabled && (
                        <p className="tee-live-note">
                          Live mặc thử do Anywear của Decart cung cấp: hình camera được xử lý trên máy chủ
                          Decart trong lúc thử.{' '}
                          <a href={ANYWEAR_PRIVACY_URL} target="_blank" rel="noopener noreferrer">
                            Chính sách riêng tư của Decart
                          </a>
                        </p>
                      )}
                      {tryOn.notice && (
                        <p className="auth-status error" role="alert">
                          {tryOn.notice}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </Step>

              {/* 5. Nhận hàng & thanh toán */}
              <Step n={5} title="Nhận hàng & thanh toán" id={`${uid}-pay`} done={checkoutDone}>
                <fieldset className="tee-fieldset">
                  <legend className="opt-label">Hình thức nhận</legend>
                  <div className="tee-radios">
                    {DELIVERY.map((d) => (
                      <label key={d.key} className="tee-radio">
                        <input
                          type="radio"
                          name={`${uid}-delivery`}
                          checked={delivery === d.key}
                          onChange={() => {
                            setDelivery(d.key)
                            if (errors.addr) setErrors((e) => ({ ...e, addr: undefined }))
                          }}
                        />
                        <span>
                          {d.label}
                          <small>{d.key === 'giao-hang' ? shipText : 'Không tính phí giao.'}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                {/* Địa chỉ nhận hàng / người nhận: ô tóm tắt, bấm mở hộp nhập riêng */}
                <AddressCard
                  id={`${uid}-addr`}
                  value={{ ...customer, province, geo }}
                  delivery={delivery}
                  error={errors.addr}
                  quoteFor={(prov, g) =>
                    quote({
                      product: productKey,
                      combo: combo.slug,
                      qty,
                      sheets,
                      delivery,
                      province: prov,
                      voucher,
                      geo: g,
                    })
                  }
                  onOpenChange={setAddrOpen}
                  onSave={(v) => {
                    setCustomer((c) => ({ ...c, name: v.name, phone: v.phone, address: v.address }))
                    setProvince(v.province)
                    setGeo(v.province === STUDIO.province ? (v.geo ?? null) : null)
                    setErrors((e) => ({ ...e, addr: undefined }))
                  }}
                />

                <div className="tee-fieldset">
                  {field('note', 'Ghi chú cho shop (không bắt buộc)', { as: 'textarea', rows: 2 })}
                </div>

                <fieldset className="tee-fieldset">
                  <legend className="opt-label">Thanh toán</legend>
                  <div className="tee-radios">
                    {PAYMENTS.map((p) => (
                      <label key={p.key} className="tee-radio">
                        <input
                          type="radio"
                          name={`${uid}-payment`}
                          checked={payment === p.key}
                          onChange={() => setPayment(p.key)}
                        />
                        <span>
                          {p.label}
                          <small>{p.hint}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>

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
                        </th>
                        <td>
                          {q.shippingPending
                            ? 'Chọn tỉnh'
                            : q.nearby
                              ? `Miễn phí (trong ${PRICING.freeShipRadiusKm} km)`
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
                          Tổng cộng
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

                <div className="tee-actions tee-actions-single" ref={actionsRef}>
                  <button
                    type="button"
                    className="btn btn-brand btn-block"
                    onClick={placeOrder}
                    disabled={busy || !!blockReason}
                    aria-describedby={blockReason ? `${uid}-block` : undefined}
                  >
                    {busy ? 'Đang gửi đơn…' : `Đặt hàng · ${vnd(q.total)}`}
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
              </Step>
            </>
          )}
        </div>
      </div>

      {/* Điện thoại: thanh dính đáy với tạm tính và việc tiếp theo; ẩn khi nút Đặt hàng thật đang hiện */}
      {!placed && !addrOpen && (
        <div
          className={`tee-mbar${actionsVisible ? ' is-hidden' : ''}`}
          aria-hidden={actionsVisible || undefined}
        >
          <p>
            <small>Tạm tính</small>
            <strong>{vnd(q.total)}</strong>
          </p>
          {visibleDesign.length > 0 ? (
            <button
              type="button"
              className="btn btn-brand"
              tabIndex={actionsVisible ? -1 : undefined}
              onClick={placeOrder}
              disabled={busy || !!blockReason}
            >
              Đặt hàng
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-brand"
              tabIndex={actionsVisible ? -1 : undefined}
              onClick={openStudio}
            >
              Phối thử
            </button>
          )}
        </div>
      )}

      {/* ---------- Tab thông tin ---------- */}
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
          {tab === 0 && (
            <p>
              {product.blurb} Sticker in chuyển nhiệt bám chắc lên vải, không bong khi mặc và giặt đúng cách.
            </p>
          )}
          {tab === 1 && <SizeChart chart={product.sizeChart} />}
          {tab === 2 && (
            <ul className="care-list">
              <li>Lộn trái khi giặt để bảo vệ hình in.</li>
              <li>Giặt bằng nước lạnh, không dùng chất tẩy mạnh.</li>
              <li>Không ủi trực tiếp lên hình in.</li>
            </ul>
          )}
        </div>
      </section>

      {/* Khối ẩn để xuất mockup PNG từng mặt gửi kèm đơn */}
      <div className="studio-export" aria-hidden="true">
        {SIDES.map(([k]) => (
          <div key={k} ref={exportRefs[k]}>
            <ProductVisual {...visual} side={k} design={visibleDesign} />
          </div>
        ))}
      </div>

      {live && (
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
          products={products}
          onProduct={onProduct}
          combos={combos}
          combo={combo}
          onCombo={pickCombo}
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
          onLive={tryOn.start}
          liveBusy={tryOn.busy}
          liveNotice={tryOn.notice}
          onOrder={() => {
            setStudio(false)
            setTimeout(
              () => document.getElementById(`${uid}-pay`)?.scrollIntoView({ behavior: 'smooth' }),
              60
            )
          }}
          onClose={() => setStudio(false)}
        />
      )}
      {zoomSet && <SheetZoom set={zoomSet} onClose={() => setZoomSet(null)} />}
    </div>
  )
}

// Một bước đặt hàng: số thứ tự (xong thì thành ✓) + tiêu đề viết thường
function Step({ n, title, done, note, id, children }) {
  const hid = useId()
  return (
    <section className={`tee-step${done ? ' is-done' : ''}`} id={id} aria-labelledby={hid}>
      <h2 className="tee-step-h" id={hid}>
        <span className={`tee-step-no n-${n}`} aria-hidden="true">
          {done ? '✓' : n}
        </span>
        <span>
          {title}
          {done && <span className="sr-only"> (đã xong)</span>}
        </span>
        {note && <small>{note}</small>}
      </h2>
      <div className="tee-step-body">{children}</div>
    </section>
  )
}

const CameraIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path
      d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 100-8 4 4 0 000 8z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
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
          <circle cx="50" cy="12" r="4" fill="var(--tl-yellow)" />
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

// Chọn 1 bộ sticker của shop: mỗi thẻ là ảnh xem trước cả tấm A4 của bộ; nút kính lúp để xem to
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
            <span className="tee-set-sheets">
              {st.sheets.map((sh, i) => (
                <img
                  key={sh.src}
                  className="tee-set-sheet"
                  src={sh.src}
                  alt={st.sheets.length > 1 ? `${st.name}, tấm ${i + 1}` : `Cả tấm ${st.name}`}
                  width="700"
                  height={Math.round((700 * sh.h) / sh.w)}
                  style={{ aspectRatio: `${sh.w} / ${sh.h}` }}
                  loading="lazy"
                  draggable={false}
                />
              ))}
            </span>
            <span className="tee-set-name">{st.name}</span>
            <span className="tee-set-price">
              {st.stickers.length} sticker ·{' '}
              {st.sheets.length > 1
                ? `${st.sheets.length} tấm ${paperOf(st.sheet)}`
                : `tấm ${paperOf(st.sheet)}`}
            </span>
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

const cm = (v) => v.toFixed(1).replace('.', ',')
// Xem to cả tấm A4 của một bộ, kèm cỡ in thật của từng sticker
function SheetZoom({ set, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog ref={ref} className="sheet-zoom" aria-label={`${set.name}, cả tấm A4`} onClose={onClose}>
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

function OrderPlaced({ placed, panelRef, onAgain }) {
  const t = placed.totals
  const access = useMemo(() => ({ k: placed.key }), [placed.key])
  return (
    <div className="tee-placed" ref={panelRef} tabIndex={-1} role="status">
      <Sticker shape="star" color="var(--sun)" className="tee-placed-star" style={{ width: 56 }} />
      <p className="eyebrow">Đặt hàng thành công</p>
      <h2 className="display-sm">
        Mã đơn <em>{placed.code}</em>
      </h2>
      <p className="tee-placed-sub">
        Studio sẽ liên hệ số {placed.phone} để xác nhận đơn. Lưu lại{' '}
        <Link to={`/don-hang/${placed.code}?k=${encodeURIComponent(placed.key ?? '')}`}>
          link theo dõi đơn
        </Link>{' '}
        để xem trạng thái và thanh toán bất cứ lúc nào.
      </p>
      {placed.pay && <PaymentBox code={placed.code} access={access} pay={placed.pay} />}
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
          <dd>
            {t.nearby
              ? `Miễn phí (trong ${PRICING.freeShipRadiusKm} km)`
              : t.shipping === 0
                ? 'Miễn phí'
                : vnd(t.shipping)}
          </dd>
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
