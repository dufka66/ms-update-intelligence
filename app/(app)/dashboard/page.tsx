import { createClient } from '@/lib/supabase/server'
import { Inbox, RefreshCw, CheckCircle2, ShieldAlert, ClipboardList, Layers, ArrowUpRight } from 'lucide-react'

type Stats = { total: number; new: number; read: number; done: number; changed: number; week: number; cves: number; exploited: number; reports: number
  severity: Record<string, number>; sources: Record<string, number>; topics: { label: string; n: number }[]; trend: { week: string; n: number }[] }
type Src = { name: string; status: string; last_success_at: string | null }
type Fresh = { id: string; title: string; release_date: string | null }
type Chg = { id: string; detected_at: string; summary: string; update_records: { title: string } | null }
type Kev = { cve_id: string; title: string | null; cisa_kev_added: string | null; msrc_advisory_url: string | null; cvss_score: number | null }

const SEV = ['Critical', 'Important', 'Moderate', 'Low', 'Informational']
const CVSS_COLOR: Record<string, string> = { Critical: 'bg-red-600', High: 'bg-orange-500', Medium: 'bg-amber-400', Low: 'bg-sky-500', 'Not scored': 'bg-slate-300' }
const SEV_COLOR: Record<string, string> = { Critical: 'bg-red-600', Important: 'bg-amber-500', Moderate: 'bg-yellow-400', Low: 'bg-sky-500', Informational: 'bg-slate-300' }
const STATUS: Record<string, [string, string]> = { verified: ['bg-emerald-500', 'Healthy'], configured: ['bg-sky-500', 'Ready'], needs_configuration: ['bg-amber-500', 'Needs setup'], error: ['bg-red-500', 'Error'] }

function Card({ title, action, children, className = '' }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={'rounded-xl border bg-white p-5 shadow-sm ' + className}>
      <div className="mb-4 flex items-center justify-between"><h2 className="text-sm font-semibold text-slate-800">{title}</h2>{action}</div>{children}
    </section>)
}
function Kpi({ label, value, icon: Icon, tone, href }: { label: string; value: number; icon: React.ComponentType<{ size?: number }>; tone: string; href?: string }) {
  const body = (
    <div className="group flex items-center gap-4 rounded-xl border bg-white p-4 shadow-sm transition hover:border-ms/40 hover:shadow">
      <span className={'grid h-11 w-11 place-items-center rounded-xl ' + tone}><Icon size={20} /></span>
      <div className="min-w-0"><div className="text-2xl font-semibold leading-none tracking-tight">{value.toLocaleString()}</div><div className="mt-1.5 truncate text-xs text-slate-500">{label}</div></div>
    </div>)
  return href ? <a href={href}>{body}</a> : body
}
function Segments({ parts }: { parts: { label: string; n: number; color: string }[] }) {
  const total = parts.reduce((a, b) => a + b.n, 0)
  if (!total) return <p className="text-sm text-slate-500">No data yet.</p>
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">{parts.filter(p => p.n).map(p => <div key={p.label} className={p.color} style={{ width: (p.n / total) * 100 + '%' }} />)}</div>
      <ul className="mt-3 space-y-1.5 text-sm">{parts.filter(p => p.n).map(p => (
        <li key={p.label} className="flex items-center justify-between"><span className="flex items-center gap-2"><i className={'h-2.5 w-2.5 rounded-full ' + p.color} />{p.label}</span>
          <span className="text-slate-500"><b className="text-slate-800">{p.n.toLocaleString()}</b> · {Math.round((p.n / total) * 100)}%</span></li>))}</ul>
    </div>)
}
function HBars({ rows, color = 'bg-ms' }: { rows: { label: string; n: number }[]; color?: string }) {
  const max = Math.max(1, ...rows.map(r => r.n))
  if (!rows.length) return <p className="text-sm text-slate-500">No data yet.</p>
  return <div className="space-y-2.5">{rows.map(r => (
    <div key={r.label}><div className="mb-1 flex justify-between text-xs"><span className="truncate text-slate-600">{r.label}</span><b>{r.n}</b></div>
      <div className="h-1.5 rounded-full bg-slate-100"><div className={'h-1.5 rounded-full ' + color} style={{ width: (r.n / max) * 100 + '%' }} /></div></div>))}</div>
}

export default async function Dashboard() {
  const sb = await createClient()
  const [{ data: st }, { data: srcs }, { data: fresh }, { data: kev }, { data: cvs }, { data: chs }] = await Promise.all([
    sb.rpc('dashboard_stats'),
    sb.from('update_sources').select('name, status, last_success_at').order('name'),
    sb.from('update_records').select('id, title, release_date').eq('review_state', 'new').order('release_date', { ascending: false, nullsFirst: false }).limit(7),
    sb.from('cve_records').select('cve_id, title, cisa_kev_added, msrc_advisory_url, cvss_score').eq('cisa_kev', true).order('cisa_kev_added', { ascending: false }).limit(5),
    sb.rpc('cve_severity_stats'),
    sb.from('update_changes').select('id, detected_at, summary, update_records(title)').order('detected_at', { ascending: false }).limit(6),
  ])
  const s = (st ?? { total: 0, new: 0, read: 0, done: 0, changed: 0, week: 0, cves: 0, exploited: 0, reports: 0, severity: {}, sources: {}, topics: [], trend: [] }) as Stats
  const S = (srcs ?? []) as Src[], F = (fresh ?? []) as Fresh[], K = (kev ?? []) as Kev[], CV = (cvs ?? {}) as Record<string, number>
  const CH = (chs ?? []) as unknown as Chg[]

  const weeks = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * (7 - i)); return d.toISOString().slice(0, 10)
  })
  const trend = weeks.map(w => ({ w, n: s.trend.find(t => t.week === w)?.n ?? 0 }))
  const tmax = Math.max(1, ...trend.map(t => t.n))
  const topics = s.topics.filter(t => t.label !== 'Message Center').slice(0, 7)
  const last = S.map(x => x.last_success_at).filter(Boolean).sort().pop()
  const hour = new Date().getUTCHours()

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-xl font-semibold tracking-tight">{hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}</h2>
          <p className="text-sm text-slate-500">{s.new.toLocaleString()} messages are waiting for review{last ? ` · last sync ${new Date(last).toLocaleString()}` : ''}</p></div>
        <a href="/inbox" className="inline-flex items-center gap-1 rounded-lg bg-ms px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">Open Message Center <ArrowUpRight size={14} /></a>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Total messages" value={s.total} icon={Layers} tone="bg-blue-50 text-ms" href="/inbox?state=all" />
        <Kpi label="To review" value={s.new} icon={Inbox} tone="bg-amber-50 text-amber-600" href="/inbox?state=new" />
        <Kpi label="Changed by Microsoft" value={s.changed} icon={RefreshCw} tone="bg-violet-50 text-violet-600" />
        <Kpi label="Done" value={s.done} icon={CheckCircle2} tone="bg-emerald-50 text-emerald-600" href="/inbox?state=done" />
        <Kpi label="Exploited CVEs (open)" value={s.exploited} icon={ShieldAlert} tone="bg-red-50 text-red-600" href="/cves" />
        <Kpi label="Reports" value={s.reports} icon={ClipboardList} tone="bg-sky-50 text-sky-600" href="/reports" />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Messages per week" className="lg:col-span-2">
          <div className="flex h-48 items-end gap-3 border-b">{trend.map(t => (
            <div key={t.w} className="flex flex-1 flex-col items-center justify-end gap-1.5">
              <span className="text-xs font-semibold text-slate-700">{t.n || ''}</span>
              <div className="w-full rounded-t-md bg-gradient-to-t from-ms to-sky-400" style={{ height: Math.max(3, (t.n / tmax) * 140) + 'px' }} />
            </div>))}</div>
          <div className="mt-2 flex gap-3">{trend.map(t => <span key={t.w} className="flex-1 text-center text-[11px] text-slate-500">{t.w.slice(8)}/{t.w.slice(5, 7)}</span>)}</div>
        </Card>
        <Card title="Review progress">
          <Segments parts={[{ label: 'To review', n: s.new, color: 'bg-amber-500' }, { label: 'Read', n: s.read, color: 'bg-sky-500' }, { label: 'Done', n: s.done, color: 'bg-emerald-500' }]} />
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="By service" action={<span className="text-xs text-slate-400">Top 7</span>}><HBars rows={topics.map(t => ({ label: t.label, n: t.n }))} /></Card>
        <Card title="By severity">
          <Segments parts={SEV.map(x => ({ label: x, n: s.severity[x] ?? 0, color: SEV_COLOR[x] }))} />
          {(s.severity.Informational ?? 0) === s.total && s.total > 0 && <p className="mt-3 text-xs text-slate-500">The Message Center feeds do not rate severity, so everything shows as Informational.</p>}
        </Card>
        <Card title="Data sources">
          <ul className="space-y-3 text-sm">{S.map(x => { const [c, l] = STATUS[x.status] ?? ['bg-slate-400', x.status]; return (
            <li key={x.name} className="flex items-start gap-2.5"><i className={'mt-1.5 h-2 w-2 shrink-0 rounded-full ' + c} />
              <div className="min-w-0"><div className="truncate font-medium">{x.name}</div><div className="text-xs text-slate-500">{l}{x.last_success_at ? ' · ' + new Date(x.last_success_at).toLocaleString() : ''}</div></div></li>) })}</ul>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Recently changed by Microsoft" action={<a href="/inbox?state=all" className="text-xs font-semibold text-ms hover:underline">View all</a>}>
          {CH.length ? <ul className="-my-2 divide-y">{CH.map(c => (
            <li key={c.id}><a href={'/inbox?state=all&q=' + encodeURIComponent((c.update_records?.title ?? '').slice(0, 50))} className="group block py-2.5">
              <span className="line-clamp-1 text-sm font-medium group-hover:text-ms">{c.update_records?.title}</span>
              <span className="block text-xs text-amber-800">{c.summary}</span>
              <span className="block text-[11px] text-slate-400">{new Date(c.detected_at).toLocaleString('nl-BE', { timeZone: 'Europe/Brussels' })}</span></a></li>))}</ul>
            : <p className="text-sm text-slate-500">No changes detected yet. They appear here after a sync finds one.</p>}
        </Card>
        <Card title="Waiting for review" action={<a href="/inbox?state=new" className="text-xs font-semibold text-ms hover:underline">View all</a>}>
          {F.length ? <ul className="-my-2 divide-y">{F.map((u, i) => (
            <li key={i}><a href={'/inbox/' + u.id} className="group flex items-start justify-between gap-3 py-2.5">
              <span className="line-clamp-2 text-sm group-hover:text-ms">{u.title}</span><span className="shrink-0 text-xs text-slate-400">{u.release_date}</span></a></li>))}</ul>
            : <p className="text-sm text-slate-500">Nothing to review. You are up to date.</p>}
        </Card>
        <Card title="Recently exploited (CISA KEV)" action={<a href="/cves" className="text-xs font-semibold text-ms hover:underline">View all</a>}>
          {Object.keys(CV).length > 0 && <div className="mb-4"><Segments parts={['Critical', 'High', 'Medium', 'Low', 'Not scored'].map(x => ({ label: x, n: CV[x] ?? 0, color: CVSS_COLOR[x] }))} /></div>}
          {K.length ? <ul className="-my-2 divide-y">{K.map(c => (
            <li key={c.cve_id}><a href={'/cves?f=all&q=' + c.cve_id} className="group flex items-start justify-between gap-3 py-2.5">
              <span className="min-w-0"><span className="text-sm font-semibold text-red-700">{c.cve_id}</span><span className="line-clamp-1 block text-sm text-slate-600 group-hover:text-ms">{c.title}</span></span>
              <span className="shrink-0 text-xs text-slate-400">{c.cvss_score != null ? 'CVSS ' + c.cvss_score.toFixed(1) + ' · ' : ''}{c.cisa_kev_added}</span></a></li>))}</ul>
            : <p className="text-sm text-slate-500">No CVE data yet. It arrives with the next daily sync.</p>}
        </Card>
      </div>
    </div>
  )
}
