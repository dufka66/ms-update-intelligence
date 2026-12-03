import { admin } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/admin-guard'
import ConfirmButton from '@/app/_components/ConfirmButton'
import { inviteUser, grantAccess, setRole, removeAccess, sendReset } from './actions'

type Role = { id: string; name: string; description: string | null }
type Prof = { id: string; email: string; display_name: string | null; role_id: string }
const nice = (s: string) => s.replace('_', ' ')

export default async function Users({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { user, orgId } = await requireAdmin()
  const { ok, error } = await searchParams
  const a = admin()
  const [{ data: pr }, { data: ro }, { data: au }] = await Promise.all([
    a.from('profiles').select('id, email, display_name, role_id').eq('org_id', orgId),
    a.from('roles').select('id, name, description').order('name'),
    a.auth.admin.listUsers({ perPage: 200 }),
  ])
  const profiles = new Map(((pr ?? []) as Prof[]).map(p => [p.id, p]))
  const roles = (ro ?? []) as Role[]
  const roleName = new Map(roles.map(r => [r.id, r.name]))
  const people = (au?.users ?? []).map(u => ({ u, p: profiles.get(u.id) }))
  const withAccess = people.filter(x => x.p).sort((x, y) => (x.p!.email).localeCompare(y.p!.email))
  const without = people.filter(x => !x.p)
  const dt = (s?: string | null) => (s ? new Date(s).toLocaleString('nl-BE', { timeZone: 'Europe/Brussels' }) : '')
  const f = 'rounded-md border bg-white p-1.5 text-sm'
  const RoleSelect = ({ def }: { def?: string }) => <select name="role" defaultValue={def} required className={f}>{!def && <option value="">Choose a role</option>}{roles.map(r => <option key={r.id} value={r.id}>{nice(r.name)}</option>)}</select>

  return (
    <div className="space-y-6">
      {ok && <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{ok} <a href="/admin/users" className="ml-2 underline">Dismiss</a></p>}
      {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error} <a href="/admin/users" className="ml-2 underline">Dismiss</a></p>}

      <section className="rounded-xl border bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold">Invite a user</h2>
        <form action={inviteUser} className="flex flex-wrap items-end gap-3 text-sm font-semibold">
          <label className="min-w-64 flex-1">Work email<input name="email" type="email" required className="mt-1 w-full rounded-md border p-2 font-normal" /></label>
          <label>Role<div className="mt-1"><RoleSelect /></div></label>
          <button className="rounded-md bg-ms px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">Send invitation</button>
        </form>
        <ul className="mt-4 space-y-1 text-xs text-slate-500">{roles.map(r => <li key={r.id}><b className="capitalize text-slate-700">{nice(r.name)}</b>: {r.description}</li>)}</ul>
      </section>

      <section className="overflow-x-auto rounded-xl border bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold">People with access ({withAccess.length})</h2>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-slate-500"><th className="pb-2">User</th><th className="pb-2">Status</th><th className="pb-2">Role</th><th className="pb-2">Actions</th></tr></thead>
          <tbody className="divide-y">{withAccess.map(({ u, p }) => {
            const me = u.id === user.id
            return (
              <tr key={u.id} className="align-middle">
                <td className="py-3 pr-4"><div className="font-medium">{p!.display_name || p!.email}</div>{p!.display_name && <div className="text-xs text-slate-500">{p!.email}</div>}</td>
                <td className="py-3 pr-4 text-xs">{u.last_sign_in_at ? <span className="text-emerald-700">Active · last sign-in {dt(u.last_sign_in_at)}</span> : <span className="text-amber-700">Invited, has not signed in yet</span>}</td>
                <td className="py-3 pr-4">{me ? <span className="capitalize">{nice(roleName.get(p!.role_id) ?? '')} <span className="text-xs text-slate-400">(you)</span></span> : (
                  <form action={setRole} className="flex items-center gap-2"><input type="hidden" name="id" value={u.id} /><RoleSelect def={p!.role_id} />
                    <button className="rounded-md border px-2.5 py-1.5 text-xs hover:bg-slate-50">Save</button></form>)}</td>
                <td className="py-3"><div className="flex flex-wrap gap-2 text-xs">
                  <form action={sendReset}><input type="hidden" name="id" value={u.id} /><button className="rounded-md border px-2.5 py-1.5 hover:bg-slate-50">Send reset link</button></form>
                  {!me && <form action={removeAccess}><input type="hidden" name="id" value={u.id} />
                    <ConfirmButton message={`Remove access for ${p!.email}?`} className="rounded-md border border-red-200 px-2.5 py-1.5 text-red-700 hover:bg-red-50">Remove access</ConfirmButton></form>}
                </div></td>
              </tr>)
          })}</tbody>
        </table>
      </section>

      {without.length > 0 && (
        <section className="overflow-x-auto rounded-xl border bg-white p-5 shadow-sm">
          <h2 className="mb-1 text-sm font-semibold">Logins without access ({without.length})</h2>
          <p className="mb-4 text-xs text-slate-500">These people can sign in but see nothing until you give them a role.</p>
          <table className="w-full text-sm"><tbody className="divide-y">{without.map(({ u }) => (
            <tr key={u.id}><td className="py-3 pr-4">{u.email}</td>
              <td className="py-3"><form action={grantAccess} className="flex items-center gap-2"><input type="hidden" name="id" value={u.id} /><RoleSelect />
                <button className="rounded-md bg-ms px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800">Give access</button></form></td></tr>))}
          </tbody></table>
        </section>)}
    </div>
  )
}
