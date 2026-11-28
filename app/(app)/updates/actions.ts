'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

const SEVERITIES = ['Critical', 'Important', 'Moderate', 'Low', 'Informational']

export async function addUpdate(fd: FormData) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await sb.from('profiles').select('org_id').eq('id', user.id).single()
  const title = String(fd.get('title') ?? '').trim()
  const severity = String(fd.get('severity') ?? '')
  const url = String(fd.get('source_url') ?? '').trim()
  const fail = (m: string) => redirect('/updates?error=' + encodeURIComponent(m))
  if (!profile) fail('Your account has no profile.')
  if (!title) fail('Enter an update title.')
  if (!SEVERITIES.includes(severity)) fail('Choose a severity.')
  if (url && !/^https?:\/\//i.test(url)) fail('The source URL must start with http:// or https://.')
  const { error } = await sb.from('update_records').insert({
    org_id: profile!.org_id,
    product_id: String(fd.get('product_id') ?? '') || null,
    title,
    kb_number: String(fd.get('kb_number') ?? '').trim() || null,
    classification: String(fd.get('classification') ?? 'Other'),
    severity,
    release_date: String(fd.get('release_date') ?? '') || null,
    source_url: url || null,
    source_type: 'manual',
  })
  if (error) fail(error.message)
  revalidatePath('/updates')
  redirect('/updates')
}