// Hình in mẫu minh hoạ "hình của bạn": logo Tùm Lum Studio (nền trong suốt).
// Dùng trong khu trưng bày, trình phối mô phỏng và các bước "Cách làm".
export default function PrintArt({ className = '' }) {
  return (
    <img
      className={`print-art ${className}`}
      src="/brand/logo-320.webp"
      alt=""
      width="320"
      height="320"
      loading="lazy"
      decoding="async"
      draggable="false"
    />
  )
}
