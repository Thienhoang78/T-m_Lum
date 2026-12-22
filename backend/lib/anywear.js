// Anywear Studio (https://anywear.studio/developers): live mặc thử áo bằng camera, AI vẽ lại người đang mặc đúng chiếc
// áo theo thời gian thực. Khoá API chỉ nằm ở server (ANYWEAR_API_KEY). Server tạo một "live" rồi đưa cho trình duyệt:
// mã vào kênh video (Alibaba Cloud RTC, mã một tham số), mã người dùng của luồng video đã thay áo (render_uid) và
// client_secret (10 phút) để trình duyệt tự nối WebSocket điều khiển. Tính 1 credit / giây kể từ lúc live bắt đầu,
// tối thiểu 10 giây, tối đa 120 giây; mỗi tài khoản chạy tối đa 2 live cùng lúc.
const BASE = 'https://api.anywear.studio'

export const anywearKey = () => (process.env.ANYWEAR_API_KEY ?? '').trim()

export class AnywearError extends Error {
  constructor(status, code, message, metadata) {
    super(message || `Anywear trả về lỗi ${status}`)
    this.status = status
    this.code = code ?? null
    this.metadata = metadata ?? {}
  }
}

// imageUrl: link http(s) hoặc data:image/...;base64 (cả request dưới 4 MB)
export async function createLive(imageUrl) {
  let res
  try {
    res = await fetch(`${BASE}/live/s_editing/realtime`, {
      method: 'POST',
      headers: { Authorization: anywearKey(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_url: imageUrl, editing_type: 'virtual_tryon', resolution: '720p' }),
      signal: AbortSignal.timeout(20000),
    })
  } catch {
    throw new AnywearError(503, 'NETWORK', 'Không kết nối được Anywear')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new AnywearError(res.status, data?.reason ?? data?.code, data?.message, data?.metadata)
  return data
}
