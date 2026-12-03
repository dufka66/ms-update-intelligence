import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { signOut } from '../login/actions'
import Sidebar from '../_components/Sidebar'
import PageTitle from '../_components/PageTitle'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await sb.from('profiles').select('email, roles(name)').eq('id', user.id).maybeSingle()
  const role = (profile?.roles as unknown as { name: string } | null)?.name
  return (
    <div className="grid min-h-screen grid-cols-[220px_1fr]">
      <Sidebar signOut={signOut} isAdmin={role === 'administrator'} />
      <div className="min-w-0">
        <header className="flex items-center justify-between border-b bg-white px-7 py-3">
          <PageTitle />
          <a href="/profile" className="text-sm text-slate-500 hover:text-ms">{user.email} <span className="ml-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-ms">{role ?? 'no role'}</span></a>
        </header>
        <div className="mx-auto max-w-[1280px] p-7">{children}</div>
      </div>
    </div>
  )
}
