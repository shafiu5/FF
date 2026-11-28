'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Menu } from 'lucide-react'

export type ViewMenuItem<K extends string> = {
  key: K
  label: string
  // Small amber count shown next to the label (e.g. bills due).
  badge?: number
}

type Props<K extends string> = {
  items: ViewMenuItem<K>[]
  value: K
  onChange: (key: K) => void
}

// An icon-only dropdown for switching between a page's sections, so they
// don't need a full-width tab bar. A dot on the icon hints that a hidden
// section has something waiting.
export default function ViewMenu<K extends string>({ items, value, onChange }: Props<K>) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  const waiting = items.some((i) => i.key !== value && (i.badge ?? 0) > 0)

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Switch section"
        aria-haspopup="menu"
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 transition-colors hover:bg-gray-50 dark:hover:bg-neutral-800 active:bg-gray-100 dark:active:bg-neutral-700"
      >
        <Menu size={18} strokeWidth={1.75} />
        {waiting && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-neutral-900" />}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-2xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 py-1 shadow-lg"
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              onClick={() => {
                onChange(item.key)
                setOpen(false)
              }}
              className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-sm transition-colors hover:bg-gray-50 dark:hover:bg-neutral-800 active:bg-gray-100 dark:active:bg-neutral-700"
            >
              <span className={item.key === value ? 'font-semibold' : ''}>{item.label}</span>
              <span className="flex items-center gap-2">
                {(item.badge ?? 0) > 0 && (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                    {item.badge}
                  </span>
                )}
                {item.key === value && <Check size={16} strokeWidth={2} className="text-sky-600 dark:text-sky-400" />}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
