'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function setCveStatus(fd: FormData) {
  const status = String(fd.get('status') ?? '')
  if (!['open', 'in_progress', 'completed', 'not_applicable'].includes(status)) redirect('/cves?error=' + encodeURIComponent('Invalid status.'))
  const sb = await createClient()
  const { error } = await sb.from('cve_records').update({ remediation_status: status }).eq('id', String(fd.get('id') ?? ''))
  if (error) redirect('/cves?error=' + encodeURIComponent(error.message))
  revalidatePath('/cves')
  redirect('/cves?f=' + encodeURIComponent(String(fd.get('f') ?? 'open')))
}
