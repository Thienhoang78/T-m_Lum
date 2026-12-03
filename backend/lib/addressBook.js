import mongoose from 'mongoose'
import { connectDB } from './mongodb'
import { getSessionUserId } from './auth'
import { publicAddress } from './address'
import User from '@/models/User'

// Sổ địa chỉ của tài khoản đang đăng nhập (api/addresses). Ghi bằng lệnh cập nhật trực tiếp trên mảng addresses
// (không lưu lại cả tài khoản) để không đụng tới mật khẩu và các trường khác.

export const unauthorized = () =>
  Response.json({ error: 'Hãy đăng nhập để dùng sổ địa chỉ.' }, { status: 401 })

// id tài khoản đang đăng nhập (đã nối DB), hoặc null
export async function sessionUser() {
  const id = await getSessionUserId()
  if (!id || !mongoose.isValidObjectId(id)) return null
  await connectDB()
  return id
}

// Mặc định đứng đầu, còn lại mới thêm trước
export function sortedAddresses(list = []) {
  return [...list]
    .sort((a, b) => Number(!!b.isDefault) - Number(!!a.isDefault) || (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .map(publicAddress)
}

export async function loadAddresses(userId) {
  const u = await User.findById(userId, { addresses: 1 }).lean()
  return u ? (u.addresses ?? []) : null
}

// Bỏ mặc định của mọi địa chỉ (trước khi đặt một địa chỉ khác làm mặc định)
export async function clearDefault(userId) {
  await User.updateOne(
    { _id: userId, 'addresses.0': { $exists: true } },
    { $set: { 'addresses.$[].isDefault': false } }
  )
}
