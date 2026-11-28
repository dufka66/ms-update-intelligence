import { createClient } from '@/lib/supabase/server'
import { Inbox, RefreshCw, CheckCircle2, AlertTriangle, CalendarPlus, Layers } from 'lucide-react'

type U = { title: string; severity: string; review_state: string; source_changed: boolean; release_date: string | null; created_at: string; update_sources: { name: string } | null }
type Src = { name: string; status: string; last_success_at: string | null }
const SEV = ['Critical', 'Important', 'Moderate', 'Low', 'Informational']
const SEV_COLOR: Record<string, string> = { Critical: 'bg-red-600', Important: 'bg-amber-500', Moderate: 'bg-yellow-400', Low: 'bg-sky-500', Informational: 'bg-slate-400' }
const STATUS_COLOR: Record<string, string> = { verified: 'bg-emerald-500', configured: 'bg-sky-500', needs_configuration: 'bg-amber-500', error: 'bg-red-500' }

function Card({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return <section className={'rounded-lg border bg-white p-4 shadow-sm ' + className}><h2 className="mb-3 text-sm font-semibold text-slate-700">{title}</h2>{children}</section>
}
function Kpi({ label, value, icon: Icon, tone }: { label: string; value: number; icon: React.ComponentType<{ size?: number }>; tone: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-white p-4 shadow-sm">
      <span className={'grid h-10 w-10 place-items-center rounded-full ' + tone}><Icon size={18} /></span>
      <div><div className="text-2xl font-semibold leading-none">{value}</div><div className="mt-1 text-xs text-slate-500">{label}</div></div>
    </div>
  )
}
function Bars({ rows }: { rows: { label: string; n: number; color: string }[] }) {
  const max = Math.max(1, ...rows.map(r => r.n))
  if (rows.every(r => r.n === 0)) return <p className="text-sm text-slate-500">No data yet.</p>
  return <div className="space-y-2">{rows.map(r => (
    <div key={r.label} className="grid grid-cols-[110px_1fr_32px] items-center gap-2 text-xs">
      <span className="truncate text-slate-600">{r.label}</span>
      <div className="h-2 rounded bg-slate-100"><div className={'h-2 rounded ' + r.color} style={{ width: (r.n / max) * 100 + '%' }} /></div>
      <b className="text-right">{r.n}</b>
    </div>))}</div>
}

export default async function Dashboard() {
  const sb = await createClient()
  const [{ data: rows }, { data: srcs }] = await Promise.all([
    sb.from('update_records').select('title, severity, review_state, source_changed, release_date, created_at, update_sources(name)').order('created_at', { ascending: false }).limit(2000),
    sb.from('update_sources').select('name, status, last_success_at').order('name'),
  ])
  const U = (rows ?? []) as unknown as U[]
  const S = (srcs ?? []) as Src[]
  const weekAgo = Date.now() - 7 * 864e5
  const count = (f: (u: U) => boolean) => U.filter(f).length

  const bySource: Record<string, number> = {}
  U.forEach(u => { const k = u.update_sources?.name ?? 'Manual'; bySource[k] = (bySource[k] ?? 0) + 1 })

  const weeks = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * (7 - i)); return d
  })
  const trend = weeks.map(w => ({ label: `${w.getDate()}/${w.getMonth() + 1}`, n: count(u => { const t = new Date(u.release_date ?? u.created_at).getTime(); return t >= w.getTime() && t < w.getTime() + 7 * 864e5 }) }))
  const tmax = Math.max(1, ...trend.map(t => t.n))
  const fresh = U.filter(u => u.review_state === 'new').slice(0, 6)

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Total updates" value={U.length} icon={Layers} tone="bg-blue-50 text-ms" />
        <Kpi label="To review" value={count(u => u.review_state === 'new')} icon={Inbox} tone="bg-amber-50 text-amber-600" />
        <Kpi label="Changed by Microsoft" value={count(u => u.source_changed)} icon={RefreshCw} tone="bg-violet-50 text-violet-600" />
        <Kpi label="Done" value={count(u => u.review_state === 'done')} icon={CheckCircle2} tone="bg-emerald-50 text-emerald-600" />
        <Kpi label="Critical and important" value={count(u => u.severity === 'Critical' || u.severity === 'Important')} icon={AlertTriangle} tone="bg-red-50 text-red-600" />
        <Kpi label="Released this week" value={count(u => new Date(u.release_date ?? u.created_at).getTime() >= weekAgo)} icon={CalendarPlus} tone="bg-sky-50 text-sky-600" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Releases per week (last 8 weeks)" className="lg:col-span-2">
          <div className="flex h-40 items-end gap-3">{trend.map(t => (
            <div key={t.label} className="flex flex-1 flex-col items-center justify-end gap-1">
              <span className="text-xs font-semibold">{t.n || ''}</span>
              <div className="w-full rounded-t bg-ms/80" style={{ height: Math.max(4, (t.n / tmax) * 110) + 'px' }} />
              <span className="text-[11px] text-slate-500">{t.label}</span>
            </div>))}
          </div>
        </Card>
        <Card title="Data sources">
          <ul className="space-y-3 text-sm">{S.length ? S.map(s => (
            <li key={s.name}><div className="flex items-center gap-2"><span className={'h-2 w-2 rounded-full ' + (STATUS_COLOR[s.status] ?? 'bg-slate-400')} /><span className="truncate">{s.name}</span></div>
              <div className="ml-4 text-xs text-slate-500">{s.last_success_at ? 'Last sync ' + new Date(s.last_success_at).toLocaleString() : s.status.replace('_', ' ')}</div></li>
          )) : <li className="text-slate-500">No sources.</li>}</ul>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="By severity"><Bars rows={SEV.map(s => ({ label: s, n: count(u => u.severity === s), color: SEV_COLOR[s] }))} /></Card>
        <Card title="By source"><Bars rows={Object.entries(bySource).map(([label, n]) => ({ label, n, color: 'bg-ms' }))} /></Card>
        <Card title="Waiting for review">
          {fresh.length ? <ul className="space-y-2 text-sm">{fresh.map((u, i) => (
            <li key={i} className="flex items-start gap-2"><span className={'mt-1.5 h-2 w-2 shrink-0 rounded-full ' + (SEV_COLOR[u.severity] ?? 'bg-slate-400')} /><span className="line-clamp-2">{u.title}</span></li>))}</ul>
            : <p className="text-sm text-slate-500">Nothing to review. Open Inbox and press Sync now.</p>}
          <a href="/inbox" className="mt-3 inline-block text-sm font-semibold text-ms hover:underline">Open Inbox</a>
        </Card>
      </div>
    </div>
  )
}
