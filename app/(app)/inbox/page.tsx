import { createClient } from '@/lib/supabase/server'
import { syncNow } from '../updates/review'
import StateButtons from '@/app/_components/StateButtons'
import ExportBar from '@/app/_components/ExportBar'
import AutoRefresh from '@/app/_components/AutoRefresh'
import { Mail, Search, ChevronDown } from 'lucide-react'

export const maxDuration = 60

const TABS = ['new', 'read', 'done', 'all']
const PAGE = 50
const SEV_BADGE: Record<string, string> = { Critical: 'bg-red-100 text-red-800', Important: 'bg-amber-100 text-amber-800', Moderate: 'bg-yellow-100 text-yellow-800', Low: 'bg-sky-100 text-sky-800', Informational: 'bg-slate-100 text-slate-600' }
const STATE_BADGE: Record<string, [string, string]> = { new: ['bg-amber-100 text-amber-800', 'New'], read: ['bg-sky-100 text-sky-800', 'Read'], done: ['bg-emerald-100 text-emerald-800', 'Done'] }
type Payload = { categories?: string[]; services?: string[]; actionRequiredBy?: string | null }
type Item = { id: string; title: string; classification: string; severity: string; release_date: string | null; description: string | null; review_state: string
  source_changed: boolean; source_modified_at: string | null; source_retrieved_at: string | null; reviewed_at: string | null
  source_payload: Payload | null; update_sources: { name: string } | null }

export default async function Inbox({ searchParams }: { searchParams: Promise<{ state?: string; q?: string; page?: string; error?: string; synced?: string }> }) {
  const { state = 'new', q: term = '', page = '1', error, synced } = await searchParams
  const p = Math.max(1, parseInt(page) || 1)
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  const { data: prof } = user ? await sb.from('profiles').select('roles(name)').eq('id', user.id).maybeSingle() : { data: null }
  const isAdmin = (prof?.roles as unknown as { name: string } | null)?.name === 'administrator'
  const { data: st } = await sb.from('application_settings').select('value').eq('key', 'manual_refresh').maybeSingle()
  const rf = (st?.value ?? null) as { started_at?: string; finished_at?: string | null; summary?: string | null } | null
  const running = !!rf?.started_at && !rf.finished_at && Date.now() - new Date(rf.started_at).getTime() < 5 * 60 * 1000
  let q = sb.from('update_records').select('id, title, classification, severity, release_date, description, review_state, source_changed, source_modified_at, source_retrieved_at, reviewed_at, source_payload, update_sources(name)', { count: 'exact' })
    .order('release_date', { ascending: false, nullsFirst: false }).range((p - 1) * PAGE, p * PAGE - 1)
  if (state !== 'all') q = q.eq('review_state', state)
  const clean = term.replace(/[%,()_\\]/g, ' ').trim()
  if (clean) q = q.ilike('title', `%${clean}%`)
  const { data, count } = await q
  const items = (data ?? []) as unknown as Item[]
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE))
  const href = (n: number) => '/inbox?' + new URLSearchParams({ state, page: String(n), ...(clean ? { q: clean } : {}) }).toString()
  const dt = (s: string | null) => (s ? new Date(s).toLocaleString() : '–')

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-1 rounded-lg border bg-white p-1 text-sm shadow-sm">{TABS.map(t => (
          <a key={t} href={`/inbox?state=${t}`} className={'rounded-md px-3 py-1.5 capitalize ' + (state === t ? 'bg-ms text-white' : 'hover:bg-blue-50')}>{t}</a>))}
        </nav>
        <div className="flex gap-2">
          <form className="relative" action="/inbox">
            <input type="hidden" name="state" value={state} />
            <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
            <input name="q" defaultValue={clean} placeholder="Search MC number or title" className="w-64 rounded-md border bg-white py-1.5 pl-8 pr-2 text-sm" />
          </form>
          {isAdmin
            ? (running
              ? <button disabled className="cursor-wait rounded-md border bg-slate-50 px-3 py-1.5 text-sm font-semibold text-slate-500">Refreshing…</button>
              : <form action={syncNow}><button className="rounded-md border bg-white px-3 py-1.5 text-sm font-semibold hover:bg-slate-50">Refresh now</button></form>)
            : <button disabled title="Only administrators can refresh" className="cursor-not-allowed rounded-md border bg-slate-50 px-3 py-1.5 text-sm font-semibold text-slate-400">Refresh now</button>}
        </div>
      </div>
      {running && <><AutoRefresh /><p className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">Refresh is running in the background. You can keep working, this page updates by itself.</p></>}
      {!running && rf?.finished_at && <p className="text-xs text-slate-500">Last manual refresh finished {new Date(rf.finished_at).toLocaleString('nl-BE', { timeZone: 'Europe/Brussels' })}{rf.summary ? ' · ' + rf.summary : ''}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <p className="text-xs text-slate-500">{count ?? 0} messages. Updates are fetched automatically every day at 06:00 UTC.</p>

      <ExportBar />

      <div className="divide-y rounded-xl border bg-white shadow-sm">
        {items.length === 0 && <p className="p-6 text-sm text-slate-500">Nothing here.</p>}
        {items.map(u => {
          const topics = [...(u.source_payload?.categories ?? []), ...(u.source_payload?.services ?? [])].filter(t => t !== 'Message Center')
          const info: [string, string][] = [
            ['Source', u.update_sources?.name ?? 'Manual'], ['Published', u.release_date ?? '–'], ['Type', u.classification], ['Severity', u.severity],
            ['Action required by', u.source_payload?.actionRequiredBy ? dt(u.source_payload.actionRequiredBy) : '–'],
            ['Changed at source', dt(u.source_modified_at)], ['Last retrieved', dt(u.source_retrieved_at)], ['Reviewed', dt(u.reviewed_at)],
          ]
          return (
            <details key={u.id} className="group p-4 open:bg-slate-50/60">
              <summary className="flex cursor-pointer list-none items-start gap-3">
                <input type="checkbox" name="id" value={u.id} form="exportForm" aria-label={'Select ' + u.title} className="mt-1 h-4 w-4 shrink-0 accent-ms" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{u.title}{u.source_changed && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Updated by Microsoft</span>}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                    <span>{u.release_date ?? 'no date'}</span><span>·</span><span>{u.update_sources?.name ?? 'Manual'}</span>
                    {topics.slice(0, 3).map(t => <span key={t} className="rounded-full bg-blue-50 px-2 py-0.5 text-ms">{t}</span>)}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={'rounded-full px-2.5 py-0.5 text-xs font-semibold ' + (SEV_BADGE[u.severity] ?? SEV_BADGE.Informational)}>{u.severity}</span>
                  <span className={'rounded-full px-2.5 py-0.5 text-xs font-semibold ' + (STATE_BADGE[u.review_state]?.[0] ?? '')}>{STATE_BADGE[u.review_state]?.[1] ?? u.review_state}</span>
                  <ChevronDown size={16} className="text-slate-400 transition-transform group-open:rotate-180" />
                </div>
              </summary>
              <div className="mt-4 grid gap-5 border-t pt-4 text-sm lg:grid-cols-3">
                <div className="lg:col-span-2">
                  {u.description ? <p className="whitespace-pre-line leading-relaxed text-slate-700">{u.description}</p> : <p className="text-slate-500">This source did not include any text.</p>}
                  {topics.length > 3 && <div className="mt-3 flex flex-wrap gap-1.5">{topics.map(t => <span key={t} className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-ms">{t}</span>)}</div>}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <StateButtons id={u.id} review={u.review_state} back={state} />
                    <a href={'/api/export?id=' + u.id} className="inline-flex items-center gap-1 rounded-md border border-ms px-2.5 py-1.5 text-xs font-semibold text-ms hover:bg-blue-50"><Mail size={12} />Outlook</a>
                  </div>
                </div>
                <dl className="space-y-2 text-xs">{info.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium text-slate-800">{v}</dd></div>)}</dl>
              </div>
            </details>)
        })}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <a href={href(p - 1)} className={'rounded-md border bg-white px-3 py-1.5 ' + (p <= 1 ? 'pointer-events-none opacity-40' : 'hover:bg-slate-50')}>Previous</a>
          <span className="text-slate-500">Page {p} of {pages}</span>
          <a href={href(p + 1)} className={'rounded-md border bg-white px-3 py-1.5 ' + (p >= pages ? 'pointer-events-none opacity-40' : 'hover:bg-slate-50')}>Next</a>
        </div>)}
    </div>
  )
}
