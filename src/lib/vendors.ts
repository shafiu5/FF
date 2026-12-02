export type Vendor = {
  id: string
  name: string
  tin: string
}

// Vendors match expenses by name, ignoring case and surrounding spaces.
export function vendorKey(name: string): string {
  return name.trim().toLowerCase()
}

export function normalizeTin(tin: string): string {
  return tin.replace(/\s/g, '').toUpperCase()
}

// MIRA GST TINs look like 1234567GST501. Only used to warn, never to block.
export function looksLikeTin(tin: string): boolean {
  return /^\d{7}GST\d{3}$/.test(normalizeTin(tin))
}

// Escapes % and _ so a vendor name can be used as an exact ilike pattern.
export function exactIlike(name: string): string {
  return name.trim().replace(/[\\%_]/g, (c) => `\\${c}`)
}
