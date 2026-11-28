'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { runSync } from '@/lib/sync/run'

export async function setState(fd: FormData) {
  const state = String(fd.get('state') ?? '')
  const id = String(fd.get('id') ?? '')
  if (!['new', 'read', 'done'].includes(state) || !id) redirect('/inbox?error=' + encodeURIComponent('Invalid request.'))
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login')
  const { error } = await sb.from('update_records').update({ review_state: state, reviewed_by: user.id, reviewed_at: new Date().toISOString(), source_changed: false }).eq('id', id)
  if (error) redirect('/inbox?error=' + encodeURIComponent(error.message))
  revalidatePath('/inbox')
  redirect('/inbox?state=' + encodeURIComponent(String(fd.get('back') ?? 'new')))
}

export async function syncNow() {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login')
  const { data: p } = await sb.from('profiles').select('org_id, roles(name)').eq('id', user.id).single()
  const role = (p?.roles as unknown as { name: string } | null)?.name
  if (!p || role === 'read_only') redirect('/inbox?error=' + encodeURIComponent('Your role cannot start a sync.'))
  let msg: string
  try {
  const res = await runSync('manual', p!.org_id)
  msg = res.map(r => r.ok ? `${r.kind}: ${r.created} new, ${r.changed} changed` : `${r.kind}: ${r.error}`).join(' | ') || 'No sources enabled.'
  } catch (e) {
  msg = 'Sync failed: ' + (e instanceof Error ? e.message : String(e))
  }
  revalidatePath('/inbox')
  redirect('/inbox?synced=' + encodeURIComponent(msg))
}
