import { useEffect, useId, useRef, useState } from 'react'
import { PROVINCES, STUDIO, shipFee } from '../data/pricing.js'
import NearbyShip from './NearbyShip.jsx'
import { addressErrors, saveAddress } from '../data/address.js'

// Địa chỉ nhận hàng ở bước 5 trang đặt hàng: một ô tóm tắt, bấm thì mở hộp nhập riêng (máy tính: hộp giữa màn hình;
// điện thoại: trang phủ kín màn hình, nút Back của trình duyệt đóng hộp). Nhận tại studio thì chỉ hỏi người nhận.
// Địa chỉ lưu trên máy này (localStorage) nếu khách để tick "Lưu cho lần sau".

const provinceName = (key) => PROVINCES.find((p) => p.key === key)?.name ?? ''

// Ô tóm tắt trong bước 5 + hộp nhập
export function AddressCard({ id, value, delivery, error, onSave, quoteFor, onOpenChange }) {
  const [open, setOpen] = useState(false)
  const ship = delivery === 'giao-hang'
  const filled = Object.keys(addressErrors(value, delivery)).length === 0
  const setOpenBoth = (v) => {
    setOpen(v)
    onOpenChange?.(v)
  }
  return (
    <div className={`addr-card${error ? ' has-error' : ''}`}>
      <p className="opt-label">{ship ? 'Địa chỉ nhận hàng' : 'Người nhận'}</p>
      {filled ? (
        <div className="addr-sum">
          <p>
            <strong>{value.name.trim()}</strong> · {value.phone.replace(/\s/g, '')}
            {ship && (
              <>
                <br />
                {value.address.trim()}, {provinceName(value.province)}
              </>
            )}
          </p>
          <button
            type="button"
            id={id}
            className="btn btn-glass btn-sm"
            aria-describedby={error ? `${id}-err` : undefined}
            onClick={() => setOpenBoth(true)}
          >
            Thay đổi
          </button>
        </div>
      ) : (
        <button
          type="button"
          id={id}
          className="addr-add"
          aria-describedby={error ? `${id}-err` : undefined}
          onClick={() => setOpenBoth(true)}
        >
          <span aria-hidden="true">+</span> Thêm {ship ? 'địa chỉ nhận hàng' : 'người nhận'}
        </button>
      )}
      {error && (
        <p className="field-err" id={`${id}-err`}>
          {error}
        </p>
      )}
      {open && (
        <AddressDialog
          value={value}
          delivery={delivery}
          quoteFor={quoteFor}
          onSave={(v, remember) => {
            onSave(v)
            saveAddress(
              remember ? { name: v.name, phone: v.phone, province: v.province, address: v.address } : null
            )
          }}
          onClose={() => {
            setOpenBoth(false)
            // trả con trỏ về nút mở hộp (nút đổi từ "Thêm" sang "Thay đổi" sau khi lưu)
            setTimeout(() => document.getElementById(id)?.focus(), 0)
          }}
        />
      )}
    </div>
  )
}

function AddressDialog({ value, delivery, quoteFor, onSave, onClose }) {
  const ref = useRef(null)
  const uid = useId()
  const ship = delivery === 'giao-hang'
  const [draft, setDraft] = useState(() => ({ ...value }))
  const [remember, setRemember] = useState(true)
  const [errors, setErrors] = useState({})
  const pushed = useRef(false)

  // Hộp modal thật (showModal: phần còn lại của trang không bấm / tab được, Esc đóng); khoá cuộn trang phía sau.
  // Thêm một mục lịch sử để nút Back (điện thoại) đóng hộp thay vì rời trang.
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    // con trỏ vào ô đầu tiên (showModal mặc định đưa con trỏ vào nút Đóng)
    d?.querySelector('input')?.focus()
    document.documentElement.classList.add('addr-lock')
    window.history.pushState({ ...window.history.state, addrBox: true }, '')
    pushed.current = true
    const onPop = () => {
      pushed.current = false
      d?.close()
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      document.documentElement.classList.remove('addr-lock')
    }
  }, [])

  const close = () => ref.current?.close()
  const handleClose = () => {
    // đóng bằng nút / Esc: bỏ mục lịch sử đã thêm
    if (pushed.current) {
      pushed.current = false
      window.history.back()
    }
    onClose()
  }

  const set = (k, v) => {
    setDraft((d) => ({ ...d, [k]: v }))
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }))
  }
  function save() {
    const e = addressErrors(draft, delivery)
    setErrors(e)
    const first = ['name', 'phone', 'province', 'address'].find((k) => e[k])
    if (first) return document.getElementById(`${uid}-${first}`)?.focus()
    onSave({ ...draft, phone: draft.phone.trim() }, remember)
    close()
  }

  const field = (k, label, props = {}) => (
    <div className="field">
      <label htmlFor={`${uid}-${k}`}>{label}</label>
      <input
        id={`${uid}-${k}`}
        value={draft[k]}
        onChange={(ev) => set(k, ev.target.value)}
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
  const nearStudio = ship && draft.province === STUDIO.province

  return (
    <dialog
      ref={ref}
      className="addr-dialog"
      aria-labelledby={`${uid}-title`}
      onClose={handleClose}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <form
        className="addr-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <header className="addr-head">
          <button
            type="button"
            className="addr-back"
            onClick={close}
            aria-label="Đóng, quay lại trang đặt hàng"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path
                d="M15 5l-7 7 7 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <h2 id={`${uid}-title`}>{ship ? 'Địa chỉ nhận hàng' : 'Người nhận'}</h2>
        </header>
        <div className="addr-body">
          {field('name', 'Họ tên', { autoComplete: 'name' })}
          {field('phone', 'Số điện thoại', { type: 'tel', inputMode: 'tel', autoComplete: 'tel' })}
          {ship && (
            <>
              <div className="field">
                <label htmlFor={`${uid}-province`}>Tỉnh / thành phố</label>
                <select
                  id={`${uid}-province`}
                  value={draft.province}
                  autoComplete="address-level1"
                  onChange={(ev) => set('province', ev.target.value)}
                  aria-invalid={!!errors.province}
                  aria-describedby={errors.province ? `${uid}-province-err` : undefined}
                >
                  <option value="">Chọn tỉnh / thành phố</option>
                  {PROVINCES.map((p) => (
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
              {field('address', 'Địa chỉ cụ thể (số nhà, đường, phường / xã)', {
                autoComplete: 'street-address',
              })}
              {nearStudio && (
                <NearbyShip
                  geo={draft.geo}
                  onChange={(g) => set('geo', g)}
                  q={quoteFor(draft.province, draft.geo)}
                  fee={shipFee(draft.province)}
                />
              )}
            </>
          )}
          <label className="addr-remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Lưu cho lần sau trên máy này
          </label>
        </div>
        <footer className="addr-foot">
          <button type="button" className="btn btn-glass" onClick={close}>
            Huỷ
          </button>
          <button type="submit" className="btn btn-dark">
            Lưu địa chỉ
          </button>
        </footer>
      </form>
    </dialog>
  )
}
