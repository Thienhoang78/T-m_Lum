import { autoConfirm, bankConfig } from '@/lib/payments'

export const dynamic = 'force-dynamic'

// Trang thanh toán hỏi trước khi khách chọn cách trả tiền: đã cài tài khoản nhận chuyển khoản chưa (BANK_*) và có
// tự xác nhận khi tiền về không (webhook SePay, SEPAY_API_KEY). Không trả số tài khoản ở đây: chỉ hiện sau khi đặt.
export function GET() {
  const bank = bankConfig()
  return Response.json({
    transfer: bank ? { bankName: bank.bankName } : null,
    autoConfirm: !!bank && autoConfirm(),
  })
}
