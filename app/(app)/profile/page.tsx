import { createClient } from '@/lib/supabase/server'
import { saveName, changePassword } from './actions'

export default async function Profile({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { saved, error } = await searchParams
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  const { data: p } = user ? await sb.from('profiles').select('email, display_name, roles(name)').eq('id', user.id).maybeSingle() : { data: null }
  const role = (p?.roles as unknown as { name: string } | null)?.name
  const f = 'mt-1 w-full rounded-md border bg-white p-2 font-normal'
  return (
    <div className="mx-auto max-w-xl space-y-6">
      {saved && <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{saved === 'password' ? 'Your password has been changed.' : 'Your name has been saved.'}</p>}
      {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error} <a href="/profile" className="ml-2 underline">Dismiss</a></p>}

      <section className="rounded-xl border bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold">Account</h2>
        <dl className="mb-4 space-y-2 text-sm">
          <div className="flex justify-between"><dt className="text-slate-500">Email</dt><dd className="font-medium">{p?.email ?? user?.email}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">Role</dt><dd className="font-medium capitalize">{role?.replace('_', ' ') ?? 'No role'}</dd></div>
        </dl>
        <form action={saveName}>
          <label className="block text-sm font-semibold">Display name<input name="name" defaultValue={p?.display_name ?? ''} maxLength={80} placeholder="Shown next to messages you mark read or done" className={f} /></label>
          <button className="mt-3 rounded-md bg-ms px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">Save name</button>
        </form>
      </section>

      <section className="rounded-xl border bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold">Change password</h2>
        <form action={changePassword} className="space-y-3 text-sm font-semibold">
          <label className="block">Current password<input name="current" type="password" required autoComplete="current-password" className={f} /></label>
          <label className="block">New password<input name="next" type="password" required minLength={10} autoComplete="new-password" className={f} /></label>
          <label className="block">Repeat new password<input name="confirm" type="password" required minLength={10} autoComplete="new-password" className={f} /></label>
          <p className="text-xs font-normal text-slate-500">At least 10 characters.</p>
          <button className="rounded-md bg-ms px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">Change password</button>
        </form>
      </section>
    </div>
  )
}
