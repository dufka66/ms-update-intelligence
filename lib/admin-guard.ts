import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

// Server-side check used by the Users page and its actions. Anyone who is not an administrator is sent away.
export async function requireAdmin() {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login')
  const { data: p } = await sb.from('profiles').select('org_id, roles(name)').eq('id', user.id).maybeSingle()
  if ((p?.roles as unknown as { name: string } | null)?.name !== 'administrator') redirect('/dashboard')
  return { user, orgId: p!.org_id as string }
}
