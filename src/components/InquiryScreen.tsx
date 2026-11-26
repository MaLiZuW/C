import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowUpRight, BadgeEuro, CalendarDays, FilePlus2, Inbox, Mail, Plus, Search, X } from 'lucide-react'
import type { Inquiry, InquiryStatus } from '../types'
import { supabase } from '../lib/supabase'

type Props = { mode: 'demo' | 'supabase'; workspaceId?: string; startCreate: boolean; onStartCreateConsumed: () => void; onCreateQuote: (inquiry: Inquiry) => void }
type InquiryStatusOption = { id: InquiryStatus; label: string; className: string }

const STORAGE_KEY = 'o2c-studio-inquiries-v1'
const STATUSES: InquiryStatusOption[] = [
  { id: 'new', label: 'Nové', className: 'bg-[#e5f0dc] text-[#557441]' },
  { id: 'in_review', label: 'V riešení', className: 'bg-[#e1eef5] text-[#426c82]' },
  { id: 'quoted', label: 'Nacenené', className: 'bg-[#f8edda] text-[#96702f]' },
  { id: 'rejected', label: 'Zamietnuté', className: 'bg-[#f7e5e1] text-[#a05d50]' },
]

export const demoInquiries: Inquiry[] = [
  {
    id: 'inq-demo-1', client_name: 'Michaela Kováčová', client_email: 'michaela@northstar.coffee',
    subject: 'Vizuálna identita pre novú kaviareň',
    raw_text: 'Otvárame novú pobočku v Bratislave a potrebujeme osviežiť vizuálnu identitu. Zaujíma nás logo, základný brand manuál a návrh obalov na kávu. Ideálne spustenie do konca júna.',
    status: 'new', estimated_value: 4800, created_at: daysAgo(0),
  },
  {
    id: 'inq-demo-2', client_name: 'Peter Hrivnák', client_email: 'peter@atelierforma.sk',
    subject: 'Kampaň k letnej kolekcii',
    raw_text: 'Hľadáme partnera na kreatívnu kampaň k letnej kolekcii. Potrebujeme koncept, produkciu fotografií a sadu výstupov na sociálne siete. Rozpočet vieme upresniť po úvodnom stretnutí.',
    status: 'in_review', estimated_value: 7200, created_at: daysAgo(1),
  },
  {
    id: 'inq-demo-3', client_name: 'Lucia Bieliková', client_email: 'lucia@velaskincare.eu',
    subject: 'Správa obsahu na sociálne siete',
    raw_text: 'Dobrý deň, prosíme o nacenenie pravidelnej správy Instagramu a TikToku. Predstava sú tri príspevky týždenne, krátke videá a mesačný report výsledkov.',
    status: 'quoted', estimated_value: 2600, created_at: daysAgo(3),
  },
  {
    id: 'inq-demo-4', client_name: 'Adam Černý', client_email: 'adam@kinetik.sk',
    subject: 'Webová prezentácia produktu',
    raw_text: 'Potrebujeme jednoduchú produktovú microsite s formulárom na zber kontaktov. Rozhodli sme sa projekt zatiaľ odložiť do ďalšieho kvartálu.',
    status: 'rejected', estimated_value: 0, created_at: daysAgo(6),
  },
]

export default function InquiryScreen({ mode, workspaceId, startCreate, onStartCreateConsumed, onCreateQuote }: Props) {
  const [inquiries, setInquiries] = useState<Inquiry[]>(demoInquiries)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<InquiryStatus | 'all'>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [loading, setLoading] = useState(mode === 'supabase')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (startCreate) {
      setError('')
      setCreateOpen(true)
      onStartCreateConsumed()
    }
  }, [startCreate, onStartCreateConsumed])

  useEffect(() => {
    const client = supabase
    if (mode === 'demo') {
      try {
        const saved = localStorage.getItem(STORAGE_KEY)
        if (saved) {
          const stored = JSON.parse(saved) as Inquiry[]
          const storedById = new Map(stored.map((inquiry) => [inquiry.id, inquiry]))
          const sampleIds = new Set(demoInquiries.map((inquiry) => inquiry.id))
          setInquiries([
            ...demoInquiries.map((inquiry) => ({ ...inquiry, ...storedById.get(inquiry.id) })),
            ...stored.filter((inquiry) => !sampleIds.has(inquiry.id)),
          ])
        }
      } catch {
        localStorage.removeItem(STORAGE_KEY)
      }
      setLoading(false)
      return
    }
    if (!client || !workspaceId) {
      setLoading(false)
      setError('Supabase klient alebo pracovný priestor nie je dostupný.')
      return
    }
    let active = true

    const loadInquiries = async () => {
      setLoading(true)
      const { data, error: loadError } = await client
        .from('inquiries')
        .select('id, client_name, client_email, subject, raw_text, status, estimated_value, created_at')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
      if (!active) return
      if (loadError) {
        setError(loadError.message)
      } else {
        setError('')
        setInquiries((data ?? []).map((inquiry) => ({
          ...inquiry,
          status: inquiry.status as InquiryStatus,
          estimated_value: Number(inquiry.estimated_value),
        })))
      }
      setLoading(false)
    }

    void loadInquiries()
    return () => { active = false }
  }, [mode, workspaceId])

  useEffect(() => {
    if (!createOpen && !selectedId) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCreateOpen(false)
        setSelectedId(null)
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [createOpen, selectedId])

  const filteredInquiries = useMemo(() => {
    const query = search.trim().toLowerCase()
    return inquiries.filter((inquiry) => {
      const matchesQuery = !query || `${inquiry.client_name} ${inquiry.client_email}`.toLowerCase().includes(query)
      return matchesQuery && (statusFilter === 'all' || inquiry.status === statusFilter)
    })
  }, [inquiries, search, statusFilter])

  const selectedInquiry = inquiries.find((inquiry) => inquiry.id === selectedId) ?? null

  const createInquiry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const clientName = String(form.get('client_name') ?? '').trim()
    const clientEmail = String(form.get('client_email') ?? '').trim()
    const subject = String(form.get('subject') ?? '').trim()
    const rawText = String(form.get('raw_text') ?? '').trim()
    const estimatedValue = Number(form.get('estimated_value'))
    if (!clientName || !clientEmail || !subject || !rawText || !Number.isFinite(estimatedValue) || estimatedValue < 0) return

    setSaving(true)
    setError('')
    const now = new Date().toISOString()
    let inquiry: Inquiry = {
      id: crypto.randomUUID(), client_name: clientName, client_email: clientEmail,
      subject, raw_text: rawText, status: 'new', estimated_value: estimatedValue, created_at: now,
    }

    if (mode === 'supabase' && supabase && workspaceId) {
      const { data, error: insertError } = await supabase.from('inquiries').insert({
        workspace_id: workspaceId,
        client_name: clientName,
        client_email: clientEmail,
        subject,
        raw_text: rawText,
        status: 'new',
        estimated_value: estimatedValue,
      }).select('id, client_name, client_email, subject, raw_text, status, estimated_value, created_at').single()

      if (insertError || !data) {
        setError(insertError?.message ?? 'Dopyt sa nepodarilo uložiť.')
        setSaving(false)
        return
      }
      inquiry = { ...data, status: data.status as InquiryStatus, estimated_value: Number(data.estimated_value) }
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify([inquiry, ...inquiries]))
      } catch {
        setError('Prehliadač nedokázal uložiť dopyt. Skontroluj dostupné úložisko.')
        setSaving(false)
        return
      }
    }

    setInquiries((current) => [inquiry, ...current])
    setSaving(false)
    setCreateOpen(false)
  }

  const changeStatus = async (inquiryId: string, status: InquiryStatus) => {
    const previous = inquiries.find((inquiry) => inquiry.id === inquiryId)
    if (!previous || previous.status === status) return
    setError('')
    setInquiries((current) => {
      const next = current.map((inquiry) => inquiry.id === inquiryId ? { ...inquiry, status } : inquiry)
      if (mode === 'demo') localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      return next
    })
    if (mode === 'supabase' && supabase && workspaceId) {
      const { error: updateError } = await supabase.from('inquiries').update({ status })
        .eq('id', inquiryId).eq('workspace_id', workspaceId)
      if (updateError) {
        setInquiries((current) => current.map((inquiry) => inquiry.id === inquiryId ? { ...inquiry, status: previous.status } : inquiry))
        setError(`Stav dopytu sa nepodarilo uložiť: ${updateError.message}`)
      }
    }
  }

  return (
    <section className="mx-auto max-w-[1600px] px-5 pb-10 pt-7 sm:px-8 sm:pt-9">
      <div className="enter flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[1px] text-[#7d8780]"><Inbox size={14} className="text-[#789951]" /> O2C · prvý krok</p>
          <h1 className="font-display text-[30px] font-semibold leading-tight sm:text-[34px]">Dopyty<span className="text-[#90b267]">.</span></h1>
          <p className="mt-1.5 text-sm text-[#79827e]">Prijaté zadania a nové obchodné príležitosti.</p>
        </div>
        <button onClick={() => { setError(''); setCreateOpen(true) }} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#172523] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#28413a]"><Plus size={17} /> Nový dopyt</button>
      </div>

      <div className="mt-7 flex flex-col gap-3 border-b border-[#e4e7e0] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[#79827e]">{filteredInquiries.length} {pluralize(filteredInquiries.length)} <span className="px-1 text-[#bbc2bb]">·</span> {inquiries.filter((inquiry) => inquiry.status === 'new').length} nových</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative min-w-0 sm:w-[270px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8b958e]" />
            <input aria-label="Hľadať podľa mena alebo e-mailu" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Meno alebo e-mail…" className="h-10 w-full rounded-lg border border-[#e0e4dd] bg-white pl-9 pr-3 text-xs outline-none placeholder:text-[#9aa29c] focus:border-[#9bac83]" />
          </label>
          <label className="flex h-10 items-center gap-2 rounded-lg border border-[#e0e4dd] bg-white px-3 text-[#647069]">
            <span className="text-[10px] font-semibold text-[#8b958e]">Stav</span>
            <select aria-label="Filtrovať dopyty podľa stavu" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as InquiryStatus | 'all')} className="max-w-[142px] bg-transparent text-xs font-medium outline-none">
              <option value="all">Všetky</option>
              {STATUSES.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-[#f1c6ba] bg-[#fff4ef] px-4 py-3 text-sm text-[#954b3c]">{error}</p>}

      <div className="mt-3 overflow-hidden rounded-lg border border-[#e3e6df] bg-white">
        <div className="hidden grid-cols-[minmax(180px,1.25fr)_minmax(200px,1.6fr)_minmax(115px,.8fr)_minmax(120px,.8fr)_130px] gap-4 border-b border-[#e8ebe5] bg-[#fafbf8] px-5 py-3 text-[10px] font-bold uppercase tracking-[.7px] text-[#8a948d] md:grid">
          <span>Klient</span><span>Predmet</span><span>Prijaté</span><span>Odhad hodnoty</span><span>Stav</span>
        </div>

        {loading ? (
          <div className="grid min-h-48 place-items-center text-sm text-[#87918a]">Načítavam dopyty…</div>
        ) : filteredInquiries.length === 0 ? (
          <div className="grid min-h-56 place-items-center px-5 py-10 text-center">
            <div><span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-[#edf3e8] text-[#64814f]"><Inbox size={20} /></span><p className="mt-3 text-sm font-semibold text-[#34423a]">Nenašli sa žiadne dopyty</p><p className="mt-1 text-xs text-[#8a948d]">Skús upraviť vyhľadávanie alebo filter.</p></div>
          </div>
        ) : (
          <div className="divide-y divide-[#edf0eb]">
            {filteredInquiries.map((inquiry) => (
              <button key={inquiry.id} onClick={() => { setError(''); setSelectedId(inquiry.id) }} className="grid w-full grid-cols-1 gap-2 px-4 py-4 text-left transition hover:bg-[#fbfcf9] sm:px-5 md:grid-cols-[minmax(180px,1.25fr)_minmax(200px,1.6fr)_minmax(115px,.8fr)_minmax(120px,.8fr)_130px] md:items-center md:gap-4 md:py-3.5">
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold text-[#293831]">{inquiry.client_name}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-[#89938c]"><Mail size={12} className="shrink-0" />{inquiry.client_email}</span>
                </span>
                <span className="flex min-w-0 items-center justify-between gap-3 md:block"><span className="truncate text-[12px] font-medium text-[#526058]">{inquiry.subject}</span><span className="shrink-0 text-[10px] text-[#9aa29c] md:hidden">{formatDate(inquiry.created_at)}</span></span>
                <span className="hidden text-xs text-[#79827e] md:block">{formatDate(inquiry.created_at)}</span>
                <span className="hidden text-xs font-semibold tabular-nums text-[#46544b] md:block">{formatCurrency(inquiry.estimated_value)}</span>
                <span className="flex items-center justify-between md:block"><StatusBadge status={inquiry.status} /><span className="text-[10px] text-[#9aa29c] md:hidden">{formatCurrency(inquiry.estimated_value)}</span></span>
              </button>
            ))}
          </div>
        )}
      </div>

      {createOpen && <InquiryFormDialog saving={saving} error={error} onClose={() => setCreateOpen(false)} onSubmit={createInquiry} />}
      {selectedInquiry && <InquiryDetail inquiry={selectedInquiry} onClose={() => setSelectedId(null)} onChangeStatus={changeStatus} onCreateQuote={onCreateQuote} />}
    </section>
  )
}

function StatusBadge({ status }: { status: InquiryStatus }) {
  const option = STATUSES.find((item) => item.id === status) ?? STATUSES[0]
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${option.className}`}><span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />{option.label}</span>
}

function InquiryFormDialog({ saving, error, onClose, onSubmit }: { saving: boolean; error: string; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-[#12201d]/45 p-4 backdrop-blur-[2px]" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section role="dialog" aria-modal="true" aria-labelledby="new-inquiry-title" className="enter my-auto w-full max-w-[540px] rounded-xl bg-white p-5 shadow-[0_24px_80px_rgba(12,28,23,.24)] sm:p-7">
        <div className="flex items-start justify-between">
          <div><p className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[#849087]">Nový záznam</p><h2 id="new-inquiry-title" className="font-display text-xl font-semibold">Pridať dopyt</h2></div>
          <button onClick={onClose} aria-label="Zavrieť" className="rounded-md p-1.5 text-[#87928a] hover:bg-[#f1f3ef]"><X size={18} /></button>
        </div>
        <form onSubmit={onSubmit} className="mt-5 space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-[#435149]">Meno klienta<input name="client_name" required maxLength={160} autoFocus className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30" /></label>
            <label className="block text-xs font-semibold text-[#435149]">E-mail<input name="client_email" type="email" required maxLength={254} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30" /></label>
          </div>
          <label className="block text-xs font-semibold text-[#435149]">Predmet<input name="subject" required maxLength={200} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30" /></label>
          <label className="block text-xs font-semibold text-[#435149]">Odhadovaná hodnota · EUR<input name="estimated_value" type="number" required min="0" step="0.01" defaultValue="0" className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30" /></label>
          <label className="block text-xs font-semibold text-[#435149]">Text dopytu<textarea name="raw_text" required rows={5} maxLength={10000} className="mt-1.5 w-full resize-y rounded-md border border-[#dfe4dc] px-3 py-2.5 text-sm font-normal leading-5 outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30" /></label>
          {error && <p role="alert" className="rounded-md bg-[#fff4ef] px-3 py-2 text-xs text-[#954b3c]">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-[#edf0eb] pt-4">
            <button type="button" onClick={onClose} className="h-10 rounded-md px-4 text-sm font-medium text-[#6f7b72] hover:bg-[#f4f5f1]">Zrušiť</button>
            <button disabled={saving} className="flex h-10 items-center gap-2 rounded-md bg-[#172523] px-4 text-sm font-semibold text-white hover:bg-[#28413a] disabled:opacity-60"><Plus size={15} />{saving ? 'Ukladám…' : 'Pridať dopyt'}</button>
          </div>
        </form>
      </section>
    </div>
  )
}

function InquiryDetail({ inquiry, onClose, onChangeStatus, onCreateQuote }: { inquiry: Inquiry; onClose: () => void; onChangeStatus: (id: string, status: InquiryStatus) => void; onCreateQuote: (inquiry: Inquiry) => void }) {
  return (
    <div className="fixed inset-0 z-40 bg-[#12201d]/35 backdrop-blur-[1px]" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <aside role="dialog" aria-modal="true" aria-labelledby="inquiry-detail-title" className="enter absolute inset-y-0 right-0 flex w-full max-w-[520px] flex-col overflow-y-auto bg-[#fbfcf9] shadow-[-20px_0_60px_rgba(12,28,23,.16)]">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#e5e8e2] bg-[#fbfcf9]/95 px-5 py-4 backdrop-blur sm:px-7">
          <div><p className="text-[10px] font-bold uppercase tracking-[1px] text-[#849087]">Detail dopytu</p><p className="mt-1 text-xs text-[#89938c]">Prijaté {formatDate(inquiry.created_at)}</p></div>
          <button onClick={onClose} aria-label="Zavrieť detail" className="rounded-md p-2 text-[#76827a] hover:bg-[#eef1eb]"><X size={18} /></button>
        </header>
        <div className="flex-1 px-5 py-6 sm:px-7">
          <StatusBadge status={inquiry.status} />
          <h2 id="inquiry-detail-title" className="font-display mt-4 text-2xl font-semibold leading-tight text-[#1e2b26]">{inquiry.subject}</h2>
          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#e4e8e1] bg-white p-3.5"><p className="text-[10px] font-semibold uppercase tracking-[.6px] text-[#929c94]">Klient</p><p className="mt-1.5 text-sm font-semibold text-[#34423a]">{inquiry.client_name}</p></div>
            <div className="rounded-lg border border-[#e4e8e1] bg-white p-3.5"><p className="text-[10px] font-semibold uppercase tracking-[.6px] text-[#929c94]">Odhad hodnoty</p><p className="mt-1.5 flex items-center gap-1 text-sm font-semibold text-[#34423a]"><BadgeEuro size={15} />{formatCurrency(inquiry.estimated_value)}</p></div>
          </div>
          <a href={`mailto:${inquiry.client_email}`} className="mt-3 flex items-center gap-2 rounded-lg border border-[#e4e8e1] bg-white px-3.5 py-3 text-xs font-medium text-[#58744a] hover:bg-[#f8faf5]"><Mail size={15} />{inquiry.client_email}<ArrowUpRight size={13} className="ml-auto" /></a>
          <div className="mt-7">
            <h3 className="text-[11px] font-bold uppercase tracking-[.8px] text-[#7b877e]">Text dopytu</h3>
            <p className="mt-3 whitespace-pre-wrap rounded-lg border border-[#e4e8e1] bg-white p-4 text-sm leading-6 text-[#536159]">{inquiry.raw_text}</p>
          </div>
          <div className="mt-7 border-t border-[#e4e8e1] pt-5">
            <label className="block text-[11px] font-bold uppercase tracking-[.8px] text-[#7b877e]">Zmeniť stav
              <select value={inquiry.status} onChange={(event) => onChangeStatus(inquiry.id, event.target.value as InquiryStatus)} className="mt-2 h-11 w-full rounded-lg border border-[#dfe4dc] bg-white px-3 text-sm font-medium normal-case tracking-normal text-[#34423a] outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30">
                {STATUSES.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}
              </select>
            </label>
            <button onClick={() => onCreateQuote(inquiry)} className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#172523] text-sm font-semibold text-white hover:bg-[#28413a]"><FilePlus2 size={16} />Vytvoriť cenovú ponuku</button>
          </div>
        </div>
        <footer className="flex items-center gap-2 border-t border-[#e5e8e2] px-5 py-3.5 text-[10px] text-[#98a098] sm:px-7"><CalendarDays size={13} /> Vytvorené {formatDate(inquiry.created_at)}</footer>
      </aside>
    </div>
  )
}

function daysAgo(days: number) {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return date.toISOString()
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('sk-SK', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value))
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('sk-SK', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value)
}

function pluralize(count: number) {
  if (count === 1) return 'dopyt'
  if (count > 1 && count < 5) return 'dopyty'
  return 'dopytov'
}