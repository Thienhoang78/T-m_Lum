import { connectDB } from '@/lib/mongodb'
import { getSessionUserId } from '@/lib/auth'
import {
  CHECKOUT_PAYMENTS,
  DELIVERY,
  PATTERN_COLOR,
  PRICING,
  PRODUCT_RULES,
  STICKER_SETS,
  allowsUploads,
  artSetOf,
  setsForCombo,
  choicesOf,
  findVoucher,
  priceOf,
  provinceOf,
  quote,
} from '@/lib/pricing'
import { formatAddress, parseAddress } from '@/lib/address'
import { WAIVER_VERSION, waiverText } from '@/lib/consent'
import Combo from '@/models/Combo'
import Order from '@/models/Order'
import Upload from '@/models/Upload'
import mongoose from 'mongoose'
import { randomBytes } from 'node:crypto'
import { upsertFromOrder } from '@/lib/customers'
import { paymentInfo } from '@/lib/payments'

const PHONE_RE = /^0\d{9}$/
const SHAPES = ['star', 'heart', 'bolt', 'flower', 'smile', 'blob']
const MAX_CUSTOM = 5
const bad = (error) => Response.json({ error }, { status: 400 })
const int = (v) => (Number.isInteger(v) ? v : NaN)
const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const num = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0))

function orderCode() {
  const d = new Date()
  const ymd = [d.getFullYear() % 100, d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0'))
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0')
  return `TL-${ymd.join('')}-${rand}`
}

// Đặt áo hoặc túi theo bộ kit cơ bản (Combo 1, 2). Giá luôn tính lại ở server, không tin số tiền từ trình duyệt.
// Bộ kit cao cấp in lụa (premium) đã ngừng bán: đơn mới bị từ chối, đơn cũ giữ nguyên.
export async function POST(req) {
  const b = await req.json().catch(() => null)
  if (!b) return bad('Dữ liệu đơn hàng không hợp lệ.')

  if (b.combo === 'premium') return bad('Bộ kit cao cấp in lụa đã ngừng bán.')
  const rules = PRODUCT_RULES[b.product]
  if (!rules) return bad('Món hàng không hợp lệ.')
  if (!Object.values(PRICING.items).some((m) => b.combo in m)) return bad('Combo không còn bán.')
  if (priceOf(b.product, b.combo) == null) return bad(`Gói này không có ${rules.name.toLowerCase()}.`)
  if (!rules.sizes.includes(b.size)) return bad('Vui lòng chọn size.')
  const qty = int(b.qty)
  if (!(qty >= 1 && qty <= 999)) return bad('Số lượng từ 1 đến 999.')
  if (!(b.delivery in DELIVERY)) return bad('Chọn hình thức nhận hàng.')
  if (b.payment === 'cod')
    return bad('Studio không nhận thanh toán khi nhận hàng (COD), vui lòng chọn chuyển khoản.')
  if (!CHECKOUT_PAYMENTS.includes(b.payment)) return bad('Chọn phương thức thanh toán.')

  // Giao tận nơi: địa chỉ có cấu trúc như sổ địa chỉ (người nhận, tỉnh → phường / xã → số nhà, vị trí ghim;
  // ở tỉnh của studio bắt buộc ghim vì phí giao tính theo khoảng cách). Nhận tại studio: chỉ cần tên + số điện thoại.
  let addr = null
  if (b.delivery === 'giao-hang') {
    const r = parseAddress({ ...b.customer, province: b.province, geo: b.geo })
    if (r.error) return bad(r.error)
    addr = r.value
  }
  const name = addr?.name ?? str(b.customer?.name, 80)
  const phone = addr?.phone ?? str(b.customer?.phone, 20).replace(/\s/g, '')
  if (!name) return bad('Vui lòng nhập họ tên người nhận.')
  if (!PHONE_RE.test(phone)) return bad('Số điện thoại gồm 10 số, bắt đầu bằng 0.')
  const province = addr ? provinceOf(addr.province) : null

  // Tấm sticker A5 / A4 mua thêm
  const sheets = {}
  for (const k of Object.keys(PRICING.sheets)) {
    const n = b.sheets?.[k] == null ? 0 : int(b.sheets[k])
    if (!(n >= 0 && n <= PRICING.maxSheets)) return bad(`Số tấm sticker từ 0 đến ${PRICING.maxSheets}.`)
    if (n) sheets[k] = n
  }

  const voucher = b.voucher ? str(b.voucher, 30).toUpperCase() : null
  if (voucher && !findVoucher(voucher)) return bad('Mã giảm giá không tồn tại.')

  await connectDB()
  const combo = await Combo.findOne({ slug: b.combo, active: true }).lean()
  if (!combo) return bad('Combo không còn bán.')
  if (combo.products?.length && !combo.products.includes(b.product))
    return bad(`Gói này không có ${rules.name.toLowerCase()}.`)
  const colors = combo.patterned ? [PATTERN_COLOR] : rules.colors
  const color = b.color ?? colors[0]
  if (!colors.includes(color)) return bad('Màu không hợp lệ.')

  // Bộ sticker: chọn được nhiều bộ, mỗi bộ một số lượng (vẫn nhận kiểu cũ stickerSet + stickerQty)
  const wanted = Array.isArray(b.stickerSets)
    ? b.stickerSets
    : b.stickerSet
      ? [{ key: b.stickerSet, qty: b.stickerQty }]
      : []
  // Combo 1: khách chọn đúng 1 trong 3 cách làm sticker; Combo 2: kèm 1 bộ sticker của shop (khách chọn bộ)
  const choices = choicesOf(combo.slug)
  const choice = choices.length ? b.choice : null
  if (choices.length && !choices.includes(choice))
    return bad(`${combo.name}: chọn 1 trong 3 cách làm sticker (tự vẽ, tải hình hoặc bộ sticker có sẵn).`)
  if (!choices.length && b.choice) return bad(`${combo.name} đã kèm sẵn bộ sticker.`)
  if (wanted.length && choices.length && choice !== 'bo-sticker')
    return bad(`${combo.name} không chọn bộ sticker theo cách này.`)
  const comboSets = setsForCombo(combo.slug) // bộ sticker của combo này
  if (wanted.length > comboSets.length) return bad('Bộ sticker không hợp lệ.')
  const stickerSets = []
  for (const w of wanted) {
    if (!comboSets.includes(w?.key) || stickerSets.some((x) => x.key === w.key))
      return bad('Bộ sticker không hợp lệ.')
    const sq = int(w.qty)
    if (!(sq >= 1 && sq <= 999)) return bad('Số bộ sticker từ 1 đến 999.')
    stickerSets.push({ key: w.key, name: STICKER_SETS[w.key], qty: sq })
  }
  // Cách "bộ sticker có sẵn" (Combo 1) và bộ đi kèm Combo 2: 1 bộ, mỗi áo / túi 1 bộ
  // (Combo 2 không gửi bộ nào, như đơn từ trang cũ, thì studio chọn giúp)
  if (choice === 'bo-sticker' || (!choices.length && stickerSets.length)) {
    if (stickerSets.length !== 1) return bad('Chọn 1 bộ sticker có sẵn của shop.')
    if (stickerSets[0].qty > qty)
      return bad(`Mỗi ${rules.name.toLowerCase()} kèm 1 bộ sticker: tối đa ${qty} bộ.`)
  }

  // Combo 2: nội dung từng khổ tấm sticker mua thêm ('combo' = bộ đi kèm, hoặc một bộ của shop)
  const sheetSets = {}
  if (!choices.length)
    for (const k of Object.keys(sheets)) {
      const v = b.sheetSets?.[k] ?? 'combo'
      if (v !== 'combo' && !comboSets.includes(v)) return bad('Bộ sticker cho tấm mua thêm không hợp lệ.')
      sheetSets[k] = v
    }

  // Hình tự tạo (Combo 1): cách "tự vẽ" chỉ nhận hình vẽ, cách "tải hình" chỉ nhận hình tải lên; tối đa 5 hình,
  // bắt buộc ký cam kết bản quyền. Mỗi hình: { id, cut (bản đã tách nền), drawn (hình vẽ trong trình phối) }
  const picked = (Array.isArray(b.customStickers) ? b.customStickers : []).map((c) =>
    typeof c === 'string'
      ? { id: c, cut: false, drawn: false }
      : { id: c?.id, cut: c?.cut === true, drawn: c?.drawn === true }
  )
  if ((choice === 've' || choice === 'tai-len') && !picked.length)
    return bad(choice === 've' ? 'Hãy vẽ ít nhất 1 hình.' : 'Hãy tải lên ít nhất 1 hình của bạn.')
  if (picked.length && choice !== 've' && choice !== 'tai-len')
    return bad(`${combo.name} không nhận hình tự tạo theo cách này.`)
  if (picked.some((c) => c.drawn !== (choice === 've')))
    return bad(choice === 've' ? 'Cách tự vẽ chỉ nhận hình vẽ.' : 'Cách tải hình chỉ nhận hình tải lên.')
  const ids = picked.map((c) => c.id)
  let customStickers = []
  let waiver
  if (ids.length) {
    if (!allowsUploads(combo.slug)) return bad('Chỉ Combo 1 nhận hình bạn tự tải lên.')
    if (ids.length > MAX_CUSTOM) return bad(`Tối đa ${MAX_CUSTOM} sticker tự tải lên mỗi đơn.`)
    if (!ids.every((id) => mongoose.isValidObjectId(id)) || new Set(ids).size !== ids.length)
      return bad('Sticker tải lên không hợp lệ.')
    const files = await Upload.find({ _id: { $in: ids }, order: null }).lean()
    if (files.length !== ids.length) return bad('Có sticker tải lên đã hết hạn, vui lòng tải lại.')
    const signedName = str(b.waiver?.signedName, 80)
    if (b.waiver?.accepted !== true || !signedName)
      return bad('Cần đồng ý và ký tên vào cam kết bản quyền trước khi dùng sticker tự tải lên.')
    if (b.waiver?.version !== WAIVER_VERSION) return bad('Cam kết đã được cập nhật, vui lòng tải lại trang.')
    const byId = new Map(files.map((f) => [String(f._id), f]))
    customStickers = picked.map(({ id, cut, drawn }) => ({
      upload: id,
      name: byId.get(id).name,
      size: byId.get(id).size,
      cut,
      drawn,
    }))
    waiver = {
      accepted: true,
      signedName,
      version: WAIVER_VERSION,
      text: waiverText(),
      signedAt: new Date(),
      ip: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || undefined,
      userAgent: str(req.headers.get('user-agent') ?? '', 300) || undefined,
    }
  }

  const design = (Array.isArray(b.design) ? b.design : [])
    .slice(0, 30)
    .filter(
      (it) =>
        artSetOf(it?.art) ||
        SHAPES.includes(it?.shape) ||
        (Number.isInteger(it?.upload) && it.upload >= 0 && it.upload < customStickers.length)
    )
    .map((it) => ({
      side: it.side === 'back' ? 'back' : 'front',
      ...(artSetOf(it.art)
        ? { art: it.art, set: artSetOf(it.art) }
        : Number.isInteger(it.upload) && !SHAPES.includes(it.shape)
          ? { upload: it.upload }
          : {
              shape: it.shape,
              color: str(it.color, 40),
              label: str(it.label, 20),
              set: it.set in STICKER_SETS ? it.set : undefined,
            }),
      x: num(it.x, 0, 100),
      y: num(it.y, 0, 100),
      r: num(it.r, -180, 180),
      s: num(it.s, 1, 90), // sticker nhỏ nhất của bộ chỉ ~1,3 cm
    }))

  // Khung in khổ A4 từng mặt khách đã chọn khi phối: 'doc' (21 × 29,7 cm) hoặc 'ngang'
  const frameOf = (v) => (v === 'ngang' ? 'ngang' : 'doc')
  const printFrame = { front: frameOf(b.printFrame?.front), back: frameOf(b.printFrame?.back) }

  // Ảnh mockup mặt trước / mặt sau kèm sticker (đã tải lên qua /api/uploads) để studio xem bản phối của khách
  const previews = {}
  for (const key of ['preview', 'previewBack']) {
    const id = b[key]
    if (!id) continue
    if (!mongoose.isValidObjectId(id) || ids.includes(id) || Object.values(previews).includes(id))
      return bad('Ảnh xem trước không hợp lệ.')
    if (!(await Upload.exists({ _id: id, order: null })))
      return bad('Ảnh xem trước đã hết hạn, vui lòng đặt lại.')
    previews[key] = id
  }

  // Vị trí nhận hàng khách ghim trên bản đồ: khoảng cách tới studio (và phí giao) luôn tính lại ở đây
  const geo = addr?.geo ?? null
  const totals = quote({
    product: b.product,
    combo: b.combo,
    qty,
    sheets,
    delivery: b.delivery,
    province: province?.key,
    voucher,
    geo,
  })

  const doc = {
    user: (await getSessionUserId()) ?? undefined,
    combo: { slug: combo.slug, name: combo.name, tier: combo.tier, method: combo.method },
    product: b.product,
    color,
    size: b.size,
    qty,
    stickerSets,
    customStickers,
    waiver,
    choice: choice ?? undefined,
    sheets,
    sheetSets: Object.keys(sheetSets).length ? sheetSets : undefined,
    design,
    printFrame,
    ...previews,
    customer: {
      name,
      phone,
      province: province?.name ?? '',
      ward: addr?.wardName,
      wardCode: addr?.ward,
      street: addr?.street,
      address: addr ? formatAddress(addr, false) : '', // "số nhà, phường / xã" (tỉnh nằm ở province)
      note: str(b.customer?.note, 500),
    },
    delivery: b.delivery,
    deliveryGeo: geo ? { ...geo, km: totals.distanceKm } : undefined,
    payment: b.payment,
    voucher,
    totals,
  }

  // Mã đơn ngẫu nhiên, thử lại nếu trùng
  for (let i = 0; i < 5; i++) {
    try {
      const accessKey = randomBytes(18).toString('base64url') // cho link theo dõi đơn của khách
      const order = await Order.create({ ...doc, code: orderCode(), accessKey })
      // Gắn file vào đơn và bỏ hạn tự xoá
      const attach = [...ids, ...Object.values(previews)]
      if (attach.length)
        await Upload.updateMany(
          { _id: { $in: attach } },
          { $set: { order: order.code }, $unset: { expiresAt: '' } }
        )
      // CRM: tạo / cập nhật hồ sơ khách theo số điện thoại (lỗi ở đây không làm hỏng đơn đã lưu)
      await upsertFromOrder(order.toObject()).catch((err) => console.error('CRM upsertFromOrder', err))
      return Response.json(
        {
          code: order.code,
          key: accessKey,
          totals: order.totals,
          status: order.status,
          pay: await paymentInfo(order),
        },
        { status: 201 }
      )
    } catch (err) {
      if (err?.code !== 11000) throw err
    }
  }
  return Response.json({ error: 'Chưa tạo được mã đơn, thử lại sau.' }, { status: 500 })
}
