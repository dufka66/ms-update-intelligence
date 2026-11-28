import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { signOut } from '../login/actions'
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await sb.from('profiles').select('email, roles(name)').eq('id', user.id).maybeSingle()
  const role = (profile?.roles as unknown as { name: string } | null)?.name
  return (
    <div className="grid min-h-screen grid-cols-[220px_1fr]">
      <aside className="flex flex-col gap-1 bg-nav p-3 text-sm text-slate-300">
        <b className="px-2 py-3 text-white">Update Manager</b>
        <Link href="/dashboard" className="rounded bg-white/10 px-2 py-2 text-white">Dashboard</Link>
        <Link href="/updates" className="rounded px-2 py-2 hover:bg-white/10">Updates</Link>
        <Link href="/inbox" className="rounded px-2 py-2 hover:bg-white/10">Inbox</Link>
        <span className="px-2 py-2 opacity-50">CVEs (next)</span>
        <span className="px-2 py-2 opacity-50">Reports (next)</span>
        <form action={signOut} className="mt-auto"><button className="w-full rounded px-2 py-2 text-left hover:bg-white/10">Sign out</button></form>
      </aside>
      <div>
        <header className="flex items-center justify-between border-b bg-white px-7 py-3">
          <h1 className="font-semibold">Dashboard</h1>
          <span className="text-sm text-slate-500">{user.email} · {role ?? 'no role assigned'}</span>
        </header>
        <div className="p-7">{children}</div>
      </div>
    </div>
  )
}
