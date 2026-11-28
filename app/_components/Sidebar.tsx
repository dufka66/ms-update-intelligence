'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, Inbox, FileText, ShieldAlert, ClipboardList, LogOut } from 'lucide-react'

const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/inbox', label: 'Inbox', icon: Inbox },
  { href: '/updates', label: 'Updates', icon: FileText },
  { href: '/cves', label: 'CVEs', icon: ShieldAlert, soon: true },
  { href: '/reports', label: 'Reports', icon: ClipboardList, soon: true },
]

export default function Sidebar({ signOut }: { signOut: () => Promise<void> }) {
  const path = usePathname()
  return (
    <aside className="flex flex-col gap-1 bg-nav p-3 text-sm text-slate-300">
      <div className="px-2 py-4 text-base font-semibold text-white">Update Manager</div>
      {NAV.map(({ href, label, icon: Icon, soon }) => soon ? (
        <span key={href} className="flex items-center gap-3 px-3 py-2 opacity-45"><Icon size={16} />{label}<span className="ml-auto rounded bg-white/10 px-1.5 text-[10px] uppercase">Soon</span></span>
      ) : (
        <Link key={href} href={href} className={'flex items-center gap-3 rounded border-l-[3px] px-3 py-2 ' + (path.startsWith(href) ? 'border-sky-400 bg-white/10 text-white' : 'border-transparent hover:bg-white/5')}>
          <Icon size={16} />{label}
        </Link>
      ))}
      <form action={signOut} className="mt-auto">
        <button className="flex w-full items-center gap-3 rounded px-3 py-2 text-left hover:bg-white/5"><LogOut size={16} />Sign out</button>
      </form>
    </aside>
  )
}
