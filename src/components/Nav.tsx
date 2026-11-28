'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, BookOpen, Receipt, Wallet, Settings, Menu } from 'lucide-react'

const ITEMS = [
  { href: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { href: '/expenses', label: 'Expenses', Icon: Receipt },
  { href: '/income', label: 'Income', Icon: Wallet },
  { href: '/vessels', label: 'Books', Icon: BookOpen },
  { href: '/settings', label: 'Settings', Icon: Settings },
]

// Tucked into the bottom-right corner: closed, it's a single button showing
// the icon of the section you're in; tapped, it opens into the full list and
// closes again as soon as you pick one (or tap elsewhere).
export default function Nav() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handlePointerDown(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  const current = ITEMS.find(({ href }) => pathname.startsWith(href))
  const CurrentIcon = current?.Icon ?? Menu

  return (
    <nav
      ref={containerRef}
      aria-label="Main"
      className={`print:hidden fixed z-30 ${
        open
          ? 'inset-x-0 bottom-0'
          : // Kept well clear of the screen edges: phones treat a swipe or tap that
            // starts at the very edge (or the home-bar zone) as "back"/"home".
            'right-8 bottom-[calc(env(safe-area-inset-bottom)+2rem)]'
      }`}
    >
      {open ? (
        <ul className="nav-expand flex w-full justify-around border-t border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
          {ITEMS.map(({ href, label, Icon }) => {
            const active = href === current?.href
            return (
              <li key={href}>
                <Link
                  href={href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-xs transition-colors ${
                    active
                      ? 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-950/60 active:bg-sky-100 dark:active:bg-sky-950/60'
                      : 'text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 active:bg-gray-200 dark:active:bg-neutral-700'
                  }`}
                >
                  <Icon size={22} strokeWidth={1.75} />
                  {label}
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={current ? `Menu — you are in ${current.label}` : 'Menu'}
          aria-expanded={false}
          className="flex h-14 w-14 items-center justify-center rounded-full border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sky-600 dark:text-sky-400 shadow-lg transition-colors hover:bg-sky-50 dark:hover:bg-neutral-800 active:bg-sky-100 dark:active:bg-neutral-700"
        >
          <CurrentIcon size={26} strokeWidth={1.75} />
        </button>
      )}
    </nav>
  )
}
