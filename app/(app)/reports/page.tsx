import { createClient } from '@/lib/supabase/server'
import { createReport, setReportStatus } from './actions'

const STATUSES = ['draft', 'under_review', 'pending_approval', 'approved', 'rejected', 'published', 'archived']
const BADGE: Record<string, string> = { draft: 'bg-slate-100 text-slate-700', under_review: 'bg-sky-100 text-sky-800', pending_approval: 'bg-amber-100 text-amber-800', approved: 'bg-emerald-100 text-emerald-800', rejected: 'bg-red-100 text-red-800', published: 'bg-blue-100 text-blue-800', archived: 'bg-slate-100 text-slate-500' }
type Rev = { to_state: string; created_at: string; user: { email: string; display_name: string | null } | null }
type Msg = { id: string; title: string; review_state: string; update_reviews: Rev[] }
const handled = (u: Msg) => {
  const r = [...(u.update_reviews ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).find(x => x.to_state === u.review_state)
  return r && u.review_state !== 'new' ? `${u.review_state} by ${r.user?.display_name || r.user?.email || 'unknown user'}` : ''
}
type Rep = { id: string; title: string; iso_year: number; iso_week: number; reporting_period: string | null; environment: string | null; status: string; executive_summary: string | null
  created_at: string; update_records: Msg[] }

export default async function Reports({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  const { data: prof } = user ? await sb.from('profiles').select('roles(name)').eq('id', user.id).maybeSingle() : { data: null }
  const isAdmin = (prof?.roles as unknown as { name: string } | null)?.name === 'administrator'
  const { data } = await sb.from('weekly_reports').select('id, title, iso_year, iso_week, reporting_period, environment, status, executive_summary, created_at, update_records(id, title, review_state, update_reviews(to_state, created_at, user:profiles(email, display_name)))')
    .order('created_at', { ascending: false }).limit(100)
  const reps = (data ?? []) as unknown as Rep[]
  const week = (() => { const t = new Date(); const d = new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())); const n = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - n); return Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7) })()
  const f = 'mt-1 w-full rounded-md border bg-white p-2 font-normal'
  return (
    <div className="space-y-6">
      {isAdmin && <div className="flex justify-end"><a href="/api/reports/export" className="rounded-md border border-ms bg-white px-3 py-1.5 text-sm font-semibold text-ms hover:bg-blue-50">Export all reports to Excel</a></div>}
      <form action={createReport} className="rounded-xl border bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold">New weekly report</h2>
        <div className="grid gap-4 text-sm font-semibold md:grid-cols-3">
          <label className="md:col-span-2">Title<input name="title" required defaultValue={`Microsoft updates, week ${week}`} className={f} /></label>
          <label>Environment<select name="environment" className={f}>{['Production', 'Staging', 'Test', 'Development'].map(e => <option key={e}>{e}</option>)}</select></label>
          <label className="md:col-span-3">Executive summary<textarea name="summary" rows={3} className={f} /></label>
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" name="attach" defaultChecked className="h-4 w-4" />Attach all messages marked Done that are not in a report yet</label>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <button className="mt-4 rounded-md bg-ms px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">Create report</button>
      </form>

      <div className="divide-y rounded-xl border bg-white shadow-sm">
        {reps.length === 0 && <p className="p-6 text-sm text-slate-500">No reports yet.</p>}
        {reps.map(r => (
          <details key={r.id} className="group p-4">
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
              <div><div className="font-medium">{r.title}</div>
                <div className="text-xs text-slate-500">Week {r.iso_week}, {r.iso_year} · {r.reporting_period} · {r.environment} · {r.update_records.length} messages</div></div>
              <span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' + (BADGE[r.status] ?? '')}>{r.status.replace('_', ' ')}</span>
            </summary>
            <div className="mt-4 space-y-3 border-t pt-4 text-sm">
              {r.executive_summary && <p className="text-slate-700">{r.executive_summary}</p>}
              <form action={setReportStatus} className="flex items-center gap-2"><input type="hidden" name="id" value={r.id} />
                <select name="status" defaultValue={r.status} className="rounded-md border bg-white p-1.5">{STATUSES.map(s => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}</select>
                <button className="rounded-md border px-3 py-1.5 hover:bg-slate-50">Save status</button></form>
              {isAdmin && <a href={'/api/reports/export?id=' + r.id} className="inline-block rounded-md border border-ms px-3 py-1.5 text-ms hover:bg-blue-50">Export to Excel</a>}
              {r.update_records.length ? <ul className="list-disc space-y-1 pl-5">{r.update_records.map(u => (
                <li key={u.id}><a className="text-ms hover:underline" href={'/inbox/' + u.id}>{u.title}</a>{handled(u) && <span className="ml-2 text-xs text-slate-500">· {handled(u)}</span>}</li>))}</ul>
                : <p className="text-slate-500">No messages attached.</p>}
            </div>
          </details>))}
      </div>
    </div>
  )
}
