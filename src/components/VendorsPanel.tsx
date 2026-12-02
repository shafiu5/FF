'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Pencil, Trash2, X, Merge, Search } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { formatMVR } from '@/lib/currency'
import { SkeletonList } from '@/components/Skeleton'
import { useLiveRefresh } from '@/lib/useLiveRefresh'
import { looksLikeTin, normalizeTin, vendorKey, type Vendor } from '@/lib/vendors'

type Usage = { count: number; total: number; recurring: number }
type Mode = { id: string; kind: 'edit' | 'merge' } | null

const inputClass =
  'w-full rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2 py-1.5 text-sm'

export default function VendorsPanel() {
  const supabase = createClient()

  const [vendors, setVendors] = useState<Vendor[]>([])
  const [usage, setUsage] = useState<Map<string, Usage>>(new Map())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [query, setQuery] = useState('')
  const [missingOnly, setMissingOnly] = useState(false)

  const [mode, setMode] = useState<Mode>(null)
  const [editName, setEditName] = useState('')
  const [editTin, setEditTin] = useState('')
  const [mergeInto, setMergeInto] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  // `silent` is for background live refreshes: no skeleton flash, and a
  // failed refresh keeps showing the data already on screen.
  async function load(silent = false) {
    if (!silent) {
      setLoading(true)
      setLoadError(null)
    }
    try {
      const [vendorsRes, expensesRes, recurringRes] = await Promise.all([
        supabase.from('vendors').select('id, name, tin').order('name'),
        supabase.from('expenses').select('vendor, amount'),
        supabase.from('recurring_expenses').select('vendor'),
      ])
      if (vendorsRes.error) throw vendorsRes.error
      if (expensesRes.error) throw expensesRes.error
      if (recurringRes.error) throw recurringRes.error
      const byKey = new Map<string, Usage>()
      const bump = (name: string) => {
        const k = vendorKey(name)
        if (!byKey.has(k)) byKey.set(k, { count: 0, total: 0, recurring: 0 })
        return byKey.get(k)!
      }
      for (const e of (expensesRes.data as { vendor: string; amount: number }[]) ?? []) {
        if (!e.vendor.trim()) continue
        const u = bump(e.vendor)
        u.count++
        u.total += Number(e.amount)
      }
      for (const r of (recurringRes.data as { vendor: string }[]) ?? []) {
        if (r.vendor.trim()) bump(r.vendor).recurring++
      }
      setVendors((vendorsRes.data as Vendor[]) ?? [])
      setUsage(byKey)
      setLoadError(null)
    } catch (err) {
      if (!silent) setLoadError(err instanceof Error ? err.message : 'Failed to load vendors.')
    } finally {
      if (!silent) setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  useLiveRefresh(['vendors', 'expenses', 'recurring_expenses'], () => load(true))

  // Delete needs two taps: the first arms it for 3 seconds.
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  useEffect(() => {
    if (!confirmDeleteId) return
    const t = setTimeout(() => setConfirmDeleteId(null), 3000)
    return () => clearTimeout(t)
  }, [confirmDeleteId])

  const usageOf = (v: Vendor): Usage => usage.get(vendorKey(v.name)) ?? { count: 0, total: 0, recurring: 0 }
  const missingCount = vendors.filter((v) => !v.tin.trim()).length

  // Most-used vendors first: those are the ones whose TIN matters for GST.
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return vendors
      .filter((v) => (!missingOnly || !v.tin.trim()) && (!q || v.name.toLowerCase().includes(q) || v.tin.toLowerCase().includes(q)))
      .sort((a, b) => {
        const ua = usage.get(vendorKey(a.name))?.total ?? 0
        const ub = usage.get(vendorKey(b.name))?.total ?? 0
        return ub - ua || a.name.localeCompare(b.name)
      })
  }, [vendors, usage, query, missingOnly])

  function open(v: Vendor, kind: 'edit' | 'merge') {
    if (mode?.id === v.id && mode.kind === kind) {
      setMode(null)
      return
    }
    setMode({ id: v.id, kind })
    setEditName(v.name)
    setEditTin(v.tin)
    setMergeInto('')
    setActionError(null)
  }

  async function merge(from: Vendor, into: Vendor) {
    const moved = usageOf(from).count
    if (
      !window.confirm(
        `Merge "${from.name}" into "${into.name}"? ${moved} ${moved === 1 ? 'expense moves' : 'expenses move'} to "${into.name}" and "${from.name}" is removed. This can't be undone.`
      )
    ) {
      return false
    }
    const { error } = await supabase.rpc('merge_vendor', { from_id: from.id, into_id: into.id })
    if (error) {
      setActionError(error.message)
      return false
    }
    return true
  }

  async function saveEdit(e: FormEvent, v: Vendor) {
    e.preventDefault()
    const name = editName.trim()
    const tin = normalizeTin(editTin)
    if (!name) return setActionError('Name can’t be blank.')
    setBusy(true)
    setActionError(null)
    const clash = vendors.find((x) => x.id !== v.id && vendorKey(x.name) === vendorKey(name))
    if (clash) {
      // Renaming onto an existing vendor is really a merge. Save the TIN
      // first so merge_vendor carries it over if the other has none.
      if (tin !== v.tin) await supabase.from('vendors').update({ tin, updated_at: new Date().toISOString() }).eq('id', v.id)
      const merged = await merge({ ...v, tin }, clash)
      setBusy(false)
      if (merged) {
        setMode(null)
        load(true)
      }
      return
    }
    const { error } = await supabase
      .from('vendors')
      .update({ name, tin, updated_at: new Date().toISOString() })
      .eq('id', v.id)
    setBusy(false)
    if (error) return setActionError(error.message)
    setMode(null)
    load(true)
  }

  async function saveMerge(e: FormEvent, v: Vendor) {
    e.preventDefault()
    const into = vendors.find((x) => x.id === mergeInto)
    if (!into) return
    setBusy(true)
    setActionError(null)
    const merged = await merge(v, into)
    setBusy(false)
    if (merged) {
      setMode(null)
      load(true)
    }
  }

  async function onDeleteClick(v: Vendor) {
    if (confirmDeleteId !== v.id) {
      setConfirmDeleteId(v.id)
      return
    }
    setConfirmDeleteId(null)
    setBusy(true)
    setActionError(null)
    const { error } = await supabase.from('vendors').delete().eq('id', v.id)
    setBusy(false)
    if (error) return setActionError(error.message)
    setVendors((prev) => prev.filter((x) => x.id !== v.id))
  }

  if (loading) return <SkeletonList />
  if (loadError) {
    return (
      <div className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 space-y-2">
        <p className="text-sm text-red-600 dark:text-red-400">{loadError}</p>
        <button
          onClick={() => load()}
          className="text-sm font-medium text-sky-600 dark:text-sky-400 transition-colors hover:text-sky-700 dark:hover:text-sky-300"
        >
          Retry
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        Vendors are added automatically when you save an expense. The TIN is needed for GST input tax claims.
      </p>
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={16} strokeWidth={1.75} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search vendors"
            className="w-full rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 py-2 pl-8 pr-3 text-sm"
          />
        </div>
        <button
          type="button"
          onClick={() => setMissingOnly((v) => !v)}
          aria-pressed={missingOnly}
          className={`shrink-0 rounded-lg border px-3 py-2 text-sm transition-colors ${
            missingOnly
              ? 'border-amber-400 bg-amber-50 text-amber-700 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300'
              : 'border-gray-300 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800'
          }`}
        >
          No TIN ({missingCount})
        </button>
      </div>
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {vendors.length} {vendors.length === 1 ? 'vendor' : 'vendors'}
        {missingCount > 0 && ` · ${missingCount} without a TIN`}
      </p>
      {actionError && <p className="text-sm text-red-600 dark:text-red-400">{actionError}</p>}

      {shown.length === 0 ? (
        <p className="text-sm text-gray-400 dark:text-gray-500">No vendors match.</p>
      ) : (
        <div className="rounded-2xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 divide-y divide-gray-100 dark:divide-neutral-800 overflow-hidden">
          {shown.map((v) => {
            const u = usageOf(v)
            const unused = u.count === 0 && u.recurring === 0
            const editing = mode?.id === v.id && mode.kind === 'edit'
            const merging = mode?.id === v.id && mode.kind === 'merge'
            const armed = confirmDeleteId === v.id
            return (
              <div key={v.id} className={editing || merging ? 'bg-sky-50/50 dark:bg-sky-950/20' : undefined}>
                <div className="flex items-center justify-between px-4 py-3 text-sm gap-2 transition-colors hover:bg-gray-50 dark:hover:bg-neutral-800/60">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{v.name}</p>
                    <p className="text-xs text-gray-400 dark:text-gray-500">
                      {v.tin ? (
                        <span className={looksLikeTin(v.tin) ? '' : 'text-amber-600 dark:text-amber-400'}>{v.tin}</span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">No TIN</span>
                      )}
                      {' · '}
                      {u.count} {u.count === 1 ? 'expense' : 'expenses'}
                      {u.count > 0 && ` · ${formatMVR(u.total)}`}
                      {u.recurring > 0 && ` · ${u.recurring} recurring`}
                    </p>
                  </div>
                  <div className="flex items-center gap-5 shrink-0">
                    <button
                      onClick={() => open(v, 'edit')}
                      className={`p-1.5 -m-1.5 rounded-md transition-colors hover:bg-sky-50 dark:hover:bg-sky-950/30 active:bg-sky-100 dark:active:bg-sky-950/50 ${
                        editing ? 'text-sky-600 dark:text-sky-400' : 'text-gray-400 hover:text-sky-600 dark:hover:text-sky-400'
                      }`}
                      aria-label={editing ? 'Close' : 'Edit'}
                      aria-expanded={editing}
                    >
                      {editing ? <X size={16} strokeWidth={1.75} /> : <Pencil size={16} strokeWidth={1.75} />}
                    </button>
                    <button
                      onClick={() => open(v, 'merge')}
                      disabled={vendors.length < 2}
                      className={`p-1.5 -m-1.5 rounded-md transition-colors hover:bg-sky-50 dark:hover:bg-sky-950/30 active:bg-sky-100 dark:active:bg-sky-950/50 disabled:opacity-50 ${
                        merging ? 'text-sky-600 dark:text-sky-400' : 'text-gray-400 hover:text-sky-600 dark:hover:text-sky-400'
                      }`}
                      aria-label={merging ? 'Close' : 'Merge into another vendor'}
                      aria-expanded={merging}
                    >
                      {merging ? <X size={16} strokeWidth={1.75} /> : <Merge size={16} strokeWidth={1.75} />}
                    </button>
                    {unused && (
                      <>
                        <span className="h-5 w-px bg-gray-200 dark:bg-neutral-700" aria-hidden="true" />
                        <button
                          onClick={() => onDeleteClick(v)}
                          disabled={busy}
                          className={`flex items-center gap-1 rounded-md transition-colors disabled:opacity-50 ${
                            armed
                              ? 'bg-red-600 text-white px-2 py-1 -my-1 text-xs font-medium hover:bg-red-700'
                              : 'text-gray-400 hover:text-red-600 dark:hover:text-red-400 p-1.5 -m-1.5 hover:bg-red-50 dark:hover:bg-red-950/30 active:bg-red-100 dark:active:bg-red-950/50'
                          }`}
                          aria-label={armed ? 'Tap again to delete' : 'Delete'}
                        >
                          <Trash2 size={armed ? 14 : 16} strokeWidth={1.75} />
                          {armed && 'Tap again'}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {editing && (
                  <form onSubmit={(e) => saveEdit(e, v)} className="px-4 pb-4 space-y-2">
                    <label className="block text-xs text-gray-500 dark:text-gray-400">
                      Name
                      <input value={editName} onChange={(e) => setEditName(e.target.value)} className={`${inputClass} mt-1`} />
                    </label>
                    <label className="block text-xs text-gray-500 dark:text-gray-400">
                      TIN (optional)
                      <input
                        value={editTin}
                        onChange={(e) => setEditTin(e.target.value)}
                        placeholder="1234567GST501"
                        autoCapitalize="characters"
                        className={`${inputClass} mt-1`}
                      />
                    </label>
                    {normalizeTin(editTin) !== '' && !looksLikeTin(editTin) && (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        This doesn&apos;t look like a GST TIN (7 digits, GST, 3 digits). You can still save it.
                      </p>
                    )}
                    {vendorKey(editName) !== vendorKey(v.name) && u.count > 0 && (
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Renames it on {u.count} {u.count === 1 ? 'expense' : 'expenses'} too.
                      </p>
                    )}
                    <div className="flex gap-2">
                      <button
                        disabled={busy}
                        className="flex-1 rounded-lg bg-sky-600 text-white py-1.5 text-sm font-medium transition-colors hover:bg-sky-700 active:bg-sky-800 disabled:opacity-50"
                      >
                        {busy ? 'Saving…' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode(null)}
                        className="rounded-lg border border-gray-300 dark:border-neutral-700 px-3 py-1.5 text-sm font-medium transition-colors hover:bg-gray-50 dark:hover:bg-neutral-800"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {merging && (
                  <form onSubmit={(e) => saveMerge(e, v)} className="px-4 pb-4 space-y-2">
                    <label className="block text-xs text-gray-500 dark:text-gray-400">
                      Merge “{v.name}” into
                      <select
                        required
                        value={mergeInto}
                        onChange={(e) => setMergeInto(e.target.value)}
                        className={`${inputClass} mt-1`}
                      >
                        <option value="">Choose a vendor…</option>
                        {vendors
                          .filter((x) => x.id !== v.id)
                          .sort((a, b) => a.name.localeCompare(b.name))
                          .map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.name}
                              {x.tin ? ` (${x.tin})` : ''}
                            </option>
                          ))}
                      </select>
                    </label>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Its {u.count} {u.count === 1 ? 'expense moves' : 'expenses move'} across, and its TIN is kept if the other
                      vendor has none.
                    </p>
                    <div className="flex gap-2">
                      <button
                        disabled={busy || !mergeInto}
                        className="flex-1 rounded-lg bg-sky-600 text-white py-1.5 text-sm font-medium transition-colors hover:bg-sky-700 active:bg-sky-800 disabled:opacity-50"
                      >
                        {busy ? 'Merging…' : 'Merge'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode(null)}
                        className="rounded-lg border border-gray-300 dark:border-neutral-700 px-3 py-1.5 text-sm font-medium transition-colors hover:bg-gray-50 dark:hover:bg-neutral-800"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
