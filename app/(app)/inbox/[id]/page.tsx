import { notFound } from 'next/navigation'
import Markdown from 'react-markdown'
import { createClient } from '@/lib/supabase/server'
import StateButtons from '@/app/_components/StateButtons'
import { lineDiff } from '@/lib/diff'
import { normalizeMd } from '@/lib/markdown'
import { ArrowLeft, Mail } from 'lucide-react'

type Rev = { to_state: string; created_at: string; user: { email: string; display_name: string | null } | null }
const who = (r?: Rev) => r?.user?.display_name || r?.user?.email || 'unknown user'
type Version = { version_no: number; captured_at: string; source_modified_at: string | null; body_markdown: string }
type Item = { id: string; title: string; classification: string; severity: string; release_date: string | null; description: string | null; body_markdown: string | null
  update_notes: string[] | null; review_state: string; source_changed: boolean; source_modified_at: string | null; source_retrieved_at: string | null; reviewed_at: string | null; source_url: string | null
  source_payload: { categories?: string[]; services?: string[]; actionRequiredBy?: string | null } | null; update_sources: { name: string } | null; update_reviews: Rev[] }

type P = { children?: React.ReactNode }
// Message text is untrusted: no raw HTML is rendered, and images are only loaded from Microsoft's support site.
const MD = {
  p: ({ children }: P) => <p className="mb-3 leading-relaxed">{children}</p>,
  ul: ({ children }: P) => <ul className="mb-3 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }: P) => <ol className="mb-3 list-decimal space-y-1 pl-5">{children}</ol>,
  h1: ({ children }: P) => <h3 className="mb-2 mt-4 text-base font-semibold">{children}</h3>,
  h2: ({ children }: P) => <h3 className="mb-2 mt-4 text-base font-semibold">{children}</h3>,
  h3: ({ children }: P) => <h4 className="mb-2 mt-4 text-sm font-semibold">{children}</h4>,
  a: ({ children, href }: P & { href?: string }) => <a href={href} target="_blank" rel="noopener noreferrer" className="text-ms underline">{children}</a>,
  img: ({ src, alt }: { src?: unknown; alt?: unknown }) => typeof src === 'string' && src.startsWith('https://support.microsoft.com/')
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt={typeof alt === 'string' && alt ? alt : 'Screenshot'} loading="lazy" className="my-3 max-w-full rounded-lg border" /> : null,
}
const shot = (s: string) => s.replace(/!\[[^\]]*\]\(([^)]*)\)/g, (_m, u: string) => '[screenshot: ' + (u.split('/').pop() ?? '') + ']')

export default async function Detail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { id } = await params
  const sp = await searchParams
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const sb = await createClient()
  const [{ data }, { data: vs }] = await Promise.all([
    sb.from('update_records').select('id, title, classification, severity, release_date, description, body_markdown, update_notes, review_state, source_changed, source_modified_at, source_retrieved_at, reviewed_at, source_url, source_payload, update_sources(name), update_reviews(to_state, created_at, user:profiles(email, display_name))').eq('id', id).maybeSingle(),
    sb.from('update_versions').select('version_no, captured_at, source_modified_at, body_markdown').eq('update_id', id).order('version_no', { ascending: false }),
  ])
  if (!data) notFound()
  const u = data as unknown as Item
  const versions = (vs ?? []) as Version[]
  const notes = u.update_notes ?? []
  const dt = (s: string | null) => (s ? new Date(s).toLocaleString('nl-BE', { timeZone: 'Europe/Brussels' }) : '–')
  const revs = [...(u.update_reviews ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const topics = [...(u.source_payload?.categories ?? []), ...(u.source_payload?.services ?? [])].filter(t => t !== 'Message Center')

  const to = versions.find(v => v.version_no === Number(sp.to)) ?? versions[0]
  const from = versions.find(v => v.version_no === Number(sp.from)) ?? versions[1]
  const diff = from && to && from.version_no !== to.version_no ? lineDiff(from.body_markdown, to.body_markdown) : null
  const keep = new Set<number>()
  diff?.forEach((d, i) => { if (d.t !== 'same') for (let k = i - 2; k <= i + 2; k++) keep.add(k) })

  const info: [string, string][] = [
    ['Source', u.update_sources?.name ?? 'Manual'], ['Published', u.release_date ?? '–'], ['Type', u.classification], ['Severity', u.severity],
    ['Changed at source', dt(u.source_modified_at)], ['Last retrieved', dt(u.source_retrieved_at)], ...(revs.length ? revs.slice(0, 4).map((r): [string, string] => [(r.to_state === 'new' ? 'Reopened' : r.to_state === 'done' ? 'Done' : 'Read') + ' by', who(r) + ' · ' + dt(r.created_at)]) : [['Reviewed', '–'] as [string, string]]), ['Versions kept', String(versions.length)],
  ]
  const sel = 'rounded-md border bg-white p-1.5 text-sm'
  return (
    <div className="space-y-5">
      <a href="/inbox" className="inline-flex items-center gap-1 text-sm text-ms hover:underline"><ArrowLeft size={14} />Back to Message Center</a>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold tracking-tight">{u.title}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className={'rounded-full px-2.5 py-1 font-semibold capitalize ' + (u.review_state === 'done' ? 'bg-emerald-100 text-emerald-800' : u.review_state === 'read' ? 'bg-sky-100 text-sky-800' : 'bg-amber-100 text-amber-800')}>{u.review_state}</span>
            {u.source_changed && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">Updated by Microsoft</span>}
            {topics.map(t => <span key={t} className="rounded-full bg-blue-50 px-2.5 py-1 text-ms">{t}</span>)}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a href={'/api/export?id=' + u.id} className="inline-flex items-center gap-1 rounded-md border border-ms px-2.5 py-1.5 text-xs font-semibold text-ms hover:bg-blue-50"><Mail size={12} />Outlook</a>
          <StateButtons id={u.id} review={u.review_state} back="detail" />
        </div>
      </div>

      {notes.length > 0 && <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">{notes.map((n, i) => <p key={i} className={i ? 'mt-1' : ''}>{n}</p>)}</div>}

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="rounded-xl border bg-white p-5 shadow-sm lg:col-span-2">
          <h3 className="mb-3 text-sm font-semibold">Message</h3>
          {u.body_markdown
            ? <div className="text-sm text-slate-700"><Markdown components={MD}>{normalizeMd(u.body_markdown)}</Markdown></div>
            : <>{u.description && <p className="whitespace-pre-line text-sm text-slate-700">{u.description}</p>}
                <p className="mt-3 text-xs text-slate-500">The full text and screenshots are fetched during the next refresh.</p></>}
        </section>
        <section className="rounded-xl border bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-semibold">Information</h3>
          <dl className="space-y-2.5 text-sm">{info.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl>
        </section>
      </div>

      <section className="rounded-xl border bg-white p-5 shadow-sm">
        <h3 className="mb-1 text-sm font-semibold">Version history</h3>
        <p className="mb-4 text-xs text-slate-500">A new version is saved every time Microsoft changes the text. History starts the first time this app fetched the full message.</p>
        {versions.length === 0 ? <p className="text-sm text-slate-500">No versions saved yet. The full text is fetched during the next refresh.</p> : (
          <div className="space-y-4">
            <ol className="space-y-1 text-sm">{versions.map(v => (
              <li key={v.version_no} className="flex gap-3"><b className="w-8">v{v.version_no}</b><span>Saved {dt(v.captured_at)}</span>{v.source_modified_at && <span className="text-slate-500">· Microsoft modified {dt(v.source_modified_at)}</span>}</li>))}</ol>
            {versions.length > 1 && (
              <form method="get" className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-500">Compare</span>
                <select name="from" defaultValue={from?.version_no} className={sel}>{versions.map(v => <option key={v.version_no} value={v.version_no}>v{v.version_no}</option>)}</select>
                <span className="text-slate-500">with</span>
                <select name="to" defaultValue={to?.version_no} className={sel}>{versions.map(v => <option key={v.version_no} value={v.version_no}>v{v.version_no}</option>)}</select>
                <button className="rounded-md border px-3 py-1.5 hover:bg-slate-50">Compare</button>
              </form>)}
            {diff && (
              <div className="overflow-x-auto rounded-lg border text-sm">
                {diff.map((d, i) => !keep.has(i)
                  ? (keep.has(i - 1) ? <div key={i} className="bg-slate-50 px-3 py-1 text-xs text-slate-400">… unchanged lines …</div> : null)
                  : <div key={i} className={'whitespace-pre-wrap px-3 py-1 ' + (d.t === 'add' ? 'bg-emerald-100 text-emerald-900' : d.t === 'del' ? 'bg-red-100 text-red-900 line-through' : 'text-slate-600')}>
                      <b className="mr-2">{d.t === 'add' ? '+' : d.t === 'del' ? '-' : ' '}</b>{shot(d.s)}</div>)}
              </div>)}
          </div>)}
        {u.source_url && <p className="mt-4 text-xs text-slate-500">Changes before this app started tracking are in the archive&apos;s own history: <a className="text-ms underline" href={u.source_url + '#version-history'} target="_blank" rel="noopener noreferrer">open version history</a>.</p>}
      </section>
    </div>
  )
}
