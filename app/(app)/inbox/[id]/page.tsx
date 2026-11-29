import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import StateButtons from '@/app/_components/StateButtons'
import { ArrowLeft, Mail } from 'lucide-react'

type Item = { id: string; title: string; classification: string; severity: string; release_date: string | null; description: string | null
  review_state: string; source_changed: boolean; source_modified_at: string | null; source_retrieved_at: string | null; reviewed_at: string | null
  source_payload: { categories?: string[]; services?: string[]; actionRequiredBy?: string | null; isMajorChange?: boolean } | null; update_sources: { name: string } | null }

export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const sb = await createClient()
  const { data } = await sb.from('update_records')
    .select('id, title, classification, severity, release_date, description, review_state, source_changed, source_modified_at, source_retrieved_at, reviewed_at, source_payload, update_sources(name)')
    .eq('id', id).maybeSingle()
  if (!data) notFound()
  const u = data as unknown as Item
  const topics = [...(u.source_payload?.categories ?? []), ...(u.source_payload?.services ?? [])].filter(t => t !== 'Message Center')
  const dt = (s: string | null) => (s ? new Date(s).toLocaleString() : '–')
  const rows: [string, string][] = [
    ['Source', u.update_sources?.name ?? 'Manual'], ['Published', u.release_date ?? '–'], ['Type', u.classification], ['Severity', u.severity],
    ['Action required by', u.source_payload?.actionRequiredBy ? dt(u.source_payload.actionRequiredBy) : '–'],
    ['Changed at source', dt(u.source_modified_at)], ['Last retrieved', dt(u.source_retrieved_at)], ['Reviewed', dt(u.reviewed_at)],
  ]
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
      <div className="grid gap-5 lg:grid-cols-3">
        <section className="rounded-xl border bg-white p-5 shadow-sm lg:col-span-2">
          <h3 className="mb-3 text-sm font-semibold">Details</h3>
          {u.description ? <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{u.description}</p> : <p className="text-sm text-slate-500">This source did not include any text.</p>}
        </section>
        <section className="rounded-xl border bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-semibold">Information</h3>
          <dl className="space-y-2.5 text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl>
        </section>
      </div>
    </div>
  )
}
