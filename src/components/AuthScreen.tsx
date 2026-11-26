import { useState, type FormEvent } from 'react'
import { ArrowUpRight, LockKeyhole, Mail, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabase'

export default function AuthScreen() {
  const [isSignUp, setIsSignUp] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setMessage('')

    const result = isSignUp
      ? await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } })
      : await supabase.auth.signInWithPassword({ email, password })

    setBusy(false)
    if (result.error) {
      setMessage(result.error.message)
    } else if (isSignUp && !result.data.session) {
      setMessage('Skontroluj e-mail a potvrď vytvorenie účtu.')
    }
  }

  return (
    <main className="grid min-h-screen bg-[#142321] lg:grid-cols-[1.02fr_.98fr]">
      <section className="relative hidden overflow-hidden px-12 py-10 text-[#f5f5f1] lg:flex lg:flex-col lg:justify-between xl:px-20">
        <div className="absolute -right-32 top-28 h-[34rem] w-[34rem] rounded-full border border-white/10" />
        <div className="absolute -right-12 top-48 h-[26rem] w-[26rem] rounded-full border border-white/10" />
        <div className="relative flex items-center gap-3 font-display text-lg font-semibold">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#b7f36a] text-[#172523]">O.</span>
          O2C Studio
        </div>
        <div className="relative max-w-xl pb-12">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/65">
            <Sparkles size={14} className="text-[#b7f36a]" /> Order-to-cash pre kreatívne tímy
          </div>
          <h1 className="font-display text-5xl font-medium leading-[1.08] xl:text-6xl">
            Od prvého briefu<br />až po <span className="text-[#b7f36a]">uhradenú</span><br />faktúru.
          </h1>
          <p className="mt-6 max-w-md text-base leading-7 text-white/55">
            Zákazky, produkcia a cash flow na jednom mieste. Prehľadne, odovzdávateľne, bez stratených nitiek.
          </p>
        </div>
        <p className="relative text-xs text-white/35">O2C Studio · 2026</p>
      </section>

      <section className="flex min-h-screen items-center justify-center bg-[#f5f5f1] px-6 py-12 sm:px-10">
        <div className="w-full max-w-[410px] enter">
          <div className="mb-12 flex items-center gap-3 font-display text-lg font-semibold text-[#172523] lg:hidden">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#b7f36a]">O.</span> O2C Studio
          </div>
          <div className="mb-9">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[1px] text-[#707b75]">Vitaj späť</p>
            <h2 className="font-display text-3xl font-semibold text-[#172523]">
              {isSignUp ? 'Vytvoriť účet' : 'Prihlásenie'}
            </h2>
            <p className="mt-2 text-sm text-[#79827e]">{isSignUp ? 'Začni spravovať zákazky svojho tímu.' : 'Prihlás sa do svojho pracovného priestoru.'}</p>
          </div>

          <form className="space-y-4" onSubmit={submit}>
            {isSignUp && (
              <label className="block text-sm font-medium text-[#26332f]">
                Meno
                <input required value={name} onChange={(event) => setName(event.target.value)} className="mt-2 h-12 w-full rounded-lg border border-[#dce1da] bg-white px-4 outline-none transition focus:border-[#728d53] focus:ring-2 focus:ring-[#b7f36a]/35" autoComplete="name" />
              </label>
            )}
            <label className="block text-sm font-medium text-[#26332f]">
              E-mail
              <span className="relative mt-2 block">
                <Mail size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#929b94]" />
                <input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="h-12 w-full rounded-lg border border-[#dce1da] bg-white pl-11 pr-4 outline-none transition focus:border-[#728d53] focus:ring-2 focus:ring-[#b7f36a]/35" autoComplete="email" />
              </span>
            </label>
            <label className="block text-sm font-medium text-[#26332f]">
              Heslo
              <span className="relative mt-2 block">
                <LockKeyhole size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#929b94]" />
                <input required minLength={6} type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="h-12 w-full rounded-lg border border-[#dce1da] bg-white pl-11 pr-4 outline-none transition focus:border-[#728d53] focus:ring-2 focus:ring-[#b7f36a]/35" autoComplete={isSignUp ? 'new-password' : 'current-password'} />
              </span>
            </label>
            {message && <p role="status" className="rounded-lg bg-[#fce9e4] px-3 py-2 text-sm text-[#9b4639]">{message}</p>}
            <button disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#172523] px-4 font-semibold text-white transition hover:bg-[#28413a] disabled:cursor-wait disabled:opacity-60">
              {busy ? 'Chvíľu…' : isSignUp ? 'Vytvoriť účet' : 'Prihlásiť sa'} <ArrowUpRight size={17} />
            </button>
          </form>
          <p className="mt-6 text-center text-sm text-[#79827e]">
            {isSignUp ? 'Už máš účet?' : 'Ešte nemáš účet?'}{' '}
            <button className="font-semibold text-[#263a31] underline decoration-[#b7f36a] decoration-2 underline-offset-4" onClick={() => { setIsSignUp(!isSignUp); setMessage('') }}>
              {isSignUp ? 'Prihlás sa' : 'Vytvor si ho'}
            </button>
          </p>
        </div>
      </section>
    </main>
  )
}