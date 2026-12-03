import { Link, useLocation } from 'react-router-dom'

// Mục chưa có (soon) và thông tin liên hệ chưa có giá trị (value rỗng) không hiện ra, để không lộ chỗ trống.
// Có thông tin thật thì điền value / href là hiện.

const COLUMNS = [
  {
    title: 'Khám phá',
    links: [
      { label: 'Cách làm', href: '/#cach-lam' },
      { label: 'Bảng giá bộ kit', href: '/#combo' },
      { label: 'Về chúng tôi', href: '/ve-chung-toi' },
      { label: 'Kho sticker', soon: true },
      { label: 'Áo & túi trơn', soon: true },
    ],
  },
  {
    title: 'Hỗ trợ',
    links: [
      { label: 'Tra cứu đơn hàng', href: '/don-hang' },
      { label: 'Câu hỏi thường gặp', soon: true },
      { label: 'Chính sách đổi trả', soon: true },
      { label: 'Bảng size áo', soon: true },
    ],
  },
  {
    title: 'Theo dõi',
    links: [
      { label: 'Facebook', soon: true },
      { label: 'Instagram', soon: true },
      { label: 'TikTok', soon: true },
    ],
  },
]

const CONTACT = [
  { label: 'Địa chỉ', value: '' },
  { label: 'Giờ mở cửa', value: '' },
  { label: 'Hotline', value: '' },
]

export default function Footer({ onRegister }) {
  const { pathname } = useLocation()
  // trang đặt hàng: bỏ băng rôn đăng ký tài khoản để khách tập trung đặt hàng
  const promo = !pathname.startsWith('/basic')
  const contact = CONTACT.filter((c) => c.value)
  const columns = COLUMNS.map((col) => ({ ...col, links: col.links.filter((l) => !l.soon) })).filter(
    (col) => col.links.length
  )
  return (
    <footer className={`footer${promo ? '' : ' is-quiet'}`} id="lien-he">
      {promo && (
        <div className="footer-cta fx-glow">
          <span className="cta-aurora" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <div className="footer-cta-copy">
            <h2 className="display-sm">
              Ghé studio, <em>dán cho đã</em>.
            </h2>
            <p className="lede">Tạo tài khoản để lưu combo yêu thích và theo dõi đơn in của bạn.</p>
          </div>
          <button type="button" className="btn btn-dark btn-shine" onClick={onRegister}>
            Đăng ký tài khoản
          </button>
          <svg className="footer-cta-spark" viewBox="0 0 24 24" aria-hidden="true">
            <defs>
              <linearGradient id="footer-spark" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#ffc93c" />
                <stop offset="1" stopColor="#f0609f" />
              </linearGradient>
            </defs>
            <path
              fill="url(#footer-spark)"
              d="M12 1.5c.7 5.6 4.9 9.8 10.5 10.5-5.6.7-9.8 4.9-10.5 10.5-.7-5.6-4.9-9.8-10.5-10.5C7.1 11.3 11.3 7.1 12 1.5z"
            />
          </svg>
        </div>
      )}

      <div className="footer-grid">
        <div className="footer-brand">
          <img
            className="footer-logo"
            src="/brand/logo-320.webp"
            alt="Tùm Lum Studio"
            width="132"
            height="132"
            loading="lazy"
          />
          <p className="footer-blurb">Áo thun, túi tote và sticker in chuyển nhiệt theo ý bạn.</p>
          {contact.length > 0 && (
            <dl className="contact">
              {contact.map((c) => (
                <div key={c.label}>
                  <dt>{c.label}</dt>
                  <dd>{c.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        {columns.map((col) => (
          <nav key={col.title} className="footer-col" aria-label={col.title}>
            <h3>{col.title}</h3>
            <ul>
              {col.links.map((l) => (
                <li key={l.label}>
                  <Link to={l.href}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <p className="care">
        <strong>Giữ sticker bền:</strong> lộn trái áo khi giặt, dùng nước lạnh, không ủi trực tiếp lên hình
        in.
      </p>

      <p className="wordmark" aria-hidden="true">
        Tùm Lum
      </p>

      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} Tùm Lum Studio</span>
        <a href="#top">Lên đầu trang ↑</a>
      </div>
    </footer>
  )
}
