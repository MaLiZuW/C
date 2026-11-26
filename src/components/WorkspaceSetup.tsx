import { useState, type FormEvent } from 'react'
import { ArrowRight, Layers3 } from 'lucide-react'
import type { Workspace } from '../types'
import { supabase } from '../lib/supabase'

type Props = { error: string; onCreated: (workspace: Workspace) => void }

export default function WorkspaceSetup({ error: initialError, onCreated }: Props) {
  const [name, setName] = useState('')
  const [error, setError] = useState(initialError)
  const [busy, setBusy] = useState(false)

  const createWorkspace = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')

    const { data: userData, error: userError } = await supabase.auth.getUser()
    if (userError || !userData.user) {
      setError(userError?.message ?? 'Používateľ nie je prihlásený.')
      setBusy(false)
      return
    }

    const { data: workspaceRows, error: createError } = await supabase.rpc('create_workspace', {
      workspace_name: name.trim(),
    })
    const createdWorkspace = (workspaceRows as { id: string; name: string }[] | null)?.[0]

    if (createError || !createdWorkspace) {
      setError(createError?.message ?? 'Pracovný priestor sa nepodarilo vytvoriť.')
      setBusy(false)
      return
    }

    setBusy(false)
    onCreated({ id: createdWorkspace.id, name: name.trim() })
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#f5f5f1] px-5 py-10">
      <form onSubmit={createWorkspace} className="enter w-full max-w-lg rounded-xl border border-[#e3e6df] bg-white p-8 shadow-[0_20px_70px_-40px_rgba(23,37,35,.35)] sm:p-10">
        <div className="mb-7 grid h-12 w-12 place-items-center rounded-lg bg-[#eaf6dc] text-[#3f5a2a]"><Layers3 size={22} /></div>
        <p className="text-xs font-semibold uppercase tracking-[1px] text-[#79827e]">Prvý krok</p>
        <h1 className="font-display mt-2 text-3xl font-semibold text-[#172523]">Vytvor pracovný priestor</h1>
        <p className="mt-2 text-sm leading-6 text-[#79827e]">Tu bude tvoj tím spravovať klientov, zákazky a faktúry.</p>
        <label className="mt-7 block text-sm font-medium text-[#26332f]">
          Názov agentúry
          <input autoFocus required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} className="mt-2 h-12 w-full rounded-lg border border-[#dce1da] px-4 outline-none focus:border-[#728d53] focus:ring-2 focus:ring-[#b7f36a]/35" placeholder=" napr. Studio North" />
        </label>
        {(error || initialError) && <p role="alert" className="mt-4 rounded-lg bg-[#fce9e4] px-3 py-2 text-sm text-[#9b4639]">{error || initialError}</p>}
        <button disabled={busy} className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#172523] font-semibold text-white hover:bg-[#28413a] disabled:opacity-60">
          {busy ? 'Vytváram…' : 'Pokračovať'} <ArrowRight size={17} />
        </button>
      </form>
    </main>
  )
}