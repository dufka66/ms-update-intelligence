import { signIn, signInMicrosoft } from './actions'
export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  return (
    <main className="grid min-h-screen md:grid-cols-2">
      <section className="hidden flex-col justify-between bg-gradient-to-br from-nav to-[#0a3a6e] p-14 text-white md:flex">
        <b>Update Intelligence</b>
        <h1 className="max-w-md text-3xl font-semibold">Know what Microsoft shipped, what it affects and what you decided.</h1>
        <p className="text-sm text-blue-200">Updates, CVEs, impact assessment and weekly change reports.</p>
      </section>
      <section className="grid place-items-center bg-white p-8">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-semibold">Sign in</h2>
          <form action={signInMicrosoft}><button className="mt-4 w-full rounded border border-ms py-2 font-semibold text-ms hover:bg-blue-50">Sign in with Microsoft</button></form>
          <p className="my-4 text-center text-sm text-slate-500">or</p>
          <form action={signIn} className="space-y-3">
            <label className="block text-sm font-semibold">Work email<input name="email" type="email" required autoComplete="username" className="mt-1 w-full rounded border p-2 font-normal" /></label>
            <label className="block text-sm font-semibold">Password<input name="password" type="password" required autoComplete="current-password" className="mt-1 w-full rounded border p-2 font-normal" /></label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button className="w-full rounded bg-ms py-2 font-semibold text-white hover:bg-blue-800">Sign in</button>
          </form>
        </div>
      </section>
    </main>
  )
}
