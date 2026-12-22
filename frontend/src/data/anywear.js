// Mặc thử AI bằng camera qua Anywear Studio (https://anywear.studio/developers): AI vẽ lại người đang mặc đúng chiếc
// áo khách đang thiết kế, theo thời gian thực. Khoá API nằm ở backend (app/api/tryon/live): backend tạo "live" và
// đưa về mã vào kênh video (Alibaba Cloud RTC), mã của luồng video đã thay áo (renderUid) và client_secret cho
// WebSocket điều khiển. Ở đây: mở camera, vào kênh, đẩy camera lên, nối WebSocket gửi conn_init (Anywear bắt đầu
// tính tiền khi trả success), rồi hiện luồng video đã thay áo. Thư viện RTC (~1,5 MB) chỉ tải khi khách bấm thử.

const WS_URL = 'wss://api.anywear.studio/live/ws/live/connect'
const START_MS = 45000 // live chưa chạy sau chừng này thì bỏ (Anywear không tính tiền live chưa bắt đầu)
const RETRY_MS = 1000 // conn_init bị trả NOT_READY (chưa thấy hình camera) thì gửi lại sau
const CAMERA = 1 // AliRtcVideoTrack.AliRtcVideoTrackCamera
const FRONT = 1 // AliRtcCameraDirection.CAMERA_FRONT

// Loại khung WebSocket (tài liệu Anywear)
const T = { CONN_INIT: 1, CONN_INIT_ACK: 2, HANGUP: 5, HANGUP_BY_SERVER: 6, SWITCH_FAILED: 14 }

// Một lượt thử. localView / outputView: thẻ <video> cho hình camera của khách và hình đã thay áo.
// on.output(): luồng đã thay áo bắt đầu chạy. on.end(reason): live kết thúc (hết giờ, khách đóng, server ngắt...).
export function createLiveSession({ localView, outputView, on = {} }) {
  let engine = null
  let ws = null
  let stopped = false
  let started = false
  let seq = -1 // khung đầu seq_id 1; Anywear trả lời bằng seq_id + 1
  let retry = 0
  let timer = 0 // hạn vào phòng thử
  let live = null

  const end = (reason) => {
    if (stopped) return
    stop(reason)
    on.end?.(reason)
  }

  // Bước 1 (trong cú bấm của khách): mở camera, hiện hình xem trước. Lỗi = khách chặn camera / máy không có camera.
  async function openCamera() {
    const { default: AliRtcEngine } = await import('aliyun-rtc-sdk')
    if (stopped) return
    engine = AliRtcEngine.getInstance()
    // chỉ cần hình: không xin micro, không nhận tiếng
    engine.setDefaultSubscribeAllRemoteAudioStreams(false)
    await engine.publishLocalAudioStream(false)
    await engine.setCameraCapturerConfiguration({
      width: 1280,
      height: 720,
      frameRate: 30,
      cameraDirection: FRONT,
    })
    await engine.setLocalViewConfig(localView, CAMERA)
    await engine.startPreview()
  }

  // Bước 2: vào phòng thử với thông tin backend vừa tạo. Xong khi Anywear báo live đã chạy (bắt đầu tính tiền).
  function start(creds) {
    live = creds
    return new Promise((resolve, reject) => {
      timer = setTimeout(() => fail('timeout'), START_MS)
      function fail(reason) {
        clearTimeout(timer)
        if (started) return end(reason)
        stop(reason)
        reject(Object.assign(new Error('Chưa vào được phòng thử'), { code: reason }))
      }

      engine.on('remoteTrackAvailableNotify', (uid, _audio, video) => {
        if (uid !== creds.renderUid || !video) return
        engine.setRemoteViewConfig(outputView, uid, CAMERA)
        outputView.play().catch(() => {})
      })
      engine.on('remoteUserOffLineNotify', (uid) => {
        if (uid === creds.renderUid && started) end('render-offline')
      })
      engine.on('bye', () => fail('rtc-bye'))
      outputView.addEventListener('playing', () => on.output?.(), { once: true })

      engine
        .joinChannel(creds.token, 'Khach Tum Lum')
        .catch(() => Promise.reject('rtc-join'))
        .then(async () => {
          if (stopped) return
          // thư viện có lúc nhả camera lúc vào kênh: mở lại và đẩy lên, không thì Anywear không có hình để vẽ áo
          if (!engine.isCameraOn()) {
            await engine.publishLocalVideoStream(true).catch(() => Promise.reject('camera'))
            await engine.startPreview().catch(() => {})
          }
          if (stopped) return
          const connId = `tl-${Math.random().toString(36).slice(2, 12)}`
          const q = new URLSearchParams({
            live_id: creds.liveId,
            conn_id: connId,
            client_secret: creds.clientSecret,
          })
          ws = new WebSocket(`${WS_URL}?${q}`)
          const send = (type, payload) =>
            ws?.readyState === WebSocket.OPEN &&
            ws.send(
              JSON.stringify({ type, live_id: creds.liveId, conn_id: connId, seq_id: (seq += 2), payload })
            )
          const init = () => send(T.CONN_INIT, { conn_init: { version: 1 } })
          live.send = send
          ws.onopen = init
          ws.onmessage = (e) => {
            let msg
            try {
              msg = JSON.parse(e.data)
            } catch {
              return
            }
            const p = msg.payload ?? {}
            if (msg.type === T.CONN_INIT_ACK) {
              const ack = p.conn_init_ack ?? p
              const code = msg.error_code ?? p.error_code ?? ack.error_code
              if (ack.success === true) {
                started = true
                clearTimeout(timer)
                return resolve()
              }
              // camera chưa tới máy chủ: chờ rồi gửi lại
              if (!code || code === 'NOT_READY') {
                clearTimeout(retry)
                retry = setTimeout(init, RETRY_MS)
                return
              }
              return fail(code)
            }
            if (msg.type === T.HANGUP_BY_SERVER)
              return fail(p.hangup?.hangup_reason ?? p.hangup_reason ?? 'server-hangup')
            if (import.meta.env.DEV && msg.type !== T.SWITCH_FAILED) console.debug('[anywear]', msg)
          }
          ws.onclose = (e) => {
            ws = null
            if (!stopped) fail(e.reason || `ws-${e.code}`)
          }
        })
        .catch((reason) => fail(typeof reason === 'string' ? reason : 'rtc-join'))
    })
  }

  // Ngắt hết: báo Anywear dừng tính tiền, rời kênh, tắt camera. Gọi bao nhiêu lần cũng được.
  function stop() {
    if (stopped) return
    stopped = true
    clearTimeout(retry)
    clearTimeout(timer)
    try {
      live?.send?.(T.HANGUP, { hangup: { hangup_reason: 'user_end' } })
      ws?.close(1000)
    } catch {
      // socket đã đóng
    }
    ws = null
    const e = engine
    engine = null
    if (e)
      e.leaveChannel()
        .catch(() => {})
        .then(() => e.stopPreview())
        .catch(() => {})
        .then(() => e.destroy())
        .catch(() => {})
  }

  return { openCamera, start, stop }
}
