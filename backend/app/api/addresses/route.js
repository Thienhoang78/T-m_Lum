import { MAX_ADDRESSES, parseAddress } from '@/lib/address'
import { clearDefault, loadAddresses, sessionUser, sortedAddresses, unauthorized } from '@/lib/addressBook'
import User from '@/models/User'

export const dynamic = 'force-dynamic'

// Sổ địa chỉ nhận hàng của tài khoản: danh sách (mặc định đứng đầu)
export async function GET() {
  const userId = await sessionUser()
  if (!userId) return unauthorized()
  const list = await loadAddresses(userId)
  if (!list) return unauthorized()
  return Response.json({ addresses: sortedAddresses(list) })
}

// Thêm địa chỉ. Địa chỉ đầu tiên luôn là mặc định; đánh dấu mặc định thì bỏ mặc định của địa chỉ cũ.
export async function POST(req) {
  const userId = await sessionUser()
  if (!userId) return unauthorized()
  const list = await loadAddresses(userId)
  if (!list) return unauthorized()
  const { value, error, field } = parseAddress(await req.json().catch(() => null))
  if (error) return Response.json({ error, field }, { status: 400 })
  if (list.length >= MAX_ADDRESSES)
    return Response.json({ error: `Sổ địa chỉ có tối đa ${MAX_ADDRESSES} địa chỉ.` }, { status: 400 })

  const isDefault = value.isDefault || list.length === 0
  if (isDefault) await clearDefault(userId)
  const u = await User.findByIdAndUpdate(
    userId,
    { $push: { addresses: { ...value, isDefault } } },
    { new: true, projection: { addresses: 1 }, runValidators: true }
  ).lean()
  const added = u.addresses[u.addresses.length - 1]
  return Response.json(
    { address: sortedAddresses([added])[0], addresses: sortedAddresses(u.addresses) },
    { status: 201 }
  )
}
