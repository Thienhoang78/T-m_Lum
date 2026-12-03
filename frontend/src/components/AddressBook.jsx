import { Suspense, lazy, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  ADDRESS_LABELS,
  MAX_ADDRESSES,
  addressErrors,
  formatAddress,
  isAddressOk,
  loadWards,
  needsPin,
} from '../data/address.js'
import { PRICING, PROVINCES, STUDIO, fmtKm, shipQuote, vnd } from '../data/pricing.js'

// Bản đồ (Leaflet) chỉ tải khi khách bấm ghim vị trí
const LocationPicker = lazy(() => import('./LocationPicker.jsx'))

// Sổ địa chỉ nhận hàng kiểu Shopee:
// - AddressSection: khối "Địa chỉ nhận hàng" ở trang đặt hàng (địa chỉ đang chọn + Thay đổi / Thêm địa chỉ)
// - AddressDialog: hộp thoại chọn trong sổ, thêm / sửa / xoá địa chỉ
// - AddressManager: trang "Địa chỉ của tôi"
// book = useAddressBook(user) (data/address.js)

const PinIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path
      d="M12 21s-6.5-6.1-6.5-11.2A6.5 6.5 0 0118.5 9.8C18.5 14.9 12 21 12 21z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="9.8" r="2.3" fill="currentColor" />
  </svg>
)

// Một địa chỉ: người nhận | số điện thoại / địa chỉ / nhãn
export function AddressCard({ a }) {
  const ship = needsPin(a.province) && a.geo ? shipQuote(a.province, a.geo) : null
  return (
    <span className="addr-card">
      <span className="addr-who">
        <strong>{a.name}</strong>
        <span>{a.phone}</span>
      </span>
      <span className="addr-line">{formatAddress(a)}</span>
      <span className="addr-tags">
        {a.isDefault && <span className="addr-tag is-default">Mặc định</span>}
        <span className="addr-tag">{ADDRESS_LABELS[a.label] ?? ADDRESS_LABELS['nha-rieng']}</span>
        {ship && <span className="addr-tag is-km">Cách studio {fmtKm(ship.km)} km</span>}
        {!isAddressOk(a) && <span className="addr-tag is-warn">Thiếu thông tin</span>}
      </span>
    </span>
  )
}

// Khối địa chỉ ở trang đặt hàng. selected: địa chỉ đang chọn (hoặc null); onSelect(id)
export function AddressSection({ id, book, selected, onSelect, error, errorId, prefill }) {
  const [dialog, setDialog] = useState(null) // 'list' | 'form' | null
  if (book.loading) return <p className="addr-muted">Đang tải sổ địa chỉ…</p>
  return (
    <div className="addr-section" id={id}>
      {selected ? (
        <div className={`addr-current${isAddressOk(selected) ? '' : ' is-warn'}`}>
          <span className="addr-pin" aria-hidden="true">
            <PinIcon />
          </span>
          <AddressCard a={selected} />
          <button
            type="button"
            className="btn btn-glass btn-sm"
            onClick={() => setDialog('list')}
            aria-describedby={error ? errorId : undefined}
          >
            Thay đổi
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="addr-add"
          onClick={() => setDialog(book.list.length ? 'list' : 'form')}
          aria-describedby={error ? errorId : undefined}
        >
          <span aria-hidden="true">+</span>
          {book.list.length ? 'Chọn địa chỉ nhận hàng' : 'Thêm địa chỉ nhận hàng'}
        </button>
      )}
      {book.loadError && <p className="auth-status error">{book.loadError}</p>}
      {error && (
        <p className="field-err" id={errorId}>
          {error}
        </p>
      )}
      {dialog && (
        <AddressDialog
          book={book}
          start={dialog}
          selectedId={selected?.id}
          onSelect={onSelect}
          prefill={prefill}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}

// Hộp thoại sổ địa chỉ. start: 'list' (chọn trong sổ) hoặc 'form' (thêm mới / sửa `editing`).
// onSelect(id): khi chọn hoặc vừa thêm địa chỉ (bỏ trống ở trang quản lý sổ: lưu xong là đóng).
export function AddressDialog({
  book,
  start = 'list',
  editing: editStart = null,
  selectedId,
  onSelect,
  prefill,
  onClose,
}) {
  const ref = useRef(null)
  const titleId = useId()
  const [view, setView] = useState(start)
  const [editing, setEditing] = useState(editStart)
  const [picked, setPicked] = useState(selectedId ?? book.list[0]?.id ?? null)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  const close = () => ref.current?.close()

  function openForm(a) {
    setEditing(a)
    setView('form')
  }
  // Lưu xong: thêm mới thì chọn luôn địa chỉ đó và đóng; sửa thì về danh sách (mở thẳng form thì đóng)
  function saved(a, isNew) {
    if (isNew && onSelect) {
      onSelect(a.id)
      return close()
    }
    if (start === 'form') return close()
    setPicked(a.id)
    setView('list')
  }
  function deleted(id) {
    if (picked === id) setPicked(book.list.find((x) => x.id !== id)?.id ?? null)
    if (start === 'form' || book.list.length <= 1) return close()
    setView('list')
  }

  return (
    <dialog
      ref={ref}
      className="auth addr-dialog"
      aria-labelledby={titleId}
      // React chuyển sự kiện close của hộp thoại con (bản đồ ghim vị trí) lên đây: chỉ đóng khi chính hộp thoại này đóng
      onClose={(e) => e.target === ref.current && onClose()}
      // bấm ra ngoài chỉ đóng khi đang xem danh sách, không làm mất địa chỉ đang nhập
      onClick={(e) => view === 'list' && e.target === ref.current && close()}
    >
      <div className="auth-card addr-dialog-card">
        <button type="button" className="auth-close" aria-label="Đóng" onClick={close}>
          ×
        </button>
        {view === 'list' ? (
          <>
            <h2 id={titleId} className="addr-dialog-title">
              Địa chỉ của tôi
            </h2>
            {book.list.length ? (
              <div className="addr-list" role="radiogroup" aria-labelledby={titleId}>
                {book.list.map((a) => (
                  <div key={a.id} className="addr-item">
                    <label className="addr-opt">
                      <input
                        type="radio"
                        name={`${titleId}-pick`}
                        checked={picked === a.id}
                        onChange={() => setPicked(a.id)}
                      />
                      <AddressCard a={a} />
                    </label>
                    <button type="button" className="link" onClick={() => openForm(a)}>
                      Sửa
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="addr-muted">Sổ địa chỉ đang trống.</p>
            )}
            {book.list.length < MAX_ADDRESSES && (
              <button type="button" className="addr-add" onClick={() => openForm(null)}>
                <span aria-hidden="true">+</span> Thêm địa chỉ mới
              </button>
            )}
            <LocalNote book={book} />
            <div className="addr-actions">
              <button type="button" className="btn btn-glass" onClick={close}>
                Huỷ
              </button>
              <button
                type="button"
                className="btn btn-dark"
                disabled={!picked}
                onClick={() => {
                  onSelect?.(picked)
                  close()
                }}
              >
                Xác nhận
              </button>
            </div>
          </>
        ) : (
          <AddressForm
            key={editing?.id ?? 'new'}
            titleId={titleId}
            book={book}
            initial={editing}
            prefill={prefill}
            backLabel={start === 'list' ? 'Trở lại' : 'Huỷ'}
            onBack={() => (start === 'list' ? setView('list') : close())}
            onSaved={saved}
            onDeleted={deleted}
          />
        )}
      </div>
    </dialog>
  )
}

const LocalNote = ({ book }) =>
  book.remote ? null : (
    <p className="addr-muted addr-local">
      Bạn chưa đăng nhập nên sổ địa chỉ được lưu trên trình duyệt này. Đăng nhập để lưu vào tài khoản.
    </p>
  )

const EMPTY = { name: '', phone: '', province: '', ward: null, wardName: '', street: '', geo: null }

// Form địa chỉ mới / sửa địa chỉ
function AddressForm({ titleId, book, initial, prefill, backLabel, onBack, onSaved, onDeleted }) {
  const uid = useId()
  const first = !initial && book.list.length === 0
  const [f, setF] = useState(() =>
    initial
      ? { ...EMPTY, ...initial }
      : {
          ...EMPTY,
          name: prefill?.name ?? '',
          phone: prefill?.phone ?? '',
          label: 'nha-rieng',
          isDefault: first,
        }
  )
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const set = (patch) => {
    setF((x) => ({ ...x, ...patch }))
    const keys = Object.keys(patch)
    if (keys.some((k) => errors[k]))
      setErrors((e) => ({ ...e, ...Object.fromEntries(keys.map((k) => [k, undefined])) }))
  }

  async function submit(ev) {
    ev.preventDefault()
    const e = addressErrors(f)
    setErrors(e)
    setStatus(null)
    const firstBad = ['name', 'phone', 'province', 'ward', 'street', 'geo'].find((k) => e[k])
    if (firstBad) {
      const el = document.getElementById(`${uid}-${firstBad}`)
      ;(el?.matches('input, select, button') ? el : el?.querySelector('input, select, button'))?.focus()
      return
    }
    setBusy(true)
    try {
      if (initial) {
        await book.update(initial.id, f)
        onSaved({ ...f, id: initial.id }, false)
      } else {
        onSaved(await book.add(f), true)
      }
    } catch (err) {
      if (err.field) setErrors({ [err.field]: err.message })
      else setStatus(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!confirmDelete) return setConfirmDelete(true)
    setBusy(true)
    try {
      await book.remove(initial.id)
      onDeleted(initial.id)
    } catch (err) {
      setStatus(err.message)
      setBusy(false)
    }
  }

  const input = (k, label, props = {}) => (
    <div className="field">
      <label htmlFor={`${uid}-${k}`}>{label}</label>
      <input
        id={`${uid}-${k}`}
        value={f[k] ?? ''}
        onChange={(ev) => set({ [k]: ev.target.value })}
        aria-invalid={!!errors[k]}
        aria-describedby={errors[k] ? `${uid}-${k}-err` : undefined}
        {...props}
      />
      {errors[k] && (
        <p className="field-err" id={`${uid}-${k}-err`}>
          {errors[k]}
        </p>
      )}
    </div>
  )

  return (
    <form className="addr-form" onSubmit={submit} noValidate>
      <h2 id={titleId} className="addr-dialog-title">
        {initial ? 'Sửa địa chỉ' : 'Địa chỉ mới'}
      </h2>
      <div className="addr-row">
        {input('name', 'Họ và tên người nhận', { autoComplete: 'name' })}
        {input('phone', 'Số điện thoại', { type: 'tel', inputMode: 'tel', autoComplete: 'tel' })}
      </div>
      <div className="field">
        <label htmlFor={`${uid}-province`}>Tỉnh / Thành phố</label>
        <select
          id={`${uid}-province`}
          value={f.province}
          autoComplete="address-level1"
          onChange={(ev) => set({ province: ev.target.value, ward: null, wardName: '' })}
          aria-invalid={!!errors.province}
          aria-describedby={errors.province ? `${uid}-province-err` : undefined}
        >
          <option value="">Chọn tỉnh / thành phố</option>
          {[...PROVINCES]
            .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
            .map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
        </select>
        {errors.province && (
          <p className="field-err" id={`${uid}-province-err`}>
            {errors.province}
          </p>
        )}
      </div>
      <div className="field">
        <label htmlFor={`${uid}-ward`}>Phường / Xã</label>
        <WardCombobox
          id={`${uid}-ward`}
          province={f.province}
          value={f.ward}
          onChange={(w) => set({ ward: w.code, wardName: w.name })}
          invalid={!!errors.ward}
          describedBy={errors.ward ? `${uid}-ward-err` : `${uid}-ward-hint`}
        />
        {errors.ward ? (
          <p className="field-err" id={`${uid}-ward-err`}>
            {errors.ward}
          </p>
        ) : (
          <p className="addr-hint" id={`${uid}-ward-hint`}>
            Theo đơn vị hành chính mới từ 1/7/2025 (không còn quận / huyện). Gõ để tìm nhanh.
          </p>
        )}
      </div>
      {input('street', 'Địa chỉ cụ thể', {
        placeholder: 'Số nhà, tên đường, toà nhà, thôn / tổ…',
        autoComplete: 'street-address',
      })}
      {needsPin(f.province) && (
        <PinField id={`${uid}-geo`} geo={f.geo} onChange={(geo) => set({ geo })} error={errors.geo} />
      )}

      <fieldset className="addr-fieldset">
        <legend>Loại địa chỉ</legend>
        <div className="pills">
          {Object.entries(ADDRESS_LABELS).map(([k, label]) => (
            <button
              key={k}
              type="button"
              className="pill"
              aria-pressed={(f.label ?? 'nha-rieng') === k}
              onClick={() => set({ label: k })}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="addr-check">
        <input
          type="checkbox"
          checked={!!f.isDefault || first || !!initial?.isDefault}
          disabled={first || !!initial?.isDefault}
          onChange={(ev) => set({ isDefault: ev.target.checked })}
        />
        Đặt làm địa chỉ mặc định
      </label>

      {status && (
        <p className="auth-status error" role="alert">
          {status}
        </p>
      )}
      <div className="addr-actions">
        {initial && (
          <button type="button" className="link addr-delete" onClick={remove} disabled={busy}>
            {confirmDelete ? 'Bấm lần nữa để xoá' : 'Xoá địa chỉ'}
          </button>
        )}
        <button type="button" className="btn btn-glass" onClick={onBack} disabled={busy}>
          {backLabel}
        </button>
        <button type="submit" className="btn btn-dark" disabled={busy}>
          {busy ? 'Đang lưu…' : 'Hoàn thành'}
        </button>
      </div>
    </form>
  )
}

// Bỏ dấu, chữ thường để tìm phường / xã không cần gõ dấu
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase()
const TYPE_RE = /^(Phường|Xã|Đặc khu)\s+/

// Ô chọn phường / xã có tìm kiếm (combobox): gõ "hai chau" ra "Phường Hải Châu"
function WardCombobox({ id, province, value, onChange, invalid, describedBy }) {
  const listId = `${id}-list`
  const [wards, setWards] = useState(null)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const listRef = useRef(null)

  useEffect(() => {
    let alive = true
    loadWards().then((w) => alive && setWards(w))
    return () => {
      alive = false
    }
  }, [])

  const all = useMemo(
    () =>
      (wards?.[province] ?? [])
        .map(([code, name]) => ({
          code,
          name,
          short: name.replace(TYPE_RE, ''),
          type: TYPE_RE.exec(name)?.[1] ?? '',
          key: fold(name),
        }))
        .sort((a, b) => a.short.localeCompare(b.short, 'vi')),
    [wards, province]
  )
  const current = all.find((w) => w.code === value) ?? null
  const q = fold(text.trim())
  const shown = open ? all.filter((w) => !q || w.key.includes(q)) : []

  useEffect(() => setActive(0), [text, province])
  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  function pick(w) {
    onChange(w)
    setText('')
    setOpen(false)
  }
  function onKeyDown(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return setOpen(true)
      const d = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => Math.min(shown.length - 1, Math.max(0, i + d)))
    } else if (e.key === 'Enter' && open) {
      e.preventDefault()
      if (shown[active]) pick(shown[active])
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation() // không đóng cả hộp thoại
      setOpen(false)
      setText('')
    }
  }

  const disabled = !province
  return (
    <div className="ward-box">
      <input
        id={id}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && shown[active] ? `${listId}-${shown[active].code}` : undefined}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        autoComplete="off"
        disabled={disabled}
        placeholder={
          disabled ? 'Chọn tỉnh / thành phố trước' : wards ? 'Tìm phường / xã' : 'Đang tải danh sách…'
        }
        value={open ? text : (current?.name ?? '')}
        onChange={(e) => {
          setText(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          setText('')
        }}
        onKeyDown={onKeyDown}
      />
      <span className="ward-caret" aria-hidden="true" />
      {open && (
        <ul className="ward-list" id={listId} role="listbox" ref={listRef}>
          {shown.length ? (
            shown.map((w, i) => (
              <li
                key={w.code}
                id={`${listId}-${w.code}`}
                data-i={i}
                role="option"
                aria-selected={w.code === value}
                className={i === active ? 'is-active' : undefined}
                // giữ focus ở ô nhập để không bị blur trước khi chọn
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(w)}
              >
                {w.short} <small>{w.type}</small>
              </li>
            ))
          ) : (
            <li className="ward-empty" role="option" aria-disabled="true" aria-selected="false">
              {wards ? 'Không thấy phường / xã này' : 'Đang tải…'}
            </li>
          )}
        </ul>
      )}
    </div>
  )
}

// Ghim vị trí nhận hàng (tỉnh của studio): khoảng cách tới studio quyết định phí giao
function PinField({ id, geo, onChange, error }) {
  const [open, setOpen] = useState(false)
  const ship = geo ? shipQuote(STUDIO.province, geo) : null
  const r = PRICING.freeShipRadiusKm
  return (
    <div className={`near-ship${ship ? (ship.nearby ? ' is-in' : ' is-out') : ''}`} id={id}>
      <p className="near-title">
        <PinIcon />
        Vị trí trên bản đồ
      </p>
      <p className="near-text" role="status">
        {!ship ? (
          `Ghim vị trí để tính phí giao: trong ${r} km quanh studio miễn phí, xa hơn tính theo khoảng cách.`
        ) : (
          <>
            <strong>Cách studio {fmtKm(ship.km)} km</strong>
            {ship.fee === 0 ? ': miễn phí giao hàng.' : `: phí giao ${vnd(ship.fee)}.`}
          </>
        )}
      </p>
      <p className="near-actions">
        <button
          type="button"
          className="btn btn-glass btn-sm"
          onClick={() => setOpen(true)}
          aria-describedby={error ? `${id}-err` : undefined}
        >
          {geo ? 'Đổi vị trí' : 'Ghim vị trí trên bản đồ'}
        </button>
      </p>
      {error && (
        <p className="field-err" id={`${id}-err`}>
          {error}
        </p>
      )}
      {open && (
        <Suspense fallback={<p className="near-note">Đang tải bản đồ…</p>}>
          <LocationPicker initial={geo} onPick={onChange} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </div>
  )
}

// Trang "Địa chỉ của tôi": danh sách + sửa, xoá, đặt mặc định, thêm mới
export function AddressManager({ book, prefill }) {
  const [dialog, setDialog] = useState(null) // { editing: địa chỉ | null }
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState(null)

  async function act(id, fn) {
    setBusyId(id)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="addr-manager">
      <div className="addr-manager-head">
        <p className="addr-muted">
          {book.list.length}/{MAX_ADDRESSES} địa chỉ
        </p>
        {book.list.length < MAX_ADDRESSES && (
          <button type="button" className="btn btn-dark btn-sm" onClick={() => setDialog({ editing: null })}>
            + Thêm địa chỉ mới
          </button>
        )}
      </div>
      {error && <p className="auth-status error">{error}</p>}
      {book.loading ? (
        <p className="addr-muted">Đang tải…</p>
      ) : book.loadError ? (
        <p className="auth-status error">{book.loadError}</p>
      ) : !book.list.length ? (
        <p className="addr-muted">Chưa có địa chỉ nào. Thêm địa chỉ để lần sau đặt hàng nhanh hơn.</p>
      ) : (
        <ul className="addr-rows">
          {book.list.map((a) => (
            <li key={a.id} className="addr-row-item">
              <AddressCard a={a} />
              <span className="addr-row-actions">
                <button type="button" className="link" onClick={() => setDialog({ editing: a })}>
                  Sửa
                </button>
                {!a.isDefault && (
                  <>
                    <button
                      type="button"
                      className="link"
                      disabled={busyId === a.id}
                      onClick={() => act(a.id, () => book.remove(a.id))}
                    >
                      Xoá
                    </button>
                    <button
                      type="button"
                      className="btn btn-glass btn-sm"
                      disabled={busyId === a.id}
                      onClick={() => act(a.id, () => book.makeDefault(a.id))}
                    >
                      Thiết lập mặc định
                    </button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <LocalNote book={book} />
      {dialog && (
        <AddressDialog
          book={book}
          start="form"
          editing={dialog.editing}
          prefill={prefill}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}
