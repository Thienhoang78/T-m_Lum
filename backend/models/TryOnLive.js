import mongoose from 'mongoose'

// Mỗi lượt mặc thử AI đã mở (live của Anywear Studio, tính tiền theo giây): đếm lượt theo khách và theo ngày để giới
// hạn chi phí (xem app/api/tryon/live). who: 'u:<mã tài khoản>' hoặc 'd:<mã thiết bị trong cookie>'.
// day: ngày theo giờ Việt Nam, vd. '2026-12-22'. Tự xoá sau 3 ngày.
const TryOnLiveSchema = new mongoose.Schema({
  liveId: String,
  who: { type: String, required: true },
  day: { type: String, required: true },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 3 },
})
TryOnLiveSchema.index({ day: 1, who: 1 })

export default mongoose.models.TryOnLive || mongoose.model('TryOnLive', TryOnLiveSchema)
