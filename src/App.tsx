import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import AuthScreen from './components/AuthScreen'
import Dashboard from './components/Dashboard'
import WorkspaceSetup from './components/WorkspaceSetup'
import { isSupabaseConfigured, supabase } from './lib/supabase'

type Workspace = { id: string; name: string }
type MemberRow = { workspace_id: string; workspaces: { name: string } | { name: string }[] | null }

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured)
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [workspaceReady, setWorkspaceReady] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabase) return

    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (sessionError) setError(sessionError.message)
      setSession(data.session)
      setAuthReady(true)
    })

    const { data: authListener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession)
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        setWorkspace(null)
        setWorkspaceReady(false)
        setError('')
      }
    })

    return () => authListener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    const client = supabase
    if (!client || !session?.user) return
    let active = true

    const loadWorkspace = async () => {
      const { data, error: memberError } = await client
        .from('workspace_members')
        .select('workspace_id, workspaces(name)')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()

      if (!active) return
      if (memberError) {
        setError(memberError.message)
      } else if (data) {
        const row = data as unknown as MemberRow
        const relatedWorkspace = Array.isArray(row.workspaces) ? row.workspaces[0] : row.workspaces
        setWorkspace({ id: row.workspace_id, name: relatedWorkspace?.name ?? 'Môj pracovný priestor' })
      }
      setWorkspaceReady(true)
    }

    void loadWorkspace()
    return () => { active = false }
  }, [session?.user.id])

  if (!isSupabaseConfigured) {
    return <Dashboard mode="demo" workspaceName="O2C Studio" />
  }

  if (!authReady) return <LoadingScreen />
  if (!session) return <AuthScreen />
  if (!workspaceReady) return <LoadingScreen />
  if (error && !workspace) return <WorkspaceError message={error} />
  if (!workspace) {
    return <WorkspaceSetup error={error} onCreated={setWorkspace} />
  }

  return (
    <Dashboard
      mode="supabase"
      workspaceId={workspace.id}
      workspaceName={workspace.name}
      userEmail={session.user.email ?? ''}
      onSignOut={() => { void supabase?.auth.signOut() }}
    />
  )
}

function LoadingScreen() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f5f5f1] text-sm text-[#79827e]">
      <span className="animate-pulse">Pripravujem pracovný priestor…</span>
    </main>
  )
}

function WorkspaceError({ message }: { message: string }) {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f5f5f1] px-5">
      <section className="max-w-md rounded-lg border border-[#ead2c8] bg-white p-6 text-center">
        <h1 className="font-display text-lg font-semibold text-[#172523]">Pracovný priestor sa nepodarilo načítať</h1>
        <p role="alert" className="mt-2 break-words text-sm text-[#8b584b]">{message}</p>
        <button onClick={() => window.location.reload()} className="mt-5 h-10 rounded-md bg-[#172523] px-4 text-sm font-semibold text-white hover:bg-[#28413a]">Skúsiť znova</button>
      </section>
    </main>
  )
}