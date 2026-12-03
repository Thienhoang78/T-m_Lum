import mongoose from 'mongoose'

// Sổ địa chỉ nhận hàng của tài khoản (kiểu Shopee): kiểm tra / chuẩn hoá ở lib/address.js
const AddressSchema = new mongoose.Schema(
  {
    name: { type: String, required: true }, // người nhận
    phone: { type: String, required: true },
    province: { type: String, required: true }, // khoá tỉnh trong PROVINCES (lib/pricing.js)
    ward: { type: Number, required: true }, // mã phường / xã (lib/wards.json)
    wardName: String,
    street: { type: String, required: true }, // số nhà, tên đường, toà nhà
    geo: { lat: Number, lng: Number }, // vị trí ghim trên bản đồ (bắt buộc ở tỉnh của studio)
    label: { type: String, enum: ['nha-rieng', 'van-phong'], default: 'nha-rieng' },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
)

const UserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['customer', 'admin'], default: 'customer' },
    addresses: [AddressSchema],
  },
  { timestamps: true }
)

export default mongoose.models.User || mongoose.model('User', UserSchema)
