import { useCallback, useId, useMemo, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { adminApi, trackUrl, uploadUrl } from '../../api.js'
import { DELIVERY, PRICING, fmtKm, shipText, vnd } from '../../data/pricing.js'
import { PRODUCTS } from '../../data/products.js'
import { CHOICES } from '../../data/combos.js'
import { paperOf, setOf, stickerArt } from '../../data/stickerSets.js'
import {
  ORDER_STATUS,
  ORDER_STEPS,
  PAY_SOURCE,
  fmtDateTime,
  payMethodLabel,
  statusOf,
} from '../../data/orderStatus.js'
import { useAction, useApi, zaloUrl } from './kit.js'
import { Copy, ErrorNote, Pager, PayBadge, SearchBox, Select, StatusBadge } from './ui.jsx'

// Tab trạng thái: cùng các bước khách thấy ở trang theo dõi đơn (đơn nhận tại studio: bước 3 là chờ khách lấy)
const STATUS_TABS = [
  ['', 'Tất cả'],
  ...Object.entries(ORDER_STATUS).map(([k, v]) => [k, k === 'dang-giao' ? 'Đang giao / chờ lấy' : v.label]),
]
const PAY_OPTIONS = [
  ['', 'Mọi thanh toán'],
  ['can-thu', 'Chưa thu đủ'],
  ['da-thanh-toan', 'Đã thanh toán'],
  ['hoan-tien', 'Đã hoàn tiền'],
]
const METHOD_OPTIONS = [
  ['', 'Mọi phương thức'],
  ['cod', 'COD'],
  ['qr', 'Chuyển khoản / ví'],
]
const deliveryLabel = (key) => DELIVERY.find((d) => d.key === key)?.label ?? ''
const qtyText = (o) => `${o.product === 'ao' ? `Size ${o.size} × ` : '× '}${o.qty}`
// Bộ sticker của đơn (đơn cũ chỉ có một bộ)
const setsOf = (o) => (o.stickerSets?.length ? o.stickerSets : o.stickerSet?.key ? [o.stickerSet] : [])

// Sticker của một dòng đơn: bộ đã chọn / cách làm, số hình khách gửi, tấm mua thêm
function stickerText(o) {
  const parts = []
  if (o.sets?.length) parts.push(o.sets.join(', '))
  else if (o.choice) parts.push(CHOICES[o.choice]?.name ?? o.choice)
  if (o.customCount) parts.push(`${o.customCount} hình khách gửi`)
  if (o.sheetCount) parts.push(`+${o.sheetCount} tấm mua thêm`)
  return parts.join(' · ')
}

// ---------- Danh sách đơn: bộ lọc lưu trên URL để link từ Tổng quan mở đúng danh sách ----------
export function OrderList() {
  const [params, setParams] = useSearchParams()
  const get = (k) => params.get(k) ?? ''
  const setParam = useCallback(
    (k, v) =>
      setParams(
        (p) => {
          const n = new URLSearchParams(p)
          if (v) n.set(k, v)
          else n.delete(k)
          if (k !== 'page') n.delete('page')
          return n
        },
        { replace: true }
      ),
    [setParams]
  )
  const onSearch = useCallback((v) => setParam('q', v.trim()), [setParam])
  const { data, error, loading, reload } = useApi(`orders?${params}`)
  const counts = data?.counts ?? {}
  const all = Object.values(counts).reduce((a, b) => a + b, 0)
  // mở đơn rồi bấm "‹ Đơn hàng" thì quay lại đúng bộ lọc / trang đang xem
  const from = params.toString() ? `?${params}` : ''

  return (
    <div className="admin-stack">
      <div className="order-tabs" role="group" aria-label="Lọc theo trạng thái">
        {STATUS_TABS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={get('status') === k}
            onClick={() => setParam('status', k)}
          >
            {label}
            {data && <span className="order-tab-n">{k ? (counts[k] ?? 0) : all}</span>}
          </button>
        ))}
      </div>
      <div className="admin-filters">
        <SearchBox
          value={get('q')}
          onChange={onSearch}
          label="Tìm đơn"
          placeholder="Mã đơn, SĐT hoặc tên khách"
        />
        <Select
          label="Thanh toán"
          value={get('pay')}
          onChange={(v) => setParam('pay', v)}
          options={PAY_OPTIONS}
        />
        <Select
          label="Phương thức"
          value={get('method')}
          onChange={(v) => setParam('method', v)}
          options={METHOD_OPTIONS}
        />
      </div>
      <ErrorNote error={error} onRetry={reload} />
      {!data ? (
        !error && <p className="admin-muted">Đang tải…</p>
      ) : (
        <section className={`admin-card${loading ? ' is-loading' : ''}`}>
          {data.items.length ? (
            <table className="admin-table order-table">
              <thead>
                <tr>
                  <th scope="col">Đơn</th>
                  <th scope="col">Khách</th>
                  <th scope="col">Món</th>
                  <th scope="col" className="num">
                    Tổng
                  </th>
                  <th scope="col">Thanh toán</th>
                  <th scope="col">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((o) => (
                  <tr key={o.code}>
                    <td data-label="Đơn">
                      <div className="order-cell">
                        <span className="order-thumb" aria-hidden="true">
                          {o.preview && <img src={uploadUrl(o.preview)} alt="" loading="lazy" />}
                        </span>
                        <span>
                          <Link to={`/quan-ly/don-hang/${o.code}`} state={{ from }} className="row-link">
                            {o.code}
                          </Link>
                          <span className="cell-sub">{fmtDateTime(o.createdAt)}</span>
                        </span>
                      </div>
                    </td>
                    <td data-label="Khách">
                      {o.customer?.name}
                      <span className="cell-sub">{o.customer?.phone}</span>
                      <span className="cell-sub">
                        {deliveryLabel(o.delivery)}
                        {o.delivery === 'giao-hang' && o.customer?.province
                          ? ` · ${o.customer.province}`
                          : ''}
                      </span>
                    </td>
                    <td data-label="Món">
                      {PRODUCTS[o.product]?.name} {o.comboName}
                      <span className="cell-sub">{qtyText(o)}</span>
                      {stickerText(o) && <span className="cell-sub">{stickerText(o)}</span>}
                    </td>
                    <td data-label="Tổng" className="num">
                      {vnd(o.total)}
                    </td>
                    <td data-label="Thanh toán">
                      <PayBadge status={o.paymentStatus} method={o.payment} />
                      <span className="cell-sub">{o.payment === 'cod' ? 'COD' : 'Chuyển khoản / ví'}</span>
                    </td>
                    <td data-label="Trạng thái">
                      <StatusBadge status={o.status} delivery={o.delivery} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="admin-muted">Không có đơn nào khớp bộ lọc.</p>
          )}
          <Pager
            page={data.page}
            pages={data.pages}
            total={data.total}
            unit="đơn"
            onPage={(n) => setParam('page', String(n))}
          />
        </section>
      )}
    </div>
  )
}

// ---------- Chi tiết đơn ----------
// Trái: tiến độ, đơn hàng (đúng như khách thấy), thiết kế & làm hàng, nhật ký. Phải: thanh toán, nhận hàng.
// Điện thoại: một cột theo thứ tự việc cần xem (xem order-* trong admin.css).
export function OrderDetail() {
  const { code } = useParams()
  const location = useLocation()
  const back = `/quan-ly/don-hang${location.state?.from ?? ''}`
  const { data, error, reload, setData } = useApi(`orders/${code}`)
  if (!data)
    return (
      <div className="admin-stack">
        <Link to={back} className="admin-back">
          ‹ Đơn hàng
        </Link>
        {error ? <ErrorNote error={error} onRetry={reload} /> : <p className="admin-muted">Đang tải…</p>}
      </div>
    )
  const { order: o, payments, customer, pay } = data
  const link = o.accessKey ? trackUrl(o.code, o.accessKey) : null

  return (
    <div className="admin-stack order-detail">
      <Link to={back} className="admin-back">
        ‹ Đơn hàng
      </Link>
      <div className="detail-head order-head">
        <div className="detail-id">
          <h2 className="detail-title">{o.code}</h2>
          <span className="st-row">
            <StatusBadge status={o.status} delivery={o.delivery} />
            <PayBadge status={o.paymentStatus} method={o.payment} />
          </span>
          <p className="admin-muted">
            Đặt lúc {fmtDateTime(o.createdAt)} · {PRODUCTS[o.product]?.name ?? o.product} {o.combo?.name} ·{' '}
            {vnd(o.totals?.total ?? 0)}
            {o.user ? ' · khách có tài khoản' : ''}
          </p>
        </div>
        <div className="detail-actions">
          {link && (
            <a className="btn btn-glass btn-sm" href={link} target="_blank" rel="noreferrer">
              Xem trang của khách ↗
            </a>
          )}
          <button type="button" className="btn btn-glass btn-sm" onClick={() => window.print()}>
            In phiếu làm hàng
          </button>
        </div>
      </div>
      <ErrorNote error={error} onRetry={reload} />

      <div className="admin-cols">
        <div className="admin-stack">
          <ProgressCard order={o} pay={pay} onSaved={setData} />
          <SummaryCard order={o} />
          <DesignCard order={o} />
          <HistoryCard order={o} onSaved={setData} />
        </div>
        <div className="admin-stack">
          <PaymentCard order={o} pay={pay} payments={payments} onSaved={setData} />
          <DeliveryCard order={o} customer={customer} link={link} />
        </div>
      </div>
    </div>
  )
}

// Việc tiếp theo của từng trạng thái (đơn nhận tại studio: báo khách đến lấy thay vì gửi vận chuyển)
const NEXT = {
  'cho-xac-nhan': () => ({ to: 'dang-lam', label: 'Xác nhận đơn, bắt đầu làm' }),
  'dang-lam': (pickup) => ({
    to: 'dang-giao',
    label: pickup ? 'Làm xong, báo khách đến lấy' : 'Đã gửi cho bên vận chuyển',
  }),
  'dang-giao': (pickup) => ({ to: 'hoan-tat', label: pickup ? 'Khách đã nhận hàng' : 'Đã giao tới khách' }),
  'da-huy': () => ({ to: 'cho-xac-nhan', label: 'Mở lại đơn' }),
}

function ProgressCard({ order, pay, onSaved }) {
  const uid = useId()
  const save = useCallback((body) => adminApi.patch(`orders/${order.code}`, body), [order.code])
  const [run, busy, error] = useAction(save)
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const pickup = order.delivery === 'studio'
  const st = statusOf(order.status, order.delivery)
  const at = ORDER_STEPS.indexOf(order.status)
  const next = NEXT[order.status]?.(pickup)
  const prev = at > 0 ? ORDER_STEPS[at - 1] : null
  const cancelled = order.status === 'da-huy'
  const unpaidQr = order.payment !== 'cod' && pay.due > 0

  async function go(status, note) {
    const res = await run({ status, note: note?.trim() || undefined })
    if (res) {
      onSaved(res)
      setCancelling(false)
      setReason('')
    }
  }

  return (
    <section className="admin-card order-progress" aria-labelledby={`${uid}-h`}>
      <div className="admin-card-head">
        <h3 id={`${uid}-h`} className="admin-h">
          Tiến độ đơn
        </h3>
        <StatusBadge status={order.status} delivery={order.delivery} />
      </div>
      {!cancelled && (
        <ol className="track-steps">
          {ORDER_STEPS.map((key, i) => (
            <li
              key={key}
              className={i < at || order.status === 'hoan-tat' ? 'is-done' : i === at ? 'is-now' : undefined}
              aria-current={i === at ? 'step' : undefined}
            >
              <span className="track-dot" aria-hidden="true">
                {i < at || order.status === 'hoan-tat' ? '✓' : i + 1}
              </span>
              {statusOf(key, order.delivery).label}
            </li>
          ))}
        </ol>
      )}
      <p className="track-hint cust-sees">
        <span>Khách đang thấy</span>
        {st.hint}
      </p>
      {order.status === 'cho-xac-nhan' && unpaidQr && (
        <p className="admin-notice">
          Khách chọn chuyển khoản nhưng còn thiếu {vnd(pay.due)}. Bắt đầu làm khi đã nhận tiền, hoặc khi đã
          thống nhất với khách.
        </p>
      )}
      {next?.to === 'hoan-tat' && order.payment === 'cod' && pay.due > 0 && (
        <p className="admin-notice is-info">
          Đơn COD: bấm “{next.label}” sẽ tự ghi nhận đã thu {vnd(pay.due)}.
        </p>
      )}
      {error && <p className="field-err">{error}</p>}
      {cancelling ? (
        <div className="cancel-box">
          <p>
            <strong>Huỷ đơn {order.code}?</strong> Trang của khách sẽ hiện “Đã huỷ”.
            {pay.paid > 0 && ` Đơn đã thu ${vnd(pay.paid)}: nhớ hoàn tiền ở mục Thanh toán.`}
          </p>
          <div className="field">
            <label htmlFor={`${uid}-reason`}>Lý do (ghi vào nhật ký, khách không thấy)</label>
            <input
              id={`${uid}-reason`}
              value={reason}
              maxLength={300}
              placeholder="VD: khách đổi ý, gọi không được"
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="step-actions">
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={busy}
              onClick={() => go('da-huy', reason)}
            >
              {busy ? 'Đang huỷ…' : 'Huỷ đơn'}
            </button>
            <button type="button" className="btn btn-glass btn-sm" onClick={() => setCancelling(false)}>
              Không huỷ
            </button>
          </div>
        </div>
      ) : (
        (next || prev || !cancelled) && (
          <div className="step-actions">
            {next && (
              <button
                type="button"
                className="btn btn-brand btn-sm"
                disabled={busy}
                onClick={() => go(next.to)}
              >
                {busy ? 'Đang lưu…' : next.label}
              </button>
            )}
            {prev && (
              <button type="button" className="link-quiet" disabled={busy} onClick={() => go(prev)}>
                Lùi về “{statusOf(prev, order.delivery).label}”
              </button>
            )}
            {!cancelled && order.status !== 'hoan-tat' && (
              <button type="button" className="link-quiet is-danger" onClick={() => setCancelling(true)}>
                Huỷ đơn
              </button>
            )}
          </div>
        )
      )}
    </section>
  )
}

// Đơn hàng: cùng các dòng, cùng chữ với bản tóm tắt khách thấy khi đặt xong và ở trang theo dõi đơn
function SummaryCard({ order: o }) {
  const uid = useId()
  const t = o.totals ?? {}
  const sets = setsOf(o)
  const own = o.customStickers?.length ?? 0
  const sheets = Object.entries(PRICING.sheets).filter(([k]) => o.sheets?.[k])
  // Combo 2: khách chọn nội dung từng khổ tấm mua thêm
  const sheetSet = (k) => {
    const v = o.sheetSets?.[k]
    if (!v) return null
    return v === 'combo' ? (sets[0]?.name ?? 'bộ đi kèm') : (setOf(v)?.name ?? v)
  }

  return (
    <section className="admin-card order-sum" aria-labelledby={`${uid}-h`}>
      <h3 id={`${uid}-h`} className="admin-h">
        Đơn hàng
      </h3>
      <dl className="kv">
        <div>
          <dt>
            {PRODUCTS[o.product]?.name ?? o.product} {o.combo?.name}
          </dt>
          <dd>{qtyText(o)}</dd>
        </div>
        {o.choice && (
          <div>
            <dt>Sticker</dt>
            <dd>{CHOICES[o.choice]?.name ?? o.choice}</dd>
          </div>
        )}
        {own > 0 && (
          <div>
            <dt>Hình khách tự tạo (đã ký cam kết)</dt>
            <dd>× {own}</dd>
          </div>
        )}
        {sets.map((s) => (
          <div key={s.key ?? s.name}>
            <dt>{s.name}</dt>
            <dd>× {s.qty}</dd>
          </div>
        ))}
        {sheets.map(([k, s]) => (
          <div key={k}>
            <dt>
              {s.name}
              {sheetSet(k) && ` · ${sheetSet(k)}`}
            </dt>
            <dd>× {o.sheets[k]}</dd>
          </div>
        ))}
        <div>
          <dt>Tiền hàng</dt>
          <dd>{vnd(t.goods ?? 0)}</dd>
        </div>
        <div>
          <dt>Phí vận chuyển</dt>
          <dd>{shipText(t)}</dd>
        </div>
        {t.discount > 0 && (
          <div>
            <dt>Giảm giá{o.voucher ? ` (${o.voucher})` : ''}</dt>
            <dd>−{vnd(t.discount)}</dd>
          </div>
        )}
        <div className="kv-total">
          <dt>Tổng cộng</dt>
          <dd>{vnd(t.total ?? 0)}</dd>
        </div>
      </dl>
    </section>
  )
}

const FRAME = { doc: 'A4 dọc', ngang: 'A4 ngang' }
const SIDES = [
  ['front', 'Mặt trước', 'preview'],
  ['back', 'Mặt sau', 'previewBack'],
]
const cm = (n) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(n)

// Thiết kế & làm hàng: ảnh bản phối từng mặt, sticker khách xếp (gộp theo mẫu), hình khách gửi, tấm cần in
function DesignCard({ order: o }) {
  const uid = useId()
  const design = useMemo(() => o.design ?? [], [o.design])
  const unit = o.product === 'tui' ? 'túi' : 'áo'
  const sides = SIDES.map(([key, label, pv]) => ({
    key,
    label,
    preview: o[pv],
    count: design.filter((d) => (d.side ?? 'front') === key).length,
  })).filter((s) => s.preview || s.count)
  const arts = useMemo(() => {
    const m = new Map()
    for (const d of design) {
      if (!d.art) continue
      const e = m.get(d.art) ?? { id: d.art, art: stickerArt(d.art), n: 0 }
      e.n += 1
      m.set(d.art, e)
    }
    return [...m.values()]
  }, [design])
  const shapes = design.filter((d) => d.shape).length // đơn cũ: hình trang trí vẽ sẵn
  const own = o.customStickers ?? []
  const sets = setsOf(o)
  const sheets = Object.entries(PRICING.sheets).filter(([k]) => o.sheets?.[k])
  // nội dung in của tấm mua thêm
  const sheetContent = (k) => {
    const v = o.sheetSets?.[k]
    if (v) return `In ${v === 'combo' ? (sets[0]?.name ?? 'bộ đi kèm') : (setOf(v)?.name ?? v)}`
    if (o.choice === 'bo-sticker' && sets[0]) return `In lại ${sets[0].name}`
    if (own.length) return `In lại ${own.length} hình khách gửi`
    return ''
  }

  return (
    <section className="admin-card order-design" aria-labelledby={`${uid}-h`}>
      <h3 id={`${uid}-h`} className="admin-h">
        Thiết kế & làm hàng
      </h3>
      {sides.length ? (
        <div className="design-sides">
          {sides.map((s) => (
            <figure key={s.key} className="design-side">
              {s.preview ? (
                <a href={uploadUrl(s.preview)} target="_blank" rel="noreferrer">
                  <img src={uploadUrl(s.preview)} alt={`Bản phối ${s.label.toLowerCase()}`} loading="lazy" />
                </a>
              ) : (
                <span className="design-noimg">Không có ảnh</span>
              )}
              <figcaption>
                <strong>{s.label}</strong>
                {s.count} sticker · khung in {FRAME[o.printFrame?.[s.key]] ?? FRAME.doc}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <p className="admin-muted">
          Khách không xếp sticker lên {unit}: studio tự xếp theo {sets.length ? 'bộ' : 'hình'} khách đã chọn.
        </p>
      )}

      {arts.length > 0 && (
        <>
          <h4 className="admin-h3">Sticker khách xếp lên {unit}</h4>
          <ul className="art-list">
            {arts.map((a) => (
              <li key={a.id}>
                <span className="art-img">{a.art && <img src={a.art.src} alt="" loading="lazy" />}</span>
                <span>
                  {a.art?.name ?? a.id}
                  <small>
                    {setOf(a.art?.set)?.name ?? 'Mẫu cũ'}
                    {a.art && ` · ${cm(a.art.w)} × ${cm(a.art.h)} cm`}
                  </small>
                </span>
                <strong>× {a.n}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
      {shapes > 0 && (
        <p className="admin-muted">{shapes} hình trang trí vẽ sẵn (mẫu cũ), xem ảnh bản phối.</p>
      )}

      {own.length > 0 && (
        <>
          <h4 className="admin-h3">
            {o.choice === 've' ? 'Hình khách vẽ' : 'Hình khách tải lên'} ({own.length})
          </h4>
          <div className="thumbs">
            {own.map((c, i) => (
              <a key={String(c.upload)} href={uploadUrl(c.upload)} target="_blank" rel="noreferrer">
                <img src={uploadUrl(c.upload)} alt={`Hình ${i + 1}: ${c.name}`} loading="lazy" />
                <span>
                  #{i + 1}
                  {c.cut ? ' · đã tách nền' : ''}
                  {design.some((d) => d.upload === i) ? '' : ' · chưa xếp lên'}
                </span>
              </a>
            ))}
          </div>
        </>
      )}

      {(sets.length > 0 || sheets.length > 0) && (
        <>
          <h4 className="admin-h3">Cần in</h4>
          <ul className="print-list">
            {sets.map((s) => {
              const set = setOf(s.key)
              return (
                <li key={s.key ?? s.name}>
                  <span>
                    {s.name} × {s.qty}
                  </span>
                  {set && (
                    <span className="print-files">
                      {set.sheets.map((sh, i) => (
                        <a key={sh.src} href={sh.src} target="_blank" rel="noreferrer">
                          Tấm {set.sheets.length > 1 ? `${i + 1} ` : ''}({paperOf(sh)})
                        </a>
                      ))}
                    </span>
                  )}
                </li>
              )
            })}
            {sheets.map(([k, s]) => (
              <li key={k}>
                <span>
                  {s.name} × {o.sheets[k]}
                </span>
                {sheetContent(k) && <small>{sheetContent(k)}</small>}
              </li>
            ))}
          </ul>
        </>
      )}

      {o.waiver?.accepted && (
        <p className="admin-muted">
          Cam kết bản quyền {o.waiver.version}: ký tên “{o.waiver.signedName}” lúc{' '}
          {fmtDateTime(o.waiver.signedAt)}
          {o.waiver.ip ? `, IP ${o.waiver.ip}` : ''}.
        </p>
      )}
    </section>
  )
}

const numFmt = new Intl.NumberFormat('vi-VN')
const digitsOf = (s) => s.replace(/\D/g, '').slice(0, 9)

function PaymentCard({ order, pay, payments, onSaved }) {
  const uid = useId()
  const due = pay.due
  const cod = order.payment === 'cod'
  const cancelled = order.status === 'da-huy'
  const [kind, setKind] = useState('thu')
  const [amount, setAmount] = useState(null) // null = dùng số gợi ý (số còn phải thu / số đã thu)
  const [note, setNote] = useState('')
  const [more, setMore] = useState(false)
  const save = useCallback((body) => adminApi.post(`orders/${order.code}/payments`, body), [order.code])
  const [run, busy, error] = useAction(save)
  const suggested = kind === 'thu' ? due : pay.paid
  const value = amount == null ? suggested : Number(digitsOf(amount) || 0)
  const shown = amount == null ? (suggested > 0 ? numFmt.format(suggested) : '') : digitsOf(amount)
  const ref = order.code.replace(/-/g, '')

  async function send(body) {
    const res = await run(body)
    if (res) {
      onSaved(res)
      setAmount(null)
      setNote('')
      setMore(false)
    }
  }

  return (
    <section className="admin-card order-pay" aria-labelledby={`${uid}-h`}>
      <div className="admin-card-head">
        <h3 id={`${uid}-h`} className="admin-h">
          Thanh toán
        </h3>
        <PayBadge status={order.paymentStatus} method={order.payment} />
      </div>
      <dl className="kv">
        <div>
          <dt>Phương thức</dt>
          <dd>{payMethodLabel(order.payment)}</dd>
        </div>
        {!cod && (
          <div>
            <dt>Nội dung chuyển khoản</dt>
            <dd className="kv-copy">
              <span className="pay-ref">{ref}</span>
              <Copy text={ref} />
            </dd>
          </div>
        )}
        <div>
          <dt>Đã thu / tổng</dt>
          <dd>
            {vnd(pay.paid)} / {vnd(pay.total)}
          </dd>
        </div>
        {due > 0 && !cancelled && (
          <div className="kv-total">
            <dt>Còn phải thu</dt>
            <dd>{vnd(due)}</dd>
          </div>
        )}
      </dl>

      {!cancelled && due > 0 && (
        <p className="track-hint cust-sees">
          <span>Khách đang thấy</span>
          {cod
            ? `Trả ${vnd(due)} khi nhận hàng.`
            : pay.transfer?.missing
              ? 'Chưa có mã VietQR (studio chưa cài tài khoản nhận tiền).'
              : `Mã VietQR ${pay.transfer?.bankName ?? ''} · ${vnd(due)} · nội dung ${ref}.${
                  pay.autoConfirm ? ' Tiền về sẽ tự xác nhận.' : ''
                }`}
        </p>
      )}

      {payments.length > 0 && (
        <ul className="pay-list">
          {payments.map((p) => (
            <li key={p._id}>
              <span className={p.amount < 0 ? 'pay-out' : 'pay-in'}>
                {p.amount < 0 ? '−' : '+'}
                {vnd(Math.abs(p.amount))}
              </span>
              <span className="cell-sub">
                {PAY_SOURCE[p.source]} · {fmtDateTime(p.at)}
                {p.by ? ` · ${p.by}` : ''}
                {p.content ? ` · ${p.content}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="field-err">{error}</p>}
      {/* Việc hay làm nhất: thấy tiền về thì ghi nhận đủ một lần bấm */}
      {!cancelled && due > 0 && !more && (
        <button
          type="button"
          className="btn btn-dark btn-sm"
          disabled={busy}
          onClick={() =>
            send({ kind: 'thu', amount: due, note: cod ? 'Thu tiền mặt' : 'Đã thấy tiền về tài khoản' })
          }
        >
          {busy ? 'Đang ghi…' : cod ? `Đã thu tiền mặt ${vnd(due)}` : `Đã nhận chuyển khoản ${vnd(due)}`}
        </button>
      )}

      {more ? (
        <form
          className="pay-form"
          onSubmit={(e) => {
            e.preventDefault()
            send({ kind, amount: value, note: note.trim() || undefined })
          }}
        >
          <div className="seg" role="group" aria-label="Loại giao dịch">
            <button
              type="button"
              aria-pressed={kind === 'thu'}
              onClick={() => {
                setKind('thu')
                setAmount(null)
              }}
            >
              Thu tiền
            </button>
            <button
              type="button"
              aria-pressed={kind === 'hoan'}
              onClick={() => {
                setKind('hoan')
                setAmount(null)
              }}
              disabled={pay.paid <= 0}
            >
              Hoàn tiền
            </button>
          </div>
          <div className="field">
            <label htmlFor={`${uid}-amt`}>Số tiền (₫)</label>
            <input
              id={`${uid}-amt`}
              inputMode="numeric"
              value={shown}
              onChange={(e) => setAmount(e.target.value)}
              onBlur={() => amount != null && setAmount(value ? numFmt.format(value) : '')}
            />
          </div>
          <div className="field">
            <label htmlFor={`${uid}-pnote`}>Ghi chú</label>
            <input
              id={`${uid}-pnote`}
              value={note}
              maxLength={200}
              placeholder={
                kind === 'thu' ? 'VD: khách chuyển thiếu, chuyển thêm' : 'VD: huỷ đơn, hoàn qua chuyển khoản'
              }
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="step-actions">
            <button type="submit" className="btn btn-dark btn-sm" disabled={busy || !(value > 0)}>
              {busy
                ? 'Đang ghi…'
                : `Ghi nhận ${kind === 'thu' ? 'đã thu' : 'đã hoàn'} ${value > 0 ? vnd(value) : ''}`}
            </button>
            <button type="button" className="link-quiet" onClick={() => setMore(false)}>
              Thôi
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="link-quiet" onClick={() => setMore(true)}>
          {pay.paid > 0 ? 'Ghi nhận số khác / hoàn tiền' : 'Ghi nhận số tiền khác'}
        </button>
      )}
    </section>
  )
}

function DeliveryCard({ order: o, customer, link }) {
  const uid = useId()
  const c = o.customer ?? {}
  const pickup = o.delivery === 'studio'
  // đơn mới lưu tách số nhà / phường; đơn cũ chỉ có một dòng address
  const lines =
    c.street || c.ward
      ? [c.street, [c.ward, c.province].filter(Boolean).join(', ')]
      : [[c.address, c.province].filter(Boolean).join(', ')]
  const full = lines.filter(Boolean).join(', ')

  return (
    <section className="admin-card order-ship" aria-labelledby={`${uid}-h`}>
      <h3 id={`${uid}-h`} className="admin-h">
        Nhận hàng
      </h3>
      <p className="cust-line">
        <Link to={`/quan-ly/khach-hang/${c.phone}`} className="row-link">
          {c.name}
        </Link>
        {customer?.tags?.map((t) => (
          <span key={t} className="crm-tag">
            {t}
          </span>
        ))}
      </p>
      <p className="cust-actions">
        <a href={`tel:${c.phone}`} className="btn btn-glass btn-sm">
          Gọi {c.phone}
        </a>
        <a href={zaloUrl(c.phone)} target="_blank" rel="noreferrer" className="btn btn-glass btn-sm">
          Zalo
        </a>
      </p>
      <dl className="kv">
        <div>
          <dt>Cách nhận</dt>
          <dd>{deliveryLabel(o.delivery)}</dd>
        </div>
        {!pickup && (
          <div>
            <dt>Địa chỉ</dt>
            <dd>
              {lines.filter(Boolean).map((l) => (
                <span key={l} className="addr-line">
                  {l}
                </span>
              ))}
              <Copy text={`${c.name}, ${c.phone}, ${full}`}>Chép tên, SĐT, địa chỉ</Copy>
            </dd>
          </div>
        )}
        {o.deliveryGeo?.lat != null && (
          <div>
            <dt>Vị trí khách ghim</dt>
            <dd>
              Cách studio {fmtKm(o.deliveryGeo.km)} km ·{' '}
              <a
                href={`https://www.google.com/maps?q=${o.deliveryGeo.lat},${o.deliveryGeo.lng}`}
                target="_blank"
                rel="noreferrer"
              >
                Mở bản đồ
              </a>
            </dd>
          </div>
        )}
        {customer?.stats && (
          <div>
            <dt>Đã mua</dt>
            <dd>
              {customer.stats.orders} đơn · {vnd(customer.stats.spent)}
            </dd>
          </div>
        )}
      </dl>
      {c.note && (
        <p className="cust-note">
          <span>Khách ghi chú</span>
          {c.note}
        </p>
      )}
      {link && (
        <div className="track-link">
          <span className="admin-muted">Link theo dõi đơn gửi cho khách</span>
          <code>{link}</code>
          <Copy text={link}>Chép link</Copy>
        </div>
      )}
    </section>
  )
}

function HistoryCard({ order, onSaved }) {
  const uid = useId()
  const [note, setNote] = useState('')
  const save = useCallback((body) => adminApi.patch(`orders/${order.code}`, body), [order.code])
  const [run, busy, error] = useAction(save)
  const history = order.history ?? []

  async function submit(e) {
    e.preventDefault()
    const res = await run({ note: note.trim() })
    if (res) {
      onSaved(res)
      setNote('')
    }
  }

  return (
    <section className="admin-card order-log" aria-labelledby={`${uid}-h`}>
      <h3 id={`${uid}-h`} className="admin-h">
        Nhật ký
      </h3>
      <form className="note-form" onSubmit={submit}>
        <div className="field">
          <label htmlFor={`${uid}-note`}>Ghi chú nội bộ (khách không thấy)</label>
          <textarea
            id={`${uid}-note`}
            rows={2}
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        {error && <p className="field-err">{error}</p>}
        {note.trim() && (
          <button type="submit" className="btn btn-dark btn-sm" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu ghi chú'}
          </button>
        )}
      </form>
      {history.length > 0 ? (
        <ol className="timeline">
          {[...history].reverse().map((h, i) => (
            <li key={i}>
              <span className="cell-sub">
                {fmtDateTime(h.at)}
                {h.by ? ` · ${h.by}` : ''}
              </span>
              {h.action === 'trang-thai' ? (
                <span>
                  {statusOf(h.from, order.delivery).label} →{' '}
                  <strong>{statusOf(h.to, order.delivery).label}</strong>
                  {h.note ? `: ${h.note}` : ''}
                </span>
              ) : (
                <span className="note-text">{h.note}</span>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="admin-muted">Chưa có thay đổi nào. Khách đặt lúc {fmtDateTime(order.createdAt)}.</p>
      )}
    </section>
  )
}
