'use client'

import { useEffect, useImperativeHandle, useMemo, useState, type FormEvent, type Ref } from 'react'
import { Trash2, Pencil, Pause, Play } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { formatMVR } from '@/lib/currency'
import { extractTax } from '@/lib/tax'
import { EXPENSE_CATEGORY_SUGGESTIONS } from '@/lib/types'
import {
  FREQUENCY_LABELS,
  dayOfMonth,
  daysBetween,
  monthlyEquivalent,
  nextDueDate,
  todayISO,
  type RecurringFrequency,
} from '@/lib/recurring'
import { SkeletonList } from '@/components/Skeleton'
import NewVendorPrompt from '@/components/NewVendorPrompt'
import { vendorKey } from '@/lib/vendors'
import { useLiveRefresh } from '@/lib/useLiveRefresh'

type VesselOption = { id: string; name: string }
type Recurring = {
  id: string
  vessel_id: string | null
  category: string
  vendor: string
  notes: string
  amount: number
  has_tax: boolean
  frequency: RecurringFrequency
  anchor_day: number
  next_due: string
  active: boolean
  vessels: { name: string } | null
}

const inputClass =
  'w-full rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2'
const iconButtonClass =
  'text-gray-400 p-1.5 -m-1.5 rounded-md transition-colors disabled:opacity-50'

function TaxBadge({ hasTax }: { hasTax: boolean }) {
  return hasTax ? (
    <span className="text-xs font-normal text-sky-600 dark:text-sky-400 border border-sky-300 dark:border-sky-800 rounded px-1.5 py-0.5">
      Tax
    </span>
  ) : (
    <span className="text-xs font-normal text-emerald-600 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800 rounded px-1.5 py-0.5">
      Tax-free
    </span>
  )
}

function dueLabel(nextDue: string, today: string): { text: string; overdue: boolean } {
  const days = daysBetween(today, nextDue)
  if (days < 0) return { text: `${-days} ${days === -1 ? 'day' : 'days'} overdue`, overdue: true }
  if (days === 0) return { text: 'due today', overdue: false }
  if (days === 1) return { text: 'due tomorrow', overdue: false }
  return { text: `due in ${days} days`, overdue: false }
}

// The "add" button lives in the page header, so the page opens a blank form
// through this handle.
export type RecurringPanelHandle = { openNew: () => void }

export default function RecurringPanel({
  onChanged,
  ref,
}: {
  onChanged?: () => void
  ref?: Ref<RecurringPanelHandle>
}) {
  const supabase = createClient()

  const [vessels, setVessels] = useState<VesselOption[]>([])
  const [items, setItems] = useState<Recurring[]>([])
  const [taxPercent, setTaxPercent] = useState(0)
  const [vendorNames, setVendorNames] = useState<string[]>([])
  // Set after saving with a vendor that wasn't on the list yet.
  const [newVendor, setNewVendor] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Add / edit form (editingId === null → adding).
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [vesselId, setVesselId] = useState('')
  const [category, setCategory] = useState('')
  const [vendor, setVendor] = useState('')
  const [notes, setNotes] = useState('')
  const [amount, setAmount] = useState('')
  const [hasTax, setHasTax] = useState(false)
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly')
  const [nextDue, setNextDue] = useState(() => todayISO())
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Amount typed into a due row before logging it (bills that vary month to month).
  const [logAmounts, setLogAmounts] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const today = todayISO()

  // `silent` is for background live refreshes: no skeleton flash, and a
  // failed refresh keeps showing the data already on screen.
  async function load(silent = false) {
    if (!silent) {
      setLoading(true)
      setLoadError(null)
    }
    try {
      const [vesselsRes, itemsRes, settingsRes, vendorsRes] = await Promise.all([
        supabase.from('vessels').select('id, name').order('name'),
        supabase
          .from('recurring_expenses')
          .select(
            'id, vessel_id, category, vendor, notes, amount, has_tax, frequency, anchor_day, next_due, active, vessels(name)'
          )
          .order('next_due'),
        supabase.from('app_settings').select('tax_percent').maybeSingle(),
        supabase.from('vendors').select('name').order('name'),
      ])
      // Only feeds vendor suggestions; the panel works without it.
      if (!vendorsRes.error) setVendorNames(((vendorsRes.data as { name: string }[]) ?? []).map((v) => v.name))
      if (vesselsRes.error) throw vesselsRes.error
      if (itemsRes.error) throw itemsRes.error
      if (settingsRes.error) throw settingsRes.error
      setVessels((vesselsRes.data as VesselOption[]) ?? [])
      setItems((itemsRes.data as unknown as Recurring[]) ?? [])
      setTaxPercent(settingsRes.data?.tax_percent ?? 0)
      setLoadError(null)
    } catch (err) {
      if (!silent) setLoadError(err instanceof Error ? err.message : 'Failed to load recurring expenses.')
    } finally {
      if (!silent) setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  useLiveRefresh(['recurring_expenses', 'expenses', 'vessels', 'app_settings', 'vendors'], () => load(true))

  function resetForm() {
    setEditingId(null)
    setVesselId('')
    setCategory('')
    setVendor('')
    setNotes('')
    setAmount('')
    setHasTax(false)
    setFrequency('monthly')
    setNextDue(todayISO())
    setFormError(null)
  }

  useImperativeHandle(ref, () => ({
    openNew() {
      resetForm()
      setShowForm(true)
    },
  }))

  function startEdit(item: Recurring) {
    setEditingId(item.id)
    setVesselId(item.vessel_id ?? '')
    setCategory(item.category)
    setVendor(item.vendor)
    setNotes(item.notes)
    setAmount(String(item.amount))
    setHasTax(item.has_tax)
    setFrequency(item.frequency)
    setNextDue(item.next_due)
    setFormError(null)
    setShowForm(true)
  }

  async function saveForm(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setFormError(null)
    const row = {
      vessel_id: vesselId || null,
      category: category.trim() || 'Other',
      vendor: vendor.trim(),
      notes: notes.trim(),
      amount: Number(amount),
      has_tax: hasTax,
      frequency,
      anchor_day: dayOfMonth(nextDue),
      next_due: nextDue,
    }
    const { error } = editingId
      ? await supabase.from('recurring_expenses').update(row).eq('id', editingId)
      : await supabase.from('recurring_expenses').insert(row)
    setSaving(false)
    if (error) {
      setFormError(error.message)
      return
    }
    if (row.vendor && !vendorNames.some((v) => vendorKey(v) === vendorKey(row.vendor))) setNewVendor(row.vendor)
    resetForm()
    setShowForm(false)
    load(true)
    onChanged?.()
  }

  async function logOccurrence(item: Recurring) {
    setBusyId(item.id)
    setActionError(null)
    const value = Number(logAmounts[item.id] ?? item.amount)
    if (!(value > 0)) {
      setBusyId(null)
      setActionError('Enter an amount greater than 0.')
      return
    }
    const { error: insertError } = await supabase.from('expenses').insert({
      vessel_id: item.vessel_id,
      category: item.category,
      amount: value,
      has_tax: item.has_tax,
      tax_percent: item.has_tax ? taxPercent : null,
      tax_amount: item.has_tax ? extractTax(value, taxPercent) : null,
      expense_date: item.next_due,
      vendor: item.vendor,
      notes: item.notes,
      recurring_expense_id: item.id,
    })
    // 23505: this occurrence was already logged (e.g. from another phone) —
    // fine, just move on to the next date below.
    if (insertError && insertError.code !== '23505') {
      setBusyId(null)
      setActionError(insertError.message)
      return
    }
    await advance(item)
    setLogAmounts((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => id !== item.id)))
    setBusyId(null)
    load(true)
    onChanged?.()
  }

  // Moves next_due forward one period. The `.eq('next_due', …)` guard stops a
  // second device that's looking at the same stale row from skipping twice.
  async function advance(item: Recurring) {
    const { error } = await supabase
      .from('recurring_expenses')
      .update({ next_due: nextDueDate(item.next_due, item.frequency, item.anchor_day) })
      .eq('id', item.id)
      .eq('next_due', item.next_due)
    if (error) setActionError(error.message)
  }

  async function skipOccurrence(item: Recurring) {
    setBusyId(item.id)
    setActionError(null)
    await advance(item)
    setBusyId(null)
    load(true)
  }

  async function toggleActive(item: Recurring) {
    setBusyId(item.id)
    setActionError(null)
    const { error } = await supabase
      .from('recurring_expenses')
      .update({ active: !item.active })
      .eq('id', item.id)
    setBusyId(null)
    if (error) setActionError(error.message)
    load(true)
    onChanged?.()
  }

  async function deleteItem(item: Recurring) {
    if (!window.confirm(`Delete the recurring "${item.category}${item.vendor ? ` · ${item.vendor}` : ''}"? Expenses already logged from it stay.`)) {
      return
    }
    setBusyId(item.id)
    setActionError(null)
    const { error } = await supabase.from('recurring_expenses').delete().eq('id', item.id)
    setBusyId(null)
    if (error) {
      setActionError(error.message)
      return
    }
    setItems((prev) => prev.filter((i) => i.id !== item.id))
    onChanged?.()
  }

  const due = useMemo(() => items.filter((i) => i.active && i.next_due <= today), [items, today])
  const sorted = useMemo(
    () =>
      [...items].sort((a, b) =>
        a.active !== b.active ? (a.active ? -1 : 1) : a.next_due < b.next_due ? -1 : a.next_due > b.next_due ? 1 : 0
      ),
    [items]
  )

  const summary = useMemo(() => {
    let taxed = 0
    let taxFree = 0
    let inputTax = 0
    for (const i of items) {
      if (!i.active) continue
      const monthly = monthlyEquivalent(i.amount, i.frequency)
      if (i.has_tax) {
        taxed += monthly
        inputTax += extractTax(monthly, taxPercent)
      } else {
        taxFree += monthly
      }
    }
    return { taxed, taxFree, inputTax, total: taxed + taxFree }
  }, [items, taxPercent])

  const previewTax = hasTax ? extractTax(Number(amount) || 0, taxPercent) : 0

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
      {newVendor && <NewVendorPrompt key={newVendor} name={newVendor} onDone={() => setNewVendor(null)} />}
      {showForm && (
        <form
          onSubmit={saveForm}
          className="rounded-2xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 space-y-3"
        >
          <p className="font-semibold text-sm">{editingId ? 'Edit recurring expense' : 'New recurring expense'}</p>
          <select value={vesselId} onChange={(e) => setVesselId(e.target.value)} className={inputClass}>
            <option value="">Unassigned (fleet-wide)</option>
            {vessels.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
          <div>
            <input
              required
              list="recurring-category-suggestions"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Category"
              className={inputClass}
            />
            <datalist id="recurring-category-suggestions">
              {EXPENSE_CATEGORY_SUGGESTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <input
            list="recurring-vendor-suggestions"
            value={vendor}
            onChange={(e) => setVendor(e.target.value)}
            placeholder="Vendor (optional)"
            className={inputClass}
          />
          <datalist id="recurring-vendor-suggestions">
            {vendorNames.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
          <input
            required
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount (MVR)"
            className={inputClass}
          />
          <div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={hasTax}
                onChange={(e) => setHasTax(e.target.checked)}
                className="rounded border-gray-300 dark:border-neutral-700"
              />
              This expense has tax
            </label>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {hasTax ? (
                <>
                  {taxPercent}% tax ={' '}
                  <span className="font-medium text-gray-700 dark:text-gray-300">{formatMVR(previewTax)}</span> each
                  time (included in the amount, rate from Settings)
                </>
              ) : (
                'Left unticked, it is recorded as tax-free.'
              )}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Repeats</label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
                className={inputClass}
              >
                {(Object.keys(FREQUENCY_LABELS) as RecurringFrequency[]).map((f) => (
                  <option key={f} value={f}>
                    {FREQUENCY_LABELS[f]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">
                {editingId ? 'Next due' : 'First due'}
              </label>
              <input
                required
                type="date"
                value={nextDue}
                onChange={(e) => setNextDue(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes (optional)"
            rows={2}
            className={inputClass}
          />
          {formError && <p className="text-sm text-red-600 dark:text-red-400">{formError}</p>}
          <div className="flex gap-2">
            <button
              disabled={saving}
              className="flex-1 rounded-lg bg-sky-600 text-white py-2 font-medium transition-colors hover:bg-sky-700 active:bg-sky-800 disabled:opacity-50 disabled:hover:bg-sky-600"
            >
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Save recurring expense'}
            </button>
            <button
              type="button"
              onClick={() => {
                resetForm()
                setShowForm(false)
              }}
              className="rounded-lg border border-gray-300 dark:border-neutral-700 px-4 py-2 font-medium transition-colors hover:bg-gray-50 dark:hover:bg-neutral-800"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {actionError && <p className="text-sm text-red-600 dark:text-red-400">{actionError}</p>}

      {due.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-amber-700 dark:text-amber-400">Due now ({due.length})</h2>
          <div className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/20 divide-y divide-amber-100 dark:divide-amber-900/60">
            {due.map((item) => {
              const label = dueLabel(item.next_due, today)
              return (
                <div key={item.id} className="px-4 py-3 space-y-2 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium flex flex-wrap items-center gap-1.5">
                        {item.category}
                        {item.vendor && <span className="text-gray-400 dark:text-gray-500"> · {item.vendor}</span>}
                        <TaxBadge hasTax={item.has_tax} />
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {item.next_due} · {item.vessels?.name ?? 'Unassigned'} ·{' '}
                        <span className={label.overdue ? 'text-red-600 dark:text-red-400' : ''}>{label.text}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={logAmounts[item.id] ?? String(item.amount)}
                      onChange={(e) => setLogAmounts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      aria-label="Amount to log (MVR)"
                      className="w-28 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2 py-1.5 text-sm"
                    />
                    <button
                      onClick={() => logOccurrence(item)}
                      disabled={busyId === item.id}
                      className="flex-1 rounded-lg bg-sky-600 text-white py-1.5 text-sm font-medium transition-colors hover:bg-sky-700 active:bg-sky-800 disabled:opacity-50"
                    >
                      {busyId === item.id ? 'Logging…' : 'Log expense'}
                    </button>
                    <button
                      onClick={() => skipOccurrence(item)}
                      disabled={busyId === item.id}
                      title="Don't log this one — move on to the next date"
                      className="rounded-lg border border-gray-300 dark:border-neutral-700 px-3 py-1.5 text-sm font-medium transition-colors hover:bg-gray-50 dark:hover:bg-neutral-800 disabled:opacity-50"
                    >
                      Skip
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <p className="text-sm text-gray-400 dark:text-gray-500">
          No recurring expenses yet. Add rent, insurance, licences or any bill that comes round again.
        </p>
      ) : (
        <>
          <div className="rounded-2xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 divide-y divide-gray-100 dark:divide-neutral-800">
            <div className="flex items-center justify-between px-4 py-3 text-sm font-semibold">
              <span>Committed per month</span>
              <span>{formatMVR(summary.total)}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 text-sm">
              <span className="text-gray-600 dark:text-gray-300">With tax</span>
              <span className="font-medium">{formatMVR(summary.taxed)}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 text-sm">
              <span className="text-gray-600 dark:text-gray-300">Tax-free</span>
              <span className="font-medium">{formatMVR(summary.taxFree)}</span>
            </div>
            {summary.inputTax > 0 && (
              <div className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span className="text-gray-600 dark:text-gray-300">Input tax you can offset</span>
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  ≈ {formatMVR(summary.inputTax)}
                </span>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 divide-y divide-gray-100 dark:divide-neutral-800 overflow-hidden">
            {sorted.map((item) => {
              const label = dueLabel(item.next_due, today)
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-2 px-4 py-3 text-sm ${item.active ? '' : 'opacity-60'}`}
                >
                  <div className="min-w-0">
                    <p className="font-medium flex flex-wrap items-center gap-1.5">
                      {item.category}
                      {item.vendor && <span className="text-gray-400 dark:text-gray-500"> · {item.vendor}</span>}
                      <TaxBadge hasTax={item.has_tax} />
                      {!item.active && (
                        <span className="text-xs font-normal text-gray-500 border border-gray-300 dark:border-neutral-700 rounded px-1.5 py-0.5">
                          Paused
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-gray-400 dark:text-gray-500">
                      {FREQUENCY_LABELS[item.frequency]} · {item.vessels?.name ?? 'Unassigned'}
                      {item.active && (
                        <>
                          {' · next '}
                          {item.next_due}{' '}
                          <span className={label.overdue ? 'text-red-600 dark:text-red-400' : ''}>({label.text})</span>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-medium">{formatMVR(item.amount)}</span>
                    <button
                      onClick={() => toggleActive(item)}
                      disabled={busyId === item.id}
                      aria-label={item.active ? 'Pause' : 'Resume'}
                      title={item.active ? 'Pause — stop reminding me' : 'Resume'}
                      className={`${iconButtonClass} hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/30`}
                    >
                      {item.active ? <Pause size={16} strokeWidth={1.75} /> : <Play size={16} strokeWidth={1.75} />}
                    </button>
                    <button
                      onClick={() => startEdit(item)}
                      aria-label="Edit"
                      className={`${iconButtonClass} hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/30`}
                    >
                      <Pencil size={16} strokeWidth={1.75} />
                    </button>
                    <button
                      onClick={() => deleteItem(item)}
                      disabled={busyId === item.id}
                      aria-label="Delete"
                      className={`${iconButtonClass} hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30`}
                    >
                      <Trash2 size={16} strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
