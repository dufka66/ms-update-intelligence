import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

type CookieToSet = { name: string; value: string; options: CookieOptions }

export async function middleware(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  const p = req.nextUrl.pathname
  // /api/sync is called by the daily Vercel cron without a session; it checks CRON_SECRET itself.
  const open = p.startsWith('/login') || p.startsWith('/auth') || p.startsWith('/api/sync')
  const toLogin = (msg: string) => {
    const u = req.nextUrl.clone(); u.pathname = '/login'; u.search = '?error=' + encodeURIComponent(msg)
    return NextResponse.redirect(u)
  }
  if (!url || !key) return open ? NextResponse.next() : toLogin('Supabase is not configured on the server.')

  let res = NextResponse.next({ request: req })
  try {
    const sb = createServerClient(url, key, {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list: CookieToSet[]) => {
          list.forEach(({ name, value }) => req.cookies.set(name, value))
          res = NextResponse.next({ request: req })
          list.forEach(({ name, value, options }) => res.cookies.set(name, value, options))
        },
      },
    })
    const { data: { user } } = await sb.auth.getUser()
    if (!user && !open) return toLogin('Please sign in.')
    if (user && p === '/login') { const u = req.nextUrl.clone(); u.pathname = '/dashboard'; u.search = ''; return NextResponse.redirect(u) }
    return res
  } catch {
    return open ? res : toLogin('Could not verify your session. Try again.')
  }
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] }
