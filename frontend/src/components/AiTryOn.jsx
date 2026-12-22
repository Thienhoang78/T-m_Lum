import { useEffect, useRef, useState } from 'react'
import { startTryOnLive, tryOnConfig } from '../api.js'
import { createLiveSession } from '../data/anywear.js'

// Phòng thử AI (Anywear Studio, data/anywear.js): AI vẽ chiếc áo khách đang thiết kế lên người qua camera.
// Mỗi lượt tính tiền theo giây nên chỉ mở camera và tạo live khi khách bấm "Bắt đầu thử" (StrictMode chạy hiệu ứng
// hai lần cũng không tạo live thừa); hết giờ, bấm Kết thúc hay đóng hộp thoại thì ngắt ngay. Backend chưa bật
// (chưa có ANYWEAR_API_KEY) thì chuyển sang áo 3D tự làm (onFallback).
// hasDesign: mặt trước áo đã có hình / chữ. makeImage(): Blob ảnh mặt trước áo kèm bản phối.
const MESSAGES = {
  camera: 'Chưa mở được camera. Hãy cho phép trang dùng camera rồi thử lại.',
  connect: 'Chưa vào được phòng thử AI, bạn thử lại sau ít phút nhé.',
  paused: 'Phòng thử AI đang tạm nghỉ. Bạn thử áo 3D nhé.',
}

const Spark = () => (
  <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
    <path
      d="M12 3l1.8 4.9L19 9.7l-5.2 1.8L12 16.4l-1.8-4.9L5 9.7l5.2-1.8zM18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
  </svg>
)

export default function AiTryOn({ hasDesign, makeImage, onFallback, onClose }) {
  const dialogRef = useRef(null)
  const localRef = useRef(null)
  const outRef = useRef(null)
  const sessionRef = useRef(null)
  const fallbackRef = useRef(onFallback)
  fallbackRef.current = onFallback
  const [cfg, setCfg] = useState(null) // { enabled, seconds, perDay, left }
  const [phase, setPhase] = useState('intro') // intro | camera | connecting | live | ended | error
  const [shown, setShown] = useState(false) // hình đã thay áo đang chạy
  const [remain, setRemain] = useState(0) // số giây còn lại của lượt đang thử
  const [error, setError] = useState(null) // { text, retry }

  useEffect(() => {
    const d = dialogRef.current
    if (d && !d.open) d.showModal()
    let alive = true
    tryOnConfig().then((c) => {
      if (!alive) return
      if (c.enabled) setCfg(c)
      else fallbackRef.current()
    })
    return () => {
      alive = false
      sessionRef.current?.stop()
    }
  }, [])

  // Đếm ngược; hết giờ thì ngắt để dừng tính tiền
  useEffect(() => {
    if (phase !== 'live') return
    if (remain <= 0) {
      sessionRef.current?.stop()
      setPhase('ended')
      return
    }
    const t = setTimeout(() => setRemain((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [phase, remain])

  const failWith = (text, retry = false) => {
    sessionRef.current?.stop()
    setError({ text, retry })
    setPhase('error')
  }

  async function start() {
    sessionRef.current?.stop()
    setError(null)
    setShown(false)
    const s = createLiveSession({
      localView: localRef.current,
      outputView: outRef.current,
      on: {
        output: () => setShown(true),
        end: () => {
          if (sessionRef.current === s) setPhase('ended')
        },
      },
    })
    sessionRef.current = s
    setPhase('camera')
    try {
      await s.openCamera()
    } catch {
      return failWith(MESSAGES.camera, true)
    }
    if (sessionRef.current !== s) return
    setPhase('connecting')
    let live
    try {
      const blob = await makeImage()
      if (!blob) throw Object.assign(new Error('Không xuất được ảnh áo'), { code: 'error' })
      live = await startTryOnLive(blob)
    } catch (e) {
      if (sessionRef.current !== s) return
      if (e.code === 'limit' || e.code === 'shop-limit') setCfg((c) => ({ ...c, left: 0 }))
      if (e.code === 'limit' || e.code === 'shop-limit' || e.code === 'busy' || e.code === 'offline')
        return failWith(e.message, e.code === 'busy' || e.code === 'offline')
      return failWith(MESSAGES.paused)
    }
    if (sessionRef.current !== s) return
    setCfg((c) => ({ ...c, left: live.left }))
    try {
      await s.start(live)
    } catch {
      if (sessionRef.current === s) failWith(MESSAGES.connect, live.left > 0)
      return
    }
    if (sessionRef.current !== s) return
    setRemain(live.seconds)
    setPhase('live')
  }

  function finish() {
    sessionRef.current?.stop()
    setPhase('ended')
  }
  function close() {
    sessionRef.current?.stop()
    dialogRef.current?.close() // sự kiện close gọi onClose
  }

  const canStart = !!cfg && hasDesign && cfg.left > 0
  const inRoom = phase === 'camera' || phase === 'connecting' || phase === 'live'
  const busy = inRoom && !(phase === 'live' && shown)
  const fallbackBtn = (
    <button type="button" className="btn btn-glass" onClick={onFallback}>
      Thử áo 3D (miễn phí, không giới hạn)
    </button>
  )

  return (
    <dialog
      ref={dialogRef}
      className="live live-ai"
      aria-label="Mặc thử AI"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header className="live-top">
        <h2 className="live-title">Mặc thử AI</h2>
        {/* đang thử: chỉ còn Kết thúc (dừng tính tiền) cho vừa một hàng trên điện thoại; Esc / Back vẫn đóng hẳn */}
        {phase === 'live' ? (
          <>
            <span className="live-timer" role="timer">
              Còn {remain} giây
            </span>
            <button type="button" className="btn btn-dark btn-sm" onClick={finish}>
              Kết thúc
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-dark btn-sm" onClick={close}>
            Đóng
          </button>
        )}
      </header>

      <div className="live-stage">
        {/* thư viện RTC vẽ camera vào localRef và hình đã thay áo vào outRef. Hình đã thay áo nằm chồng lên camera
            và chỉ làm trong suốt khi chưa tới lượt, không ẩn hẳn: Chrome không tự phát video đang display: none */}
        <video ref={localRef} className="live-ai-video" playsInline muted autoPlay hidden={!inRoom} />
        <video
          ref={outRef}
          className={`live-ai-video live-ai-out${phase === 'live' && shown ? ' is-on' : ''}`}
          playsInline
          muted
          autoPlay
          hidden={!inRoom}
          aria-label="Hình camera có áo đang mặc thử"
        />

        {busy && (
          <p className="live-hint" role="status" aria-live="polite">
            {phase === 'camera' ? 'Đang mở camera…' : 'Đang mặc áo cho bạn…'}
          </p>
        )}

        {phase === 'intro' && (
          <div className="live-card">
            <Spark />
            <h3>Mặc thử áo bằng AI</h3>
            {!cfg ? (
              <p>Đang mở phòng thử…</p>
            ) : (
              <>
                <p>
                  AI vẽ chiếc áo bạn đang thiết kế lên người bạn qua camera, mỗi lượt {cfg.seconds} giây. Đứng
                  cách camera khoảng 1 m, thấy rõ nửa người trên.
                </p>
                <p className="live-quota">
                  Hôm nay còn <strong>{cfg.left}</strong> / {cfg.perDay} lượt
                </p>
                {!hasDesign && (
                  <p className="live-warn">Thêm hình hoặc chữ lên mặt trước áo trước khi thử nhé.</p>
                )}
                <button type="button" className="btn btn-brand" onClick={start} disabled={!canStart}>
                  Bắt đầu thử
                </button>
              </>
            )}
            {fallbackBtn}
          </div>
        )}

        {phase === 'ended' && (
          <div className="live-card">
            <Spark />
            <h3>Xong lượt thử</h3>
            <p className="live-quota">
              Hôm nay còn <strong>{cfg?.left ?? 0}</strong> lượt mặc thử AI
            </p>
            {canStart && (
              <button type="button" className="btn btn-brand" onClick={start}>
                Thử lần nữa
              </button>
            )}
            {fallbackBtn}
          </div>
        )}

        {phase === 'error' && (
          <div className="live-card" role="alert">
            <h3>Chưa thử được</h3>
            <p>{error?.text}</p>
            {error?.retry && canStart && (
              <button type="button" className="btn btn-brand" onClick={start}>
                Thử lại
              </button>
            )}
            {fallbackBtn}
          </div>
        )}
      </div>
    </dialog>
  )
}
