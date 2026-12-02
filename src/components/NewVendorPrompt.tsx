'use client'

import { useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { exactIlike, looksLikeTin, normalizeTin } from '@/lib/vendors'

// Shown after an expense is saved with a vendor that wasn't on the list.
// The database has already added the vendor; this only offers to record its
// TIN, and skipping is always fine.
export default function NewVendorPrompt({ name, onDone }: { name: string; onDone: () => void }) {
  const supabase = createClient()
  const [tin, setTin] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cleaned = normalizeTin(tin)
  const warn = cleaned !== '' && !looksLikeTin(cleaned)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!cleaned) {
      onDone()
      return
    }
    setSaving(true)
    setError(null)
    const { data, error: updateError } = await supabase
      .from('vendors')
      .update({ tin: cleaned, updated_at: new Date().toISOString() })
      .ilike('name', exactIlike(name))
      .select('id')
    if (!updateError && (data?.length ?? 0) === 0) {
      // Not there yet (e.g. the save trigger hasn't run): add it ourselves.
      const { error: insertError } = await supabase.from('vendors').insert({ name: name.trim(), tin: cleaned })
      setSaving(false)
      if (insertError) return setError(insertError.message)
      return onDone()
    }
    setSaving(false)
    if (updateError) return setError(updateError.message)
    onDone()
  }

  return (
    <form
      onSubmit={save}
      className="rounded-2xl border border-sky-200 dark:border-sky-900 bg-sky-50 dark:bg-sky-950/30 p-4 space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm">
          New vendor <span className="font-semibold">{name}</span> added. Add its TIN?{' '}
          <span className="text-gray-500 dark:text-gray-400">(optional)</span>
        </p>
        <button
          type="button"
          onClick={onDone}
          aria-label="Skip"
          className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1.5 -m-1.5 rounded-md transition-colors"
        >
          <X size={16} strokeWidth={1.75} />
        </button>
      </div>
      <div className="flex gap-2">
        <input
          autoFocus
          value={tin}
          onChange={(e) => setTin(e.target.value)}
          placeholder="1234567GST501"
          autoCapitalize="characters"
          className="min-w-0 flex-1 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm"
        />
        <button
          disabled={saving}
          className="rounded-lg bg-sky-600 text-white px-4 py-2 text-sm font-medium transition-colors hover:bg-sky-700 active:bg-sky-800 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg border border-gray-300 dark:border-neutral-700 px-3 py-2 text-sm font-medium transition-colors hover:bg-gray-50 dark:hover:bg-neutral-800"
        >
          Skip
        </button>
      </div>
      {warn && (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          This doesn&apos;t look like a GST TIN (7 digits, GST, 3 digits). You can still save it.
        </p>
      )}
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </form>
  )
}
