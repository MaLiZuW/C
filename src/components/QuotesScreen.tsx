import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { BadgeEuro, CalendarDays, FilePlus2, Mail, Plus, Search, Trash2, X } from 'lucide-react'
import type { Inquiry, Quote, QuoteItem, QuoteStatus } from '../types'
import { QUOTE_STATUSES } from '../types'
import { supabase } from '../lib/supabase'

type InquirySeed = Inquiry
type Props = {
  mode: 'demo' | 'supabase'
  workspaceId?: string
  inquirySeed?: InquirySeed | null
  startCreate: boolean
  onStartCreateConsumed: () => void
  onInquirySeedConsumed: () => void
  onCreateOrder: (quote: Quote) => Promise<string | null>
}
type ClientOption = { id: string; name: string; email: string | null }
type QuoteDraftItem = Omit<QuoteItem, 'id'> & { id: string }
type QuoteDraft = {
  quote_number: string
  inquiry_id: string | null
  client_id: string | null
  client_name: string
  client_email: string
  currency: string
  valid_until: string | null
  notes: string
  items: QuoteDraftItem[]
}
type QuoteRow = Omit<Quote, 'items'> & { quote_items: QuoteItem[] | null }

const STORAGE_KEY = 'o2c-studio-quotes-v1'
const money = (quantity: number, unitPrice: number) => roundMoney(quantity * unitPrice)
const sampleItems: QuoteItem[] = [
  { id: 'qitem-1', description: 'Kreatívny koncept kampane', quantity: 1, unit_price: 1800, unit_cost: 700, tax_rate: 20 },
  { id: 'qitem-2', description: 'Produkcia fotografií', quantity: 2, unit_price: 950, unit_cost: 500, tax_rate: 20 },
]
export const demoQuotes: Quote[] = [
  {
    id: 'quote-demo-1', workspace_id: 'demo', client_id: null, client_name: 'Northstar Coffee',
    client_email: 'michaela@northstar.coffee', quote_number: 'CP-2026-0018', status: 'sent',
    currency: 'EUR', subtotal: 3700, tax_amount: 740, total_amount: 4440,
    valid_until: dateAfter(12), notes: 'Cena zahŕňa dve kolá úprav konceptu.',
    created_at: dateOffset(-1), items: sampleItems,
  },
  {
    id: 'quote-demo-2', workspace_id: 'demo', client_id: null, client_name: 'Atelier Forma',
    client_email: 'peter@atelierforma.sk', quote_number: 'CP-2026-0017', status: 'accepted',
    currency: 'EUR', subtotal: 2450, tax_amount: 490, total_amount: 2940,
    valid_until: dateAfter(4), notes: null,
    created_at: dateOffset(-3), items: [{ id: 'qitem-3', description: 'Brand manuál', quantity: 1, unit_price: 2450, unit_cost: 1050, tax_rate: 20 }],
  },
  {
    id: 'quote-demo-3', workspace_id: 'demo', client_id: null, client_name: 'Vela Skincare',
    client_email: 'lucia@velaskincare.eu', quote_number: 'CP-2026-0016', status: 'draft',
    currency: 'EUR', subtotal: 1250, tax_amount: 250, total_amount: 1500,
    valid_until: null, notes: 'Pracovný návrh na mesačnú správu obsahu.',
    created_at: dateOffset(-5), items: [{ id: 'qitem-4', description: 'Obsahový plán a stratégia', quantity: 1, unit_price: 1250, unit_cost: 450, tax_rate: 20 }],
  },
]

export default function QuotesScreen({ mode, workspaceId, inquirySeed, startCreate, onStartCreateConsumed, onInquirySeedConsumed, onCreateOrder }: Props) {
  const [quotes, setQuotes] = useState<Quote[]>(demoQuotes)
  const [clients, setClients] = useState<ClientOption[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<QuoteStatus | 'all'>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [loading, setLoading] = useState(mode === 'supabase')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (inquirySeed) {
      setSelectedId(null)
      setError('')
      setCreateOpen(true)
    }
  }, [inquirySeed?.id])

  useEffect(() => {
    if (startCreate) {
      setError('')
      setSelectedId(null)
      setCreateOpen(true)
      onStartCreateConsumed()
    }
  }, [startCreate, onStartCreateConsumed])

  useEffect(() => {
    const client = supabase
    if (mode === 'demo') {
      try {
        const stored = localStorage.getItem(STORAGE_KEY)
        if (stored) setQuotes(JSON.parse(stored) as Quote[])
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

    const loadQuotes = async () => {
      setLoading(true)
      const [quoteResult, clientResult] = await Promise.all([
        client.from('quotes')
          .select('id, workspace_id, client_id, inquiry_id, client_name, client_email, quote_number, status, currency, subtotal, tax_amount, total_amount, valid_until, notes, created_at, quote_items(id, description, quantity, unit_price, unit_cost, tax_rate)')
          .eq('workspace_id', workspaceId)
          .order('created_at', { ascending: false }),
        client.from('clients').select('id, name, email').eq('workspace_id', workspaceId).order('name'),
      ])
      if (!active) return
      if (quoteResult.error) {
        setError(quoteResult.error.message)
      } else {
        setError('')
        setQuotes(((quoteResult.data ?? []) as unknown as QuoteRow[]).map(mapQuoteRow))
      }
      if (clientResult.error) {
        setError((current) => current || `Klientov sa nepodarilo načítať: ${clientResult.error.message}`)
      } else {
        setClients((clientResult.data ?? []) as ClientOption[])
      }
      setLoading(false)
    }

    void loadQuotes()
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

  const filteredQuotes = useMemo(() => {
    const query = search.trim().toLowerCase()
    return quotes.filter((quote) => {
      const matchesSearch = !query || `${quote.quote_number} ${quote.client_name} ${quote.client_email ?? ''}`.toLowerCase().includes(query)
      return matchesSearch && (statusFilter === 'all' || quote.status === statusFilter)
    })
  }, [quotes, search, statusFilter])

  const selectedQuote = quotes.find((quote) => quote.id === selectedId) ?? null

  const createQuote = async (draft: QuoteDraft) => {
    if (draft.inquiry_id) {
      const existingQuote = quotes.find((quote) => quote.inquiry_id === draft.inquiry_id)
      if (existingQuote) {
        setSelectedId(existingQuote.id)
        setCreateOpen(false)
        onInquirySeedConsumed()
        return
      }
    }
    setSaving(true)
    setError('')
    const itemTotals = calculateTotals(draft.items)
    const now = new Date().toISOString()
    let quote: Quote = {
      id: crypto.randomUUID(), workspace_id: workspaceId ?? 'demo', client_id: draft.client_id, inquiry_id: draft.inquiry_id,
      client_name: draft.client_name, client_email: draft.client_email || null,
      quote_number: draft.quote_number, status: 'draft', currency: draft.currency,
      ...itemTotals, valid_until: draft.valid_until, notes: draft.notes || null,
      created_at: now, items: draft.items.map((item) => ({ ...item })),
    }

    if (mode === 'supabase' && supabase && workspaceId) {
      const { data, error: createError } = await supabase.rpc('create_quote', {
        p_workspace_id: workspaceId,
        p_quote_number: draft.quote_number,
        p_client_id: draft.client_id,
        p_client_name: draft.client_name,
        p_client_email: draft.client_email || null,
        p_currency: draft.currency,
        p_valid_until: draft.valid_until,
        p_notes: draft.notes || null,
        p_items: draft.items.map(({ description, quantity, unit_price, unit_cost, tax_rate }) => ({ description, quantity, unit_price, unit_cost, tax_rate })),
        p_inquiry_id: draft.inquiry_id,
      })
      const result = (data as { quote_id: string; subtotal: number; tax_amount: number; total_amount: number; created: boolean }[] | null)?.[0]
      if (createError || !result) {
        setError(createError?.message ?? 'Cenovú ponuku sa nepodarilo uložiť.')
        setSaving(false)
        return
      }
      quote = {
        ...quote,
        id: result.quote_id,
        subtotal: Number(result.subtotal),
        tax_amount: Number(result.tax_amount),
        total_amount: Number(result.total_amount),
      }
      if (!result.created) {
        const { data: existingData, error: existingError } = await supabase.from('quotes')
          .select('id, workspace_id, client_id, inquiry_id, client_name, client_email, quote_number, status, currency, subtotal, tax_amount, total_amount, valid_until, notes, created_at, quote_items(id, description, quantity, unit_price, unit_cost, tax_rate)')
          .eq('workspace_id', workspaceId).eq('id', result.quote_id).single()
        if (existingError || !existingData) {
          setError(existingError?.message ?? 'Existujúcu ponuku sa nepodarilo načítať.')
          setSaving(false)
          return
        }
        const existing = mapQuoteRow(existingData as unknown as QuoteRow)
        setQuotes((current) => [existing, ...current.filter((item) => item.id !== existing.id)])
        setSelectedId(existing.id)
        setSaving(false)
        setCreateOpen(false)
        onInquirySeedConsumed()
        return
      }
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify([quote, ...quotes]))
        if (draft.inquiry_id) {
          const storedInquiries = JSON.parse(localStorage.getItem('o2c-studio-inquiries-v1') ?? '[]') as Inquiry[]
          const nextInquiries = storedInquiries.map((inquiry) => inquiry.id === draft.inquiry_id ? { ...inquiry, status: 'quoted' as const } : inquiry)
          if (!nextInquiries.some((inquiry) => inquiry.id === draft.inquiry_id) && inquirySeed) nextInquiries.push({ ...inquirySeed, status: 'quoted' })
          localStorage.setItem('o2c-studio-inquiries-v1', JSON.stringify(nextInquiries))
        }
      } catch {
        setError('Prehliadač nedokázal uložiť ponuku. Skontroluj dostupné úložisko.')
        setSaving(false)
        return
      }
    }

    setQuotes((current) => [quote, ...current])
    setSaving(false)
    setCreateOpen(false)
    onInquirySeedConsumed()
  }

  const updateStatus = async (quoteId: string, status: QuoteStatus) => {
    const previous = quotes.find((quote) => quote.id === quoteId)
    if (!previous || previous.status === status) return
    setError('')
    setQuotes((current) => {
      const next = current.map((quote) => quote.id === quoteId ? { ...quote, status } : quote)
      if (mode === 'demo') localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      return next
    })
    if (mode === 'supabase' && supabase && workspaceId) {
      const { error: updateError } = await supabase.from('quotes').update({ status })
        .eq('id', quoteId).eq('workspace_id', workspaceId)
      if (updateError) {
        setQuotes((current) => current.map((quote) => quote.id === quoteId ? { ...quote, status: previous.status } : quote))
        setError(`Stav ponuky sa nepodarilo uložiť: ${updateError.message}`)
      }
    }
  }

  const createOrderFromQuote = async (quote: Quote) => {
    setSaving(true)
    setError('')
    const orderId = await onCreateOrder(quote)
    setSaving(false)
    if (!orderId) setError('Zákazku sa nepodarilo vytvoriť. Skontroluj stav ponuky a opakuj akciu.')
    return orderId
  }

  return (
    <section className="mx-auto max-w-[1600px] px-5 pb-10 pt-7 sm:px-8 sm:pt-9">
      <div className="enter flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[1px] text-[#7d8780]"><BadgeEuro size={14} className="text-[#789951]" /> O2C · obchodná ponuka</p>
          <h1 className="font-display text-[30px] font-semibold leading-tight sm:text-[34px]">Cenové ponuky<span className="text-[#90b267]">.</span></h1>
          <p className="mt-1.5 text-sm text-[#79827e]">Prehľad cien a návrhov pre klientov.</p>
        </div>
        <button onClick={() => { setError(''); setCreateOpen(true) }} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#172523] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#28413a]"><Plus size={17} /> Nová cenová ponuka</button>
      </div>

      <div className="mt-7 flex flex-col gap-3 border-b border-[#e4e7e0] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[#79827e]">{filteredQuotes.length} {pluralize(filteredQuotes.length)} <span className="px-1 text-[#bbc2bb]">·</span> {draftCountLabel(quotes.filter((quote) => quote.status === 'draft').length)}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative min-w-0 sm:w-[285px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8b958e]" />
            <input aria-label="Hľadať ponuku alebo klienta" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Číslo ponuky alebo klient…" className="h-10 w-full rounded-lg border border-[#e0e4dd] bg-white pl-9 pr-3 text-xs outline-none placeholder:text-[#9aa29c] focus:border-[#9bac83]" />
          </label>
          <label className="flex h-10 items-center gap-2 rounded-lg border border-[#e0e4dd] bg-white px-3 text-[#647069]">
            <span className="text-[10px] font-semibold text-[#8b958e]">Stav</span>
            <select aria-label="Filtrovať ponuky podľa stavu" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as QuoteStatus | 'all')} className="max-w-[140px] bg-transparent text-xs font-medium outline-none">
              <option value="all">Všetky</option>
              {QUOTE_STATUSES.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-[#f1c6ba] bg-[#fff4ef] px-4 py-3 text-sm text-[#954b3c]">{error}</p>}

      <div className="mt-3 overflow-hidden rounded-lg border border-[#e3e6df] bg-white">
        <div className="hidden grid-cols-[minmax(135px,.85fr)_minmax(180px,1.3fr)_minmax(115px,.8fr)_minmax(115px,.8fr)_minmax(125px,.9fr)_120px] gap-4 border-b border-[#e8ebe5] bg-[#fafbf8] px-5 py-3 text-[10px] font-bold uppercase tracking-[.7px] text-[#8a948d] xl:grid">
          <span>Číslo</span><span>Klient</span><span>Vytvorené</span><span>Platnosť</span><span>Celkom</span><span>Stav</span>
        </div>
        {loading ? (
          <div className="grid min-h-48 place-items-center text-sm text-[#87918a]">Načítavam ponuky…</div>
        ) : filteredQuotes.length === 0 ? (
          <div className="grid min-h-56 place-items-center px-5 py-10 text-center">
            <div><span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-[#edf3e8] text-[#64814f]"><BadgeEuro size={20} /></span><p className="mt-3 text-sm font-semibold text-[#34423a]">Nenašli sa žiadne ponuky</p><p className="mt-1 text-xs text-[#8a948d]">Skús upraviť vyhľadávanie alebo filter.</p></div>
          </div>
        ) : (
          <div className="divide-y divide-[#edf0eb]">
            {filteredQuotes.map((quote) => (
              <button key={quote.id} onClick={() => { setError(''); setSelectedId(quote.id) }} className="grid w-full grid-cols-1 gap-2 px-4 py-4 text-left transition hover:bg-[#fbfcf9] sm:px-5 xl:grid-cols-[minmax(135px,.85fr)_minmax(180px,1.3fr)_minmax(115px,.8fr)_minmax(115px,.8fr)_minmax(125px,.9fr)_120px] xl:items-center xl:gap-4 xl:py-3.5">
                <span className="flex items-center justify-between gap-3 xl:block"><span className="text-[11px] font-bold tracking-[.3px] text-[#50634d]">{quote.quote_number}</span><span className="text-[10px] text-[#9aa29c] xl:hidden">{formatDate(quote.created_at)}</span></span>
                <span className="min-w-0"><span className="block truncate text-[13px] font-semibold text-[#293831]">{quote.client_name}</span><span className="mt-0.5 block truncate text-[11px] text-[#89938c]">{quote.client_email || 'Bez e-mailu'}</span></span>
                <span className="hidden text-xs text-[#79827e] xl:block">{formatDate(quote.created_at)}</span>
                <span className="hidden text-xs text-[#79827e] xl:block">{quote.valid_until ? formatDate(quote.valid_until) : 'Bez platnosti'}</span>
                <span className="flex items-center justify-between text-xs font-semibold tabular-nums text-[#46544b] xl:block">{formatCurrency(quote.total_amount, quote.currency)}<span className="text-[10px] font-normal text-[#9aa29c] xl:hidden">{quote.valid_until ? `Platná do ${formatDate(quote.valid_until)}` : 'Bez platnosti'}</span></span>
                <span className="flex items-center justify-between xl:block"><QuoteStatusBadge status={quote.status} /><span className="text-[10px] text-[#9aa29c] xl:hidden">{quote.items.length} {pluralizeItems(quote.items.length)}</span></span>
              </button>
            ))}
          </div>
        )}
      </div>

      {createOpen && <QuoteFormDialog clients={clients} inquirySeed={inquirySeed ?? null} saving={saving} error={error} onClose={() => { setCreateOpen(false); onInquirySeedConsumed() }} onSubmit={createQuote} />}
      {selectedQuote && <QuoteDetail quote={selectedQuote} busy={saving} onClose={() => setSelectedId(null)} onChangeStatus={updateStatus} onCreateOrder={createOrderFromQuote} />}
    </section>
  )
}

function QuoteStatusBadge({ status }: { status: QuoteStatus }) {
  const styles: Record<QuoteStatus, string> = {
    draft: 'bg-[#e8eee5] text-[#647653]',
    sent: 'bg-[#e1eef5] text-[#426c82]',
    accepted: 'bg-[#e5f0dc] text-[#557441]',
    declined: 'bg-[#f7e5e1] text-[#a05d50]',
  }
  const label = QUOTE_STATUSES.find((option) => option.id === status)?.label ?? status
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${styles[status]}`}><span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />{label}</span>
}

function QuoteFormDialog({ clients, inquirySeed, saving, error, onClose, onSubmit }: { clients: ClientOption[]; inquirySeed: InquirySeed | null; saving: boolean; error: string; onClose: () => void; onSubmit: (draft: QuoteDraft) => void }) {
  const [quoteNumber, setQuoteNumber] = useState(makeQuoteNumber())
  const [clientId, setClientId] = useState('')
  const [clientName, setClientName] = useState(inquirySeed?.client_name ?? '')
  const [clientEmail, setClientEmail] = useState(inquirySeed?.client_email ?? '')
  const [currency, setCurrency] = useState('EUR')
  const [items, setItems] = useState<QuoteDraftItem[]>(inquirySeed
    ? [{ id: crypto.randomUUID(), description: inquirySeed.subject, quantity: 1, unit_price: inquirySeed.estimated_value, unit_cost: null, tax_rate: 20 }]
    : [newDraftItem()])
  const totals = useMemo(() => calculateTotals(items), [items])

  const chooseClient = (id: string) => {
    setClientId(id)
    const client = clients.find((option) => option.id === id)
    if (client) {
      setClientName(client.name)
      setClientEmail(client.email ?? '')
    }
  }

  const updateItem = (id: string, changes: Partial<QuoteDraftItem>) => {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...changes } : item))
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const normalizedItems = items.map((item) => ({
      ...item,
      description: item.description.trim(),
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
      unit_cost: item.unit_cost === null ? null : Number(item.unit_cost),
      tax_rate: Number(item.tax_rate),
    }))
    if (!quoteNumber.trim() || !clientName.trim() || normalizedItems.some((item) => !item.description || !Number.isFinite(item.quantity) || item.quantity <= 0 || !Number.isFinite(item.unit_price) || item.unit_price < 0 || item.unit_cost === null || !Number.isFinite(item.unit_cost) || item.unit_cost < 0 || !Number.isFinite(item.tax_rate) || item.tax_rate < 0 || item.tax_rate > 100)) return
    onSubmit({
      quote_number: quoteNumber.trim(), inquiry_id: inquirySeed?.id ?? null, client_id: clientId || null,
      client_name: clientName.trim(), client_email: clientEmail.trim(), currency,
      valid_until: String(form.get('valid_until') ?? '') || null,
      notes: String(form.get('notes') ?? '').trim(), items: normalizedItems,
    })
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-[#12201d]/45 p-4 backdrop-blur-[2px]" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section role="dialog" aria-modal="true" aria-labelledby="new-quote-title" className="enter my-auto w-full max-w-[760px] rounded-xl bg-white p-5 shadow-[0_24px_80px_rgba(12,28,23,.24)] sm:p-7">
        <div className="flex items-start justify-between">
          <div><p className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[#849087]">Nový záznam</p><h2 id="new-quote-title" className="font-display text-xl font-semibold">Nová cenová ponuka</h2></div>
          <button onClick={onClose} aria-label="Zavrieť" className="rounded-md p-1.5 text-[#87928a] hover:bg-[#f1f3ef]"><X size={18} /></button>
        </div>
        <form onSubmit={submit} className="mt-5 space-y-5">
          {inquirySeed && <p className="rounded-md bg-[#eef3e9] px-3 py-2 text-xs text-[#60764e]">Ponuka bude prepojená s dopytom „{inquirySeed.subject}“. Pred uložením doplň náklad položky a skontroluj sadzbu DPH.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-[#435149]">Číslo ponuky
              <input name="quote_number" required maxLength={80} value={quoteNumber} onChange={(event) => setQuoteNumber(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30" />
            </label>
            {clients.length > 0 && <label className="block text-xs font-semibold text-[#435149]">Vybrať existujúceho klienta
              <select value={clientId} onChange={(event) => chooseClient(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] bg-white px-3 text-sm font-normal outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30">
                <option value="">Zadať klienta ručne</option>
                {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
              </select>
            </label>}
            <label className="block text-xs font-semibold text-[#435149]">Meno klienta
              <input name="client_name" required maxLength={160} value={clientName} onChange={(event) => { setClientName(event.target.value); setClientId('') }} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30" />
            </label>
            <label className="block text-xs font-semibold text-[#435149]">E-mail klienta
              <input name="client_email" type="email" maxLength={254} value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30" />
            </label>
            <label className="block text-xs font-semibold text-[#435149]">Mena
              <select value={currency} onChange={(event) => setCurrency(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] bg-white px-3 text-sm font-normal outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30">
                <option value="EUR">EUR · euro</option><option value="CZK">CZK · česká koruna</option><option value="USD">USD · americký dolár</option><option value="GBP">GBP · britská libra</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-[#435149]">Platná do
              <input name="valid_until" type="date" min={new Date().toISOString().slice(0, 10)} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30" />
            </label>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-bold uppercase tracking-[.7px] text-[#718078]">Položky ponuky</h3><button type="button" onClick={() => setItems((current) => [...current, newDraftItem()])} className="flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-[#52743b] hover:bg-[#eff4e9]"><Plus size={14} />Pridať položku</button></div>
            <div className="space-y-2.5">
              {items.map((item, index) => (
                <div key={item.id} className="grid grid-cols-2 gap-2 rounded-lg border border-[#e7ebe4] bg-[#fbfcf9] p-3 sm:grid-cols-[minmax(145px,1fr)_65px_82px_82px_65px_36px] sm:items-end">
                  <label className="col-span-2 block text-[10px] font-semibold text-[#718078] sm:col-span-1">Popis položky
                    <input required value={item.description} onChange={(event) => updateItem(item.id, { description: event.target.value })} className="mt-1 h-9 w-full rounded-md border border-[#dfe4dc] bg-white px-2.5 text-xs font-normal outline-none focus:border-[#91a77b]" />
                  </label>
                  <label className="block text-[10px] font-semibold text-[#718078]">Množstvo
                    <input required type="number" min="0.01" step="0.01" value={item.quantity} onChange={(event) => updateItem(item.id, { quantity: Number(event.target.value) })} className="mt-1 h-9 w-full rounded-md border border-[#dfe4dc] bg-white px-2 text-xs font-normal outline-none focus:border-[#91a77b]" />
                  </label>
                  <label className="block text-[10px] font-semibold text-[#718078]">Cena za kus
                    <input required type="number" min="0" step="0.01" value={item.unit_price} onChange={(event) => updateItem(item.id, { unit_price: Number(event.target.value) })} className="mt-1 h-9 w-full rounded-md border border-[#dfe4dc] bg-white px-2 text-xs font-normal outline-none focus:border-[#91a77b]" />
                  </label>
                  <label className="block text-[10px] font-semibold text-[#718078]">Náklad / ks
                    <input required type="number" min="0" step="0.01" placeholder="doplň" value={item.unit_cost ?? ''} onChange={(event) => updateItem(item.id, { unit_cost: event.target.value === '' ? null : Number(event.target.value) })} className="mt-1 h-9 w-full rounded-md border border-[#dfe4dc] bg-white px-2 text-xs font-normal outline-none focus:border-[#91a77b]" />
                  </label>
                  <label className="block text-[10px] font-semibold text-[#718078]">DPH %
                    <input required type="number" min="0" max="100" step="0.01" value={item.tax_rate} onChange={(event) => updateItem(item.id, { tax_rate: Number(event.target.value) })} className="mt-1 h-9 w-full rounded-md border border-[#dfe4dc] bg-white px-2 text-xs font-normal outline-none focus:border-[#91a77b]" />
                  </label>
                  <button type="button" disabled={items.length === 1} onClick={() => setItems((current) => current.filter((line) => line.id !== item.id))} aria-label={`Odstrániť položku ${index + 1}`} className="col-span-2 flex h-8 items-center justify-center gap-1 rounded-md text-[#9a6a5e] hover:bg-[#f8ebe7] disabled:cursor-not-allowed disabled:opacity-35 sm:col-span-1 sm:mb-0.5"><Trash2 size={14} /><span className="text-[10px] sm:hidden">Odstrániť</span></button>
                </div>
              ))}
            </div>
          </div>

          <label className="block text-xs font-semibold text-[#435149]">Poznámka
            <textarea name="notes" rows={2} maxLength={3000} className="mt-1.5 w-full resize-y rounded-md border border-[#dfe4dc] px-3 py-2 text-sm font-normal leading-5 outline-none focus:border-[#91a77b]" />
          </label>

          <TotalsPanel totals={totals} currency={currency} />
          {error && <p role="alert" className="rounded-md bg-[#fff4ef] px-3 py-2 text-xs text-[#954b3c]">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-[#edf0eb] pt-4">
            <button type="button" onClick={onClose} className="h-10 rounded-md px-4 text-sm font-medium text-[#6f7b72] hover:bg-[#f4f5f1]">Zrušiť</button>
            <button disabled={saving} className="flex h-10 items-center gap-2 rounded-md bg-[#172523] px-4 text-sm font-semibold text-white hover:bg-[#28413a] disabled:opacity-60"><FilePlus2 size={15} />{saving ? 'Ukladám…' : 'Vytvoriť ponuku'}</button>
          </div>
        </form>
      </section>
    </div>
  )
}

function QuoteDetail({ quote, busy, onClose, onChangeStatus, onCreateOrder }: { quote: Quote; busy: boolean; onClose: () => void; onChangeStatus: (id: string, status: QuoteStatus) => void; onCreateOrder: (quote: Quote) => Promise<string | null> }) {
  const margin = calculateMargin(quote.items)
  return (
    <div className="fixed inset-0 z-40 bg-[#12201d]/35 backdrop-blur-[1px]" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <aside role="dialog" aria-modal="true" aria-labelledby="quote-detail-title" className="enter absolute inset-y-0 right-0 flex w-full max-w-[620px] flex-col overflow-y-auto bg-[#fbfcf9] shadow-[-20px_0_60px_rgba(12,28,23,.16)]">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#e5e8e2] bg-[#fbfcf9]/95 px-5 py-4 backdrop-blur sm:px-7">
          <div><p className="text-[10px] font-bold uppercase tracking-[1px] text-[#849087]">Detail cenovej ponuky</p><p className="mt-1 text-xs text-[#89938c]">Vytvorená {formatDate(quote.created_at)}</p></div>
          <button onClick={onClose} aria-label="Zavrieť detail" className="rounded-md p-2 text-[#76827a] hover:bg-[#eef1eb]"><X size={18} /></button>
        </header>
        <div className="flex-1 px-5 py-6 sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-3"><QuoteStatusBadge status={quote.status} /><span className="text-xs font-bold tracking-[.5px] text-[#718078]">{quote.quote_number}</span></div>
          <h2 id="quote-detail-title" className="font-display mt-4 text-2xl font-semibold leading-tight text-[#1e2b26]">{quote.client_name}</h2>
          {quote.client_email && <a href={`mailto:${quote.client_email}`} className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#64814f] hover:underline"><Mail size={13} />{quote.client_email}</a>}
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#e4e8e1] bg-white p-3.5"><p className="text-[10px] font-semibold uppercase tracking-[.6px] text-[#929c94]">Vytvorená</p><p className="mt-1.5 text-sm font-semibold text-[#34423a]">{formatDate(quote.created_at)}</p></div>
            <div className="rounded-lg border border-[#e4e8e1] bg-white p-3.5"><p className="text-[10px] font-semibold uppercase tracking-[.6px] text-[#929c94]">Platnosť</p><p className="mt-1.5 text-sm font-semibold text-[#34423a]">{quote.valid_until ? formatDate(quote.valid_until) : 'Bez termínu'}</p></div>
          </div>
          <div className="mt-7">
            <h3 className="text-[11px] font-bold uppercase tracking-[.8px] text-[#7b877e]">Položky ponuky</h3>
            <div className="mt-3 overflow-hidden rounded-lg border border-[#e4e8e1] bg-white">
              <div className="hidden grid-cols-[1fr_45px_80px_80px_45px_75px] gap-2 border-b border-[#edf0eb] bg-[#fafbf8] px-3 py-2 text-[9px] font-bold uppercase tracking-[.4px] text-[#8a948d] sm:grid"><span>Položka</span><span>Množ.</span><span>Náklad / ks</span><span>Predaj / ks</span><span>DPH</span><span>Marža</span></div>
              {quote.items.map((item) => {
                const lineMargin = item.unit_cost === null ? null : roundMoney(item.quantity * (item.unit_price - item.unit_cost))
                return <div key={item.id} className="grid grid-cols-[1fr_auto] gap-1 border-b border-[#edf0eb] px-3 py-3 last:border-0 sm:grid-cols-[1fr_45px_80px_80px_45px_75px] sm:items-center sm:gap-2"><span className="min-w-0 text-xs font-medium text-[#435149]">{item.description}</span><span className="text-right text-[11px] text-[#718078] sm:text-left">{item.quantity}</span><span className="hidden text-xs text-[#536159] sm:block">{item.unit_cost === null ? '—' : formatCurrency(item.unit_cost, quote.currency)}</span><span className="hidden text-xs text-[#536159] sm:block">{formatCurrency(item.unit_price, quote.currency)}</span><span className="hidden text-xs text-[#718078] sm:block">{item.tax_rate}%</span><span className="hidden text-xs font-semibold text-[#557441] sm:block">{lineMargin === null ? '—' : formatCurrency(lineMargin, quote.currency)}</span></div>
              })}
            </div>
          </div>
          <div className="mt-4"><TotalsPanel totals={{ subtotal: quote.subtotal, tax_amount: quote.tax_amount, total_amount: quote.total_amount }} currency={quote.currency} /></div>
          <div className="mt-3"><MarginPanel margin={margin} currency={quote.currency} /></div>
          {quote.notes && <div className="mt-6"><h3 className="text-[11px] font-bold uppercase tracking-[.8px] text-[#7b877e]">Poznámka</h3><p className="mt-2 whitespace-pre-wrap rounded-lg border border-[#e4e8e1] bg-white p-4 text-sm leading-6 text-[#536159]">{quote.notes}</p></div>}
          <div className="mt-7 border-t border-[#e4e8e1] pt-5">
            <label className="block text-[11px] font-bold uppercase tracking-[.8px] text-[#7b877e]">Zmeniť stav
              <select value={quote.status} onChange={(event) => onChangeStatus(quote.id, event.target.value as QuoteStatus)} className="mt-2 h-11 w-full rounded-lg border border-[#dfe4dc] bg-white px-3 text-sm font-medium normal-case tracking-normal text-[#34423a] outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30">
                {QUOTE_STATUSES.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}
              </select>
            </label>
            {quote.status === 'accepted' && <button disabled={busy} onClick={() => { void onCreateOrder(quote) }} className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#172523] text-sm font-semibold text-white hover:bg-[#28413a] disabled:opacity-60"><FilePlus2 size={16} />{busy ? 'Vytváram zákazku…' : 'Vytvoriť zákazku'}</button>}
          </div>
        </div>
        <footer className="flex items-center gap-2 border-t border-[#e5e8e2] px-5 py-3.5 text-[10px] text-[#98a098] sm:px-7"><CalendarDays size={13} /> Platnosť: {quote.valid_until ? formatDate(quote.valid_until) : 'nebola nastavená'}</footer>
      </aside>
    </div>
  )
}

function TotalsPanel({ totals, currency }: { totals: { subtotal: number; tax_amount: number; total_amount: number }; currency: string }) {
  return <div className="ml-auto w-full max-w-[300px] space-y-2 rounded-lg bg-[#f5f7f2] p-3.5 text-xs"><div className="flex justify-between text-[#718078]"><span>Medzisúčet</span><span>{formatCurrency(totals.subtotal, currency)}</span></div><div className="flex justify-between text-[#718078]"><span>DPH</span><span>{formatCurrency(totals.tax_amount, currency)}</span></div><div className="flex justify-between border-t border-[#e1e7db] pt-2 text-sm font-bold text-[#263a31]"><span>Celkom</span><span>{formatCurrency(totals.total_amount, currency)}</span></div></div>
}

function MarginPanel({ margin, currency }: { margin: { cost: number; profit: number; percent: number } | null; currency: string }) {
  if (!margin) return <p className="rounded-lg border border-[#eee2c7] bg-[#fbf6e9] px-3.5 py-3 text-xs text-[#8b713e]">Marža nie je dostupná, pretože pri niektorej položke chýba náklad.</p>
  return <div className="flex items-center justify-between gap-3 rounded-lg border border-[#e5eadf] bg-[#f5f7f2] px-3.5 py-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.6px] text-[#89938c]">Hrubá marža</p><p className="mt-1 text-xs text-[#718078]">Náklady {formatCurrency(margin.cost, currency)}</p></div><div className="text-right"><p className="text-sm font-bold text-[#557441]">{formatCurrency(margin.profit, currency)}</p><p className="text-[10px] text-[#718078]">{margin.percent.toFixed(1)} % z medzisúčtu</p></div></div>
}

function calculateMargin(items: QuoteItem[]) {
  if (items.some((item) => item.unit_cost === null)) return null
  const cost = roundMoney(items.reduce((sum, item) => sum + item.quantity * (item.unit_cost ?? 0), 0))
  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.quantity * item.unit_price, 0))
  const profit = roundMoney(subtotal - cost)
  return { cost, profit, percent: subtotal > 0 ? profit / subtotal * 100 : 0 }
}

function calculateTotals(items: Pick<QuoteItem, 'quantity' | 'unit_price' | 'tax_rate'>[]) {
  const subtotal = roundMoney(items.reduce((sum, item) => sum + money(item.quantity, item.unit_price), 0))
  const tax_amount = roundMoney(items.reduce((sum, item) => sum + roundMoney(money(item.quantity, item.unit_price) * item.tax_rate / 100), 0))
  return { subtotal, tax_amount, total_amount: roundMoney(subtotal + tax_amount) }
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function newDraftItem(): QuoteDraftItem {
  return { id: crypto.randomUUID(), description: '', quantity: 1, unit_price: 0, unit_cost: null, tax_rate: 20 }
}

function makeQuoteNumber() {
  return `CP-${new Date().getFullYear()}-${crypto.randomUUID().replaceAll('-', '').toUpperCase()}`
}

function dateOffset(days: number) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString()
}

function dateAfter(days: number) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString().slice(0, 10)
}

function formatDate(value: string) {
  const date = value.length === 10 ? new Date(`${value}T12:00:00`) : new Date(value)
  return new Intl.DateTimeFormat('sk-SK', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

function formatCurrency(value: number, currency: string) {
  return new Intl.NumberFormat('sk-SK', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
}

function pluralize(count: number) {
  if (count === 1) return 'ponuka'
  if (count > 1 && count < 5) return 'ponuky'
  return 'ponúk'
}

function pluralizeItems(count: number) {
  if (count === 1) return 'položka'
  if (count > 1 && count < 5) return 'položky'
  return 'položiek'
}

function draftCountLabel(count: number) {
  if (count === 1) return '1 koncept'
  if (count > 1 && count < 5) return `${count} koncepty`
  return `${count} konceptov`
}

function mapQuoteRow(quote: QuoteRow): Quote {
  return {
    ...quote,
    status: quote.status as QuoteStatus,
    subtotal: Number(quote.subtotal),
    tax_amount: Number(quote.tax_amount),
    total_amount: Number(quote.total_amount),
    items: (quote.quote_items ?? []).map((item) => ({
      ...item,
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
      unit_cost: item.unit_cost === null || item.unit_cost === undefined ? null : Number(item.unit_cost),
      tax_rate: Number(item.tax_rate),
    })),
  }
}