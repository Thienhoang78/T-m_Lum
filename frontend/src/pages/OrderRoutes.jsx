import { Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useCombos } from '../data/useCombos.js'
import { PRODUCTS } from '../data/products.js'
import ComboMissing from './ComboMissing.jsx'
import OrderPage from './OrderPage.jsx'

// Đường dẫn trang đặt hàng (món và combo chọn ở bảng giá trang chủ, trang đặt hàng không cho chọn lại):
//   /basic/ao, /basic/tui   gói Basic, Combo 1; Combo 2 thêm ?combo=combo-2 — trang thiết kế (size, sticker)
//   /basic/ao/thanh-toan    trang thông tin nhận hàng & thanh toán của cùng đơn đó
//   /premium                bộ kit cao cấp in lụa đã ngừng bán: chuyển về trang chủ
const inTier = (combos, tier, product) =>
  combos.filter((c) => (c.tier ?? 'basic') === tier && (!c.products || c.products.includes(product)))

function TierOrder({ tier, productKey, checkout, user }) {
  const [params] = useSearchParams()
  const combos = inTier(useCombos(), tier, productKey)
  if (!combos.length) return <ComboMissing />
  const combo = combos.find((c) => c.slug === params.get('combo')) ?? combos[0]
  // cùng key cho trang thiết kế và trang thanh toán: qua lại không mất lựa chọn, bản phối, hình đã tải lên
  return <OrderPage key={tier} combo={combo} productKey={productKey} checkout={checkout} user={user} />
}

export function BasicOrder({ user }) {
  const { product, step } = useParams()
  const { search } = useLocation()
  if (!PRODUCTS[product]) return <Navigate to="/#combo" replace />
  if (step && step !== 'thanh-toan') return <Navigate to={`/basic/${product}${search}`} replace />
  return <TierOrder tier="basic" productKey={product} checkout={step === 'thanh-toan'} user={user} />
}

// Bộ kit cao cấp in lụa đã ngừng bán
export function PremiumOrder() {
  return <Navigate to="/" replace />
}

// Link cũ /combo/combo-1/ao, /combo/combo-3/ao... chuyển sang đường dẫn mới
export function LegacyComboRedirect() {
  const { slug, product } = useParams()
  if (slug === 'combo-3' || slug === 'premium') return <Navigate to="/" replace />
  const to = PRODUCTS[product] ? `/basic/${product}` : '/#combo'
  return <Navigate to={slug === 'combo-2' ? `${to}?combo=combo-2` : to} replace />
}
