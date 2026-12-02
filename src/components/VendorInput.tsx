'use client'

import { useId, useMemo, useState, type KeyboardEvent } from 'react'
import { vendorKey } from '@/lib/vendors'

const MAX_MATCHES = 6

// Vendor text box that searches the vendor list as you type. Built in the app
// rather than with <datalist>, which many phone browsers show poorly or not at
// all. Any text is still allowed: a new name becomes a new vendor on save.
export default function VendorInput({
  value,
  onChange,
  vendors,
  className,
  placeholder = 'Vendor (optional)',
}: {
  value: string
  onChange: (value: string) => void
  vendors: string[]
  className?: string
  placeholder?: string
}) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)

  const matches = useMemo(() => {
    const q = vendorKey(value)
    if (!q) return []
    const starts: string[] = []
    const contains: string[] = []
    for (const name of vendors) {
      const k = vendorKey(name)
      if (k === q) continue // already typed in full
      if (k.startsWith(q)) starts.push(name)
      else if (k.includes(q)) contains.push(name)
    }
    return [...starts, ...contains].slice(0, MAX_MATCHES)
  }, [value, vendors])

  const showList = open && matches.length > 0

  function pick(name: string) {
    onChange(name)
    setOpen(false)
    setActive(-1)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!showList) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (i + 1) % matches.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i <= 0 ? matches.length - 1 : i - 1))
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault()
      pick(matches[active])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <input
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        className={className}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-auto rounded-lg border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 py-1 shadow-lg"
        >
          {matches.map((name, i) => (
            <li
              key={name}
              role="option"
              aria-selected={i === active}
              // mousedown, not click, so the input's blur doesn't close the list first
              onMouseDown={(e) => {
                e.preventDefault()
                pick(name)
              }}
              className={`cursor-pointer px-3 py-2 text-sm transition-colors ${
                i === active ? 'bg-sky-50 dark:bg-sky-950/40' : 'hover:bg-gray-50 dark:hover:bg-neutral-800'
              }`}
            >
              {name}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
