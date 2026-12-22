// Khu trưng bày 3D ở đầu trang (Three.js), dựng từ ảnh áo thun / túi tote thật của studio (cùng ảnh với trình phối):
// viền ảnh (kênh trong suốt) làm hình dáng, rồi dựng thành khối: áo là các ống tròn đầy (thân to, tay áo nhỏ gắn vào
// vai) như áo trên ma-nơ-canh, túi là gối dẹt bo mép. Miệng tay áo, gấu áo, cổ áo và miệng túi để hở (mặt trước, mặt sau
// tách nhau), nhìn vào thấy lòng áo / túi; cổ trước khoét thấp hơn cổ sau; chân quai túi tách đôi vào hai mặt túi.
// Mặt trước phủ ảnh thật đã in hình của mẫu (hình của bạn / sticker / hoạ tiết, đặt đúng cỡ in thật),
// mặt sau phủ ảnh mặt sau (data/design.js). Các mẫu xếp thành băng chuyền: mẫu đang xem đứng giữa trên bệ phát sáng,
// tự xoay chậm, kéo để xoay 360° (có quán tính); hai mẫu bên cạnh lùi ra sau, bấm vào thì chuyển tới mẫu đó.
// go(i) / next() / prev() chuyển mẫu (onChange báo mẫu mới). Chỉ vẽ khi khung đang hiện; giảm chuyển động thì đứng yên.
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  Scene,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { backPhoto } from './design.js'
import { PRODUCTS } from './products.js'

const SPIN_SPEED = 0.45 // rad/giây khi mẫu đang xem tự xoay
const SPACING = 2.25 // khoảng cách ngang giữa các mẫu trên băng chuyền
const FLOAT_Y = 0.12
const GRID = 220 // số ô lưới dựng khối theo mỗi chiều ảnh
const SUB = 4 // độ mịn ảnh đo khoảng cách tới mép, gấp SUB lần lưới
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]
const TEX = 1024 // cỡ ảnh phủ mặt trước / mặt sau
// đường gấp khúc [[x, y], …] → các đoạn [x0, y0, x1, y1]
const polyline = (pts) => pts.slice(1).map(([x, y], i) => [pts[i][0], pts[i][1], x, y])
// dáng khối theo món: chiều cao (đơn vị cảnh), nửa bề dày lớn nhất (depth), lift: nâng / hạ để mẫu đứng gần bệ.
// Mặt cắt ngang:
//   tube (áo): mỗi phần là một ống bầu dục theo bề ngang của chính nó: tay áo là ống nhỏ, thân là ống to, nửa bề dày
//   ≈ tube × nửa bề ngang (không quá depth). Nhìn nghiêng thấy thân tròn đầy, tay áo là ống riêng gắn vào vai.
//   round (túi): gối dẹt, mép bo tròn bán kính round rồi phẳng ở giữa.
// open: các mép hở (miệng tay áo, gấu, cổ áo, miệng túi), mỗi mép một đoạn thẳng [x0, y0, x1, y1] theo 0..1 của ảnh
// nằm trên viền hình. Ở đó mặt trước và mặt sau tách nhau, nhìn vào thấy lòng áo / túi; các mép còn lại khép kín.
// gape: [độ loe, tầm loe]: bề dày tăng thêm tới (1 + độ loe) lần ở mép hở, nhạt dần trong tầm loe (theo 0..1 của ảnh)
// neck: [cx, cy, rx, ry] hình elip khoét cổ phía trước (theo mép trên gân cổ trước trên ảnh): mặt trước dừng ở đó, cổ
// sau cao hơn theo viền ảnh, nhìn từ trước thấy lòng cổ sau như áo thật.
const SHAPE = {
  ao: {
    height: 2.08,
    depth: 0.34,
    tube: 1,
    lift: -0.1,
    neck: [0.504, 0.019, 0.108, 0.112],
    open: [
      // tay áo: đoạn thẳng nằm đúng trên viền miệng tay áo của ảnh (viền ảnh thẳng, lệch không quá 0,001)
      [0.065, 0.382, 0.215, 0.475], // tay áo trái
      [0.937, 0.386, 0.788, 0.474], // tay áo phải
      [0.22, 0.93, 0.78, 0.93], // gấu áo
      // cổ sau: theo viền trên của ảnh giữa hai góc cổ
      ...polyline([
        [0.393, 0.019],
        [0.42, 0.03],
        [0.46, 0.041],
        [0.5, 0.0455],
        [0.54, 0.0425],
        [0.58, 0.032],
        [0.608, 0.018],
      ]),
    ],
  },
  tui: {
    height: 2.1,
    depth: 0.08,
    round: 0.16,
    lift: -0.08,
    open: [[0.28, 0.45, 0.72, 0.45]], // miệng túi
    // hai quai riêng (quai trước may vào mặt trước, quai sau vào mặt sau), dựng từ phần quai trên ảnh: mouth là mép
    // miệng túi (thân túi lấy phần dưới), quai lấy phần trên from rồi kéo thẳng xuống tới to để chân quai cắm vào
    // trong miệng túi; top là đỉnh quai, nơi hai quai chụm lại; depth / round: nửa bề dày và bo mép dải quai
    straps: { mouth: 0.452, from: 0.435, to: 0.475, top: 0.04, depth: 0.012, round: 0.03 },
  },
}
const OPEN_IN = 0.015 // viền trên ảnh có thể lượn vào trong đoạn mép hở chừng này (theo 0..1 của ảnh)
const OPEN_RIM = 0.01 // điểm viền cách đoạn mép hở không quá chừng này ra phía ngoài thì thuộc mép hở
const OPEN_EXT = 0.035 // dải ngoài mép hở vẫn mang độ dày của thân, để bước làm mượt không bóp mỏng mép hở
const INNER_DEEP = 0.5 // độ sáng lòng áo / túi ở sâu bên trong (gần miệng sáng như vải)

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const im = new Image()
    im.onload = () => resolve(im)
    im.onerror = () => reject(new Error(`Không tải được ${src}`))
    im.src = src
  })

// ---------- Ảnh phủ ----------
// màu vải lấy mẫu ở tâm thân (điểm x, y theo 0..1 của ảnh): tô kín nền ảnh phủ để mép khối không viền tối
function fabricOf(img, [fx, fy]) {
  const c = document.createElement('canvas')
  c.width = c.height = 1
  const g = c.getContext('2d', { willReadFrequently: true })
  const s = img.naturalWidth * 0.01
  g.drawImage(img, fx * img.naturalWidth - s, fy * img.naturalHeight - s, s * 2, s * 2, 0, 0, 1, 1)
  const [r, gr, b] = g.getImageData(0, 0, 1, 1).data
  return `rgb(${r}, ${gr}, ${b})`
}
function paint(img, fabric) {
  const c = document.createElement('canvas')
  c.width = c.height = TEX
  const g = c.getContext('2d')
  g.fillStyle = fabric
  g.fillRect(0, 0, TEX, TEX)
  g.drawImage(img, 0, 0, TEX, TEX)
  return { c, g }
}
// Hoạ tiết in sẵn là nét mực mảnh (vd. phố Giáng sinh): thu nhỏ vào ảnh phủ TEX px thì nét chỉ còn một phần điểm
// ảnh, mờ thành xám nhạt. Thu nhỏ trước đúng cỡ sẽ vẽ rồi nhân độ phủ mực lên (mực đen, chỉ đổi kênh alpha) để nét
// đậm như in thật; vùng mực đặc vốn đã đủ đậm nên không đổi.
const INK_GAIN = 4
function inkBoost(img, w, h) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  const g = c.getContext('2d', { willReadFrequently: true })
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, 0, 0, c.width, c.height)
  const d = g.getImageData(0, 0, c.width, c.height)
  const px = d.data
  for (let i = 3; i < px.length; i += 4) px[i] = Math.min(255, px[i] * INK_GAIN)
  g.putImageData(d, 0, 0)
  return c
}

// mặt trước của một mẫu: ảnh thật + hoạ tiết in sẵn + sticker + hình của bạn, theo toạ độ % khung ảnh như trình phối
async function frontArt(item, base, fabric) {
  const { c, g } = paint(base, fabric)
  const at = (v) => (v / 100) * TEX
  const pattern = item.patternArt
  const [patternImg, stickers, own] = await Promise.all([
    pattern ? loadImage(pattern.src) : null,
    Promise.all((item.design ?? []).map((it) => (it.src ? loadImage(it.src) : null))),
    item.own ? loadImage(item.own) : null,
  ])
  if (patternImg) {
    const b = pattern.box
    g.drawImage(inkBoost(patternImg, at(b.w), at(b.h)), at(b.x), at(b.y), at(b.w), at(b.h))
  }
  item.design?.forEach((it, i) => {
    const im = stickers[i]
    if (!im) return
    const w = at(it.s)
    const h = w * (im.naturalHeight / im.naturalWidth)
    g.save()
    g.translate(at(it.x), at(it.y))
    g.rotate(((it.r || 0) * Math.PI) / 180)
    g.drawImage(im, -w / 2, -h / 2, w, h)
    g.restore()
  })
  if (own) {
    // giữa ngực áo, cùng chỗ với trình phối mô phỏng; mực thấm vào vải (multiply)
    const w = at(24)
    const h = w * (own.naturalHeight / own.naturalWidth)
    g.globalCompositeOperation = 'multiply'
    g.drawImage(own, at(50) - w / 2, at(38) - h / 2, w, h)
    g.globalCompositeOperation = 'source-over'
  }
  return c
}

// ---------- Dựng khối từ ảnh ----------
// độ trong suốt của ảnh lấy mẫu trên lưới w × w điểm
function alphaGrid(img, w) {
  const c = document.createElement('canvas')
  c.width = c.height = w
  const g = c.getContext('2d', { willReadFrequently: true })
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, 0, 0, w, w)
  const px = g.getImageData(0, 0, w, w).data
  const a = new Float32Array(w * w)
  for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + 3] / 255
  return a
}
// Khoảng cách Euclid (điểm ảnh) từ mỗi điểm bên trong tới điểm bên ngoài gần nhất (Felzenszwalb–Huttenlocher:
// biến đổi theo hàng rồi theo cột). border: ngoài khung ảnh cũng tính là bên ngoài (hình chạm mép ảnh vẫn có mép);
// tắt khi các điểm bên ngoài đã được chọn riêng (chỉ mép kín), để khung ảnh dưới gấu / trên cổ không thành mép.
function edt(inside, w, border = true) {
  const n = w + 2 // thêm viền ngoài hai đầu
  const pad = border ? 0 : 1e12
  const f = new Float64Array(n)
  const out = new Float64Array(n)
  const v = new Int32Array(n)
  const z = new Float64Array(n + 1)
  const pass = () => {
    let k = 0
    v[0] = 0
    z[0] = -Infinity
    z[1] = Infinity
    for (let q = 1; q < n; q++) {
      let s
      for (;;) {
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
        if (s > z[k] || k === 0) break
        k--
      }
      k++
      v[k] = q
      z[k] = s
      z[k + 1] = Infinity
    }
    k = 0
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++
      out[q] = (q - v[k]) ** 2 + f[v[k]]
    }
  }
  const sq = new Float64Array(w * w)
  for (let y = 0; y < w; y++) {
    f[0] = f[n - 1] = pad
    for (let x = 0; x < w; x++) f[x + 1] = inside[y * w + x] ? 1e12 : 0
    pass()
    for (let x = 0; x < w; x++) sq[y * w + x] = out[x + 1]
  }
  for (let x = 0; x < w; x++) {
    f[0] = f[n - 1] = pad
    for (let y = 0; y < w; y++) f[y + 1] = sq[y * w + x]
    pass()
    for (let y = 0; y < w; y++) sq[y * w + x] = out[y + 1]
  }
  return Float32Array.from(sq, Math.sqrt)
}
// Các mép hở của một hình, toạ độ (x, y) theo 0..1 của ảnh. insideAt(x, y) cho biết điểm có thuộc hình không (để biết
// phía nào của đoạn là phía ngoài).
// Mỗi mép hở mở ra một dải: từ OPEN_IN phía trong hình tới rim phía ngoài đoạn (rim = phần tử thứ 5 của đoạn, mặc định
// OPEN_RIM). Dải rộng thì phần hình nhô ra ngoài mép trong dải cũng tách đôi theo hai mặt, như chân quai túi: quai trước
// may vào mặt trước, quai sau may vào mặt sau.
//   isOpen(x, y, extra): điểm có nằm trong dải của một mép hở (nới thêm extra ra phía ngoài) không
//   past(x, y): điểm lọt ra ngoài đường mép hở chưa quá OPEN_RIM (viền ảnh hơi phình qua đoạn), ở mép dải hẹp
//   flareAt(x, y, reach): độ loe 0..1, lớn nhất ở mép hở, nhạt dần vào trong thân trong tầm reach và tắt dần trong
//   OPEN_EXT phía ngoài dải
const smooth = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v))
function openEdges(segs, insideAt) {
  const list = segs.map(([x0, y0, x1, y1, rim = OPEN_RIM]) => {
    const len = Math.hypot(x1 - x0, y1 - y0)
    const dx = (x1 - x0) / len
    const dy = (y1 - y0) / len
    const flip = insideAt((x0 + x1) / 2 - dy * 0.03, (y0 + y1) / 2 + dx * 0.03) ? -1 : 1
    return { x0, y0, dx, dy, len, rim, nx: -dy * flip, ny: dx * flip }
  })
  // t: vị trí dọc đoạn (0..len), s: khoảng cách ra phía ngoài mép (âm là vào trong hình)
  const local = (g, x, y) => [(x - g.x0) * g.dx + (y - g.y0) * g.dy, (x - g.x0) * g.nx + (y - g.y0) * g.ny]
  return {
    isOpen: (x, y, extra = 0) =>
      list.some((g) => {
        const [t, s] = local(g, x, y)
        return t >= 0 && t <= g.len && s >= -OPEN_IN && s <= g.rim + extra
      }),
    past: (x, y) =>
      list.some((g) => {
        const [t, s] = local(g, x, y)
        return g.rim <= OPEN_RIM && t >= 0 && t <= g.len && s > 0 && s <= OPEN_RIM
      }),
    // điểm (x, y) nằm sát đường mép hở (không phải phần nhô ra ngoài như chân quai) → điểm chiếu thẳng lên đoạn đó, để
    // miệng tay áo, gấu, cổ sau thẳng thớm theo đoạn chứ không răng cưa theo ô lưới; không thì null
    snap: (x, y) => {
      for (const g of list) {
        const [t, s] = local(g, x, y)
        if (t >= 0 && t <= g.len && s >= -OPEN_IN && s <= OPEN_RIM) return [x - s * g.nx, y - s * g.ny]
      }
      return null
    },
    flareAt: (x, y, reach) =>
      list.reduce((best, g) => {
        const [t, s] = local(g, x, y)
        const along = t < 0 ? -t : t > g.len ? t - g.len : 0
        const near = Math.max(0, 1 - Math.hypot(along, Math.min(0, s)) / reach) ** 2
        return Math.max(best, near * (1 - smooth((s - g.rim) / OPEN_EXT)))
      }, 0),
  }
}
// Khoảng cách có dấu tới mép kín (ô lưới) tại mọi điểm lưới: dương bên trong hình, âm bên ngoài. Đo trên ảnh mịn gấp
// SUB lần để độ dày không thành nấc theo ô lưới, rồi làm mượt vài lượt để mép áo hơi gợn trên ảnh không thành gờ trên
// khối. Có dấu nên hướng của trường liền mạch qua mép (dùng tính pháp tuyến ở sát viền). Mép hở không tính là mép:
// thân giữ nguyên độ dày tới tận miệng tay áo / miệng túi, dải ngay ngoài mép hở cũng mang độ dày đó.
function edgeDistance(img, w, isOpen) {
  const W = w * SUB
  const hi = Uint8Array.from(alphaGrid(img, W), (v) => (v >= 0.5 ? 1 : 0))
  // nguồn đo là các điểm ngay ngoài hình kề một điểm bên trong (mép), trừ mép hở; far = 1 ở mọi điểm khác
  const far = new Uint8Array(W * W).fill(1)
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      if (hi[i]) continue
      const edge =
        (x > 0 && hi[i - 1]) || (x < W - 1 && hi[i + 1]) || (y > 0 && hi[i - W]) || (y < W - 1 && hi[i + W])
      if (edge && !isOpen((x + 0.5) / W, (y + 0.5) / W)) far[i] = 0
    }
  const dIn = edt(far, W, false)
  const dOut = edt(
    hi.map((v) => 1 - v),
    W
  )
  let d = new Float32Array(w * w)
  const o = SUB / 2 - 1 // tâm điểm lưới nằm giữa 2 × 2 điểm ảnh mịn này
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const j = (y * SUB + o) * W + x * SUB + o
      const ext = isOpen((x + 0.5) / w, (y + 0.5) / w, OPEN_EXT)
      let sum = 0
      for (const k of [j, j + 1, j + W, j + W + 1]) sum += hi[k] || ext ? dIn[k] : -dOut[k]
      d[y * w + x] = sum / 4 / SUB
    }
  for (let it = 0; it < 3; it++) {
    const next = new Float32Array(d)
    for (let y = 1; y < w - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        let sum = 0
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += d[i + dy * w + dx]
        next[i] = sum / 9
      }
    d = next
  }
  return d
}
// Bán kính ống (ô lưới) tại mỗi điểm: bán kính hình tròn lớn nhất lọt trong hình, tiếp xúc mép tại đúng chỗ mép gần
// điểm nhất. Đi từ điểm thẳng vào trong (theo hướng xa mép) trong khi khoảng cách tới mép còn tăng đều, dừng ở sống
// giữa hình (trục giữa tay áo / thân). Rồi làm mượt để chỗ tay áo nối vào thân chuyển dần, không thành bậc.
function tubeRadius(dist, w, mask) {
  const at = (x, y) => dist[Math.min(w - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]
  const sample = (x, y) => {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = x - x0
    const fy = y - y0
    const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx
    const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx
    return top * (1 - fy) + bottom * fy
  }
  const R = new Float32Array(w * w)
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (!mask[i]) continue
      const d0 = dist[i]
      const gx = at(x + 1, y) - at(x - 1, y)
      const gy = at(x, y + 1) - at(x, y - 1)
      const len = Math.hypot(gx, gy)
      let t = 0
      if (len > 1e-3)
        while (t < w && sample(x + (gx / len) * (t + 1), y + (gy / len) * (t + 1)) > d0 + (t + 1) * 0.8) t++
      R[i] = Math.max(1, d0 + t)
    }
  const out = maskedBlur(R, mask, w, 6, 3)
  // nới ra vài ô ngoài vùng (trung bình các điểm đã có kề nó) để độ dốc tại điểm viền không bị kéo lệch bởi số 0
  for (let it = 0; it < 4; it++) {
    const next = new Float32Array(out)
    for (let y = 1; y < w - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        if (out[i]) continue
        let sum = 0
        let k = 0
        for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1])
          if (out[j]) {
            sum += out[j]
            k++
          }
        if (k) next[i] = sum / k
      }
    out.set(next)
  }
  return out
}
// Làm mượt trường f trong vùng mask (hộp trượt bán kính r theo hàng rồi theo cột, lặp passes lượt ≈ Gauss): chỉ lấy
// trung bình các điểm thuộc vùng nên giá trị ở sát viền không bị kéo về 0 bởi bên ngoài hình
function maskedBlur(f, mask, w, r, passes) {
  let cur = Float32Array.from(f)
  const sum = new Float64Array(w + 1)
  const cnt = new Float64Array(w + 1)
  for (let it = 0; it < passes; it++)
    for (const [step, line] of [
      [1, w],
      [w, 1],
    ]) {
      const next = new Float32Array(cur)
      for (let l = 0; l < w; l++) {
        const base = l * line
        for (let k = 0; k < w; k++) {
          const i = base + k * step
          sum[k + 1] = sum[k] + (mask[i] ? cur[i] : 0)
          cnt[k + 1] = cnt[k] + (mask[i] ? 1 : 0)
        }
        for (let k = 0; k < w; k++) {
          const i = base + k * step
          if (!mask[i]) continue
          const lo = Math.max(0, k - r)
          const hi = Math.min(w, k + r + 1)
          next[i] = (sum[hi] - sum[lo]) / (cnt[hi] - cnt[lo])
        }
      }
      cur = next
    }
  return cur
}
// Khối gồm mặt trước (z dương, nhóm vật liệu 0) và mặt sau (z âm, nhóm 1) chung một đường viền z = 0, trừ các mép hở:
// ở đó hai mặt tách nhau thành miệng (tay áo, gấu, cổ, miệng túi).
// Điểm viền nằm ngay ngoài hình được kéo vào đúng đường alpha = 0,5 nên mép khối mượt theo ảnh, không răng cưa ô lưới.
// Toạ độ cảnh: tâm khung bao của hình ở gốc, cao đúng shape.height.
function inflate(img, { height, depth, round, tube, neck, open = [], gape = [0, 1] }, frame = img) {
  const w = GRID + 1
  const a = alphaGrid(img, w)
  // khung (tâm, tỉ lệ) theo cả hình frame: thân túi và quai dựng riêng từ hai phần ảnh vẫn khớp nhau
  const fa = frame === img ? a : alphaGrid(frame, w)
  const at = (v) => Math.min(w - 1, Math.max(0, Math.round(v * w - 0.5)))
  const { isOpen, past, snap, flareAt } = openEdges(open, (x, y) => a[at(y) * w + at(x)] >= 0.5)
  // điểm lưới lọt ra ngoài đường mép hở không tính là trong hình: nếu giữ, nó lòi ra ngoài các điểm viền đã kéo về
  // đúng đoạn và miệng tay áo / gấu thành răng cưa; bỏ đi thì điểm viền mới nằm đúng đoạn, mép thẳng và mịn
  const inside = new Uint8Array(w * w)
  let x0 = w
  let x1 = -1
  let y0 = w
  let y1 = -1
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      if (a[y * w + x] >= 0.5 && !past((x + 0.5) / w, (y + 0.5) / w)) inside[y * w + x] = 1
      if (fa[y * w + x] < 0.5) continue
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
  if (y1 < 0) throw new Error('Ảnh không có hình')
  const cell = height / (y1 - y0 + 1) // đơn vị cảnh mỗi ô lưới
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const dist = edgeDistance(img, w, isOpen)
  // độ loe ở mép hở: khối dày dần về phía miệng (miệng túi há ra), hệ số nhân bề dày tại mỗi điểm
  // lưới và độ dốc của nó (đơn vị cảnh, y hướng lên) để tính pháp tuyến
  const [flare, reach] = gape
  const grow = new Float32Array(w * w).fill(1)
  if (flare && open.length)
    for (let y = 0; y < w; y++)
      for (let x = 0; x < w; x++) grow[y * w + x] = 1 + flare * flareAt((x + 0.5) / w, (y + 0.5) / w, reach)
  // Mặt cắt: bề dày h = amp · S(u), u = d / rad (d: khoảng cách tới mép kín, rad: bán kính bo, cùng tính bằng ô lưới),
  // S(u) = (1 − (1 − u)^P)^(1/P): dựng đứng ở viền, phẳng ở u = 1; P = 2 là cung elip, P lớn hơn thì mặt trước phẳng
  // hơn, sườn tròn gọn hơn (siêu elip, như thân áo trên ma-nơ-canh). Áo: rad là bán kính ống tại chỗ, amp theo bề
  // ngang ống (không quá depth). Túi: rad cố định, amp = depth.
  const rad = new Float32Array(w * w)
  const amp = new Float32Array(w * w)
  // vùng tính bán kính ống: điểm trong hình và điểm sát viền (kề một điểm trong hình)
  const near = inside.map((v, i) => v || inside[i - 1] || inside[i + 1] || inside[i - w] || inside[i + w])
  const tubeR = tube ? tubeRadius(dist, w, near) : null
  const P = tube ? 2.6 : 2
  for (let i = 0; i < w * w; i++) {
    rad[i] = tube ? Math.max(1, tubeR[i], dist[i]) : round / cell
    amp[i] = (tube ? depth * Math.tanh((tube * rad[i] * cell) / depth) : depth) * grow[i]
  }
  // độ dốc của trường f theo ô lưới (y hướng lên)
  const slope = (f, x, y) => {
    const at = (xx, yy) => f[Math.min(w - 1, Math.max(0, yy)) * w + Math.min(w - 1, Math.max(0, xx))]
    return [(at(x + 1, y) - at(x - 1, y)) / 2, -(at(x, y + 1) - at(x, y - 1)) / 2]
  }
  // hướng vào trong hình (đơn vị, toạ độ cảnh: y hướng lên) tại điểm lưới, theo trường khoảng cách
  const inward = (f, x, y) => {
    const [gx, gy] = slope(f, x, y)
    const len = Math.hypot(gx, gy)
    return len > 1e-6 ? [gx / len, gy / len] : [0, 0]
  }
  // bề dày và pháp tuyến mặt trước tại điểm lưới: ∂h = ∂amp · S + amp · S'(u) · ∂u, ∂u = (∂d · rad − d · ∂rad) / rad²
  const surface = (i, x, y) => {
    const d = Math.max(0, dist[i])
    const u = Math.min(1, d / rad[i])
    const m = Math.max(1e-6, 1 - (1 - u) ** P)
    const s = m ** (1 / P)
    const ds = u >= 1 ? 0 : (1 - u) ** (P - 1) * m ** (1 / P - 1)
    const [ux, uy] = inward(dist, x, y)
    const [ax, ay] = slope(amp, x, y)
    const [qx, qy] = slope(rad, x, y)
    const r2 = rad[i] * rad[i]
    const hx = ax * s + amp[i] * ds * ((ux * rad[i] - d * qx) / r2)
    const hy = ay * s + amp[i] * ds * ((uy * rad[i] - d * qy) / r2)
    return [amp[i] * s, -hx / cell, -hy / cell]
  }

  // khoét cổ trước: điểm (theo 0..1 của ảnh) nằm trong elip neck thì không có mặt trước
  const [ncx, ncy, nrx, nry] = neck ?? [0, 0, 0, 0]
  const neckAt = (gx, gy) => (((gx + 0.5) / w - ncx) / nrx) ** 2 + (((gy + 0.5) / w - ncy) / nry) ** 2
  const cut = (gx, gy) => !!neck && neckAt(gx, gy) < 1

  const pos = []
  const uv = []
  const nor = []
  const col = []
  // Pháp tuyến tính thẳng từ dáng khối (không từ tam giác lưới) nên ánh sáng mượt dọc thân, không gợn theo ô lưới:
  // mặt trước (0, 0, 1) nghiêng dần ra ngoài theo độ dốc, ở viền nằm ngang hướng ra ngoài.
  // Màu đỉnh (chỉ lòng áo / túi dùng): sáng gần các miệng, tối dần vào sâu bên trong; lòng cổ sau giữ nguyên ảnh.
  const vert = (gx, gy, z, n) => {
    pos.push((gx - cx) * cell, (cy - gy) * cell, z)
    uv.push((gx + 0.5) / w, 1 - (gy + 0.5) / w)
    const len = Math.hypot(n[0], n[1], n[2]) || 1
    nor.push(n[0] / len, n[1] / len, n[2] / len)
    // lòng cổ: sáng hẳn trong elip khoét cổ, nhạt dần ra ngoài elip (không đổi đột ngột theo ô lưới)
    const lit = neck ? 1 - smooth((Math.sqrt(neckAt(gx, gy)) - 1) / 0.35) : 0
    const shade = Math.max(lit, INNER_DEEP + (1 - INNER_DEEP) * flareAt((gx + 0.5) / w, (gy + 0.5) / w, 0.16))
    col.push(shade, shade, shade)
    return pos.length / 3 - 1
  }
  // điểm viền (ngay ngoài hình, kề trên / dưới / trái / phải một điểm bên trong): kéo vào đường alpha = 0,5 giữa nó
  // và các điểm bên trong kề nó, rồi làm mượt dọc đường viền vài lượt để mép không gợn theo ô lưới
  const ring = new Uint8Array(w * w)
  const rx = new Float32Array(w * w)
  const ry = new Float32Array(w * w)
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (inside[i]) continue
      let sx = 0
      let sy = 0
      let k = 0
      for (const [dx, dy] of SIDES) {
        const xx = x + dx
        const yy = y + dy
        if (xx < 0 || yy < 0 || xx >= w || yy >= w) continue
        const j = yy * w + xx
        if (!inside[j]) continue
        const t = Math.min(1, Math.max(0, (0.5 - a[i]) / Math.max(1e-3, a[j] - a[i])))
        sx += x + dx * t
        sy += y + dy * t
        k++
      }
      if (!k) continue
      ring[i] = 1
      rx[i] = sx / k
      ry[i] = sy / k
    }
  for (let it = 0; it < 3; it++) {
    const nx = new Float32Array(rx)
    const ny = new Float32Array(ry)
    for (let y = 1; y < w - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        if (!ring[i]) continue
        let sx = 0
        let sy = 0
        let k = 0
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const j = i + dy * w + dx
            if (!dx && !dy) continue
            if (!ring[j]) continue
            sx += rx[j]
            sy += ry[j]
            k++
          }
        if (!k) continue
        nx[i] = (rx[i] + sx / k) / 2
        ny[i] = (ry[i] + sy / k) / 2
      }
    rx.set(nx)
    ry.set(ny)
  }

  // điểm có bề dày (bên trong hình, mép hở): mặt trước ở +h, mặt sau ở -h, không chung điểm (trong khoét cổ trước chỉ
  // có mặt sau). Pháp tuyến (-∂h/∂x, -∂h/∂y, ±1).
  const front = new Int32Array(w * w).fill(-1)
  const back = new Int32Array(w * w).fill(-1)
  // điểm mép hở của từng mặt (để làm mượt độ cao dọc mép)
  const rimF = new Uint8Array(w * w)
  const rimB = new Uint8Array(w * w)
  const pair = (i, x, y, px, py, rim = false) => {
    const [h, nx, ny] = surface(i, x, y)
    back[i] = vert(px, py, -h, [nx, ny, -1])
    rimB[i] = rim ? 1 : 0
    if (cut(px, py)) return
    front[i] = vert(px, py, h, [nx, ny, 1])
    rimF[i] = rim ? 1 : 0
  }
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (inside[i]) pair(i, x, y, x, y)
      else if (!ring[i]) continue
      // mép hở: hai mặt tách nhau thành miệng, mỗi mặt giữ độ phồng của thân
      else if (isOpen((rx[i] + 0.5) / w, (ry[i] + 0.5) / w)) {
        const on = snap((rx[i] + 0.5) / w, (ry[i] + 0.5) / w)
        if (on) pair(i, x, y, on[0] * w - 0.5, on[1] * w - 0.5, true)
        else pair(i, x, y, rx[i], ry[i], true)
      } else {
        const [ux, uy] = inward(dist, x, y)
        front[i] = back[i] = vert(rx[i], ry[i], 0, [-ux, -uy, 0])
      }
    }
  // lõi lưới mặt trước / mặt sau: ô lưới cần ít nhất một góc là điểm trong hình có mặt đó
  const frontCore = inside.map((v, i) => (v && front[i] >= 0 ? 1 : 0))
  const around = (i) => [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1].map((o) => i + o)
  // mép khoét cổ trước: điểm trong elip kề (cả chéo) một điểm có mặt trước được kéo ra đúng đường elip; độ cao và pháp
  // tuyến lấy trung bình các điểm có mặt trước kề nó, nên mép cổ trơn, không bậc thang
  if (neck)
    for (let y = 1; y < w - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        if (!inside[i] || front[i] >= 0) continue
        const core = around(i).filter((j) => frontCore[j])
        const e = Math.sqrt(neckAt(x, y))
        if (!core.length || e < 1e-3) continue
        const px = (ncx + ((x + 0.5) / w - ncx) / e) * w - 0.5
        const py = (ncy + ((y + 0.5) / w - ncy) / e) * w - 0.5
        const sum = [0, 0, 0]
        for (const j of core)
          surface(j, j % w, Math.floor(j / w)).forEach((v, k) => (sum[k] += v / core.length))
        front[i] = vert(px, py, sum[0], [sum[1], sum[2], 1])
        rimF[i] = 1
      }
  // làm mượt độ cao dọc các mép hở (trung bình với điểm mép kề nó), để mép miệng tay áo, gấu, cổ thẳng thớm
  for (const [ids, rim] of [
    [front, rimF],
    [back, rimB],
  ])
    for (let it = 0; it < 3; it++) {
      const next = new Map()
      for (let i = w; i < w * (w - 1); i++) {
        if (!rim[i]) continue
        let sum = pos[ids[i] * 3 + 2]
        let k = 1
        for (const j of around(i))
          if (rim[j]) {
            sum += pos[ids[j] * 3 + 2]
            k++
          }
        next.set(ids[i], sum / k)
      }
      next.forEach((z, id) => (pos[id * 3 + 2] = z))
    }

  // mỗi ô lưới: đủ 4 góc thì 2 tam giác, thiếu 1 góc (bậc thang chéo của đường viền) thì 1 tam giác
  const index = []
  const quads = (ids, flip, core) => {
    const tri = (a, b, c) => (flip ? index.push(ids[a], ids[c], ids[b]) : index.push(ids[a], ids[b], ids[c]))
    for (let y = 0; y < w - 1; y++)
      for (let x = 0; x < w - 1; x++) {
        const p = y * w + x // trên trái
        const q = p + 1 // trên phải
        const s = p + w // dưới trái
        const t = s + 1 // dưới phải
        if (!(core[p] || core[q] || core[s] || core[t])) continue
        const miss = [p, q, s, t].filter((c) => ids[c] < 0)
        if (miss.length > 1) continue
        if (!miss.length) {
          tri(p, s, q)
          tri(q, s, t)
        } else if (miss[0] === p) tri(q, s, t)
        else if (miss[0] === q) tri(p, s, t)
        else if (miss[0] === s) tri(p, t, q)
        else tri(p, s, q)
      }
  }
  quads(front, false, frontCore)
  const nFront = index.length
  quads(back, true, inside)
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  geo.setAttribute('color', new Float32BufferAttribute(col, 3))
  geo.setIndex(index)
  geo.addGroup(0, nFront, 0)
  geo.addGroup(nFront, index.length - nFront, 1)
  geo.userData.frame = { w, cell, cy }
  return geo
}

// Tách ảnh túi thành thân (phần dưới mép miệng) và quai (phần trên from, chân quai kéo thẳng xuống tới to)
function splitStraps(img, { mouth, from, to }) {
  const W = img.naturalWidth
  const H = img.naturalHeight
  const layer = () => {
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    return [c, c.getContext('2d')]
  }
  const [body, gb] = layer()
  gb.drawImage(img, 0, 0)
  gb.clearRect(0, 0, W, Math.round(mouth * H))
  const [strap, gs] = layer()
  const y = Math.round(from * H)
  gs.drawImage(img, 0, 0, W, y, 0, 0, W, y)
  gs.drawImage(img, 0, y - 1, W, 1, 0, y, W, Math.round((to - from) * H))
  return { body, strap }
}
// Một quai từ khối dải quai: đẩy ra phía trước (side = 1) hoặc phía sau (side = -1). Ở miệng túi quai nằm ngay trong
// mặt túi (inset), lên tới đỉnh thì hai quai chụm sát nhau; pháp tuyến nghiêng theo độ xiên đó.
function strapLayer(geo, side, { top, mouth, depth }, inset) {
  const out = geo.clone()
  const { w, cell, cy } = geo.userData.frame
  const meet = depth * 1.2
  const pos = out.attributes.position.array
  const nor = out.attributes.normal.array
  const slope = (-(inset - meet) / (mouth - top) / (w * cell)) * side // d(lệch z) / dY
  for (let i = 0; i < pos.length; i += 3) {
    const yn = (cy - pos[i + 1] / cell + 0.5) / w // toạ độ dọc theo 0..1 của ảnh
    const f = (yn - top) / (mouth - top)
    pos[i + 2] += side * (meet + (inset - meet) * Math.min(1, Math.max(0, f)))
    const nz = nor[i + 2]
    if (Math.abs(nz) < 1e-3 || f <= 0 || f >= 1) continue
    const s = Math.sign(nz)
    const nx = nor[i] / Math.abs(nz)
    const ny = nor[i + 1] / Math.abs(nz) - s * slope
    const len = Math.hypot(nx, ny, 1)
    nor[i] = nx / len
    nor[i + 1] = ny / len
    nor[i + 2] = s / len
  }
  return out
}

function radialSprite(stops, scale) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (const [at, col] of stops) grd.addColorStop(at, col)
  g.fillStyle = grd
  g.fillRect(0, 0, 256, 256)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  const s = new Sprite(
    new SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: AdditiveBlending })
  )
  s.scale.setScalar(scale)
  return s
}

// ---------- Khung cảnh ----------
// items: [{ kind: 'ao' | 'tui', design?: [{ src, x, y, s, r }], patternArt?: { src, box }, own?: src }]
// own: ảnh hình in mẫu "hình của bạn" (logo shop), in giữa ngực áo
export async function createShowcase(host, { items, reduced = false, onChange } = {}) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  const aniso = renderer.capabilities.getMaxAnisotropy()
  const texOf = (canvas, mirror = false) => {
    const t = new CanvasTexture(canvas)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = aniso
    // mặt sau nhìn từ phía sau: lật ngang ảnh cho đúng chiều
    if (mirror) {
      t.repeat.x = -1
      t.offset.x = 1
    }
    return t
  }
  const fabricMat = (map) =>
    new MeshStandardMaterial({ map, roughness: 0.92, metalness: 0, envMapIntensity: 0.6 })
  // lòng áo / túi (mặt trong của vải, thấy qua các mép hở): ảnh vải trơn (không hình in), hơi xám hơn mặt ngoài, tối dần
  // vào sâu bên trong theo màu đỉnh; lòng cổ sau lấy đúng phần lòng cổ trên ảnh thật
  const innerMat = (map) =>
    new MeshStandardMaterial({
      map,
      color: new Color(0.8, 0.8, 0.8),
      vertexColors: true,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.4,
      side: BackSide,
    })

  // mỗi món nền (áo / túi): khối dựng từ ảnh và mặt sau, dùng chung cho các mẫu cùng món
  const kinds = new Map()
  const kindOf = (kind) => {
    if (!kinds.has(kind))
      kinds.set(
        kind,
        (async () => {
          const p = PRODUCTS[kind]
          const [base, backSrc] = await Promise.all([loadImage(p.photo), backPhoto(kind)])
          const backImg = backSrc && backSrc !== p.photo ? await loadImage(backSrc) : base
          const fabric = fabricOf(base, [p.center.x / 100, p.center.y / 100])
          const shape = SHAPE[kind]
          let geo
          const straps = []
          if (shape.straps) {
            const { body, strap } = splitStraps(base, shape.straps)
            geo = inflate(body, shape, base)
            const band = inflate(strap, { height: shape.height, ...shape.straps }, base)
            const inset = shape.depth - shape.straps.depth * 1.5
            straps.push(strapLayer(band, 1, shape.straps, inset), strapLayer(band, -1, shape.straps, inset))
            band.dispose()
          } else geo = inflate(base, shape)
          return {
            base,
            fabric,
            geo,
            straps,
            back: fabricMat(texOf(paint(backImg, fabric).c, true)),
            inner: innerMat(texOf(paint(base, fabric).c)),
          }
        })()
      )
    return kinds.get(kind)
  }
  const models = await Promise.all(
    items.map(async (it) => {
      const k = await kindOf(it.kind)
      const front = fabricMat(texOf(await frontArt(it, k.base, k.fabric)))
      // cùng một khối: mặt ngoài phủ ảnh, mặt trong (chỉ vẽ phía lưng tam giác) là lòng áo / túi
      const model = new Group()
      const meshes = [new Mesh(k.geo, [front, k.back]), new Mesh(k.geo, k.inner)]
      for (const g of k.straps) meshes.push(new Mesh(g, [front, k.back]))
      for (const mesh of meshes) {
        mesh.position.y = SHAPE[it.kind].lift
        model.add(mesh)
      }
      return model
    })
  )

  const scene = new Scene()
  const pmrem = new PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envTex
  // ánh sáng phòng chụp trung tính (đèn chính + đèn phụ trắng) để vải giữ màu trắng thật; hai đèn viền xanh / hồng
  // nhẹ phía sau chỉ để tách mẫu khỏi nền tối
  scene.environmentIntensity = 0.7
  const key = new DirectionalLight('#fffaf2', 2.3)
  key.position.set(5, 5, 4)
  const fill = new DirectionalLight('#f4f7ff', 0.6)
  fill.position.set(-5, 1, 4)
  const rimBlue = new DirectionalLight('#64b5f6', 1.5)
  rimBlue.position.set(-5, 2.5, -4)
  const rimPink = new DirectionalLight('#ff7ab6', 1.0)
  rimPink.position.set(5, 1.5, -4)
  scene.add(key, fill, rimBlue, rimPink, new HemisphereLight('#eef3ff', '#2a3550', 0.6))

  // bệ trưng bày phát sáng dưới mẫu đang xem
  const pedestal = new Group()
  pedestal.position.y = -1.32
  pedestal.add(
    new Mesh(
      new CylinderGeometry(1.0, 1.06, 0.14, 72),
      new MeshPhysicalMaterial({
        color: '#0c2440',
        roughness: 0.45,
        clearcoat: 0.6,
        clearcoatRoughness: 0.3,
        envMapIntensity: 0.35,
      })
    )
  )
  const ring = new Mesh(
    new TorusGeometry(1.0, 0.012, 8, 128),
    new MeshBasicMaterial({ color: '#7cc4ff', transparent: true, opacity: 0.9, blending: AdditiveBlending })
  )
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.071
  pedestal.add(ring)
  const halo = radialSprite(
    [
      [0, 'rgba(124,196,255,0.32)'],
      [0.45, 'rgba(255,122,182,0.12)'],
      [1, 'rgba(0,0,0,0)'],
    ],
    3.2
  )
  halo.position.set(0, 1.1, -0.6)
  pedestal.add(halo)
  scene.add(pedestal)

  // băng chuyền các mẫu
  const slots = models.map((model, i) => {
    const holder = new Group()
    holder.add(model)
    holder.userData.index = i
    scene.add(holder)
    return { holder, model, spin: 0, spinVel: 0 }
  })
  const n = slots.length
  let current = 0
  let pos = 0 // vị trí băng chuyền (số thực, tiến dần tới current)
  const wrap = (d) => ((((d + n / 2) % n) + n) % n) - n / 2

  const camera = new PerspectiveCamera(30, 1, 0.1, 100)
  // nhìn hơi từ trên xuống để thấy miệng túi, cổ áo
  camera.position.set(0, 1.2, 6.4)
  camera.lookAt(0, -0.02, 0)
  const canvas = renderer.domElement
  host.appendChild(canvas)

  // ---------- Chuyển mẫu ----------
  function go(i) {
    const next = ((i % n) + n) % n
    // đi đường ngắn nhất trên vòng
    pos = next + wrap(pos - next)
    current = next
    onChange?.(current)
    start()
  }

  // ---------- Kéo xoay mẫu đang xem, bấm chọn mẫu bên cạnh ----------
  let drag = null
  let down = null
  const ray = new Raycaster()
  const ndc = new Vector2()
  const onDown = (e) => {
    drag = { x: e.clientX, t: performance.now() }
    down = { x: e.clientX, y: e.clientY }
    try {
      host.setPointerCapture(e.pointerId)
    } catch {
      // con trỏ không còn hoạt động: vẫn kéo được trong khung
    }
    host.classList.add('is-dragging')
    start()
  }
  const onMove = (e) => {
    if (!drag) return
    const now = performance.now()
    const d = (e.clientX - drag.x) * 0.012
    const s = slots[current]
    s.spin += d
    s.spinVel = d / Math.max(0.016, (now - drag.t) / 1000)
    drag = { x: e.clientX, t: now }
    start()
  }
  const onUp = (e) => {
    const moved = down ? Math.hypot(e.clientX - down.x, e.clientY - down.y) : 99
    drag = null
    down = null
    host.classList.remove('is-dragging')
    if (moved < 6) {
      const r = host.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      const hit = ray.intersectObjects(
        slots.map((s) => s.holder),
        true
      )[0]
      let o = hit?.object
      while (o && o.userData.index === undefined) o = o.parent
      if (o && o.userData.index !== current) go(o.userData.index)
    }
    start()
  }
  host.addEventListener('pointerdown', onDown)
  host.addEventListener('pointermove', onMove)
  host.addEventListener('pointerup', onUp)
  host.addEventListener('pointercancel', onUp)

  // ---------- Vòng vẽ ----------
  let raf = 0
  let visible = true
  let last = performance.now()
  let t = 0
  function resize() {
    const w = host.clientWidth
    const h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // khung hẹp thì lùi camera để mẫu đang xem vẫn vừa
    camera.position.z = 6.4 * Math.max(1, 1.05 / camera.aspect)
    camera.updateProjectionMatrix()
  }
  function frame(now) {
    raf = 0
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    t += dt
    pos += (current - pos) * (1 - Math.exp(-dt * 6))
    if (Math.abs(current - pos) < 0.0005) pos = current
    let animating = Math.abs(current - pos) > 0
    slots.forEach((s, i) => {
      const d = wrap(i - pos)
      const a = Math.min(Math.abs(d), 1.6)
      s.holder.visible = Math.abs(d) < 1.75
      s.holder.position.set(d * SPACING, FLOAT_Y + (reduced ? 0 : Math.sin(t * 1.3 + i) * 0.05), -a * 1.4)
      s.holder.scale.setScalar(1 - a * 0.28)
      s.holder.rotation.y = -d * 0.55
      if (i === current) {
        if (!drag) {
          s.spinVel += ((reduced ? 0 : SPIN_SPEED) - s.spinVel) * (1 - Math.exp(-dt * 1.5))
          s.spin += s.spinVel * dt
        }
        if (drag || Math.abs(s.spinVel) > 0.002) animating = true
      } else {
        // mẫu bên cạnh quay về mặt trước để thấy hình in
        const front = Math.round(s.spin / (Math.PI * 2)) * Math.PI * 2
        s.spin += (front - s.spin) * (1 - Math.exp(-dt * 4))
        s.spinVel = 0
        if (Math.abs(front - s.spin) > 0.001) animating = true
      }
      s.model.rotation.y = s.spin
    })
    if (!reduced) {
      halo.material.opacity = 0.85 + Math.sin(t * 2) * 0.15
      animating = true
    }
    renderer.render(scene, camera)
    if (visible && !document.hidden && (animating || drag)) raf = requestAnimationFrame(frame)
  }
  function start() {
    if (!raf && visible) {
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
  }
  const ro = new ResizeObserver(() => {
    resize()
    start()
  })
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting
    if (visible) start()
  })
  const onVis = () => !document.hidden && start()
  resize()
  ro.observe(host)
  io.observe(host)
  document.addEventListener('visibilitychange', onVis)
  start()

  return {
    go,
    next: () => go(current + 1),
    prev: () => go(current - 1),
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      host.removeEventListener('pointerdown', onDown)
      host.removeEventListener('pointermove', onMove)
      host.removeEventListener('pointerup', onUp)
      host.removeEventListener('pointercancel', onUp)
      const geos = new Set()
      const mats = new Set()
      scene.traverse((o) => {
        if (o.geometry) geos.add(o.geometry)
        for (const m of [o.material].flat()) if (m) mats.add(m)
      })
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => {
        m.map?.dispose()
        m.dispose()
      })
      envTex.dispose()
      pmrem.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}
