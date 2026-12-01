import { NextResponse } from 'next/server'
import { runSync } from '@/lib/sync/run'
export const maxDuration = 60

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('Daily sync skipped: CRON_SECRET is not set in the Vercel environment variables.')
    return NextResponse.json({ error: 'CRON_SECRET is not set' }, { status: 500 })
  }
  if (req.headers.get('authorization') !== 'Bearer ' + secret) {
    console.error('Daily sync rejected: the Authorization header did not match CRON_SECRET.')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return NextResponse.json({ results: await runSync('schedule') })
}
