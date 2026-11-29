import { createClient } from '@/lib/supabase/server'
import { setCveStatus } from './actions'
import { Search } from 'lucide-react'

const PAGE = 50
const STATUSES = ['open', 'in_progress', 'completed', 'not_applicable']
const CVSS_BADGE: Record<string, string> = { Critical: 'bg-red-600 text-white', High: 'bg-orange-500 text-white', Medium: 'bg-amber-400 text-slate-900', Low: 'bg-sky-500 text-white' }
const REM: Record<string, [string, string]> = { open: ['bg-amber-100 text-amber-800', 'Open'], in_progress: ['bg-sky-100 text-sky-800', 'In progress'], completed: ['bg-emerald-100 text-emerald-800', 'Completed'], not_applicable: ['bg-slate-100 text-slate-600', 'Not applicable'] }
type Cve = { id: string; cve_id: string; title: string | null; description: string | null; cisa_kev_added: string | null; exploitation_status: string | null
  msrc_advisory_url: string | null; remediation_status: string; org_exposure: string; cvss_score: number | null; cvss_version: string | null; cvss_vector: string | null; severity: string | null; sources: { product?: string; requiredAction?: string; dueDate?: string }[] }

export default async function Cves({ searchParams }: { searchParams: Promise<{ f?: string; sev?: string; q?: string; page?: string; error?: string }> }) {
  const { f = 'open', sev = '', q: term = '', page = '1', error } = await searchParams
  const p = Math.max(1, parseInt(page) || 1)
  const sb = await createClient()
  let q = sb.from('cve_records').select('id, cve_id, title, description, cisa_kev_added, exploitation_status, msrc_advisory_url, remediation_status, org_exposure, cvss_score, cvss_version, cvss_vector, severity, sources', { count: 'exact' })
    .order('cisa_kev_added', { ascending: false, nullsFirst: false }).range((p - 1) * PAGE, p * PAGE - 1)
  if (f === 'open') q = q.neq('remediation_status', 'completed').neq('remediation_status', 'not_applicable')
  else if (f !== 'all') q = q.eq('remediation_status', f)
  if (sev === 'none') q = q.is('severity', null)
  else if (['Critical', 'High', 'Medium', 'Low'].includes(sev)) q = q.eq('severity', sev)
  const clean = term.replace(/[%,()_\\]/g, ' ').trim()
  if (clean) q = q.or(`cve_id.ilike.%${clean}%,title.ilike.%${clean}%`)
  const { data, count } = await q
  const rows = (data ?? []) as unknown as Cve[]
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE))
  const href = (n: number) => `/cves?f=${f}&sev=${sev}&page=${n}${clean ? '&q=' + encodeURIComponent(clean) : ''}`

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-slate-700">
        These are Microsoft vulnerabilities that CISA lists as <b>actively exploited</b>. A listed CVE does not mean your environment is exposed: exposure stays <i>unassessed</i> until you decide. CVSS scores come from NVD and fill in gradually. CVEs that NVD has not analysed yet show as Not scored. Other Microsoft CVEs that are not exploited are not imported yet.
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-1 rounded-lg border bg-white p-1 text-sm shadow-sm">{['open', 'in_progress', 'completed', 'all'].map(t => (
          <a key={t} href={`/cves?f=${t}&sev=${sev}`} className={'rounded-md px-3 py-1.5 capitalize ' + (f === t ? 'bg-ms text-white' : 'hover:bg-blue-50')}>{t.replace('_', ' ')}</a>))}</nav>
        <form action="/cves" className="relative"><input type="hidden" name="f" value={f} /><input type="hidden" name="sev" value={sev} /><Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
          <input name="q" defaultValue={clean} placeholder="Search CVE or title" className="w-64 rounded-md border bg-white py-1.5 pl-8 pr-2 text-sm" /></form>
      </div>
      <nav className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="mr-1 text-slate-500">CVSS severity</span>
        {[['', 'All'], ['Critical', 'Critical'], ['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low'], ['none', 'Not scored']].map(([v, l]) => (
          <a key={v} href={`/cves?f=${f}&sev=${v}${clean ? '&q=' + encodeURIComponent(clean) : ''}`} className={'rounded-full border px-3 py-1 ' + (sev === v ? 'border-ms bg-ms text-white' : 'bg-white hover:bg-blue-50')}>{l}</a>))}
      </nav>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <p className="text-xs text-slate-500">{count ?? 0} CVEs</p>

      <div className="divide-y rounded-xl border bg-white shadow-sm">
        {rows.length === 0 && <p className="p-6 text-sm text-slate-500">No CVEs here yet. The CISA list is fetched with the daily sync, or use Refresh now in Message Center.</p>}
        {rows.map(c => (
          <details key={c.id} className="p-4">
            <summary className="flex cursor-pointer list-none flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-red-700">{c.cve_id}</span>
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700">Actively exploited</span>
                <span className={'rounded-full px-2 py-0.5 text-xs font-semibold ' + (REM[c.remediation_status]?.[0] ?? '')}>{REM[c.remediation_status]?.[1] ?? c.remediation_status}</span>
                {c.cvss_score != null ? <span className={'rounded-full px-2 py-0.5 text-xs font-semibold ' + (CVSS_BADGE[c.severity ?? ''] ?? 'bg-slate-200')}>CVSS {c.cvss_score.toFixed(1)} · {c.severity}</span>
                  : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Not scored</span>}</div>
                <div className="mt-0.5 text-sm text-slate-700">{c.title}</div></div>
              <div className="text-right text-xs text-slate-500"><div>Added {c.cisa_kev_added}</div>{c.sources?.[0]?.dueDate && <div>CISA due {c.sources[0].dueDate}</div>}</div>
            </summary>
            <div className="mt-4 grid gap-4 border-t pt-4 text-sm md:grid-cols-2">
              <div className="space-y-2"><p className="text-slate-700">{c.description}</p>
                {c.sources?.[0]?.requiredAction && <p><b>Required action:</b> {c.sources[0].requiredAction}</p>}
                {c.sources?.[0]?.product && <p><b>Product:</b> {c.sources[0].product}</p>}
                <p className="flex gap-3 text-ms">{c.msrc_advisory_url && <a className="hover:underline" href={c.msrc_advisory_url} target="_blank" rel="noopener noreferrer">Microsoft advisory</a>}
                  <a className="hover:underline" href={'https://nvd.nist.gov/vuln/detail/' + c.cve_id} target="_blank" rel="noopener noreferrer">NVD</a></p></div>
              <div className="space-y-3">
                <dl className="space-y-1 text-xs text-slate-500"><div className="flex justify-between"><dt>Vulnerability exists</dt><dd className="font-semibold text-slate-800">Yes</dd></div>
                  <div className="flex justify-between"><dt>Known to be exploited</dt><dd className="font-semibold text-slate-800">Yes (CISA KEV)</dd></div>
                  <div className="flex justify-between"><dt>Your exposure</dt><dd className="font-semibold text-slate-800 capitalize">{c.org_exposure.replace('_', ' ')}</dd></div>
                  <div className="flex justify-between"><dt>CVSS score</dt><dd className="font-semibold text-slate-800">{c.cvss_score != null ? `${c.cvss_score.toFixed(1)} (v${c.cvss_version})` : 'Not scored yet'}</dd></div>
                  {c.cvss_vector && <div className="flex justify-between gap-4"><dt>Vector</dt><dd className="break-all text-right font-mono text-[11px] text-slate-800">{c.cvss_vector}</dd></div>}</dl>
                <form action={setCveStatus} className="flex items-center gap-2"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="f" value={f} />
                  <select name="status" defaultValue={c.remediation_status} className="rounded-md border bg-white p-1.5 text-sm">{STATUSES.map(s => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}</select>
                  <button className="rounded-md border px-3 py-1.5 text-sm hover:bg-slate-50">Save remediation</button></form>
              </div>
            </div>
          </details>))}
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
