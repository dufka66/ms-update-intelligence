'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function signIn(formData: FormData) {
  const sb = await createClient()
  const { error } = await sb.auth.signInWithPassword({
    email: String(formData.get('email') ?? '').trim(), password: String(formData.get('password') ?? ''),
  })
  if (error) redirect('/login?error=' + encodeURIComponent('Sign-in failed: ' + error.message))
  // Drop the cached pages from before the login, otherwise the first redirect can bounce back to /login.
  revalidatePath('/', 'layout')
  redirect('/dashboard')
}

export async function signOut() {
  const sb = await createClient()
  await sb.auth.signOut()
  revalidatePath('/', 'layout')
  redirect('/login')
}
