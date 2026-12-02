'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { admin } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { runSync } from '@/lib/sync/run'

const UUID = /^[0-9a-f-]{36}$/i
type State = 'new' | 'read' | 'done'

// Changes the state of one or more messages and writes who did it to the activity log.
async function apply(ids: string[], to: State, fail: (m: string) => never) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login')
  const { data: p } = await sb.from('profiles').select('org_id').eq('id', user.id).single()
  if (!p) fail('Your account has no profile.')
  const { data: cur } = await sb.from('update_records').select('id, review_state').in('id', ids)
  const todo = ((cur ?? []) as { id: string; review_state: string }[]).filter(r => r.review_state !== to).map(r => r.id)
  if (!todo.length) return
  const { error } = await sb.from('update_records').update({ review_state: to, reviewed_by: user.id, reviewed_at: new Date().toISOString(), source_changed: false }).in('id', todo)
  if (error) fail(error.message)
  const { error: e2 } = await sb.from('update_reviews').insert(todo.map(update_id => ({ org_id: p!.org_id, update_id, user_id: user.id, to_state: to })))
  if (e2) fail(e2.message)
  revalidatePath('/inbox'); revalidatePath('/dashboard'); revalidatePath('/reports')
}

export async function setState(fd: FormData) {
  const state = String(fd.get('state') ?? '')
  const id = String(fd.get('id') ?? '')
  const back = String(fd.get('back') ?? 'new')
  const dest = back === 'detail' && id ? '/inbox/' + id : '/inbox?state=' + encodeURIComponent(back)
  if (!['new', 'read', 'done'].includes(state) || !UUID.test(id)) redirect('/inbox?error=' + encodeURIComponent(`Invalid request (state: ${state || 'missing'}, id: ${id ? 'ok' : 'missing'}).`))
  await apply([id], state as State, (m): never => redirect('/inbox?error=' + encodeURIComponent(m)))
  redirect(dest)
}

async function bulk(fd: FormData, to: State) {
  const back = String(fd.get('back') ?? 'new')
  const go = (e?: string) => '/inbox?state=' + encodeURIComponent(back) + (e ? '&error=' + encodeURIComponent(e) : '')
  const ids = [...new Set(fd.getAll('id').map(String))].filter(i => UUID.test(i)).slice(0, 200)
  if (!ids.length) redirect(go('Select at least one message.'))
  await apply(ids, to, (m): never => redirect(go(m)))
  redirect(go())
}
export async function bulkRead(fd: FormData) { await bulk(fd, 'read') }
export async function bulkDone(fd: FormData) { await bulk(fd, 'done') }
export async function bulkReopen(fd: FormData) { await bulk(fd, 'new') }

const KEY = 'manual_refresh'
const LABEL: Record<string, string> = { msrc: 'Security updates (MSRC)', other: 'Message Center archive', cisa_kev: 'Exploited CVEs', graph_service_comms: 'Message Center (Graph)' }

export async function syncNow() {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login')
  const { data: p } = await sb.from('profiles').select('org_id, roles(name)').eq('id', user.id).single()
  const role = (p?.roles as unknown as { name: string } | null)?.name
  if (!p || role !== 'administrator') redirect('/inbox?error=' + encodeURIComponent('Only administrators can refresh manually.'))
  const orgId = p!.org_id as string

  const { data: cur } = await sb.from('application_settings').select('value').eq('org_id', orgId).eq('key', KEY).maybeSingle()
  const v = (cur?.value ?? null) as { started_at?: string; finished_at?: string | null } | null
  if (v?.started_at && !v.finished_at && Date.now() - new Date(v.started_at).getTime() < 5 * 60 * 1000) redirect('/inbox')

  const startedAt = new Date().toISOString()
  const { error } = await sb.from('application_settings').upsert({ org_id: orgId, key: KEY, value: { started_at: startedAt, finished_at: null, summary: null } }, { onConflict: 'org_id,key' })
  if (error) redirect('/inbox?error=' + encodeURIComponent(error.message))

  // Runs after the response has been sent, so the page stays usable while the sync works.
  after(async () => {
    let summary: string
    try {
      const res = await runSync('manual', orgId)
      summary = res
        .filter(x => !x.skipped && (!x.ok || x.created || x.changed || x.scored))
        .map(x => (LABEL[x.kind] ?? x.kind) + ': ' + (x.ok ? [x.created ? `${x.created} new` : '', x.changed ? `${x.changed} changed` : '', x.scored ? `${x.scored} scored` : ''].filter(Boolean).join(', ') : x.error))
        .join(' | ') || 'No new or changed messages.'
    } catch (e) {
      summary = 'Refresh failed: ' + (e instanceof Error ? e.message : String(e))
    }
    await admin().from('application_settings').upsert({ org_id: orgId, key: KEY, value: { started_at: startedAt, finished_at: new Date().toISOString(), summary } }, { onConflict: 'org_id,key' })
  })
  redirect('/inbox')
}
