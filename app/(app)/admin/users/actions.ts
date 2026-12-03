'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { admin } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/admin-guard'

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const UUID = /^[0-9a-f-]{36}$/i
const back = (m: { ok?: string; error?: string }): never => redirect('/admin/users?' + new URLSearchParams(m as Record<string, string>).toString())

async function log(orgId: string, userId: string, action: string, target: string | null, details: Record<string, unknown>) {
  await admin().from('audit_logs').insert({ org_id: orgId, user_id: userId, action, entity_type: 'user', entity_id: target, details })
}

async function roleByName(name: string) {
  const { data } = await admin().from('roles').select('id').eq('name', name).single()
  return data?.id as string
}

// Refuses a change that would leave the organization without an administrator.
async function notLastAdmin(orgId: string, targetId: string) {
  const a = admin()
  const adminRole = await roleByName('administrator')
  const { data: t } = await a.from('profiles').select('role_id').eq('id', targetId).eq('org_id', orgId).maybeSingle()
  if (t?.role_id !== adminRole) return
  const { count } = await a.from('profiles').select('id', { count: 'exact', head: true }).eq('org_id', orgId).eq('role_id', adminRole)
  if ((count ?? 0) <= 1) back({ error: 'There must be at least one administrator.' })
}

export async function inviteUser(fd: FormData) {
  const { user, orgId } = await requireAdmin()
  const email = String(fd.get('email') ?? '').trim().toLowerCase()
  const roleId = String(fd.get('role') ?? '')
  if (!EMAIL.test(email)) back({ error: 'Enter a valid email address.' })
  const a = admin()
  const { data: role } = UUID.test(roleId) ? await a.from('roles').select('id, name').eq('id', roleId).maybeSingle() : { data: null }
  if (!role) back({ error: 'Choose a role.' })
  const { data, error } = await a.auth.admin.inviteUserByEmail(email)
  if (error || !data.user) back({ error: error?.message ?? 'The invitation could not be sent.' })
  const { error: e2 } = await a.from('profiles').upsert({ id: data!.user!.id, org_id: orgId, role_id: role!.id, email }, { onConflict: 'id' })
  if (e2) back({ error: e2.message })
  await log(orgId, user.id, 'user.invited', data!.user!.id, { email, role: role!.name })
  revalidatePath('/admin/users')
  back({ ok: `Invitation sent to ${email}.` })
}

// For people who already have a login but no access yet.
export async function grantAccess(fd: FormData) {
  const { user, orgId } = await requireAdmin()
  const id = String(fd.get('id') ?? ''), roleId = String(fd.get('role') ?? '')
  if (!UUID.test(id) || !UUID.test(roleId)) back({ error: 'Invalid request.' })
  const a = admin()
  const { data: u } = await a.auth.admin.getUserById(id)
  const { data: role } = await a.from('roles').select('id, name').eq('id', roleId).maybeSingle()
  if (!u.user?.email || !role) back({ error: 'User or role not found.' })
  const { error } = await a.from('profiles').upsert({ id, org_id: orgId, role_id: role!.id, email: u.user!.email }, { onConflict: 'id' })
  if (error) back({ error: error.message })
  await log(orgId, user.id, 'user.access_granted', id, { email: u.user!.email, role: role!.name })
  revalidatePath('/admin/users')
  back({ ok: `${u.user!.email} now has access.` })
}

export async function setRole(fd: FormData) {
  const { user, orgId } = await requireAdmin()
  const id = String(fd.get('id') ?? ''), roleId = String(fd.get('role') ?? '')
  if (!UUID.test(id) || !UUID.test(roleId)) back({ error: 'Invalid request.' })
  if (id === user.id) back({ error: 'You cannot change your own role.' })
  const a = admin()
  const { data: role } = await a.from('roles').select('id, name').eq('id', roleId).maybeSingle()
  if (!role) back({ error: 'Role not found.' })
  if (role!.name !== 'administrator') await notLastAdmin(orgId, id)
  const { error } = await a.from('profiles').update({ role_id: role!.id }).eq('id', id).eq('org_id', orgId)
  if (error) back({ error: error.message })
  await log(orgId, user.id, 'user.role_changed', id, { role: role!.name })
  revalidatePath('/admin/users')
  back({ ok: 'Role saved.' })
}

export async function removeAccess(fd: FormData) {
  const { user, orgId } = await requireAdmin()
  const id = String(fd.get('id') ?? '')
  if (!UUID.test(id)) back({ error: 'Invalid request.' })
  if (id === user.id) back({ error: 'You cannot remove your own access.' })
  await notLastAdmin(orgId, id)
  const { error } = await admin().from('profiles').delete().eq('id', id).eq('org_id', orgId)
  if (error) back({ error: error.message })
  await log(orgId, user.id, 'user.access_removed', id, {})
  revalidatePath('/admin/users')
  back({ ok: 'Access removed. The login still exists but sees nothing.' })
}

export async function sendReset(fd: FormData) {
  const { user, orgId } = await requireAdmin()
  const id = String(fd.get('id') ?? '')
  if (!UUID.test(id)) back({ error: 'Invalid request.' })
  const a = admin()
  const { data: p } = await a.from('profiles').select('email').eq('id', id).eq('org_id', orgId).maybeSingle()
  if (!p) back({ error: 'User not found.' })
  const { error } = await a.auth.resetPasswordForEmail(p!.email)
  if (error) back({ error: error.message })
  await log(orgId, user.id, 'user.reset_sent', id, { email: p!.email })
  back({ ok: `Reset link sent to ${p!.email}.` })
}
