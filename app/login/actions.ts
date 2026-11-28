'use server'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'

export async function signIn(formData: FormData) {
  const sb = await createClient()
  const { error } = await sb.auth.signInWithPassword({
    email: String(formData.get('email') ?? ''), password: String(formData.get('password') ?? ''),
  })
  if (error) redirect('/login?error=' + encodeURIComponent('Sign-in failed. Check your email and password.'))
  redirect('/dashboard')
}

export async function signInMicrosoft() {
  const sb = await createClient()
  const origin = (await headers()).get('origin') ?? ''
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: 'azure', options: { redirectTo: origin + '/auth/callback', scopes: 'email openid profile' },
  })
  if (error || !data.url) redirect('/login?error=' + encodeURIComponent('Microsoft sign-in is not configured in Supabase yet.'))
  redirect(data.url)
}

export async function signOut() {
  const sb = await createClient()
  await sb.auth.signOut()
  redirect('/login')
}
