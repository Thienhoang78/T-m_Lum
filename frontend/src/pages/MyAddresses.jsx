import { AddressManager } from '../components/AddressBook.jsx'
import { useAddressBook } from '../data/address.js'

// /dia-chi: sổ địa chỉ nhận hàng (kiểu "Địa chỉ của tôi" của Shopee). Đã đăng nhập thì lưu trong tài khoản,
// chưa đăng nhập thì lưu trên trình duyệt này.
export default function MyAddresses({ user, userReady, onLogin }) {
  const book = useAddressBook(userReady ? user : null)
  return (
    <div className="page track-page addr-page">
      <p className="eyebrow">Tài khoản</p>
      <h1 className="display-sm">
        Địa chỉ <em>của tôi</em>
      </h1>
      <section className="track-card">
        {!user && userReady && (
          <p className="track-muted">
            <button type="button" className="link" onClick={onLogin}>
              Đăng nhập
            </button>{' '}
            để lưu sổ địa chỉ vào tài khoản và dùng trên mọi thiết bị.
          </p>
        )}
        {userReady ? (
          <AddressManager book={book} prefill={{ name: user?.name, phone: user?.phone }} />
        ) : (
          <p className="track-muted">Đang tải…</p>
        )}
      </section>
    </div>
  )
}
