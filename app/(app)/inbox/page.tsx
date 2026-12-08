import { createClient } from '@/lib/supabase/server'
import { syncNow } from '../updates/review'
import StateButtons from '@/app/_components/StateButtons'
import ExportBar from '@/app/_components/ExportBar'
import AutoRefresh from '@/app/_components/AutoRefresh'
import { sortGroups } from '@/lib/groups'
import { Mail, Search, ChevronDown } from 'lucide-react'

export const maxDuration = 60

const TABS = ['new', 'read', 'done', 'all']
const PAGE = 50
const SEV_BADGE: Record<string, string> = { Critical: 'bg-red-100 text-red-800', Important: 'bg-amber-100 text-amber-800', Moderate: 'bg-yellow-100 text-yellow-800', Low: 'bg-sky-100 text-sky-800', Informational: 'bg-slate-100 text-slate-600' }
const STATE_BADGE: Record<string, [string, string]> = { new: ['bg-amber-100 text-amber-800', 'New'], read: ['bg-sky-100 text-sky-800', 'Read'], done: ['bg-emerald-100 text-emerald-800', 'Done'] }
type Change = { field: string; old?: string; new?: string; added?: string[]; removed?: string[] }
type Rev = { to_state: string; created_at: string; user: { email: string; display_name: string | null } | null }
const who = (r?: Rev) => r?.user?.display_name || r?.user?.email || 'unknown user'
type Chg = { id: string; detected_at: string; new_modified_at: string | null; summary: string; changes: Change[] }
type Payload = { categories?: string[]; services?: string[]; actionRequiredBy?: string | null }
type Item = { id: string; title: string; classification: string; severity: string; release_date: string | null; description: string | null; review_state: string
  source_changed: boolean; source_modified_at: string | null; source_retrieved_at: string | null; reviewed_at: string | null
  source_payload: Payload | null; update_sources: { name: string } | null; update_changes: Chg[]; update_notes: string[] | null; update_reviews: Rev[]; service_group: string | null }

export default async function Inbox({ searchParams }: { searchParams: Promise<{ state?: string; q?: string; page?: string; group?: string; view?: string; sort?: string; error?: string; synced?: string }> }) {
  const { state = 'new', q: term = '', page = '1', group = '', view = 'grouped', sort = '', error, synced } = await searchParams
  const p = Math.max(1, parseInt(page) || 1)
  const grouped = view !== 'list'
  const sortDone = sort ? sort === 'done' : state === 'done'
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  const { data: prof } = user ? await sb.from('profiles').select('roles(name)').eq('id', user.id).maybeSingle() : { data: null }
  const role = (prof?.roles as unknown as { name: string } | null)?.name
  const isAdmin = role === 'administrator'
  const canMark = !!role && role !== 'read_only'
  const { data: st } = await sb.from('application_settings').select('value').eq('key', 'manual_refresh').maybeSingle()
  const rf = (st?.value ?? null) as { started_at?: string; finished_at?: string | null; summary?: string | null } | null
  const running = !!rf?.started_at && !rf.finished_at && Date.now() - new Date(rf.started_at).getTime() < 5 * 60 * 1000
  const { data: auto } = await sb.from('source_sync_logs').select('started_at').eq('trigger', 'schedule').order('started_at', { ascending: false }).limit(1)
  let q = sb.from('update_records').select('id, title, service_group, classification, severity, release_date, description, review_state, source_changed, source_modified_at, source_retrieved_at, reviewed_at, source_payload, update_sources(name), update_changes(id, detected_at, new_modified_at, summary, changes), update_notes, update_reviews(to_state, created_at, user:profiles(email, display_name))', { count: 'exact' })
    .order(sortDone ? 'reviewed_at' : 'release_date', { ascending: false, nullsFirst: false }).order('release_date', { ascending: false, nullsFirst: false }).range(grouped ? 0 : (p - 1) * PAGE, grouped ? 399 : p * PAGE - 1)
  if (state !== 'all') q = q.eq('review_state', state)
  if (group) q = q.eq('service_group', group)
  const clean = term.replace(/[%,()_\\]/g, ' ').trim()
  if (clean) q = q.ilike('title', `%${clean}%`)
  const { data, count } = await q
  const items = (data ?? []) as unknown as Item[]
  // How many messages each service has in the current tab and search, for the filter chips.
  let cq = sb.from('update_records').select('service_group').limit(2000)
  if (state !== 'all') cq = cq.eq('review_state', state)
  if (clean) cq = cq.ilike('title', `%${clean}%`)
  const { data: cd } = await cq
  const counts = new Map<string, number>()
  ;((cd ?? []) as { service_group: string | null }[]).forEach(r => { const g = r.service_group ?? 'Others'; counts.set(g, (counts.get(g) ?? 0) + 1) })
  const groupNames = sortGroups([...counts.keys()])
  const total = [...counts.values()].reduce((a, b) => a + b, 0)
  const byGroup = new Map<string, Item[]>()
  items.forEach(i => { const g = i.service_group ?? 'Others'; byGroup.set(g, [...(byGroup.get(g) ?? []), i]) })
  const sections: { name: string | null; items: Item[] }[] = grouped ? sortGroups([...byGroup.keys()]).map(g => ({ name: g, items: byGroup.get(g) ?? [] })) : [{ name: null, items }]
  const link = (o: Record<string, string>) => '/inbox?' + new URLSearchParams({ state, view, ...(sort ? { sort } : {}), ...(group ? { group } : {}), ...(clean ? { q: clean } : {}), ...o }).toString()
  const chip = (on: boolean) => 'rounded-full border px-3 py-1 ' + (on ? 'border-ms bg-ms text-white' : 'bg-white hover:bg-blue-50')
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE))
  const href = (n: number) => '/inbox?' + new URLSearchParams({ state, page: String(n), view, ...(sort ? { sort } : {}), ...(group ? { group } : {}), ...(clean ? { q: clean } : {}) }).toString()
  const dt = (s: string | null) => (s ? new Date(s).toLocaleString() : '–')
  const nice = (s: string) => s.replace(/\bcisa_kev\b/g, 'Exploited CVEs').replace(/\bgraph_service_comms\b/g, 'Message Center (Graph)').replace(/\bmsrc\b/g, 'Security updates').replace(/\bother\b/g, 'Message Center archive')

  const renderItem = (u: Item) => {
          const topics = [...(u.source_payload?.categories ?? []), ...(u.source_payload?.services ?? [])].filter(t => t !== 'Message Center')
          const chg = [...(u.update_changes ?? [])].sort((a, b) => b.detected_at.localeCompare(a.detected_at))
          const latest = chg[0]
          const notes = u.update_notes ?? []
          const revs = [...(u.update_reviews ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))
          const handled = u.review_state !== 'new' ? revs.find(r => r.to_state === u.review_state) : undefined
          const info: [string, string][] = [
            ['Group', u.service_group ?? 'Others'], ['Source', u.update_sources?.name ?? 'Manual'], ['Published', u.release_date ?? '–'], ['Type', u.classification], ['Severity', u.severity],
            ['Action required by', u.source_payload?.actionRequiredBy ? dt(u.source_payload.actionRequiredBy) : '–'],
            ['Changed at source', dt(u.source_modified_at)], ['Last retrieved', dt(u.source_retrieved_at)], ...(revs.length ? revs.slice(0, 4).map((r): [string, string] => [(r.to_state === 'new' ? 'Reopened' : r.to_state === 'done' ? 'Done' : 'Read') + ' by', who(r) + ' · ' + dt(r.created_at)]) : [['Reviewed', '–'] as [string, string]]),
          ]
          return (
            <details key={u.id} className="group p-4 open:bg-slate-50/60">
              <summary className="flex cursor-pointer list-none items-start gap-3">
                <input type="checkbox" name="id" value={u.id} form="exportForm" aria-label={'Select ' + u.title} className="mt-1 h-4 w-4 shrink-0 accent-ms" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{u.title}{u.source_changed && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Updated by Microsoft</span>}</div>
                  {notes[0] ? <div className="mt-1 line-clamp-1 text-xs font-medium text-amber-800">{notes[0]}</div>
                    : u.source_changed && latest && <div className="mt-1 text-xs text-amber-800">{latest.summary}</div>}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                    <span>{u.release_date ?? 'no date'}</span><span>·</span><span>{u.update_sources?.name ?? 'Manual'}</span>
                    {handled && <><span>·</span><span className="font-medium text-slate-700">{u.review_state === 'done' ? 'Done' : 'Read'} by {who(handled)}</span></>}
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
                  {notes.length > 0 && (
                    <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
                      {notes.map((n, i) => <p key={i} className={i ? 'mt-1' : ''}>{n}</p>)}
                    </div>)}
                  {u.source_changed && chg.length === 0 && notes.length === 0 && (
                    <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
                      <b>Microsoft updated this message</b> on {dt(u.source_modified_at)}. No difference in the text was recorded. Open the full details to read the current text and its version history.
                    </div>)}
                  {chg.length > 0 && (
                    <div className={'mb-4 rounded-lg border p-4 ' + (u.source_changed ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-slate-50')}>
                      <h4 className="mb-3 text-sm font-semibold">What changed</h4>
                      <ol className="space-y-4 border-l-2 border-amber-300 pl-4">{chg.map(c => (
                        <li key={c.id}>
                          <div className="text-xs font-semibold">{dt(c.detected_at)}<span className="ml-1 font-normal text-slate-600">· {c.summary}</span></div>
                          {c.new_modified_at && <div className="text-xs text-slate-500">Modified by Microsoft: {dt(c.new_modified_at)}</div>}
                          {c.changes.map((ch, i) => (ch.added || ch.removed) ? (
                            <div key={i} className="mt-2 space-y-1 text-sm">
                              <div className="text-xs font-semibold text-slate-600">{ch.field}</div>
                              {ch.added?.map((s, j) => <p key={'a' + j} className="rounded bg-emerald-100 px-2 py-1 text-emerald-900"><b>+</b> {s}</p>)}
                              {ch.removed?.map((s, j) => <p key={'r' + j} className="rounded bg-red-100 px-2 py-1 text-red-900 line-through"><b>-</b> {s}</p>)}
                            </div>
                          ) : (
                            <div key={i} className="mt-1 text-sm"><b>{ch.field}:</b> <span className="text-red-700 line-through">{ch.old}</span> → <span className="text-emerald-700">{ch.new}</span></div>
                          ))}
                        </li>))}</ol>
                    </div>)}
                  {u.description ? <p className="whitespace-pre-line leading-relaxed text-slate-700">{u.description}</p> : <p className="text-slate-500">This source did not include any text.</p>}
                  {topics.length > 3 && <div className="mt-3 flex flex-wrap gap-1.5">{topics.map(t => <span key={t} className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-ms">{t}</span>)}</div>}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <a href={'/inbox/' + u.id} className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700">Full details</a>
                    {canMark && <StateButtons id={u.id} review={u.review_state} back={state} />}
                    <a href={'/api/export?id=' + u.id} className="inline-flex items-center gap-1 rounded-md border border-ms px-2.5 py-1.5 text-xs font-semibold text-ms hover:bg-blue-50"><Mail size={12} />Outlook</a>
                  </div>
                </div>
                <dl className="space-y-2 text-xs">{info.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium text-slate-800">{v}</dd></div>)}</dl>
              </div>
            </details>)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-1 rounded-lg border bg-white p-1 text-sm shadow-sm">{TABS.map(t => (
          <a key={t} href={`/inbox?state=${t}&view=${view}`} className={'rounded-md px-3 py-1.5 capitalize ' + (state === t ? 'bg-ms text-white' : 'hover:bg-blue-50')}>{t}</a>))}
        </nav>
        <div className="flex gap-2">
          <form className="relative" action="/inbox">
            <input type="hidden" name="state" value={state} /><input type="hidden" name="view" value={view} />{group && <input type="hidden" name="group" value={group} />}{sort && <input type="hidden" name="sort" value={sort} />}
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
      {!running && rf?.finished_at && <p className="text-xs text-slate-500">Last manual refresh finished {new Date(rf.finished_at).toLocaleString('nl-BE', { timeZone: 'Europe/Brussels' })}{rf.summary ? ' · ' + nice(rf.summary) : ''}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error} <a href={`/inbox?state=${state}`} className="ml-2 underline">Dismiss</a></p>}
      <p className="text-xs text-slate-500">{count ?? 0} messages · Automatic daily sync: {auto?.[0] ? 'last ran ' + new Date(auto[0].started_at).toLocaleString('nl-BE', { timeZone: 'Europe/Brussels' }) : 'has not run yet (check CRON_SECRET in Vercel)'}</p>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="mr-1 text-slate-500">Service</span>
          <a href={link({ group: '' })} className={chip(!group)}>All ({total})</a>
          {groupNames.map(g => <a key={g} href={link({ group: g })} className={chip(group === g)}>{g} ({counts.get(g)})</a>)}
        </div>
        <div className="flex gap-1 rounded-lg border bg-white p-1 text-xs shadow-sm">
          <a href={link({ view: 'grouped' })} className={'rounded-md px-2.5 py-1 ' + (grouped ? 'bg-ms text-white' : 'hover:bg-blue-50')}>Grouped</a>
          <a href={link({ view: 'list' })} className={'rounded-md px-2.5 py-1 ' + (!grouped ? 'bg-ms text-white' : 'hover:bg-blue-50')}>List</a>
          <span className="mx-1 self-center text-slate-300">|</span>
          <a href={link({ sort: 'release' })} className={'rounded-md px-2.5 py-1 ' + (!sortDone ? 'bg-ms text-white' : 'hover:bg-blue-50')}>Release date</a>
          <a href={link({ sort: 'done' })} className={'rounded-md px-2.5 py-1 ' + (sortDone ? 'bg-ms text-white' : 'hover:bg-blue-50')}>Done date</a>
        </div>
      </div>

      <ExportBar state={state} canMark={canMark} />

      {items.length === 0 && <p className="rounded-xl border bg-white p-6 text-sm text-slate-500 shadow-sm">Nothing here.</p>}
      {sections.map(s => (
        <section key={s.name ?? 'all'} className="space-y-2">
          {s.name && <h3 className="flex items-baseline gap-2 pt-2 text-sm font-semibold text-slate-800">{s.name}<span className="text-xs font-normal text-slate-500">{s.items.length}</span></h3>}
          <div className="divide-y rounded-xl border bg-white shadow-sm">{s.items.map(renderItem)}</div>
        </section>))}
      {grouped && (count ?? 0) > 400 && <p className="text-xs text-slate-500">Showing the newest 400. Pick a service or search to narrow down.</p>}
      {!grouped && pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <a href={href(p - 1)} className={'rounded-md border bg-white px-3 py-1.5 ' + (p <= 1 ? 'pointer-events-none opacity-40' : 'hover:bg-slate-50')}>Previous</a>
          <span className="text-slate-500">Page {p} of {pages}</span>
          <a href={href(p + 1)} className={'rounded-md border bg-white px-3 py-1.5 ' + (p >= pages ? 'pointer-events-none opacity-40' : 'hover:bg-slate-50')}>Next</a>
        </div>)}
    </div>
  )
}
