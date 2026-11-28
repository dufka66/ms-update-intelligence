import { createClient } from '@/lib/supabase/server'
import { addUpdate } from './actions'

const SEVERITIES = ['Critical', 'Important', 'Moderate', 'Low', 'Informational']
const CLASSES = ['Security Update', 'Cumulative Update', 'Feature Update', 'Servicing Stack Update', 'Preview Update', 'Out-of-band Update', 'Hotfix', 'Definition Update', 'Driver Update', 'Service Announcement', 'Feature Retirement', 'Product Lifecycle Change', 'Other']

export default async function Updates({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  const sb = await createClient()
  const [{ data: products }, { data: updates }] = await Promise.all([
    sb.from('products').select('id, name').order('name'),
    sb.from('update_records').select('id, title, kb_number, classification, severity, release_date, source_type, source_url, products(name)').order('created_at', { ascending: false }).limit(200),
  ])
  const field = 'mt-1 w-full rounded border bg-white p-2 font-normal'
  return (
    <div className="space-y-6">
      <form action={addUpdate} className="rounded border bg-white p-4">
        <h2 className="mb-3 font-semibold">Add update</h2>
        <div className="grid grid-cols-3 gap-3 text-sm font-semibold">
          <label className="col-span-3">Title<input name="title" required className={field} /></label>
          <label>Product<select name="product_id" className={field}><option value="">Not set</option>{products?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label>Classification<select name="classification" className={field}>{CLASSES.map(c => <option key={c}>{c}</option>)}</select></label>
          <label>Severity<select name="severity" className={field} defaultValue="Informational">{SEVERITIES.map(s => <option key={s}>{s}</option>)}</select></label>
          <label>KB number<input name="kb_number" placeholder="KB5000000" className={field} /></label>
          <label>Release date<input name="release_date" type="date" className={field} /></label>
          <label>Microsoft source URL<input name="source_url" type="url" placeholder="https://" className={field} /></label>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <button className="mt-3 rounded bg-ms px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">Add update</button>
      </form>

      <div className="overflow-x-auto rounded border bg-white p-4">
        <h2 className="mb-3 font-semibold">All updates ({updates?.length ?? 0})</h2>
        {updates?.length ? (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="p-2">Title</th><th>Product</th><th>KB</th><th>Class</th><th>Severity</th><th>Released</th><th>Source</th></tr></thead>
            <tbody>{updates.map(u => (
              <tr key={u.id} className="border-t">
                <td className="p-2">{u.title}</td>
                <td>{(u.products as unknown as { name: string } | null)?.name ?? '–'}</td>
                <td>{u.kb_number ?? '–'}</td><td>{u.classification}</td><td>{u.severity}</td><td>{u.release_date ?? '–'}</td>
                <td>{u.source_url ? <a className="text-ms underline" href={u.source_url} target="_blank" rel="noopener noreferrer">{u.source_type}</a> : u.source_type}</td>
              </tr>))}
            </tbody>
          </table>
        ) : <p className="text-sm text-slate-500">No updates yet.</p>}
      </div>
    </div>
  )
}