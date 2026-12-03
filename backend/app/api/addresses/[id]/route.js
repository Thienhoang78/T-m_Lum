import mongoose from 'mongoose'
import { parseAddress } from '@/lib/address'
import { clearDefault, loadAddresses, sessionUser, sortedAddresses, unauthorized } from '@/lib/addressBook'
import User from '@/models/User'

export const dynamic = 'force-dynamic'

const notFound = () => Response.json({ error: 'Không tìm thấy địa chỉ này.' }, { status: 404 })

// Sửa một địa chỉ, hoặc chỉ đặt làm mặc định khi gửi { isDefault: true }.
// Địa chỉ đang mặc định thì vẫn giữ mặc định (đổi mặc định bằng cách đặt địa chỉ khác làm mặc định).
export async function PATCH(req, { params }) {
  const { id } = await params
  const userId = await sessionUser()
  if (!userId) return unauthorized()
  if (!mongoose.isValidObjectId(id)) return notFound()
  const list = await loadAddresses(userId)
  const current = list?.find((a) => String(a._id) === id)
  if (!current) return notFound()

  const b = await req.json().catch(() => null)
  const onlyDefault = b && Object.keys(b).length === 1 && b.isDefault === true
  let set
  let unset
  if (onlyDefault) {
    set = { 'addresses.$.isDefault': true }
  } else {
    const { value, error, field } = parseAddress(b)
    if (error) return Response.json({ error, field }, { status: 400 })
    const isDefault = value.isDefault || !!current.isDefault
    const { geo, ...rest } = { ...value, isDefault }
    set = Object.fromEntries(Object.entries(rest).map(([k, v]) => [`addresses.$.${k}`, v]))
    if (geo) set['addresses.$.geo'] = geo
    else unset = { 'addresses.$.geo': '' }
  }
  if (set['addresses.$.isDefault'] && !current.isDefault) await clearDefault(userId)
  const u = await User.findOneAndUpdate(
    { _id: userId, 'addresses._id': id },
    { $set: set, ...(unset ? { $unset: unset } : {}) },
    { new: true, projection: { addresses: 1 }, runValidators: true }
  ).lean()
  if (!u) return notFound()
  return Response.json({ addresses: sortedAddresses(u.addresses) })
}

// Xoá một địa chỉ. Xoá địa chỉ mặc định thì địa chỉ mới nhất còn lại thành mặc định.
export async function DELETE(req, { params }) {
  const { id } = await params
  const userId = await sessionUser()
  if (!userId) return unauthorized()
  if (!mongoose.isValidObjectId(id)) return notFound()
  const list = await loadAddresses(userId)
  const current = list?.find((a) => String(a._id) === id)
  if (!current) return notFound()

  let u = await User.findByIdAndUpdate(
    userId,
    { $pull: { addresses: { _id: id } } },
    { new: true, projection: { addresses: 1 } }
  ).lean()
  if (current.isDefault && u.addresses.length) {
    const next = sortedAddresses(u.addresses)[0]
    u = await User.findOneAndUpdate(
      { _id: userId, 'addresses._id': next.id },
      { $set: { 'addresses.$.isDefault': true } },
      { new: true, projection: { addresses: 1 } }
    ).lean()
  }
  return Response.json({ addresses: sortedAddresses(u.addresses) })
}
