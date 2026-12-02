'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

export async function saveName(fd: FormData) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login')
  const name = String(fd.get('name') ?? '').trim().slice(0, 80)
  const { error } = await sb.from('profiles').update({ display_name: name || null }).eq('id', user.id)
  if (error) redirect('/profile?error=' + encodeURIComponent(error.message))
  revalidatePath('/', 'layout')
  redirect('/profile?saved=name')
}

export async function changePassword(fd: FormData) {
  const current = String(fd.get('current') ?? '')
  const next = String(fd.get('next') ?? '')
  const confirm = String(fd.get('confirm') ?? '')
  const fail = (m: string) => redirect('/profile?error=' + encodeURIComponent(m))
  if (next.length < 10) fail('The new password must be at least 10 characters.')
  if (next !== confirm) fail('The new passwords do not match.')
  if (next === current) fail('The new password must be different from the current one.')
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user?.email) redirect('/login')
  // Ask for the current password again, so a borrowed open session cannot change it.
  const { error: e1 } = await sb.auth.signInWithPassword({ email: user!.email!, password: current })
  if (e1) fail('Your current password is not correct.')
  const { error: e2 } = await sb.auth.updateUser({ password: next })
  if (e2) fail(e2.message)
  redirect('/profile?saved=password')
}
