import { createClient } from '@/lib/supabase/server'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const UUID = /^[0-9a-f-]{36}$/i

export async function GET(req: Request) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })
  const ids = [...new Set(new URL(req.url).searchParams.getAll('id'))].filter(i => UUID.test(i)).slice(0, 100)
  if (!ids.length) return new Response('Select at least one message.', { status: 400 })
  const { data } = await sb.from('update_records').select('title, description, release_date').in('id', ids).order('release_date', { ascending: false, nullsFirst: false })
  const items = (data ?? []) as { title: string; description: string | null; release_date: string | null }[]
  if (!items.length) return new Response('Not found', { status: 404 })

  const date = new Date().toLocaleDateString('nl-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric' })
  const isoDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Brussels' })
  const subject = `Microsoft Message Center - Update ${date} vanuit Team Workplace`
  const blocks = items.map(i => {
    const m = i.title.match(/^(MC\d+):?\s*(.*)$/)
    const head = m ? `<b>${esc(m[1])}</b>${m[2] ? ' - ' + esc(m[2]) : ''}` : `<b>${esc(i.title)}</b>`
    const body = i.description ? esc(i.description).replace(/\r?\n/g, '<br>') : ''
    return `<p style="margin:0 0 4px">${head}</p><p style="margin:0 0 18px">${body}</p>`
  }).join('')
  const p = 'margin:0 0 12px'
  const html = `<!DOCTYPE html><html lang="nl"><body style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#000000">
<p style="${p}">Beste team,</p>
<p style="${p}">Vanuit Team Workplace volgen wij het Message Center van Microsoft op.</p>
<p style="${p}">De volgende onderwerpen kunnen jullie mogelijk aanbelangen.</p>
${blocks}
<p style="${p}">Meer info kan je steeds vinden door het bericht op te zoeken in het message center zelf.</p>
<p style="${p}">Indien we collega's zijn vergeten aan te schrijven, mag je ons dit laten weten, dan passen we de mailinglist aan.</p>
</body></html>`

  const b64 = Buffer.from(html, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n')
  const eml = ['X-Unsent: 1', 'Subject: =?UTF-8?B?' + Buffer.from(subject, 'utf8').toString('base64') + '?=', 'MIME-Version: 1.0',
    'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64].join('\r\n')
  return new Response(eml, { headers: { 'Content-Type': 'message/rfc822', 'Content-Disposition': `attachment; filename="Message-Center-update-${isoDate}.eml"` } })
}
