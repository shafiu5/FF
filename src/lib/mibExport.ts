// Receiving banks as MIB's bulk transfer sheet names them (SWIFT codes).
export const BANKS: { code: string; name: string }[] = [
  { code: 'MADVMVMV', name: 'MIB' },
  { code: 'MALBMVMV', name: 'BML' },
  { code: 'CBMVMVMV', name: 'Commercial Bank' },
  { code: 'SBINMVMV', name: 'SBI' },
  { code: 'BCEYMVMV', name: 'Bank of Ceylon' },
  { code: 'MCBLMVMV', name: 'MCB' },
  { code: 'HABBMVMV', name: 'HBL' },
]

export function bankName(code: string): string {
  return BANKS.find((b) => b.code === code)?.name ?? code
}

const HEADERS = [
  'UNIQUE ID',
  'ACCOUNT NAME',
  'BANK',
  'ACCOUNT NO',
  'ACCOUNT CURRENCY',
  'TRANSFER CURRENCY',
  'AMOUNT',
  'REMARKS',
]

export type MibPayment = {
  accountName: string
  bankCode: string
  accountNo: string
  amount: number
}

// Amounts go out as plain numbers rounded to the laari, no thousands
// separators: 8500, 3580.5.
function amountValue(amount: number): number {
  return Math.round(amount * 100) / 100
}

function rows(payments: MibPayment[], remarks: string): (string | number)[][] {
  return payments.map((p, i) => [
    i + 1,
    p.accountName.trim().toUpperCase(),
    p.bankCode,
    p.accountNo.replace(/\s/g, ''),
    'MVR',
    'MVR',
    amountValue(p.amount),
    remarks,
  ])
}

function csvCell(value: string | number): string {
  const s = String(value)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function downloadMibCsv(payments: MibPayment[], remarks: string, filename: string) {
  const lines = [HEADERS, ...rows(payments, remarks)].map((r) => r.map(csvCell).join(','))
  const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${filename}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
