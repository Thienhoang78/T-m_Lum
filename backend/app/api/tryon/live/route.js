import { randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { connectDB } from '@/lib/mongodb'
import { getSessionUserId } from '@/lib/auth'
import { sniffImage } from '@/lib/image'
import { AnywearError, anywearKey, createLive } from '@/lib/anywear'
import TryOnLive from '@/models/TryOnLive'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Mặc thử AI (Anywear Studio, tính tiền theo giây). Giới hạn chi phí, chỉnh bằng biến môi trường của backend:
//   TRYON_MAX_SECONDS  độ dài một lượt, trang tự ngắt khi hết giờ (mặc định 30, 10–120)
//   TRYON_PER_DAY      số lượt mỗi khách mỗi ngày, theo tài khoản hoặc thiết bị (mặc định 2)
//   TRYON_SHOP_PER_DAY tổng số lượt cả shop mỗi ngày (mặc định 20)
// Ngày tính theo giờ Việt Nam. Chỉ lượt tạo được live mới bị trừ.
const DEVICE_COOKIE = 'tl_dev'
const MAX_BYTES = 2.5 * 1024 * 1024 // base64 phình thêm 1/3, vẫn dưới giới hạn 4 MB mỗi request của Anywear

const num = (v, d, lo, hi) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d
}
const limits = () => ({
  seconds: num(process.env.TRYON_MAX_SECONDS, 30, 10, 120),
  perDay: num(process.env.TRYON_PER_DAY, 2, 1, 100),
  shopPerDay: num(process.env.TRYON_SHOP_PER_DAY, 20, 1, 100000),
})
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
const fail = (status, code, error) => Response.json({ code, error }, { status })

// Khách: tài khoản đang đăng nhập, không thì mã thiết bị ngẫu nhiên trong cookie (tạo lần đầu)
async function whoOf() {
  const uid = await getSessionUserId()
  if (uid) return `u:${uid}`
  const jar = await cookies()
  let dev = jar.get(DEVICE_COOKIE)?.value
  if (!/^[\w-]{16,40}$/.test(dev ?? '')) {
    dev = randomBytes(16).toString('base64url')
    jar.set(DEVICE_COOKIE, dev, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    })
  }
  return `d:${dev}`
}

// Trang đặt hàng hỏi trước: có bật mặc thử AI không, mỗi lượt mấy giây, khách còn mấy lượt hôm nay
export async function GET() {
  const { seconds, perDay } = limits()
  if (!anywearKey()) return Response.json({ enabled: false, seconds, perDay, left: 0 })
  try {
    await connectDB()
    const used = await TryOnLive.countDocuments({ day: today(), who: await whoOf() })
    return Response.json({ enabled: true, seconds, perDay, left: Math.max(0, perDay - used) })
  } catch {
    return Response.json({ enabled: false, seconds, perDay, left: 0 })
  }
}

// Mở một lượt: multipart, trường "file" là ảnh mặt trước áo kèm bản phối (JPEG / PNG / WebP).
// Trả về những gì trình duyệt cần để vào phòng thử; khoá API không bao giờ rời server.
export async function POST(req) {
  if (!anywearKey()) return fail(503, 'off', 'Mặc thử AI chưa được bật.')
  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!file || typeof file === 'string') return fail(400, 'bad', 'Chưa có ảnh áo.')
  if (file.size > MAX_BYTES) return fail(400, 'bad', 'Ảnh áo quá lớn.')
  const data = Buffer.from(await file.arrayBuffer())
  const type = sniffImage(data)
  if (!type) return fail(400, 'bad', 'Ảnh áo phải là PNG, JPG hoặc WebP.')

  const { seconds, perDay, shopPerDay } = limits()
  await connectDB()
  const day = today()
  const who = await whoOf()
  const [used, shopUsed] = await Promise.all([
    TryOnLive.countDocuments({ day, who }),
    TryOnLive.countDocuments({ day }),
  ])
  if (used >= perDay)
    return fail(429, 'limit', `Hôm nay bạn đã dùng hết ${perDay} lượt mặc thử AI, mai quay lại nhé.`)
  if (shopUsed >= shopPerDay)
    return fail(429, 'shop-limit', 'Hôm nay phòng thử AI đã hết lượt, mai quay lại nhé.')

  let created
  try {
    created = await createLive(`data:${type};base64,${data.toString('base64')}`)
  } catch (e) {
    if (!(e instanceof AnywearError)) throw e
    if (e.status === 429 || e.status === 503)
      return fail(503, 'busy', 'Phòng thử AI đang bận, bạn thử lại sau ít phút nhé.')
    // hết credit, sai khoá...: ghi lại cho studio, khách dùng áo 3D
    console.error('[tryon] Anywear từ chối tạo live:', e.status, e.code, e.message)
    return fail(503, e.code === 'CreditInsufficient' ? 'credits' : 'error', 'Phòng thử AI tạm nghỉ.')
  }
  const { live, rtc, render_uid: renderUid, client_secret: clientSecret } = created ?? {}
  if (!live?.id || !rtc?.token || rtc.provider !== 'artc' || !renderUid || !clientSecret) {
    console.error('[tryon] Anywear trả về live không như mong đợi')
    return fail(503, 'error', 'Phòng thử AI tạm nghỉ.')
  }
  await TryOnLive.create({ liveId: live.id, who, day })
  return Response.json(
    {
      liveId: live.id,
      // tài khoản còn ít credit thì Anywear rút ngắn live
      seconds: Math.min(seconds, live.live_duration || seconds),
      token: rtc.token,
      renderUid,
      clientSecret,
      left: Math.max(0, perDay - used - 1),
    },
    { status: 201 }
  )
}
