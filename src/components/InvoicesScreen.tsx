import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { BadgeEuro, Mail, Plus, Search, X } from 'lucide-react'
import type { Invoice, InvoiceItem, InvoiceStatus, Order, Payment, QuoteItem } from '../types'
import { supabase } from '../lib/supabase'

export type InvoiceOrderSeed = Pick<Order, 'id' | 'order_number' | 'title' | 'client_name' | 'client_email' | 'total_amount' | 'amount' | 'currency' | 'quote_id' | 'items'> & {
  workspace_id?: string
  client_id?: string | null
}

type Props = {
  mode: 'demo' | 'supabase'
  workspaceId?: string
  orderSeed?: InvoiceOrderSeed | null
  startCreate: boolean
  onStartCreateConsumed: () => void
  onOrderSeedConsumed: () => void
}

type DraftItem = Omit<InvoiceItem, 'id' | 'tax_rate'> & { id: string; tax_rate: number | null }
type InvoiceDraft = {
  invoice_number: string
  order_id: string | null
  client_id: string | null
  client_name: string
  client_email: string
  billing_address: string
  tax_id: string
  currency: string
  due_at: string | null
  notes: string
  items: InvoiceItem[]
}
type PaymentDraft = { amount: number; paid_at: string; reference: string; idempotency_key: string }
type InvoiceDbRow = Omit<Invoice, 'items' | 'payments'>
type InvoiceItemDbRow = InvoiceItem & { invoice_id: string; workspace_id: string }
type PaymentDbRow = Payment & { invoice_id: string; workspace_id: string }
type OrderNumberRow = { id: string; order_number: string }

const STORAGE_KEY = 'o2c-studio-invoices-v1'
const INVOICE_STATUSES: { id: InvoiceStatus; label: string; style: string }[] = [
  { id: 'draft', label: 'Koncept', style: 'bg-[#e8eee5] text-[#647653]' },
  { id: 'issued', label: 'Vystavená', style: 'bg-[#e1eef5] text-[#426c82]' },
  { id: 'paid', label: 'Uhradená', style: 'bg-[#e5f0dc] text-[#557441]' },
  { id: 'overdue', label: 'Po splatnosti', style: 'bg-[#f8edda] text-[#96702f]' },
  { id: 'cancelled', label: 'Zrušená', style: 'bg-[#f7e5e1] text-[#a05d50]' },
]

export const demoInvoices: Invoice[] = [
  {
    id: 'invoice-demo-1', workspace_id: 'demo', order_id: 'demo-order-1', order_number: 'ORD-2404',
    client_id: null, client_name: 'Morrow Objects', client_email: 'finance@morrow.example',
    billing_address: 'Dunajská 12, 811 08 Bratislava', tax_id: 'SK2026000001', invoice_number: 'FV-2026-0012',
    status: 'issued', currency: 'EUR', subtotal: 1500, tax_amount: 345, total_amount: 1845,
    issued_at: daysAgo(3), due_at: daysAfter(11), paid_at: null, notes: 'Splatnosť 14 dní.', created_at: daysAgo(3),
    items: [{ id: 'inv-item-1', description: 'Produktová fotografia', quantity: 1, unit_price: 1500, tax_rate: 23 }],
    payments: [],
  },
  {
    id: 'invoice-demo-2', workspace_id: 'demo', order_id: 'demo-order-8', order_number: 'ORD-2401',
    client_id: null, client_name: 'Northstar Coffee', client_email: 'finance@northstar.example',
    billing_address: 'Obchodná 4, 811 06 Bratislava', tax_id: 'SK2026000002', invoice_number: 'FV-2026-0011',
    status: 'paid', currency: 'EUR', subtotal: 1000, tax_amount: 230, total_amount: 1230,
    issued_at: daysAgo(18), due_at: daysAgo(4), paid_at: daysAgo(6), notes: null, created_at: daysAgo(18),
    items: [{ id: 'inv-item-2', description: 'Kreatívne výstupy kampane', quantity: 1, unit_price: 1000, tax_rate: 23 }],
    payments: [{ id: 'payment-demo-1', amount: 1230, currency: 'EUR', paid_at: daysAgo(6), reference: 'VS 0011' }],
  },
  {
    id: 'invoice-demo-3', workspace_id: 'demo', order_id: null, order_number: null,
    client_id: null, client_name: 'Atelier Forma', client_email: 'ucetnictvo@atelierforma.example',
    billing_address: null, tax_id: null, invoice_number: 'FV-2026-0010', status: 'draft', currency: 'EUR',
    subtotal: 800, tax_amount: 184, total_amount: 984, issued_at: null, due_at: null, paid_at: null,
    notes: 'Koncept na kontrolu klienta.', created_at: daysAgo(1),
    items: [{ id: 'inv-item-3', description: 'Brand manuál', quantity: 1, unit_price: 800, tax_rate: 23 }],
    payments: [],
  },
]

export default function InvoicesScreen({ mode, workspaceId, orderSeed, startCreate, onStartCreateConsumed, onOrderSeedConsumed }: Props) {
  const [invoices, setInvoices] = useState<Invoice[]>(demoInvoices)
  const [orders, setOrders] = useState<Map<string, string>>(new Map())
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | 'all'>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null)
  const [loading, setLoading] = useState(mode === 'supabase')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (orderSeed) {
      setSelectedId(null)
      setEditingInvoice(null)
      setCreateOpen(true)
      setError('')
    }
  }, [orderSeed?.id])

  useEffect(() => {
    if (startCreate && !orderSeed) {
      setEditingInvoice(null)
      setError('')
      setCreateOpen(true)
      onStartCreateConsumed()
    }
  }, [startCreate, orderSeed?.id, onStartCreateConsumed])

  useEffect(() => {
    if (!createOpen && !selectedId) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCreateOpen(false)
        setSelectedId(null)
        setEditingInvoice(null)
        onOrderSeedConsumed()
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [createOpen, selectedId, onOrderSeedConsumed])

  useEffect(() => {
    let active = true
    const load = async () => {
      if (mode === 'demo') {
        try {
          const saved = localStorage.getItem(STORAGE_KEY)
          const loaded = saved ? JSON.parse(saved) as Invoice[] : demoInvoices
          if (active) setInvoices(loaded.map(withEffectiveOverdue))
        } catch {
          localStorage.removeItem(STORAGE_KEY)
          if (active) setInvoices(demoInvoices.map(withEffectiveOverdue))
        }
        setLoading(false)
        return
      }
      const client = supabase
      if (!client || !workspaceId) {
        setLoading(false)
        setError('Supabase klient alebo pracovný priestor nie je dostupný.')
        return
      }
      setLoading(true)
      const { error: overdueError } = await client.rpc('mark_workspace_invoices_overdue', { target_workspace_id: workspaceId })
      const result = await fetchInvoices(client, workspaceId)
      if (!active) return
      if (result.error) {
        setError(result.error)
      } else {
        setError(overdueError ? `Nepodarilo sa obnoviť stavy po splatnosti: ${overdueError.message}` : '')
        setInvoices(result.invoices)
        setOrders(result.orders)
      }
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [mode, workspaceId])

  const filteredInvoices = useMemo(() => {
    const query = search.trim().toLowerCase()
    return invoices.filter((invoice) => {
      const matchesSearch = !query || `${invoice.invoice_number} ${invoice.client_name} ${invoice.client_email ?? ''} ${invoice.order_number ?? ''}`.toLowerCase().includes(query)
      return matchesSearch && (statusFilter === 'all' || invoice.status === statusFilter)
    })
  }, [invoices, search, statusFilter])

  const selectedInvoice = invoices.find((invoice) => invoice.id === selectedId) ?? null

  const createInvoice = async (draft: InvoiceDraft) => {
    setSaving(true)
    setError('')
    const totals = calculateTotals(draft.items)
    let invoice: Invoice = {
      id: crypto.randomUUID(), workspace_id: workspaceId ?? 'demo', order_id: draft.order_id,
      order_number: draft.order_id ? orders.get(draft.order_id) ?? orderSeed?.order_number ?? null : null,
      client_id: draft.client_id, client_name: draft.client_name, client_email: draft.client_email || null,
      billing_address: draft.billing_address || null, tax_id: draft.tax_id || null,
      invoice_number: draft.invoice_number, status: 'draft', currency: draft.currency,
      ...totals, issued_at: null, due_at: draft.due_at, paid_at: null, notes: draft.notes || null,
      created_at: new Date().toISOString(), items: draft.items.map((item) => ({ ...item, id: item.id || crypto.randomUUID() })), payments: [],
    }

    if (mode === 'supabase' && supabase && workspaceId) {
      const { data, error: createError } = await supabase.rpc('create_invoice', {
        p_workspace_id: workspaceId,
        p_invoice_number: draft.invoice_number,
        p_currency: draft.currency,
        p_items: draft.items.map(({ description, quantity, unit_price, tax_rate }) => ({ description, quantity, unit_price, tax_rate })),
        p_due_at: draft.due_at,
        p_notes: draft.notes || null,
        p_order_id: draft.order_id,
        p_client_id: draft.client_id,
        p_client_name: draft.client_name,
        p_client_email: draft.client_email || null,
        p_billing_address: draft.billing_address || null,
        p_tax_id: draft.tax_id || null,
      })
      const result = (data as { invoice_id: string; subtotal: number; tax_amount: number; total_amount: number; created: boolean }[] | null)?.[0]
      if (createError || !result) {
        setError(createError?.message ?? 'Faktúru sa nepodarilo uložiť.')
        setSaving(false)
        return
      }
      invoice = { ...invoice, id: result.invoice_id, subtotal: Number(result.subtotal), tax_amount: Number(result.tax_amount), total_amount: Number(result.total_amount) }
      const reloaded = await fetchInvoiceById(supabase, workspaceId, result.invoice_id)
      if (reloaded) invoice = reloaded
      const next = [invoice, ...invoices.filter((entry) => entry.id !== invoice.id)]
      setInvoices(next)
      if (result.created) setSelectedId(null)
      else setSelectedId(invoice.id)
    } else {
      const linkedExisting = draft.order_id ? invoices.find((entry) => entry.order_id === draft.order_id) : null
      if (linkedExisting) {
        setSelectedId(linkedExisting.id)
      } else {
        const next = [invoice, ...invoices]
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
        } catch {
          setError('Prehliadač nedokázal uložiť faktúru.')
          setSaving(false)
          return
        }
        setInvoices(next)
      }
    }
    setSaving(false)
    setCreateOpen(false)
    onOrderSeedConsumed()
  }

  const saveDraft = async (invoiceId: string, draft: InvoiceDraft) => {
    setSaving(true)
    setError('')
    const totals = calculateTotals(draft.items)
    if (mode === 'supabase' && supabase && workspaceId) {
      const { error: saveError } = await supabase.rpc('update_invoice_draft', {
        p_workspace_id: workspaceId,
        p_invoice_id: invoiceId,
        p_invoice_number: draft.invoice_number,
        p_client_name: draft.client_name,
        p_client_email: draft.client_email || null,
        p_billing_address: draft.billing_address || null,
        p_tax_id: draft.tax_id || null,
        p_currency: draft.currency,
        p_due_at: draft.due_at,
        p_notes: draft.notes || null,
        p_items: draft.items.map(({ description, quantity, unit_price, tax_rate }) => ({ description, quantity, unit_price, tax_rate })),
      })
      if (saveError) {
        setError(saveError.message)
        setSaving(false)
        return
      }
      const reloaded = await fetchInvoiceById(supabase, workspaceId, invoiceId)
      if (reloaded) setInvoices((current) => current.map((invoice) => invoice.id === invoiceId ? reloaded : invoice))
    } else {
      const next = invoices.map((invoice) => invoice.id === invoiceId ? {
        ...invoice,
        ...totals,
        invoice_number: draft.invoice_number,
        client_name: draft.client_name,
        client_email: draft.client_email || null,
        billing_address: draft.billing_address || null,
        tax_id: draft.tax_id || null,
        currency: draft.currency,
        due_at: draft.due_at,
        notes: draft.notes || null,
        items: draft.items,
      } : invoice)
      setInvoices(next)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    }
    setSaving(false)
    setEditingInvoice(null)
    setCreateOpen(false)
    setSelectedId(invoiceId)
  }

  const transitionStatus = async (invoiceId: string, status: 'issued' | 'cancelled') => {
    setError('')
    const currentInvoice = invoices.find((invoice) => invoice.id === invoiceId)
    if (!currentInvoice) return
    if (status === 'cancelled' && currentInvoice.payments.length > 0) {
      setError('Faktúru s evidovanou platbou nemožno zrušiť.')
      return
    }
    if (mode === 'supabase' && supabase && workspaceId) {
      const { error: transitionError } = await supabase.rpc('transition_invoice_status', {
        p_workspace_id: workspaceId, p_invoice_id: invoiceId, p_target_status: status,
      })
      if (transitionError) {
        setError(transitionError.message)
        return
      }
      const reloaded = await fetchInvoiceById(supabase, workspaceId, invoiceId)
      if (reloaded) setInvoices((current) => current.map((invoice) => invoice.id === invoiceId ? reloaded : invoice))
    } else {
      const next = invoices.map((invoice) => invoice.id === invoiceId ? {
        ...invoice,
        status: status === 'issued' && invoice.due_at && new Date(invoice.due_at) < new Date() ? 'overdue' as InvoiceStatus : status,
        issued_at: status === 'issued' ? invoice.issued_at ?? new Date().toISOString() : invoice.issued_at,
      } : invoice)
      setInvoices(next)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    }
  }

  const registerPayment = async (invoiceId: string, payment: PaymentDraft) => {
    const invoice = invoices.find((entry) => entry.id === invoiceId)
    if (!invoice) return false
    const amountPaid = invoice.payments.reduce((sum, item) => sum + item.amount, 0)
    const balance = roundMoney(invoice.total_amount - amountPaid)
    if (!Number.isFinite(payment.amount) || payment.amount <= 0 || payment.amount > balance) {
      setError('Suma platby musí byť kladná a nesmie presiahnuť zostatok.')
      return false
    }
    setError('')
    if (mode === 'supabase' && supabase && workspaceId) {
      const { error: paymentError } = await supabase.rpc('register_invoice_payment', {
        p_workspace_id: workspaceId,
        p_invoice_id: invoiceId,
        p_amount: payment.amount,
        p_paid_at: new Date(payment.paid_at).toISOString(),
        p_reference: payment.reference || null,
        p_idempotency_key: payment.idempotency_key,
      })
      if (paymentError) {
        setError(paymentError.message)
        return false
      }
      const reloaded = await fetchInvoiceById(supabase, workspaceId, invoiceId)
      if (reloaded) setInvoices((current) => current.map((entry) => entry.id === invoiceId ? reloaded : entry))
    } else {
      const existingPayment = invoice.payments.find((item) => item.idempotency_key === payment.idempotency_key)
      if (!existingPayment) {
        const paymentRow: Payment = {
          id: crypto.randomUUID(), amount: payment.amount, currency: invoice.currency,
          paid_at: new Date(payment.paid_at).toISOString(), reference: payment.reference || null,
          idempotency_key: payment.idempotency_key,
        }
        const payments = [...invoice.payments, paymentRow]
        const totalPaid = payments.reduce((sum, item) => sum + item.amount, 0)
        const next = invoices.map((entry) => entry.id === invoiceId ? {
          ...entry, payments,
          status: totalPaid >= entry.total_amount ? 'paid' as InvoiceStatus : entry.due_at && new Date(entry.due_at) < new Date() ? 'overdue' as InvoiceStatus : 'issued' as InvoiceStatus,
          paid_at: totalPaid >= entry.total_amount ? paymentRow.paid_at : null,
        } : entry)
        setInvoices(next)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      }
    }
    return true
  }

  const beginCreate = () => {
    onOrderSeedConsumed()
    setEditingInvoice(null)
    setError('')
    setCreateOpen(true)
  }

  return (
    <section className="mx-auto max-w-[1600px] px-5 pb-10 pt-7 sm:px-8 sm:pt-9">
      <div className="enter flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[1px] text-[#7d8780]"><BadgeEuro size={14} className="text-[#789951]" /> O2C · vyúčtovanie</p><h1 className="font-display text-[30px] font-semibold leading-tight sm:text-[34px]">Fakturácia<span className="text-[#90b267]">.</span></h1><p className="mt-1.5 text-sm text-[#79827e]">Faktúry, splatnosti a prijaté platby.</p></div>
        <button onClick={beginCreate} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#172523] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#28413a]"><Plus size={17} /> Nová faktúra</button>
      </div>

      <div className="mt-7 flex flex-col gap-3 border-b border-[#e4e7e0] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[#79827e]">{filteredInvoices.length} {pluralize(filteredInvoices.length)} <span className="px-1 text-[#bbc2bb]">·</span> {formatCurrency(invoices.reduce((sum, invoice) => sum + balanceOf(invoice), 0), 'EUR')} neuhradené</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative min-w-0 sm:w-[280px]"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8b958e]" /><input aria-label="Hľadať faktúru alebo klienta" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Číslo faktúry alebo klient…" className="h-10 w-full rounded-lg border border-[#e0e4dd] bg-white pl-9 pr-3 text-xs outline-none placeholder:text-[#9aa29c] focus:border-[#9bac83]" /></label>
          <label className="flex h-10 items-center gap-2 rounded-lg border border-[#e0e4dd] bg-white px-3 text-[#647069]"><span className="text-[10px] font-semibold text-[#8b958e]">Stav</span><select aria-label="Filtrovať faktúry podľa stavu" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as InvoiceStatus | 'all')} className="max-w-[150px] bg-transparent text-xs font-medium outline-none"><option value="all">Všetky</option>{INVOICE_STATUSES.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}</select></label>
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-[#f1c6ba] bg-[#fff4ef] px-4 py-3 text-sm text-[#954b3c]">{error}</p>}
      <div className="mt-3 overflow-hidden rounded-lg border border-[#e3e6df] bg-white">
        <div className="hidden grid-cols-[minmax(130px,.9fr)_minmax(160px,1.2fr)_minmax(120px,.8fr)_minmax(120px,.8fr)_minmax(125px,.8fr)_minmax(115px,.7fr)_120px] gap-3 border-b border-[#e8ebe5] bg-[#fafbf8] px-4 py-3 text-[10px] font-bold uppercase tracking-[.6px] text-[#8a948d] 2xl:grid"><span>Faktúra</span><span>Klient</span><span>Zákazka</span><span>Vystavená</span><span>Splatnosť</span><span>Zostatok</span><span>Stav</span></div>
        {loading ? <div className="grid min-h-48 place-items-center text-sm text-[#87918a]">Načítavam faktúry…</div> : filteredInvoices.length === 0 ? <div className="grid min-h-56 place-items-center px-5 py-10 text-center"><div><span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-[#edf3e8] text-[#64814f]"><BadgeEuro size={20} /></span><p className="mt-3 text-sm font-semibold text-[#34423a]">Nenašli sa žiadne faktúry</p><p className="mt-1 text-xs text-[#8a948d]">Skús upraviť vyhľadávanie alebo filter.</p></div></div> : <div className="divide-y divide-[#edf0eb]">{filteredInvoices.map((invoice) => <InvoiceRow key={invoice.id} invoice={invoice} onOpen={() => { setError(''); setSelectedId(invoice.id) }} />)}</div>}
      </div>

      {createOpen && <InvoiceFormDialog mode={mode} workspaceId={workspaceId} orderSeed={orderSeed ?? null} invoice={editingInvoice} saving={saving} error={error} onClose={() => { setCreateOpen(false); setEditingInvoice(null); onOrderSeedConsumed() }} onSubmit={editingInvoice ? (draft) => saveDraft(editingInvoice.id, draft) : createInvoice} />}
      {selectedInvoice && <InvoiceDetail invoice={selectedInvoice} orderNumber={selectedInvoice.order_number ?? (selectedInvoice.order_id ? orders.get(selectedInvoice.order_id) : null) ?? null} error={error} onClose={() => setSelectedId(null)} onEdit={() => { setError(''); setEditingInvoice(selectedInvoice); setCreateOpen(true) }} onTransition={transitionStatus} onPay={registerPayment} />}
    </section>
  )
}

async function fetchInvoices(client: SupabaseClient, workspaceId: string) {
  const [invoiceResult, itemResult, paymentResult, orderResult] = await Promise.all([
    client.from('invoices').select('id, workspace_id, order_id, client_id, client_name, client_email, billing_address, tax_id, invoice_number, status, currency, subtotal, tax_amount, total_amount, issued_at, due_at, paid_at, notes, created_at').eq('workspace_id', workspaceId).order('created_at', { ascending: false }),
    client.from('invoice_items').select('id, workspace_id, invoice_id, description, quantity, unit_price, tax_rate').eq('workspace_id', workspaceId),
    client.from('payments').select('id, workspace_id, invoice_id, amount, currency, paid_at, reference, idempotency_key').eq('workspace_id', workspaceId).order('paid_at', { ascending: false }),
    client.from('orders').select('id, order_number').eq('workspace_id', workspaceId),
  ])
  const error = invoiceResult.error ?? itemResult.error ?? paymentResult.error ?? orderResult.error
  if (error) return { invoices: [] as Invoice[], orders: new Map<string, string>(), error: error.message }
  const itemsByInvoice = groupByInvoice((itemResult.data ?? []) as InvoiceItemDbRow[])
  const paymentsByInvoice = groupByInvoice((paymentResult.data ?? []) as PaymentDbRow[])
  const orderNumbers = new Map(((orderResult.data ?? []) as OrderNumberRow[]).map((order) => [order.id, order.order_number]))
  const invoices = ((invoiceResult.data ?? []) as InvoiceDbRow[]).map((row) => withEffectiveOverdue({
    ...row,
    order_number: row.order_id ? orderNumbers.get(row.order_id) ?? null : null,
    subtotal: Number(row.subtotal), tax_amount: Number(row.tax_amount), total_amount: Number(row.total_amount),
    items: (itemsByInvoice.get(row.id) ?? []).map((item) => ({ ...item, quantity: Number(item.quantity), unit_price: Number(item.unit_price), tax_rate: Number(item.tax_rate) })),
    payments: (paymentsByInvoice.get(row.id) ?? []).map((payment) => ({ ...payment, amount: Number(payment.amount) })),
  }))
  return { invoices, orders: orderNumbers, error: '' }
}

async function fetchInvoiceById(client: SupabaseClient, workspaceId: string, invoiceId: string) {
  const result = await fetchInvoices(client, workspaceId)
  return result.error ? null : result.invoices.find((invoice) => invoice.id === invoiceId) ?? null
}

function groupByInvoice<T extends { invoice_id: string }>(rows: T[]) {
  const grouped = new Map<string, T[]>()
  for (const row of rows) grouped.set(row.invoice_id, [...(grouped.get(row.invoice_id) ?? []), row])
  return grouped
}

function InvoiceRow({ invoice, onOpen }: { invoice: Invoice; onOpen: () => void }) {
  return <button onClick={onOpen} className="grid w-full grid-cols-1 gap-2 px-4 py-4 text-left transition hover:bg-[#fbfcf9] sm:px-5 2xl:grid-cols-[minmax(130px,.9fr)_minmax(160px,1.2fr)_minmax(120px,.8fr)_minmax(120px,.8fr)_minmax(125px,.8fr)_minmax(115px,.7fr)_120px] 2xl:items-center 2xl:gap-3 2xl:py-3.5">
    <span className="flex items-center justify-between gap-2 text-[10px] font-bold tracking-[.3px] text-[#50634d] 2xl:block">{invoice.invoice_number}<span className="2xl:hidden"><InvoiceStatusBadge status={invoice.status} /></span></span>
    <span className="min-w-0"><span className="block truncate text-[13px] font-semibold text-[#293831]">{invoice.client_name}</span><span className="block truncate text-[10px] text-[#929c94]">{invoice.client_email}</span></span>
    <span className="text-xs text-[#718078]">{invoice.order_number ?? 'Samostatná faktúra'}</span>
    <span className="text-xs text-[#79827e]">{invoice.issued_at ? formatDate(invoice.issued_at) : 'Koncept'}</span>
    <span className="text-xs text-[#79827e]">{invoice.due_at ? formatDate(invoice.due_at) : '—'}</span>
    <span className="text-xs font-semibold tabular-nums text-[#46544b]">{formatCurrency(balanceOf(invoice), invoice.currency)}<span className="ml-1 text-[9px] font-normal text-[#929c94]">/ {formatCurrency(invoice.total_amount, invoice.currency)}</span></span>
    <span className="hidden 2xl:block"><InvoiceStatusBadge status={invoice.status} /></span>
  </button>
}

function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const entry = INVOICE_STATUSES.find((option) => option.id === status) ?? INVOICE_STATUSES[0]
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${entry.style}`}><span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />{entry.label}</span>
}

function InvoiceFormDialog({ mode, workspaceId, orderSeed, invoice, saving, error, onClose, onSubmit }: { mode: 'demo' | 'supabase'; workspaceId?: string; orderSeed: InvoiceOrderSeed | null; invoice: Invoice | null; saving: boolean; error: string; onClose: () => void; onSubmit: (draft: InvoiceDraft) => void }) {
  const [invoiceNumber, setInvoiceNumber] = useState(invoice?.invoice_number ?? makeInvoiceNumber())
  const [clientId] = useState(invoice?.client_id ?? orderSeed?.client_id ?? null)
  const [clientName, setClientName] = useState(invoice?.client_name ?? orderSeed?.client_name ?? '')
  const [clientEmail, setClientEmail] = useState(invoice?.client_email ?? orderSeed?.client_email ?? '')
  const [billingAddress, setBillingAddress] = useState(invoice?.billing_address ?? '')
  const [taxId, setTaxId] = useState(invoice?.tax_id ?? '')
  const [currency, setCurrency] = useState(invoice?.currency ?? orderSeed?.currency ?? 'EUR')
  const [notes, setNotes] = useState(invoice?.notes ?? '')
  const [items, setItems] = useState<DraftItem[]>(invoice ? invoice.items.map((item) => ({ ...item })) : [newInvoiceItem()])
  const [itemsLoading, setItemsLoading] = useState(Boolean(orderSeed && !invoice))

  useEffect(() => {
    let active = true
    const loadItems = async () => {
      if (!orderSeed || invoice) {
        if (invoice) setItems(invoice.items.map((item) => ({ ...item })))
        setItemsLoading(false)
        return
      }
      let sourceItems = orderSeed.items ?? []
      const client = supabase
      if (mode === 'supabase' && client && workspaceId) {
        const { data } = await client.from('order_items').select('id, description, quantity, unit_price, unit_cost, tax_rate')
          .eq('workspace_id', workspaceId).eq('order_id', orderSeed.id).order('created_at')
        if (data?.length) sourceItems = data.map((item) => ({
          ...item,
          quantity: Number(item.quantity),
          unit_price: Number(item.unit_price),
          unit_cost: item.unit_cost === null ? null : Number(item.unit_cost),
          tax_rate: Number(item.tax_rate),
        })) as QuoteItem[]
      }
      if (!active) return
      if (sourceItems.length) {
        setItems(sourceItems.map((item) => ({ ...item, tax_rate: item.tax_rate ?? null })))
      } else {
        setItems([newInvoiceItem()])
      }
      setItemsLoading(false)
    }
    void loadItems()
    return () => { active = false }
  }, [mode, workspaceId, orderSeed?.id, invoice?.id])

  const updateItem = (id: string, changes: Partial<DraftItem>) => setItems((current) => current.map((item) => item.id === id ? { ...item, ...changes } : item))
  const totals = calculateTotals(items.filter((item): item is InvoiceItem => item.tax_rate !== null))
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const validItems = items.map((item) => ({ ...item, description: item.description.trim(), quantity: Number(item.quantity), unit_price: Number(item.unit_price) }))
    if (!invoiceNumber.trim() || !clientName.trim() || validItems.length === 0 || validItems.some((item) => !item.description || item.quantity <= 0 || item.unit_price < 0 || item.tax_rate === null || item.tax_rate < 0 || item.tax_rate > 100)) return
    onSubmit({
      invoice_number: invoiceNumber.trim(), order_id: invoice?.order_id ?? orderSeed?.id ?? null,
      client_id: clientId, client_name: clientName.trim(), client_email: clientEmail.trim(),
      billing_address: billingAddress.trim(), tax_id: taxId.trim(), currency,
      due_at: localDateEndIso(String(form.get('due_at') ?? '')),
      notes: notes.trim(), items: validItems as InvoiceItem[],
    })
  }

  return <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-[#12201d]/45 p-4 backdrop-blur-[2px]" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="invoice-form-title" className="enter my-auto w-full max-w-[780px] rounded-xl bg-white p-5 shadow-[0_24px_80px_rgba(12,28,23,.24)] sm:p-7">
      <div className="flex items-start justify-between"><div><p className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[#849087]">{invoice ? 'Úprava konceptu' : orderSeed ? 'Zo zákazky' : 'Nový záznam'}</p><h2 id="invoice-form-title" className="font-display text-xl font-semibold">{invoice ? 'Upraviť koncept faktúry' : 'Nová faktúra'}</h2></div><button onClick={onClose} aria-label="Zavrieť" className="rounded-md p-1.5 text-[#87928a] hover:bg-[#f1f3ef]"><X size={18} /></button></div>
      <form onSubmit={submit} className="mt-5 space-y-4">
        {orderSeed && <p className="rounded-md bg-[#eef3e9] px-3 py-2 text-xs text-[#60764e]">{orderSeed.quote_id ? `Fakturačný koncept pre ${orderSeed.order_number}. Skontroluj prenesené položky a sadzby DPH.` : `Fakturačný koncept pre ${orderSeed.order_number}. Ručná zákazka nemá rozpis položiek; sumu ani DPH automaticky neodhadujeme.`}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-[#435149]">Číslo faktúry<input required value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} maxLength={80} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
          <label className="block text-xs font-semibold text-[#435149]">Mena<select value={currency} onChange={(event) => setCurrency(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] bg-white px-3 text-sm font-normal outline-none focus:border-[#91a77b]"><option value="EUR">EUR · euro</option><option value="CZK">CZK · česká koruna</option><option value="USD">USD · americký dolár</option><option value="GBP">GBP · britská libra</option></select></label>
          <label className="block text-xs font-semibold text-[#435149]">Meno klienta<input required value={clientName} onChange={(event) => setClientName(event.target.value)} maxLength={160} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
          <label className="block text-xs font-semibold text-[#435149]">E-mail klienta<input type="email" value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} maxLength={254} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
          <label className="block text-xs font-semibold text-[#435149]">Fakturačná adresa<input value={billingAddress} onChange={(event) => setBillingAddress(event.target.value)} maxLength={500} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
          <label className="block text-xs font-semibold text-[#435149]">IČ DPH / daňové ID<input value={taxId} onChange={(event) => setTaxId(event.target.value)} maxLength={80} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
          <label className="block text-xs font-semibold text-[#435149]">Splatnosť<input name="due_at" type="date" defaultValue={invoice?.due_at ? toLocalDateInput(invoice.due_at) : ''} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
          <label className="block text-xs font-semibold text-[#435149]">Poznámka<input value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
        </div>
        <div><div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-bold uppercase tracking-[.7px] text-[#718078]">Položky faktúry</h3><button type="button" onClick={() => setItems((current) => [...current, newInvoiceItem()])} className="flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-[#52743b] hover:bg-[#eff4e9]"><Plus size={14} />Pridať položku</button></div>
          {itemsLoading ? <p className="py-4 text-xs text-[#87918a]">Načítavam položky zákazky…</p> : <div className="space-y-2">{items.map((item,index)=><div key={item.id} className="grid grid-cols-2 gap-2 rounded-lg border border-[#e7ebe4] bg-[#fbfcf9] p-3 sm:grid-cols-[minmax(160px,1fr)_80px_110px_90px_36px] sm:items-end">
            <label className="col-span-2 block text-[10px] font-semibold text-[#718078] sm:col-span-1">Popis<input required value={item.description} onChange={(event)=>updateItem(item.id,{description:event.target.value})} className="mt-1 h-9 w-full rounded-md border border-[#dfe4dc] bg-white px-2.5 text-xs font-normal outline-none focus:border-[#91a77b]" /></label>
            <label className="block text-[10px] font-semibold text-[#718078]">Množstvo<input required type="number" min="0.01" step="0.01" value={item.quantity} onChange={(event)=>updateItem(item.id,{quantity:Number(event.target.value)})} className="mt-1 h-9 w-full rounded-md border border-[#dfe4dc] bg-white px-2 text-xs font-normal outline-none focus:border-[#91a77b]" /></label>
            <label className="block text-[10px] font-semibold text-[#718078]">Cena za kus<input required type="number" min="0" step="0.01" value={item.unit_price} onChange={(event)=>updateItem(item.id,{unit_price:Number(event.target.value)})} className="mt-1 h-9 w-full rounded-md border border-[#dfe4dc] bg-white px-2 text-xs font-normal outline-none focus:border-[#91a77b]" /></label>
            <label className="block text-[10px] font-semibold text-[#718078]">DPH %<input required type="number" min="0" max="100" step="0.01" placeholder="doplň" value={item.tax_rate ?? ''} onChange={(event)=>updateItem(item.id,{tax_rate:event.target.value === '' ? null : Number(event.target.value)})} className="mt-1 h-9 w-full rounded-md border border-[#dfe4dc] bg-white px-2 text-xs font-normal outline-none focus:border-[#91a77b]" /></label>
            <button type="button" disabled={items.length===1} onClick={()=>setItems((current)=>current.filter((line)=>line.id!==item.id))} aria-label={`Odstrániť položku ${index+1}`} className="col-span-2 flex h-8 items-center justify-center gap-1 rounded-md text-[#9a6a5e] hover:bg-[#f8ebe7] disabled:opacity-35 sm:col-span-1"><span className="text-xs">×</span></button>
          </div>)}</div>}
        </div>
        <InvoiceTotals totals={totals} currency={currency} />
        {error && <p role="alert" className="rounded-md bg-[#fff4ef] px-3 py-2 text-xs text-[#954b3c]">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-[#edf0eb] pt-4"><button type="button" onClick={onClose} className="h-10 rounded-md px-4 text-sm font-medium text-[#6f7b72] hover:bg-[#f4f5f1]">Zrušiť</button><button disabled={saving||itemsLoading} className="h-10 rounded-md bg-[#172523] px-4 text-sm font-semibold text-white hover:bg-[#28413a] disabled:opacity-60">{saving ? 'Ukladám…' : invoice ? 'Uložiť koncept' : 'Vytvoriť koncept'}</button></div>
      </form>
    </section>
  </div>
}

function InvoiceDetail({ invoice, orderNumber, error, onClose, onEdit, onTransition, onPay }: { invoice: Invoice; orderNumber: string | null; error: string; onClose: () => void; onEdit: () => void; onTransition: (id: string, status: 'issued'|'cancelled') => void; onPay: (id: string, draft: PaymentDraft) => Promise<boolean> }) {
  const [paymentOpen, setPaymentOpen] = useState(false)
  const paid = paidOf(invoice)
  const balance = balanceOf(invoice)
  return <div className="fixed inset-0 z-40 bg-[#12201d]/35 backdrop-blur-[1px]" onMouseDown={(event)=>{if(event.target===event.currentTarget)onClose()}}>
    <aside role="dialog" aria-modal="true" aria-labelledby="invoice-detail-title" className="enter absolute inset-y-0 right-0 flex w-full max-w-[650px] flex-col overflow-y-auto bg-[#fbfcf9] shadow-[-20px_0_60px_rgba(12,28,23,.16)]">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#e5e8e2] bg-[#fbfcf9]/95 px-5 py-4 backdrop-blur sm:px-7"><div><p className="text-[10px] font-bold uppercase tracking-[1px] text-[#849087]">Detail faktúry</p><p className="mt-1 text-xs text-[#89938c]">{invoice.invoice_number}</p></div><button onClick={onClose} aria-label="Zavrieť detail" className="rounded-md p-2 text-[#76827a] hover:bg-[#eef1eb]"><X size={18}/></button></header>
      <div className="flex-1 px-5 py-6 sm:px-7"><div className="flex flex-wrap items-center justify-between gap-3"><InvoiceStatusBadge status={invoice.status}/><span className="text-xs text-[#89938c]">{orderNumber ? `Zákazka ${orderNumber}` : 'Samostatná faktúra'}</span></div>
        <h2 id="invoice-detail-title" className="font-display mt-4 text-2xl font-semibold text-[#1e2b26]">{invoice.client_name}</h2>
        {invoice.client_email && <a href={`mailto:${invoice.client_email}`} className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#64814f]"><Mail size={13}/>{invoice.client_email}</a>}
        <div className="mt-5 rounded-lg border border-[#e4e8e1] bg-white p-4 text-xs leading-5 text-[#536159]"><p className="font-semibold text-[#34423a]">Fakturačné údaje</p><p className="mt-1">{invoice.billing_address || 'Adresa nebola uvedená'}</p><p>{invoice.tax_id || 'Daňové ID nebolo uvedené'}</p></div>
        <div className="mt-3 grid grid-cols-2 gap-3"><InvoiceInfo label="Vystavená" value={invoice.issued_at?formatDate(invoice.issued_at):'Koncept'}/><InvoiceInfo label="Splatnosť" value={invoice.due_at?formatDate(invoice.due_at):'Bez termínu'}/><InvoiceInfo label="Uhradené" value={formatCurrency(paid,invoice.currency)}/><InvoiceInfo label="Zostatok" value={formatCurrency(balance,invoice.currency)}/></div>
        <div className="mt-7"><h3 className="text-[11px] font-bold uppercase tracking-[.8px] text-[#7b877e]">Položky</h3><div className="mt-3 overflow-hidden rounded-lg border border-[#e4e8e1] bg-white"><div className="hidden grid-cols-[1fr_60px_90px_65px] gap-2 border-b border-[#edf0eb] bg-[#fafbf8] px-3 py-2 text-[9px] font-bold uppercase text-[#8a948d] sm:grid"><span>Popis</span><span>Množ.</span><span>Jednotková</span><span>DPH</span></div>{invoice.items.map(item=><div key={item.id} className="grid grid-cols-[1fr_auto] gap-1 border-b border-[#edf0eb] px-3 py-3 last:border-0 sm:grid-cols-[1fr_60px_90px_65px] sm:items-center sm:gap-2"><span className="text-xs font-medium text-[#435149]">{item.description}</span><span className="text-right text-[10px] text-[#718078] sm:text-left">{item.quantity} × {formatCurrency(item.unit_price,invoice.currency)}</span><span className="hidden text-xs sm:block">{formatCurrency(item.unit_price,invoice.currency)}</span><span className="hidden text-xs sm:block">{item.tax_rate}%</span></div>)}</div></div>
        <div className="mt-4"><InvoiceTotals totals={{subtotal:invoice.subtotal,tax_amount:invoice.tax_amount,total_amount:invoice.total_amount}} currency={invoice.currency}/></div>
        {invoice.notes&&<p className="mt-5 whitespace-pre-wrap rounded-lg border border-[#e4e8e1] bg-white p-4 text-sm leading-6 text-[#536159]">{invoice.notes}</p>}
        <div className="mt-7 border-t border-[#e4e8e1] pt-5"><h3 className="text-[11px] font-bold uppercase tracking-[.8px] text-[#7b877e]">Platby</h3>{invoice.payments.length===0?<p className="mt-2 text-xs text-[#89938c]">Zatiaľ neevidujeme žiadnu platbu.</p>:<div className="mt-2 divide-y divide-[#edf0eb] rounded-lg border border-[#e4e8e1] bg-white">{invoice.payments.map(payment=><div key={payment.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"><span>{payment.reference||'Bez referencie'}<span className="ml-2 text-[10px] text-[#89938c]">{formatDate(payment.paid_at)}</span></span><strong>{formatCurrency(payment.amount,invoice.currency)}</strong></div>)}</div>}</div>
        {error&&<p role="alert" className="mt-4 rounded-md bg-[#fff4ef] px-3 py-2 text-xs text-[#954b3c]">{error}</p>}
        <div className="mt-6 flex flex-wrap gap-2">{invoice.status==='draft'&&<><button onClick={onEdit} className="h-10 rounded-md border border-[#dfe4dc] bg-white px-4 text-xs font-semibold text-[#52634f]">Upraviť koncept</button><button onClick={()=>onTransition(invoice.id,'issued')} className="h-10 rounded-md bg-[#172523] px-4 text-xs font-semibold text-white">Vystaviť faktúru</button></>}{['issued','overdue'].includes(invoice.status)&&balance>0&&<button onClick={()=>setPaymentOpen(true)} className="flex h-10 items-center gap-2 rounded-md bg-[#172523] px-4 text-xs font-semibold text-white"><Plus size={14}/>Zaevidovať platbu</button>}{['draft','issued','overdue'].includes(invoice.status)&&<button disabled={invoice.payments.length>0} title={invoice.payments.length>0?'Faktúru s evidovanou platbou nemožno zrušiť':undefined} onClick={()=>onTransition(invoice.id,'cancelled')} className="h-10 rounded-md px-3 text-xs font-semibold text-[#9a5e51] hover:bg-[#f8ebe7] disabled:cursor-not-allowed disabled:opacity-40">Zrušiť faktúru</button>}</div>
      </div>
      {paymentOpen&&<PaymentDialog balance={balance} currency={invoice.currency} onClose={()=>setPaymentOpen(false)} onSubmit={async(draft)=>{const success=await onPay(invoice.id,draft);if(success)setPaymentOpen(false);return success}}/>}
    </aside>
  </div>
}

function PaymentDialog({balance,currency,onClose,onSubmit}:{balance:number;currency:string;onClose:()=>void;onSubmit:(draft:PaymentDraft)=>Promise<boolean>}){
  const [idempotencyKey]=useState(()=>crypto.randomUUID())
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const submit=async(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();const form=new FormData(event.currentTarget);const amount=Number(form.get('amount'));if(!Number.isFinite(amount)||amount<=0||amount>balance){setError('Suma musí byť kladná a nesmie presiahnuť zostatok.');return}setSaving(true);const success=await onSubmit({amount,paid_at:String(form.get('paid_at')),reference:String(form.get('reference')??'').trim(),idempotency_key:idempotencyKey});setSaving(false);if(!success)setError('Platbu sa nepodarilo uložiť.')}
  return <div className="fixed inset-0 z-50 grid place-items-center bg-[#12201d]/45 p-4" onMouseDown={(event)=>{if(event.target===event.currentTarget)onClose()}}><section role="dialog" aria-modal="true" aria-labelledby="payment-title" className="w-full max-w-[440px] rounded-xl bg-white p-5 shadow-[0_24px_80px_rgba(12,28,23,.24)] sm:p-6"><div className="flex justify-between"><h3 id="payment-title" className="font-display text-lg font-semibold">Zaevidovať platbu</h3><button onClick={onClose} aria-label="Zavrieť" className="p-1 text-[#87928a]"><X size={18}/></button></div><p className="mt-2 text-xs text-[#79827e]">Zostatok {formatCurrency(balance,currency)}</p><form onSubmit={submit} className="mt-4 space-y-3"><label className="block text-xs font-semibold">Suma platby<input name="amount" required type="number" min="0.01" max={balance} step="0.01" defaultValue={balance.toFixed(2)} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal"/></label><label className="block text-xs font-semibold">Dátum a čas<input name="paid_at" required type="datetime-local" defaultValue={new Date().toISOString().slice(0,16)} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal"/></label><label className="block text-xs font-semibold">Variabilný symbol / referencia<input name="reference" maxLength={120} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal"/></label>{error&&<p role="alert" className="text-xs text-[#954b3c]">{error}</p>}<div className="flex justify-end gap-2 pt-2"><button type="button" onClick={onClose} className="h-10 rounded-md px-3 text-xs text-[#6f7b72]">Zrušiť</button><button disabled={saving} className="h-10 rounded-md bg-[#172523] px-4 text-xs font-semibold text-white disabled:opacity-60">{saving?'Ukladám…':'Uložiť platbu'}</button></div></form></section></div>
}

function InvoiceInfo({label,value}:{label:string;value:string}){return <div className="rounded-lg border border-[#e4e8e1] bg-white p-3.5"><p className="text-[10px] font-semibold uppercase tracking-[.6px] text-[#929c94]">{label}</p><p className="mt-1.5 text-sm font-semibold text-[#34423a]">{value}</p></div>}
function InvoiceTotals({totals,currency}:{totals:{subtotal:number;tax_amount:number;total_amount:number};currency:string}){return <div className="ml-auto w-full max-w-[300px] space-y-2 rounded-lg bg-[#f5f7f2] p-3.5 text-xs"><div className="flex justify-between text-[#718078]"><span>Medzisúčet</span><span>{formatCurrency(totals.subtotal,currency)}</span></div><div className="flex justify-between text-[#718078]"><span>DPH</span><span>{formatCurrency(totals.tax_amount,currency)}</span></div><div className="flex justify-between border-t border-[#e1e7db] pt-2 text-sm font-bold text-[#263a31]"><span>Celkom</span><span>{formatCurrency(totals.total_amount,currency)}</span></div></div>}
function calculateTotals(items:Pick<InvoiceItem,'quantity'|'unit_price'|'tax_rate'>[]){const subtotal=roundMoney(items.reduce((sum,item)=>sum+roundMoney(item.quantity*item.unit_price),0));const tax_amount=roundMoney(items.reduce((sum,item)=>sum+roundMoney(roundMoney(item.quantity*item.unit_price)*item.tax_rate/100),0));return{subtotal,tax_amount,total_amount:roundMoney(subtotal+tax_amount)}}
function roundMoney(value:number){return Math.round((value+Number.EPSILON)*100)/100}
function balanceOf(invoice:Invoice){return roundMoney(Math.max(invoice.total_amount-paidOf(invoice),0))}
function paidOf(invoice:Invoice){return roundMoney(invoice.payments.reduce((sum,payment)=>sum+payment.amount,0))}
function withEffectiveOverdue(invoice:Invoice):Invoice{return invoice.status==='issued'&&invoice.due_at&&new Date(invoice.due_at)<new Date()&&balanceOf(invoice)>0?{...invoice,status:'overdue'}:invoice}
function newInvoiceItem():DraftItem{return{id:crypto.randomUUID(),description:'',quantity:1,unit_price:0,tax_rate:null}}
function makeInvoiceNumber(){return`FV-${new Date().getFullYear()}-${crypto.randomUUID().replaceAll('-','').toUpperCase()}`}
function localDateEndIso(value:string){if(!value)return null;return new Date(`${value}T23:59:59`).toISOString()}
function toLocalDateInput(value:string){const date=new Date(value);const month=String(date.getMonth()+1).padStart(2,'0');const day=String(date.getDate()).padStart(2,'0');return`${date.getFullYear()}-${month}-${day}`}
function daysAgo(days:number){const date=new Date();date.setDate(date.getDate()-days);return date.toISOString()}
function daysAfter(days:number){const date=new Date();date.setDate(date.getDate()+days);return date.toISOString()}
function formatDate(value:string){return new Intl.DateTimeFormat('sk-SK',{day:'numeric',month:'short',year:'numeric'}).format(new Date(value))}
function formatCurrency(value:number,currency:string){return new Intl.NumberFormat('sk-SK',{style:'currency',currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(value)}
function pluralize(count:number){if(count===1)return'faktúra';if(count>1&&count<5)return'faktúry';return'faktúr'}

