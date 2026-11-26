import { useEffect, useMemo, useState, type DragEvent } from 'react'
import { ArrowRight, CalendarDays, Check, Factory, FilePlus2, FileText, Mail, Plus, X } from 'lucide-react'
import type { Inquiry, InquiryStatus, Invoice, InvoiceStatus, Order, ProductionStatus, Quote, QuoteStatus } from '../types'
import { demoInquiries } from './InquiryScreen'
import { demoQuotes } from './QuotesScreen'
import { demoInvoices } from './InvoicesScreen'
import { supabase } from '../lib/supabase'

export type PipelineStage = 'inquiries' | 'quotes' | 'orders' | 'invoices'
type Props = {
  mode: 'demo' | 'supabase'
  workspaceId?: string
  orders: Order[]
  onNew: (stage: PipelineStage) => void
  onConvertInquiry: (inquiry: Inquiry) => void
  onCreateOrder: (quote: Quote) => Promise<string | null>
  onMoveOrder: (id: string, status: ProductionStatus) => Promise<void> | void
  onCreateInvoice: (order: Order) => void
}
type DraggedCard = { stage: PipelineStage; id: string }
type SelectedCard = { stage: PipelineStage; id: string } | null
type Lane = { id: PipelineStage; title: string; helper: string; color: string; tone: string }
type InvoiceRows = Omit<Invoice, 'items' | 'payments'> & { order_number?: string | null }
type QuoteRows = Omit<Quote, 'items'> & { quote_items: Quote['items'] | null }
type InvoiceItemRow = Invoice['items'][number] & { invoice_id: string }
type PaymentRow = Invoice['payments'][number] & { invoice_id: string }

const lanes: Lane[] = [
  { id: 'inquiries', title: 'Dopyty', helper: 'Nové príležitosti', color: 'bg-[#91b46d]', tone: 'bg-[#edf3e8]' },
  { id: 'quotes', title: 'Cenové ponuky', helper: 'Návrhy pre klientov', color: 'bg-[#67aeb2]', tone: 'bg-[#e8f1f0]' },
  { id: 'orders', title: 'Zákazky / Produkcia', helper: 'Výroba a expedícia', color: 'bg-[#d6a154]', tone: 'bg-[#f5efe4]' },
  { id: 'invoices', title: 'Fakturácia', helper: 'Splatnosť a úhrady', color: 'bg-[#d47d68]', tone: 'bg-[#f5eae6]' },
]
const inquiryStorage = 'o2c-studio-inquiries-v1'
const quoteStorage = 'o2c-studio-quotes-v1'
const invoiceStorage = 'o2c-studio-invoices-v1'

export default function O2CPipelineBoard({ mode, workspaceId, orders, onNew, onConvertInquiry, onCreateOrder, onMoveOrder, onCreateInvoice }: Props) {
  const [inquiries, setInquiries] = useState<Inquiry[]>(mode === 'demo' ? demoInquiries : [])
  const [quotes, setQuotes] = useState<Quote[]>(mode === 'demo' ? demoQuotes : [])
  const [invoices, setInvoices] = useState<Invoice[]>(mode === 'demo' ? demoInvoices : [])
  const [selected, setSelected] = useState<SelectedCard>(null)
  const [dragged, setDragged] = useState<DraggedCard | null>(null)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(mode === 'supabase')

  useEffect(() => {
    let active = true
    const load = async () => {
      if (mode === 'demo') {
        setInquiries(mergeDemoData(demoInquiries, inquiryStorage))
        setQuotes(mergeDemoData(demoQuotes, quoteStorage))
        setInvoices(mergeDemoData(demoInvoices, invoiceStorage))
        setLoading(false)
        return
      }
      if (!supabase || !workspaceId) {
        setError('Supabase klient alebo pracovný priestor nie je dostupný.')
        setLoading(false)
        return
      }
      setLoading(true)
      const [inquiryResult, quoteResult, invoiceResult, itemResult, paymentResult] = await Promise.all([
        supabase.from('inquiries').select('id, client_name, client_email, subject, raw_text, status, estimated_value, created_at').eq('workspace_id', workspaceId).order('created_at', { ascending: false }),
        supabase.from('quotes').select('id, workspace_id, client_id, inquiry_id, client_name, client_email, quote_number, status, currency, subtotal, tax_amount, total_amount, valid_until, notes, created_at, quote_items(id, description, quantity, unit_price, unit_cost, tax_rate)').eq('workspace_id', workspaceId).order('created_at', { ascending: false }),
        supabase.from('invoices').select('id, workspace_id, order_id, client_id, client_name, client_email, billing_address, tax_id, invoice_number, status, currency, subtotal, tax_amount, total_amount, issued_at, due_at, paid_at, notes, created_at').eq('workspace_id', workspaceId).order('created_at', { ascending: false }),
        supabase.from('invoice_items').select('id, invoice_id, description, quantity, unit_price, tax_rate').eq('workspace_id', workspaceId),
        supabase.from('payments').select('id, invoice_id, amount, currency, paid_at, reference').eq('workspace_id', workspaceId),
      ])
      if (!active) return
      const loadError = inquiryResult.error ?? quoteResult.error ?? invoiceResult.error ?? itemResult.error ?? paymentResult.error
      if (loadError) {
        setError(loadError.message)
        setLoading(false)
        return
      }
      const itemsByInvoice = groupInvoiceRows((itemResult.data ?? []) as InvoiceItemRow[])
      const paymentsByInvoice = groupInvoiceRows((paymentResult.data ?? []) as PaymentRow[])
      setInquiries((inquiryResult.data ?? []).map((row) => ({ ...row, status: row.status as InquiryStatus, estimated_value: Number(row.estimated_value) })))
      setQuotes(((quoteResult.data ?? []) as unknown as QuoteRows[]).map((quote) => ({
        ...quote,
        status: quote.status as QuoteStatus,
        subtotal: Number(quote.subtotal), tax_amount: Number(quote.tax_amount), total_amount: Number(quote.total_amount),
        items: (quote.quote_items ?? []).map((item) => ({ ...item, quantity: Number(item.quantity), unit_price: Number(item.unit_price), unit_cost: item.unit_cost === null ? null : Number(item.unit_cost), tax_rate: Number(item.tax_rate) })),
      })))
      setInvoices(((invoiceResult.data ?? []) as unknown as InvoiceRows[]).map((invoice) => {
        const items = itemsByInvoice.get(invoice.id) ?? []
        const payments = paymentsByInvoice.get(invoice.id) ?? []
        const status = effectiveInvoiceStatus(invoice.status as InvoiceStatus, invoice.due_at, Number(invoice.total_amount), payments)
        return {
          ...invoice,
          status,
          subtotal: Number(invoice.subtotal), tax_amount: Number(invoice.tax_amount), total_amount: Number(invoice.total_amount),
          items: items.map((item) => ({ ...item, quantity: Number(item.quantity), unit_price: Number(item.unit_price), tax_rate: Number(item.tax_rate) })),
          payments: payments.map((payment) => ({ ...payment, amount: Number(payment.amount) })),
        }
      }))
      setError('')
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [mode, workspaceId, refresh])

  useEffect(() => {
    if (!selected) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelected(null) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [selected])

  const cards = useMemo(() => ({
    inquiries: inquiries.map((inquiry) => ({ stage: 'inquiries' as const, id: inquiry.id, title: inquiry.subject, name: inquiry.client_name, email: inquiry.client_email, status: inquiry.status, amount: Number(inquiry.estimated_value), currency: 'EUR', date: inquiry.created_at, record: inquiry })),
    quotes: quotes.map((quote) => ({ stage: 'quotes' as const, id: quote.id, title: quote.quote_number, name: quote.client_name, email: quote.client_email ?? '', status: quote.status, amount: Number(quote.total_amount), currency: quote.currency, date: quote.valid_until ?? quote.created_at, record: quote })),
    orders: orders.map((order) => ({ stage: 'orders' as const, id: order.id, title: order.title, name: order.client_name, email: order.client_email ?? '', status: order.status, amount: Number(order.total_amount ?? order.amount), currency: order.currency, date: order.delivery_deadline ?? order.due_date, record: order })),
    invoices: invoices.map((invoice) => ({ stage: 'invoices' as const, id: invoice.id, title: invoice.invoice_number, name: invoice.client_name, email: invoice.client_email ?? '', status: invoice.status, amount: Number(invoice.total_amount), currency: invoice.currency, date: invoice.due_at ?? invoice.issued_at ?? invoice.created_at, record: invoice })),
  }), [inquiries, quotes, orders, invoices])

  const detail = selected ? cards[selected.stage].find((card) => card.id === selected.id)?.record ?? null : null

  const moveCard = async (drag: DraggedCard, target: PipelineStage) => {
    if (drag.stage === target) return
    setError('')
    const order = lanes.findIndex((lane) => lane.id === drag.stage)
    const destination = lanes.findIndex((lane) => lane.id === target)
    if (destination !== order + 1) {
      setError('Karty možno presúvať iba do nasledujúcej fázy O2C.')
      return
    }
    if (drag.stage === 'inquiries') {
      const inquiry = inquiries.find((item) => item.id === drag.id)
      if (inquiry) onConvertInquiry(inquiry)
      return
    }
    if (drag.stage === 'quotes') {
      const quote = quotes.find((item) => item.id === drag.id)
      if (!quote) return
      if (quote.status !== 'accepted') {
        setError('Do produkcie možno presunúť iba prijatú cenovú ponuku. Najprv ju otvorte a schváľte.')
        setSelected({ stage: 'quotes', id: quote.id })
        return
      }
      await onCreateOrder(quote)
      return
    }
    if (drag.stage === 'orders') {
      const selectedOrder = orders.find((item) => item.id === drag.id)
      if (!selectedOrder) return
      if (selectedOrder.status !== 'delivered') {
        setError('Faktúru možno vytvoriť až po označení zákazky ako dodanej.')
        setSelected({ stage: 'orders', id: selectedOrder.id })
        return
      }
      onCreateInvoice(selectedOrder)
    }
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>, target: PipelineStage) => {
    event.preventDefault()
    if (dragged) void moveCard(dragged, target)
    setDragged(null)
  }

  const updateInquiry = async (inquiry: Inquiry, status: InquiryStatus) => {
    if (mode === 'demo') {
      const next = inquiries.map((item) => item.id === inquiry.id ? { ...item, status } : item)
      setInquiries(next)
      localStorage.setItem(inquiryStorage, JSON.stringify(next))
      return
    }
    if (!supabase || !workspaceId) return
    const { error: updateError } = await supabase.from('inquiries').update({ status }).eq('id', inquiry.id).eq('workspace_id', workspaceId)
    if (updateError) setError(updateError.message)
    else setInquiries((current) => current.map((item) => item.id === inquiry.id ? { ...item, status } : item))
  }

  const updateQuote = async (quote: Quote, status: QuoteStatus) => {
    if (mode === 'demo') {
      const next = quotes.map((item) => item.id === quote.id ? { ...item, status } : item)
      setQuotes(next)
      localStorage.setItem(quoteStorage, JSON.stringify(next))
      return true
    }
    if (!supabase || !workspaceId) return false
    const { error: updateError } = await supabase.from('quotes').update({ status }).eq('id', quote.id).eq('workspace_id', workspaceId)
    if (updateError) {
      setError(updateError.message)
      return false
    }
    setQuotes((current) => current.map((item) => item.id === quote.id ? { ...item, status } : item))
    return true
  }

  const markInvoicePaid = async (invoice: Invoice) => {
    const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0)
    const balance = Math.max(invoice.total_amount - paid, 0)
    if (balance <= 0) return
    if (mode === 'demo') {
      const payment = { id: crypto.randomUUID(), amount: balance, currency: invoice.currency, paid_at: new Date().toISOString(), reference: 'Manuálne označenie', idempotency_key: crypto.randomUUID() }
      const next = invoices.map((item) => item.id === invoice.id ? { ...item, payments: [...item.payments, payment], status: 'paid' as InvoiceStatus, paid_at: payment.paid_at } : item)
      setInvoices(next)
      localStorage.setItem(invoiceStorage, JSON.stringify(next))
      setSelected(null)
      return
    }
    if (!supabase || !workspaceId) return
    const { error: paymentError } = await supabase.rpc('register_invoice_payment', {
      p_workspace_id: workspaceId, p_invoice_id: invoice.id, p_amount: balance,
      p_paid_at: new Date().toISOString(), p_reference: 'Manuálne označenie', p_idempotency_key: crypto.randomUUID(),
    })
    if (paymentError) setError(paymentError.message)
    else setRefresh((value) => value + 1)
  }

  return (
    <section className="mx-auto max-w-[1600px] px-5 pb-10 pt-7 sm:px-8 sm:pt-9">
      <div className="enter flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[1px] text-[#7d8780]"><ArrowRight size={14} className="text-[#789951]"/> Order-to-Cash · prehľad</p>
          <h2 className="font-display text-xl font-semibold">Celý proces na jednom mieste</h2>
        </div>
        <span className="text-xs text-[#89938c]">Dopyt → ponuka → výroba → úhrada</span>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-[#f1c6ba] bg-[#fff4ef] px-4 py-3 text-sm text-[#954b3c]">{error}<button onClick={() => setError('')} className="ml-3 font-semibold underline">Zavrieť</button></p>}

      <div className="board-scroll -mx-5 mt-5 flex items-start gap-3 overflow-x-auto px-5 pb-4 sm:-mx-8 sm:gap-4 sm:px-8">
        {lanes.map((lane) => {
          const laneCards = cards[lane.id]
          const laneValue = laneValueLabel(laneCards)
          return <div key={lane.id} onDragOver={(event) => event.preventDefault()} onDrop={(event) => handleDrop(event, lane.id)} className={`min-h-[520px] w-[320px] shrink-0 rounded-lg border border-[#e3e6df] p-3 ${lane.tone}`}>
            <div className="flex items-start justify-between gap-2 px-0.5">
              <div className="min-w-0"><div className="flex items-center gap-2"><span className={`h-2 w-2 shrink-0 rounded-full ${lane.color}`} /><h3 className="truncate text-xs font-bold">{lane.title}</h3><span className="grid h-[19px] min-w-[19px] place-items-center rounded-full bg-white px-1 text-[10px] font-semibold text-[#718078]">{laneCards.length}</span></div><p className="mt-1.5 text-[10px] text-[#89938c]">{lane.helper} · {laneValue}</p></div>
              <button onClick={() => onNew(lane.id)} aria-label={newButtonLabel(lane.id)} className="flex h-8 shrink-0 items-center gap-1 rounded-md bg-white px-2 text-[10px] font-semibold text-[#60764e] hover:bg-[#f8faf5]"><Plus size={13}/>{newButtonLabel(lane.id).replace('+ ', '')}</button>
            </div>
            <div className="mt-3 space-y-2.5">
              {laneCards.map((card) => <PipelineCard key={card.id} stage={lane.id} record={card.record} onOpen={() => setSelected({ stage: lane.id, id: card.id })} onDragStart={() => setDragged({ stage: lane.id, id: card.id })} onDragEnd={() => setDragged(null)} onMarkPaid={lane.id === 'invoices' ? () => void markInvoicePaid(card.record as Invoice) : undefined}/>) }
              {loading && <div className="grid min-h-[90px] place-items-center rounded-lg border border-dashed border-[#d6dbd3] bg-white/45 text-xs text-[#9aa29c]">Načítavam…</div>}
              {!loading && laneCards.length === 0 && <div className="grid min-h-[110px] place-items-center rounded-lg border border-dashed border-[#d6dbd3] bg-white/45 text-xs text-[#9aa29c]">Sem presuňte záznam</div>}
            </div>
          </div>
        })}
      </div>

      {selected && detail && <PipelineDetail stage={selected.stage} record={detail} onClose={() => setSelected(null)} onInquiryStatus={updateInquiry} onQuoteStatus={updateQuote} onMoveOrder={onMoveOrder} onConvertInquiry={onConvertInquiry} onCreateOrder={onCreateOrder} onCreateInvoice={onCreateInvoice} onMarkPaid={markInvoicePaid}/ >}
    </section>
  )
}

type CardRecord = Inquiry | Quote | Order | Invoice
type CardSummary = { stage: PipelineStage; id: string; title: string; name: string; email: string; status: string; amount: number; currency: string; date: string | null; record: CardRecord }

function PipelineCard({stage,record,onOpen,onDragStart,onDragEnd,onMarkPaid}:{stage:PipelineStage;record:CardRecord;onOpen:()=>void;onDragStart:()=>void;onDragEnd:()=>void;onMarkPaid?:()=>void}){
  const summary=cardSummary(stage,record)
  return <article draggable onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={onOpen} className="group cursor-grab rounded-lg border border-[#e5e8e2] bg-white p-3.5 shadow-[0_2px_5px_rgba(21,37,31,.025)] transition hover:-translate-y-0.5 hover:border-[#cdd7c4] hover:shadow-[0_8px_20px_rgba(21,37,31,.07)] active:cursor-grabbing">
    <div className="flex items-start justify-between gap-2"><span className="truncate rounded bg-[#f0f3ed] px-1.5 py-1 text-[9px] font-bold tracking-[.3px] text-[#50634d]">{stage==='inquiries'?'Dopyt':summary.title}</span><StageBadge stage={stage} status={summary.status}/></div>
    <h4 className="mt-3 line-clamp-2 text-[13px] font-semibold leading-[1.4] text-[#27342f]">{stage==='inquiries'?summary.title:summary.name}</h4>
    <p className="mt-1 truncate text-[11px] text-[#8a948d]">{stage==='inquiries'?summary.name:stage==='orders'?(record as Order).client_name:summary.email}</p>
    {stage==='orders'&&<p className="mt-2 flex items-center gap-1.5 text-[10px] text-[#87928a]"><Factory size={12}/>{(record as Order).supplier_name||'Bez subdodávateľa'}</p>}
    {stage==='invoices'&&<p className="mt-2 text-[10px] text-[#87928a]">Uhradené {formatCurrency(invoicePaid(record as Invoice))} · zostatok {formatCurrency(invoiceBalance(record as Invoice))}</p>}
    <div className="mt-3 flex items-end justify-between gap-2 border-t border-[#f0f1ee] pt-2.5"><span className="text-[13px] font-semibold tabular-nums">{formatCurrency(summary.amount,summary.currency)}</span><span className="flex items-center gap-1 text-[10px] text-[#87928a]"><CalendarDays size={12}/>{summary.date?formatDate(summary.date):'Bez termínu'}</span></div>
    {stage==='invoices'&&onMarkPaid&&['issued','overdue'].includes((record as Invoice).status)&&invoiceBalance(record as Invoice)>0&&<button onClick={(event)=>{event.stopPropagation();onMarkPaid()}} className="mt-3 flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-[#eaf2e4] text-[10px] font-semibold text-[#557441] hover:bg-[#dfebd5]"><Check size={13}/>Označiť ako uhradené</button>}
  </article>
}

function PipelineDetail({stage,record,onClose,onInquiryStatus,onQuoteStatus,onMoveOrder,onConvertInquiry,onCreateOrder,onCreateInvoice,onMarkPaid}:{stage:PipelineStage;record:CardRecord;onClose:()=>void;onInquiryStatus:(item:Inquiry,status:InquiryStatus)=>void;onQuoteStatus:(item:Quote,status:QuoteStatus)=>Promise<boolean>|boolean;onMoveOrder:(id:string,status:ProductionStatus)=>Promise<void>|void;onConvertInquiry:(item:Inquiry)=>void;onCreateOrder:(item:Quote)=>Promise<string|null>;onCreateInvoice:(item:Order)=>void;onMarkPaid:(item:Invoice)=>Promise<void>}){
  const title=stage==='inquiries'?(record as Inquiry).subject:stage==='quotes'?(record as Quote).client_name:stage==='orders'?(record as Order).title:(record as Invoice).client_name
  const [busy,setBusy]=useState(false)
  const run=async(action:()=>Promise<unknown>)=>{setBusy(true);await action();setBusy(false)}
  return <div className="fixed inset-0 z-40 bg-[#12201d]/35 backdrop-blur-[1px]" onMouseDown={(event)=>{if(event.target===event.currentTarget)onClose()}}>
    <aside role="dialog" aria-modal="true" aria-labelledby="pipeline-detail-title" className="enter absolute inset-y-0 right-0 flex w-full max-w-[620px] flex-col overflow-y-auto bg-[#fbfcf9] shadow-[-20px_0_60px_rgba(12,28,23,.16)]">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#e5e8e2] bg-[#fbfcf9]/95 px-5 py-4 backdrop-blur sm:px-7"><div><p className="text-[10px] font-bold uppercase tracking-[1px] text-[#849087]">{stageLabel(stage)}</p><p className="mt-1 text-xs text-[#89938c]">{cardSummary(stage,record).title}</p></div><button onClick={onClose} aria-label="Zavrieť detail" className="rounded-md p-2 text-[#76827a] hover:bg-[#eef1eb]"><X size={18}/></button></header>
      <div className="flex-1 px-5 py-6 sm:px-7"><h2 id="pipeline-detail-title" className="font-display text-2xl font-semibold leading-tight text-[#1e2b26]">{title}</h2>
        {stage==='inquiries'&&<InquiryDetail record={record as Inquiry} onChange={onInquiryStatus} onConvert={onConvertInquiry}/>}
        {stage==='quotes'&&<QuotePipelineDetail record={record as Quote} busy={busy} onStatus={(status)=>onQuoteStatus(record as Quote,status)} onApproveAndCreateOrder={async()=>{setBusy(true);const quote=record as Quote;if(quote.status==='sent'&&!await onQuoteStatus(quote,'accepted')){setBusy(false);return}await onCreateOrder(quote);setBusy(false)}}/>}
        {stage==='orders'&&<OrderPipelineDetail record={record as Order} busy={busy} onStatus={(status)=>onMoveOrder((record as Order).id,status)} onCreateInvoice={()=>onCreateInvoice(record as Order)}/>}
        {stage==='invoices'&&<InvoicePipelineDetail record={record as Invoice} busy={busy} onMarkPaid={()=>void run(()=>onMarkPaid(record as Invoice))}/>}
      </div>
    </aside>
  </div>
}

function InquiryDetail({record,onChange,onConvert}:{record:Inquiry;onChange:(item:Inquiry,status:InquiryStatus)=>void;onConvert:(item:Inquiry)=>void}){
  return <div className="mt-5 space-y-4"><StageBadge stage="inquiries" status={record.status}/><div className="grid grid-cols-2 gap-3"><Info label="Klient" value={record.client_name}/><Info label="Odhad" value={formatCurrency(record.estimated_value)}/></div><a href={`mailto:${record.client_email}`} className="flex items-center gap-2 rounded-lg border border-[#e4e8e1] bg-white p-3 text-xs text-[#58744a]"><Mail size={14}/>{record.client_email}</a><div><p className="text-[10px] font-bold uppercase tracking-[.7px] text-[#849087]">Text dopytu</p><p className="mt-2 whitespace-pre-wrap rounded-lg border border-[#e4e8e1] bg-white p-4 text-sm leading-6 text-[#536159]">{record.raw_text}</p></div><label className="block text-xs font-semibold text-[#435149]">Stav dopytu<select value={record.status} onChange={(event)=>onChange(record,event.target.value as InquiryStatus)} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] bg-white px-3 text-sm"><option value="new">Nový</option><option value="in_review">V riešení</option><option value="quoted">Nacenený</option><option value="rejected">Zamietnutý</option></select></label><button onClick={()=>onConvert(record)} disabled={record.status==='rejected'} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#172523] text-sm font-semibold text-white disabled:opacity-50"><FilePlus2 size={16}/>Preklopiť na Cenovú ponuku</button></div>
}

function QuotePipelineDetail({record,busy,onStatus,onApproveAndCreateOrder}:{record:Quote;busy:boolean;onStatus:(status:QuoteStatus)=>void|boolean|Promise<boolean>;onApproveAndCreateOrder:()=>void}){
  const margin=quoteMargin(record.items)
  return <div className="mt-5 space-y-4"><div className="flex items-center justify-between"><StageBadge stage="quotes" status={record.status}/><span className="text-xs font-bold text-[#718078]">{record.quote_number}</span></div><div className="overflow-hidden rounded-lg border border-[#e4e8e1] bg-white"><div className="grid grid-cols-[1fr_45px_72px_72px_42px] gap-2 border-b border-[#edf0eb] bg-[#fafbf8] px-3 py-2 text-[9px] font-bold uppercase text-[#8a948d]"><span>Položka</span><span>Ks</span><span>Náklad</span><span>Predaj</span><span>DPH</span></div>{record.items.map(item=><div key={item.id} className="grid grid-cols-[1fr_45px_72px_72px_42px] gap-2 border-b border-[#edf0eb] px-3 py-3 last:border-0 text-xs"><span>{item.description}</span><span>{item.quantity}</span><span>{item.unit_cost===null?'—':formatCurrency(item.unit_cost,record.currency)}</span><span>{formatCurrency(item.unit_price,record.currency)}</span><span>{item.tax_rate}%</span></div>)}</div><div className="flex justify-between rounded-lg border border-[#e5eadf] bg-[#f5f7f2] p-3 text-sm"><span>Marža</span><strong>{margin===null?'Nedostupná':`${formatCurrency(margin.profit,record.currency)} · ${margin.percent.toFixed(1)} %`}</strong></div><div className="flex justify-between rounded-lg bg-white p-3 text-xs"><span>Celkom s DPH</span><strong>{formatCurrency(record.total_amount,record.currency)}</strong></div><label className="block text-xs font-semibold text-[#435149]">Stav ponuky<select value={record.status} onChange={(event)=>void onStatus(event.target.value as QuoteStatus)} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] bg-white px-3 text-sm"><option value="draft">Koncept</option><option value="sent">Odoslaná</option><option value="accepted">Prijatá</option><option value="declined">Odmietnutá</option></select></label>{['sent','accepted'].includes(record.status)&&<button disabled={busy} onClick={onApproveAndCreateOrder} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#172523] text-sm font-semibold text-white disabled:opacity-60"><Check size={16}/>{busy?'Schvaľujem…':'Schváliť a vytvoriť Zákazku'}</button>}</div>
}

function OrderPipelineDetail({record,busy,onStatus,onCreateInvoice}:{record:Order;busy:boolean;onStatus:(status:ProductionStatus)=>void;onCreateInvoice:()=>void}){
  return <div className="mt-5 space-y-4"><StageBadge stage="orders" status={record.status}/><div className="grid grid-cols-2 gap-3"><Info label="Klient" value={record.client_name}/><Info label="Hodnota" value={formatCurrency(record.total_amount??record.amount)}/><Info label="Subdodávateľ" value={record.supplier_name||'Nepriradený'}/><Info label="Termín" value={record.delivery_deadline??record.due_date??'Bez termínu'}/></div>{record.internal_notes&&<p className="whitespace-pre-wrap rounded-lg border border-[#e4e8e1] bg-white p-4 text-sm leading-6 text-[#536159]">{record.internal_notes}</p>}<label className="block text-xs font-semibold text-[#435149]">Stav zákazky<select value={record.status} onChange={(event)=>onStatus(event.target.value as ProductionStatus)} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] bg-white px-3 text-sm"><option value="pending">Čaká na štart</option><option value="in_production">Vo výrobe</option><option value="ready_for_delivery">Pripravené na expedíciu</option><option value="delivered">Dodané</option></select></label>{record.status==='delivered'&&<button disabled={busy} onClick={onCreateInvoice} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#172523] text-sm font-semibold text-white disabled:opacity-60"><FileText size={16}/>{busy?'Otváram koncept…':'Vystaviť faktúru'}</button>}</div>
}

function InvoicePipelineDetail({record,busy,onMarkPaid}:{record:Invoice;busy:boolean;onMarkPaid:()=>void}){
  const paid=record.payments.reduce((sum,payment)=>sum+payment.amount,0)
  const balance=Math.max(record.total_amount-paid,0)
  return <div className="mt-5 space-y-4"><StageBadge stage="invoices" status={record.status}/><div className="grid grid-cols-2 gap-3"><Info label="Klient" value={record.client_name}/><Info label="Zákazka" value={record.order_number??'Samostatná faktúra'}/><Info label="Zostatok" value={formatCurrency(balance,record.currency)}/><Info label="Splatnosť" value={record.due_at?formatDate(record.due_at):'Bez termínu'}/></div><div className="rounded-lg border border-[#e4e8e1] bg-white p-3 text-xs">Variabilný symbol: <strong>{record.invoice_number}</strong></div><div className="space-y-2">{record.payments.map(payment=><div key={payment.id} className="flex justify-between rounded-lg border border-[#e4e8e1] bg-white p-3 text-xs"><span>{payment.reference||'Platba'} · {formatDate(payment.paid_at)}</span><strong>{formatCurrency(payment.amount,record.currency)}</strong></div>)}</div>{['issued','overdue'].includes(record.status)&&balance>0&&<button disabled={busy} onClick={onMarkPaid} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#172523] text-sm font-semibold text-white disabled:opacity-60"><Check size={16}/>{busy?'Ukladám platbu…':'Označiť ako uhradené'}</button>}</div>
}

function StageBadge({stage,status}:{stage:PipelineStage;status:string}){const labels:Record<PipelineStage,Record<string,string>>={inquiries:{new:'Nový',in_review:'V riešení',quoted:'Nacenený',rejected:'Zamietnutý'},quotes:{draft:'Koncept',sent:'Odoslaná',accepted:'Prijatá',declined:'Odmietnutá'},orders:{pending:'Čaká na štart',in_production:'Vo výrobe',ready_for_delivery:'Pripravené na expedíciu',delivered:'Dodané',cancelled:'Zrušená'},invoices:{draft:'Koncept',issued:'Vystavená',paid:'Uhradená',overdue:'Po splatnosti',cancelled:'Zrušená'}};return<span className="inline-flex items-center rounded-full bg-[#f0f3ed] px-2 py-1 text-[9px] font-semibold text-[#61744f]">{labels[stage][status]??status}</span>}
function Info({label,value}:{label:string;value:string}){return <div className="rounded-lg border border-[#e4e8e1] bg-white p-3"><p className="text-[9px] font-semibold uppercase text-[#929c94]">{label}</p><p className="mt-1 text-xs font-semibold text-[#34423a]">{value}</p></div>}
function cardSummary(stage:PipelineStage,record:CardRecord):CardSummary{if(stage==='inquiries'){const item=record as Inquiry;return{stage,id:item.id,title:item.subject,name:item.client_name,email:item.client_email,status:item.status,amount:item.estimated_value,currency:'EUR',date:item.created_at,record:item}}if(stage==='quotes'){const item=record as Quote;return{stage,id:item.id,title:item.quote_number,name:item.client_name,email:item.client_email??'',status:item.status,amount:item.total_amount,currency:item.currency,date:item.valid_until??item.created_at,record:item}}if(stage==='orders'){const item=record as Order;return{stage,id:item.id,title:item.order_number,name:item.title,email:item.client_name,status:item.status,amount:item.total_amount??item.amount,currency:item.currency,date:item.delivery_deadline??item.due_date,record:item}}const item=record as Invoice;return{stage,id:item.id,title:item.invoice_number,name:item.client_name,email:item.client_email??'',status:item.status,amount:item.total_amount,currency:item.currency,date:item.due_at??item.issued_at??item.created_at,record:item}}
function mergeDemoData<T extends {id:string}>(defaults:T[],storageKey:string){try{const saved=localStorage.getItem(storageKey);if(!saved)return defaults;const stored=JSON.parse(saved) as T[];const map=new Map(stored.map(item=>[item.id,item]));const ids=new Set(defaults.map(item=>item.id));return[...defaults.map(item=>({...item,...map.get(item.id)})),...stored.filter(item=>!ids.has(item.id))]}catch{return defaults}}
function groupInvoiceRows<T extends {invoice_id:string}>(rows:T[]){const map=new Map<string,T[]>();for(const row of rows)map.set(row.invoice_id,[...(map.get(row.invoice_id)??[]),row]);return map}
function effectiveInvoiceStatus(status:InvoiceStatus,dueAt:string|null,total:number,payments:Invoice['payments']){const paid=payments.reduce((sum,payment)=>sum+Number(payment.amount),0);return status==='issued'&&dueAt&&new Date(dueAt)<new Date()&&paid<total?'overdue':status}
function invoicePaid(invoice:Invoice){return invoice.payments.reduce((sum,payment)=>sum+payment.amount,0)}
function invoiceBalance(invoice:Invoice){return Math.max(invoice.total_amount-invoicePaid(invoice),0)}
function quoteMargin(items:Quote['items']){if(items.some(item=>item.unit_cost===null))return null;const sales=items.reduce((sum,item)=>sum+item.quantity*item.unit_price,0);const cost=items.reduce((sum,item)=>sum+item.quantity*(item.unit_cost??0),0);return{profit:sales-cost,percent:sales>0?(sales-cost)/sales*100:0}}
function laneValueLabel(cards:CardSummary[]){if(!cards.length)return'Bez záznamov';const currencies=[...new Set(cards.map(card=>card.currency))];if(currencies.length>1)return`Viac mien (${currencies.join(', ')})`;return formatCurrency(cards.reduce((sum,card)=>sum+card.amount,0),currencies[0])}
function newButtonLabel(stage:PipelineStage){return stage==='inquiries'?'+ Nový dopyt':stage==='quotes'?'+ Nová cenová ponuka':stage==='orders'?'+ Nová zákazka':'+ Nová faktúra'}
function stageLabel(stage:PipelineStage){return lanes.find(lane=>lane.id===stage)?.title??stage}
function formatCurrency(value:number,currency='EUR'){return new Intl.NumberFormat('sk-SK',{style:'currency',currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(value)}
function formatDate(value:string){const date=value.length===10?new Date(`${value}T12:00:00`):new Date(value);return new Intl.DateTimeFormat('sk-SK',{day:'numeric',month:'short',year:'numeric'}).format(date)}