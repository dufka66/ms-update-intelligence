import { createClient } from '@/lib/supabase/server'
import { setState, syncNow } from '../updates/review'

const TABS = ['new', 'read', 'done', 'all']
function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const n = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - n)
  return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)
}
type Item = { id: string; title: string; classification: string; severity: string; release_date: string | null; source_url: string | null
  description: string | null; review_state: string; source_changed: boolean; update_sources: { name: string } | null }

export default async function Inbox({ searchParams }: { searchParams: Promise<{ state?: string; error?: string; synced?: string }> }) {
  const { state = 'new', error, synced } = await searchParams
  const sb = await createClient()
  let q = sb.from('update_records').select('id, title, classification, severity, release_date, source_url, description, review_state, source_changed, update_sources(name)')
    .order('release_date', { ascending: false, nullsFirst: false }).limit(200)
  if (state !== 'all') q = q.eq('review_state', state)
  const items = ((await q).data ?? []) as unknown as Item[]

  const week = isoWeek(new Date())
  const lines = items.slice(0, 8).map(u => `- [${u.severity}] ${u.title}${u.source_url ? ' ' + u.source_url : ''}`)
  const mailto = 'mailto:?subject=' + encodeURIComponent('Microsoft updates, week ' + week) + '&body=' + encodeURIComponent(`Beste collega's,\n\n${lines.join('\n')}\n\nMet vriendelijke groeten`)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-1 text-sm">{TABS.map(t => (
          <a key={t} href={'/inbox?state=' + t} className={'rounded px-3 py-1.5 capitalize ' + (state === t ? 'bg-ms text-white' : 'border bg-white hover:bg-blue-50')}>{t}</a>))}
        </nav>
        <div className="flex flex-wrap gap-2">
          <a href={'/api/export?state=' + state} className="rounded bg-ms px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800">Open in Outlook</a>
          <a href={mailto} className="rounded border border-ms px-3 py-1.5 text-sm font-semibold text-ms hover:bg-blue-50">Plain text</a>
          <form action={syncNow}><button className="rounded border px-3 py-1.5 text-sm font-semibold hover:bg-slate-50">Sync now</button></form>
        </div>
      </div>
      {synced && <p className="rounded border bg-white p-3 text-sm">{synced}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="rounded-lg border bg-white shadow-sm">
        {items.length === 0 && <p className="p-4 text-sm text-slate-500">Nothing here. Press Sync now to fetch from Microsoft.</p>}
        {items.map(u => (
          <div key={u.id} className="flex items-start justify-between gap-4 border-b p-3 last:border-0">
            <div className="min-w-0">
              <div className="font-medium">{u.title} {u.source_changed && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">Updated by Microsoft</span>}</div>
              <div className="text-xs text-slate-500">{u.update_sources?.name ?? 'Manual'} · {u.classification} · {u.severity} · {u.release_date ?? 'no date'}
                {u.source_url && <> · <a className="text-ms underline" href={u.source_url} target="_blank" rel="noopener noreferrer">Open source</a></>}</div>
              {u.description && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{u.description}</p>}
            </div>
            <form action={setState} className="flex shrink-0 gap-1 text-xs">
              <input type="hidden" name="id" value={u.id} /><input type="hidden" name="back" value={state} />
              {u.review_state !== 'read' && <button name="state" value="read" className="rounded border px-2 py-1 hover:bg-slate-50">Mark read</button>}
              {u.review_state !== 'done' && <button name="state" value="done" className="rounded bg-ms px-2 py-1 text-white hover:bg-blue-800">Done</button>}
              {u.review_state !== 'new' && <button name="state" value="new" className="rounded border px-2 py-1 hover:bg-slate-50">Reopen</button>}
            </form>
          </div>))}
      </div>
    </div>
  )
}
