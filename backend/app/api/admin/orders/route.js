import { connectDB } from '@/lib/mongodb'
import { requireStaff } from '@/lib/admin'
import { ORDER_STATUSES, adminSummary } from '@/lib/orderView'
import { QR_METHODS } from '@/lib/payments'
import { escapeRe } from '@/lib/text'
import Order from '@/models/Order'

export const dynamic = 'force-dynamic'

const PAGE = 30

// Danh sách đơn cho trang quản lý.
// ?status=<trạng thái> ?pay=can-thu|da-thanh-toan|hoan-tien ?method=cod|qr ?q=<mã đơn / SĐT / tên> ?page=1
// Trả thêm counts: số đơn từng trạng thái theo các bộ lọc còn lại (cho hàng tab trạng thái).
export async function GET(req) {
  const { denied } = await requireStaff(req)
  if (denied) return denied
  const p = new URL(req.url).searchParams
  const base = {}
  const pay = p.get('pay')
  if (pay === 'can-thu') base.paymentStatus = { $nin: ['da-thanh-toan', 'hoan-tien'] }
  else if (pay === 'da-thanh-toan' || pay === 'hoan-tien') base.paymentStatus = pay
  if (p.get('method') === 'cod') base.payment = 'cod'
  else if (p.get('method') === 'qr') base.payment = { $in: QR_METHODS }
  const q = (p.get('q') ?? '').trim().slice(0, 60)
  if (q) {
    const digits = q.replace(/[\s.-]/g, '')
    if (/^tl/i.test(q)) base.code = new RegExp(`^${escapeRe(q.toUpperCase())}`)
    else if (/^\d{3,}$/.test(digits)) base['customer.phone'] = new RegExp(escapeRe(digits))
    else base['customer.name'] = new RegExp(escapeRe(q), 'i')
  }
  const filter = { ...base }
  const status = p.get('status')
  if (ORDER_STATUSES.includes(status)) filter.status = status
  else if (pay === 'can-thu') filter.status = { $ne: 'da-huy' } // đơn huỷ không còn phải thu
  const page = Math.max(1, Math.min(1000, parseInt(p.get('page') ?? '1', 10) || 1))

  await connectDB()
  const [items, total, byStatus] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * PAGE)
      .limit(PAGE)
      .lean(),
    Order.countDocuments(filter),
    Order.aggregate([{ $match: base }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
  ])
  return Response.json({
    items: items.map(adminSummary),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / PAGE)),
    counts: Object.fromEntries(byStatus.map((s) => [s._id, s.n])),
  })
}
