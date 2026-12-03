'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, Inbox, ShieldAlert, ClipboardList, LogOut, User, Users } from 'lucide-react'

const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/inbox', label: 'Message Center', icon: Inbox },
  { href: '/cves', label: 'CVEs', icon: ShieldAlert },
  { href: '/reports', label: 'Reports', icon: ClipboardList },
]

export default function Sidebar({ signOut, isAdmin = false }: { signOut: () => Promise<void>; isAdmin?: boolean }) {
  const path = usePathname()
  return (
    <aside className="sticky top-0 flex h-screen flex-col gap-1 bg-nav p-3 text-sm text-slate-300">
      <div className="flex items-center gap-2 px-2 py-4 text-base font-semibold text-white">
        <span className="grid h-6 w-6 grid-cols-2 gap-[2px]"><i className="bg-white" /><i className="bg-sky-300" /><i className="bg-sky-200" /><i className="bg-sky-500" /></span>
        Update Manager
      </div>
      {NAV.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} className={'flex items-center gap-3 rounded border-l-[3px] px-3 py-2 transition-colors ' + (path.startsWith(href) ? 'border-sky-400 bg-white/10 text-white' : 'border-transparent hover:bg-white/5')}>
          <Icon size={16} />{label}
        </Link>
      ))}
      {isAdmin && (
        <Link href="/admin/users" className={'flex items-center gap-3 rounded border-l-[3px] px-3 py-2 transition-colors ' + (path.startsWith('/admin') ? 'border-sky-400 bg-white/10 text-white' : 'border-transparent hover:bg-white/5')}>
          <Users size={16} />Users
        </Link>)}
      <Link href="/profile" className={'mt-auto flex items-center gap-3 rounded border-l-[3px] px-3 py-2 transition-colors ' + (path.startsWith('/profile') ? 'border-sky-400 bg-white/10 text-white' : 'border-transparent hover:bg-white/5')}><User size={16} />My profile</Link>
      <form action={signOut}>
        <button className="flex w-full items-center gap-3 rounded px-3 py-2 text-left hover:bg-white/5"><LogOut size={16} />Sign out</button>
      </form>
    </aside>
  )
}
