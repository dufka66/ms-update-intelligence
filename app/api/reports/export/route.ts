import ExcelJS from 'exceljs'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
const UUID = /^[0-9a-f-]{36}$/i
type Msg = { title: string; release_date: string | null; classification: string; severity: string; review_state: string
  source_payload: { categories?: string[] } | null; update_sources: { name: string } | null
  update_reviews: { to_state: string; created_at: string; user: { email: string; display_name: string | null } | null }[] }
type Rep = { id: string; title: string; iso_year: number; iso_week: number; reporting_period: string | null; environment: string | null
  status: string; executive_summary: string | null; created_at: string; update_records: Msg[] }

const ev = (m: Msg, st: string) => {
  const r = [...(m.update_reviews ?? [])].filter(x => x.to_state === st).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  return { by: r ? (r.user?.display_name || r.user?.email || 'unknown user') : '', at: r ? r.created_at.slice(0, 16).replace('T', ' ') : '' }
}

export async function GET(req: Request) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })
  const { data: prof } = await sb.from('profiles').select('roles(name)').eq('id', user.id).maybeSingle()
  if ((prof?.roles as unknown as { name: string } | null)?.name !== 'administrator') return new Response('Only administrators can export reports.', { status: 403 })

  const id = new URL(req.url).searchParams.get('id')
  let q = sb.from('weekly_reports').select('id, title, iso_year, iso_week, reporting_period, environment, status, executive_summary, created_at, update_records(title, release_date, classification, severity, review_state, source_payload, update_sources(name), update_reviews(to_state, created_at, user:profiles(email, display_name)))')
    .order('created_at', { ascending: false })
  if (id) { if (!UUID.test(id)) return new Response('Bad request', { status: 400 }); q = q.eq('id', id) }
  const reps = ((await q).data ?? []) as unknown as Rep[]

  const wb = new ExcelJS.Workbook()
  const a = wb.addWorksheet('Reports')
  a.columns = [{ header: 'Title', width: 42 }, { header: 'Week', width: 8 }, { header: 'Year', width: 8 }, { header: 'Period', width: 24 }, { header: 'Environment', width: 14 },
    { header: 'Status', width: 18 }, { header: 'Messages', width: 10 }, { header: 'Executive summary', width: 60 }, { header: 'Created', width: 20 }]
  reps.forEach(r => a.addRow([r.title, r.iso_week, r.iso_year, r.reporting_period ?? '', r.environment ?? '', r.status.replace('_', ' '), r.update_records.length, r.executive_summary ?? '', r.created_at.slice(0, 10)]))
  const b = wb.addWorksheet('Messages')
  b.columns = [{ header: 'Report', width: 32 }, { header: 'MC', width: 12 }, { header: 'Title', width: 70 }, { header: 'Published', width: 12 }, { header: 'Type', width: 20 },
    { header: 'Severity', width: 14 }, { header: 'Review status', width: 14 }, { header: 'Source', width: 34 }, { header: 'Topics', width: 40 },
    { header: 'Read by', width: 28 }, { header: 'Read at (UTC)', width: 18 }, { header: 'Done by', width: 28 }, { header: 'Done at (UTC)', width: 18 }]
  reps.forEach(r => r.update_records.forEach(m => {
    const mc = m.title.match(/^(MC\d+)/)?.[1] ?? ''
    b.addRow([r.title, mc, m.title.replace(/^MC\d+:\s*/, ''), m.release_date ?? '', m.classification, m.severity, m.review_state, m.update_sources?.name ?? 'Manual',
      (m.source_payload?.categories ?? []).filter(c => c !== 'Message Center').join(', '),
      ev(m, 'read').by, ev(m, 'read').at, ev(m, 'done').by, ev(m, 'done').at])
  }))
  for (const ws of [a, b]) { ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F6CBD' } }; ws.views = [{ state: 'frozen', ySplit: 1 }] }

  const buf = await wb.xlsx.writeBuffer()
  const day = new Date().toISOString().slice(0, 10)
  return new Response(new Uint8Array(buf as ArrayBuffer), { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="reports-${day}.xlsx"` } })
}
