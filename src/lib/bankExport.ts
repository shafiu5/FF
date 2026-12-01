// Salary bank files. Each run is paid in two uploads:
//   - BML bulk posting: employees whose account is at BML
//   - MIB (Faisanet) bulk transfer: everyone else (MIB and other banks)
// Both banks accept CSV only.

// Banks by SWIFT code, as MIB's bulk transfer sheet names them.
export const BML_CODE = 'MALBMVMV'

export const BANKS: { code: string; name: string }[] = [
  { code: 'MADVMVMV', name: 'MIB' },
  { code: BML_CODE, name: 'BML' },
  { code: 'CBMVMVMV', name: 'Commercial Bank' },
  { code: 'SBINMVMV', name: 'SBI' },
  { code: 'BCEYMVMV', name: 'Bank of Ceylon' },
  { code: 'MCBLMVMV', name: 'MCB' },
  { code: 'HABBMVMV', name: 'HBL' },
]

export function bankName(code: string): string {
  return BANKS.find((b) => b.code === code)?.name ?? code
}

export type BankPayment = {
  idCard: string
  accountName: string
  bankCode: string
  accountNo: string
  amount: number
}

// Plain numbers rounded to the laari, no thousands separators: 8500, 3580.5.
function amountValue(amount: number): number {
  return Math.round(amount * 100) / 100
}

const cleanAccount = (s: string) => s.replace(/\s/g, '')

function csvCell(value: string | number): string {
  const s = String(value)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function downloadCsv(table: (string | number)[][], filename: string) {
  const lines = table.map((r) => r.map(csvCell).join(','))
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

// MIB: UNIQUE ID, ACCOUNT NAME, BANK, ACCOUNT NO, ACCOUNT CURRENCY,
// TRANSFER CURRENCY, AMOUNT, REMARKS
const MIB_HEADERS = ['UNIQUE ID', 'ACCOUNT NAME', 'BANK', 'ACCOUNT NO', 'ACCOUNT CURRENCY', 'TRANSFER CURRENCY', 'AMOUNT', 'REMARKS']

export function mibRows(payments: BankPayment[], remarks: string): (string | number)[][] {
  return [
    MIB_HEADERS,
    ...payments.map((p, i) => [
      i + 1,
      p.accountName.trim().toUpperCase(),
      p.bankCode,
      cleanAccount(p.accountNo),
      'MVR',
      'MVR',
      amountValue(p.amount),
      remarks,
    ]),
  ]
}

export function downloadMibCsv(payments: BankPayment[], remarks: string, filename: string) {
  downloadCsv(mibRows(payments, remarks), filename)
}

// BML bulk posting template: id_card, full_name, credit_account,
// credit_amount, bank. No remarks column.
const BML_HEADERS = ['id_card', 'full_name', 'credit_account', 'credit_amount', 'bank']

export function bmlRows(payments: BankPayment[]): (string | number)[][] {
  return [
    BML_HEADERS,
    ...payments.map((p) => [
      p.idCard.trim().toUpperCase(),
      p.accountName.trim().toUpperCase(),
      cleanAccount(p.accountNo),
      amountValue(p.amount),
      'BML',
    ]),
  ]
}

export function downloadBmlCsv(payments: BankPayment[], filename: string) {
  downloadCsv(bmlRows(payments), filename)
}
