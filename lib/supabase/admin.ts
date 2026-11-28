import { createClient } from '@supabase/supabase-js'
// Server only. Bypasses row-level security. Never import this in client code.
export const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
