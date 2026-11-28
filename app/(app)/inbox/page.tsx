import { createClient } from '@/lib/supabase/server'
import { setState, syncNow } from '../updates/review'
import { Mail, ExternalLink, Search } from 'lucide-react'

const TABS = ['new', 'read', 'done', 'all']
const PAGE = 50
type Item = { id: string; title: string; classification: string; severity: string; release_date: string | null; source_url: string | null
  description: string | null; review_state: string; source_changed: boolean; source_payload: { categories?: string[] } | null; update_sources: { name: string } | null }

export default async function Inbox({ searchParams }: { searchParams: Promise<{ state?: string; q?: string; page?: string; error?: string; synced?: string }> }) {
  const { state = 'new', q: term = '', page = '1', error, synced } = await searchParams
  const p = Math.max(1, parseInt(page) || 1)
  const sb = await createClient()
  let q = sb.from('update_records').select('id, title, classification, severity, release_date, source_url, description, review_state, source_changed, source_payload, update_sources(name)', { count: 'exact' })
    .order('release_date', { ascending: false, nullsFirst: false }).range((p - 1) * PAGE, p * PAGE - 1)
  if (state !== 'all') q = q.eq('review_state', state)
  const clean = term.replace(/[%,()_\\]/g, ' ').trim()
  if (clean) q = q.ilike('title', `%${clean}%`)
  const { data, count } = await q
  const items = (data ?? []) as unknown as Item[]
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE))
  const href = (o: Record<string, string>) => '/inbox?' + new URLSearchParams({ state, ...(clean ? { q: clean } : {}), ...o }).toString()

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
          <form action={syncNow}><button className="rounded-md border bg-white px-3 py-1.5 text-sm font-semibold hover:bg-slate-50">Refresh now</button></form>
        </div>
      </div>
      {synced && <p className="rounded-md border bg-white p-3 text-sm">{synced}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <p className="text-xs text-slate-500">{count ?? 0} messages. Updates are fetched automatically every day at 06:00 UTC.</p>

      <div className="divide-y rounded-lg border bg-white shadow-sm">
        {items.length === 0 && <p className="p-6 text-sm text-slate-500">Nothing here.</p>}
        {items.map(u => {
          const topics = (u.source_payload?.categories ?? []).filter(c => c !== 'Message Center').slice(0, 3)
          return (
            <div key={u.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{u.title}{u.source_changed && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Updated by Microsoft</span>}</div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span>{u.release_date ?? 'no date'}</span><span>·</span><span>{u.update_sources?.name ?? 'Manual'}</span>
                  {topics.map(t => <span key={t} className="rounded-full bg-blue-50 px-2 py-0.5 text-ms">{t}</span>)}
                </div>
                {u.description && <p className="mt-2 line-clamp-2 text-sm text-slate-600">{u.description}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-1.5 text-xs">
                {u.source_url && <a href={u.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 hover:bg-slate-50"><ExternalLink size={12} />Open</a>}
                <a href={'/api/export?id=' + u.id} className="inline-flex items-center gap-1 rounded-md border border-ms px-2.5 py-1.5 font-semibold text-ms hover:bg-blue-50"><Mail size={12} />Outlook</a>
                <form action={setState} className="flex gap-1.5">
                  <input type="hidden" name="id" value={u.id} /><input type="hidden" name="back" value={state} />
                  {u.review_state === 'new' && <button name="state" value="read" className="rounded-md border px-2.5 py-1.5 hover:bg-slate-50">Mark read</button>}
                  {u.review_state !== 'done' && <button name="state" value="done" className="rounded-md bg-ms px-2.5 py-1.5 text-white hover:bg-blue-800">Done</button>}
                  {u.review_state !== 'new' && <button name="state" value="new" className="rounded-md border px-2.5 py-1.5 hover:bg-slate-50">Reopen</button>}
                </form>
              </div>
            </div>)
        })}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <a href={href({ page: String(p - 1) })} className={'rounded-md border bg-white px-3 py-1.5 ' + (p <= 1 ? 'pointer-events-none opacity-40' : 'hover:bg-slate-50')}>Previous</a>
          <span className="text-slate-500">Page {p} of {pages}</span>
          <a href={href({ page: String(p + 1) })} className={'rounded-md border bg-white px-3 py-1.5 ' + (p >= pages ? 'pointer-events-none opacity-40' : 'hover:bg-slate-50')}>Next</a>
        </div>)}
    </div>
  )
}
