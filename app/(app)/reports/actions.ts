'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

const STATUSES = ['draft', 'under_review', 'pending_approval', 'approved', 'rejected', 'published', 'archived']
function isoWeek(d: Date): [number, number] {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const n = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - n)
  return [t.getUTCFullYear(), Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)]
}

export async function createReport(fd: FormData) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login')
  const { data: p } = await sb.from('profiles').select('org_id').eq('id', user.id).single()
  const fail = (m: string) => redirect('/reports?error=' + encodeURIComponent(m))
  const title = String(fd.get('title') ?? '').trim()
  if (!p) fail('Your account has no profile.')
  if (!title) fail('Enter a report title.')
  const now = new Date(), [year, week] = isoWeek(now)
  const mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7))
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6)
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  const { data: r, error } = await sb.from('weekly_reports').insert({
    org_id: p!.org_id, title, iso_year: year, iso_week: week, start_date: iso(mon), end_date: iso(sun),
    reporting_period: `${iso(mon)} to ${iso(sun)}`, engineer_id: user.id, created_by: user.id,
    environment: String(fd.get('environment') ?? 'Production'), executive_summary: String(fd.get('summary') ?? '') || null, status: 'draft',
  }).select('id').single()
  if (error || !r) fail(error?.message ?? 'Could not create the report.')
  if (fd.get('attach') === 'on') await sb.from('update_records').update({ report_id: r!.id }).eq('review_state', 'done').is('report_id', null)
  revalidatePath('/reports')
  redirect('/reports')
}

export async function setReportStatus(fd: FormData) {
  const status = String(fd.get('status') ?? '')
  if (!STATUSES.includes(status)) redirect('/reports?error=' + encodeURIComponent('Invalid status.'))
  const sb = await createClient()
  const { error } = await sb.from('weekly_reports').update({ status }).eq('id', String(fd.get('id') ?? ''))
  if (error) redirect('/reports?error=' + encodeURIComponent(error.message))
  revalidatePath('/reports')
  redirect('/reports')
}
