import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { PRODUCTS, libraryPct } from '../../data/products.js'
import { patternFor } from '../../data/patterns.js'
import { priceOf } from '../../data/pricing.js'
import { stickerArt } from '../../data/stickerSets.js'
import Icon from '../Icon.jsx'
import ProductVisual from '../ProductVisual.jsx'
import PrintArt from './PrintArt.jsx'
import { useReducedMotion } from './useReducedMotion.js'

// Khu trưng bày ở đầu trang: 3 mẫu áo thun + 3 mẫu túi tote theo các lựa chọn trong bảng giá, dựng từ ảnh áo / túi
// thật của studio (cùng ảnh với trình phối), hình in đặt đúng cỡ in thật. Bản 3D (data/showcase3d.js, Three.js tải
// sau khi trang đã hiện): ảnh thật được dựng thành khối, mẫu đang xem tự xoay trên bệ sáng, kéo để xoay 360°.
// Mũi tên ← → (nút hoặc bàn phím), chấm bên dưới hay bấm mẫu bên cạnh để đổi mẫu. Máy không chạy được WebGL thì
// hiện băng ảnh phẳng (PhotoTrack) với cùng các mẫu.
const LOGO = '/brand/logo-640.webp'
// sticker thư viện đặt lên món nền theo cỡ in thật: [mã sticker, x %, y %, góc]
const stickers = (kind, list) =>
  list.map(([id, x, y, r]) => ({ src: stickerArt(id)?.src, x, y, r, s: libraryPct(kind, { art: id }) }))
const pattern = (kind, set) => patternFor({ patterned: true }, kind, set)

const SHOWCASE = [
  { kind: 'ao', combo: 'combo-1', note: 'In hình của bạn', own: true },
  {
    kind: 'tui',
    combo: 'combo-1',
    note: 'In hình của bạn',
    design: [{ src: LOGO, x: 50, y: 70, s: 30, r: 0 }],
  },
  {
    kind: 'ao',
    combo: 'combo-1',
    note: 'Bộ sticker có sẵn',
    design: stickers('ao', [
      ['de-thuong-01', 39, 31, -10],
      ['de-thuong-10', 61, 31, 8],
      ['de-thuong-09', 50, 42, -3],
      ['de-thuong-06', 40, 53, -6],
      ['de-thuong-16', 60, 53, 7],
    ]),
  },
  {
    kind: 'tui',
    combo: 'combo-1',
    note: 'Bộ sticker có sẵn',
    design: stickers('tui', [
      ['tet-12', 41, 63, -6],
      ['tet-03', 50.5, 61, 7],
      ['tet-09', 60, 63, -4],
      ['tet-13', 41.5, 73, 5],
      ['tet-14', 51, 74, -3],
      ['tet-01', 60.5, 73, 6],
    ]),
  },
  { kind: 'ao', combo: 'combo-2', note: 'Hoạ tiết đen trắng có sẵn', patternArt: pattern('ao', 'an-vat') },
  {
    kind: 'tui',
    combo: 'combo-2',
    note: 'Hoạ tiết đen trắng có sẵn',
    patternArt: pattern('tui', 'giang-sinh-pho'),
  },
]
const N = SHOWCASE.length
const vnd = (n) => `${new Intl.NumberFormat('vi-VN').format(n)}₫`
const linkOf = (s) => `/basic/${s.kind}${s.combo === 'combo-1' ? '' : `?combo=${s.combo}`}`
// khoảng cách vòng ngắn nhất từ mẫu đang xem tới mẫu i: -N/2 … N/2 - 1
const offsetOf = (i, index) => ((((i - index + N / 2) % N) + N) % N) - N / 2

// Bản thay thế khi không có WebGL: ảnh phẳng xếp băng chuyền, mẫu đang xem đung đưa nhẹ trên bệ
function PhotoTrack({ index, onPick, group }) {
  return (
    <>
      <span className="sc-floor" aria-hidden="true" />
      <div className="sc-track" {...group}>
        {SHOWCASE.map((s, i) => {
          const d = offsetOf(i, index)
          const a = Math.abs(d)
          return (
            <div
              key={i}
              className={`sc-item ${d === 0 ? 'is-current' : a === 1 ? 'is-side' : 'is-away'}`}
              style={{ '--x': d, '--a': a }}
              aria-hidden="true"
              onClick={d ? () => onPick(i) : undefined}
            >
              <div className="sc-sway">
                <ProductVisual productKey={s.kind} design={s.design} patternArt={s.patternArt}>
                  {s.own && (
                    <span className="sc-own">
                      <PrintArt />
                    </span>
                  )}
                </ProductVisual>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

export default function HeroShowcase() {
  const hostRef = useRef(null)
  const viewRef = useRef(null)
  const artRef = useRef(null)
  const reduced = useReducedMotion()
  const [mode, setMode] = useState('loading') // loading | 3d | photo
  const [index, setIndex] = useState(0)
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    let disposed = false
    import('../../data/showcase3d.js')
      .then(({ createShowcase }) =>
        createShowcase(hostRef.current, {
          items: SHOWCASE,
          reduced,
          onChange: setIndex,
          printArt: artRef.current?.querySelector('svg'),
        })
      )
      .then((v) => {
        if (disposed) return v.dispose()
        viewRef.current = v
        setIndex(0)
        setMode('3d')
      })
      .catch(() => {
        if (!disposed) setMode('photo')
      })
    return () => {
      disposed = true
      viewRef.current?.dispose()
      viewRef.current = null
    }
  }, [reduced])

  const item = SHOWCASE[index]
  const go = (i) => {
    setTouched(true)
    if (viewRef.current) viewRef.current.go(i)
    else setIndex(((i % N) + N) % N)
  }
  const group = {
    tabIndex: 0,
    role: 'group',
    'aria-roledescription': 'khu trưng bày',
    'aria-label': `${PRODUCTS[item.kind].name}, ${item.note}. ${mode === '3d' ? 'Kéo để xoay, phím' : 'Phím'} mũi tên trái phải để đổi mẫu.`,
    onKeyDown: (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      e.preventDefault()
      go(index + (e.key === 'ArrowRight' ? 1 : -1))
    },
  }

  return (
    <div className={`sc is-${mode}`}>
      <div className="sc-stage">
        {mode === 'photo' ? (
          <PhotoTrack index={index} onPick={go} group={group} />
        ) : (
          <div className="sc-canvas" ref={hostRef} {...group} onPointerDown={() => setTouched(true)} />
        )}
        <button
          type="button"
          className="sc-arrow is-prev"
          aria-label="Mẫu trước"
          onClick={() => go(index - 1)}
        >
          <Icon name="arrow" size={20} />
        </button>
        <button
          type="button"
          className="sc-arrow is-next"
          aria-label="Mẫu tiếp theo"
          onClick={() => go(index + 1)}
        >
          <Icon name="arrow" size={20} />
        </button>
        {mode !== 'photo' && (
          <p className={`sc-hint${touched ? ' is-hidden' : ''}`} aria-hidden="true">
            <Icon name="rotate" size={16} /> Kéo để xoay 360°
          </p>
        )}
      </div>
      <div className="sc-info" aria-live="polite">
        <span className="sc-text">
          <b>{PRODUCTS[item.kind].name}</b>
          <small>
            {item.combo === 'combo-1' ? 'Combo 1' : 'Combo 2'} · {item.note}
          </small>
        </span>
        <span className="sc-price">{vnd(priceOf(item.kind, item.combo))}</span>
        <Link to={linkOf(item)} className="btn btn-sun btn-sm sc-cta">
          Xem bộ kit <Icon name="arrow" size={16} className="btn-arrow" />
        </Link>
      </div>
      <div className="sc-dots">
        {SHOWCASE.map((s, i) => (
          <button
            key={i}
            type="button"
            className={i === index ? 'is-on' : undefined}
            aria-label={`${PRODUCTS[s.kind].name}: ${s.note}`}
            aria-current={i === index ? 'true' : undefined}
            onClick={() => go(i)}
          />
        ))}
      </div>
      {/* hình in mẫu "hình của bạn": khung 3D chép thẻ SVG này để in lên áo */}
      <span ref={artRef} hidden>
        <PrintArt />
      </span>
    </div>
  )
}
