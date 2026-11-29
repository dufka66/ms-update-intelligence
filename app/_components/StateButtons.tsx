import { setState } from '@/app/(app)/updates/review'

export default function StateButtons({ id, review, back }: { id: string; review: string; back: string }) {
  const btn = (to: string, label: string, cls: string) => (
    <form action={setState} key={to}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="state" value={to} /><input type="hidden" name="back" value={back} />
      <button className={cls}>{label}</button>
    </form>)
  return (
    <div className="flex gap-1.5">
      {review === 'new' && btn('read', 'Mark read', 'rounded-md border px-2.5 py-1.5 text-xs hover:bg-slate-50')}
      {review !== 'done' && btn('done', 'Done', 'rounded-md bg-ms px-2.5 py-1.5 text-xs text-white hover:bg-blue-800')}
      {review !== 'new' && btn('new', 'Reopen', 'rounded-md border px-2.5 py-1.5 text-xs hover:bg-slate-50')}
    </div>)
}
