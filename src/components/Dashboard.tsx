import { useEffect, useState, type ReactNode } from 'react'
import {
  Activity, ArrowDownRight, ArrowUpRight, BadgeEuro, Bell, CalendarDays,
  Check, ChevronDown, CircleHelp, Clock3, FileText, LayoutDashboard,
  Factory, Inbox, LogOut, MoreHorizontal, Plus, Sparkles,
} from 'lucide-react'
import type { Inquiry, Order, OrderStatus, Quote } from '../types'
import { supabase } from '../lib/supabase'
import InquiryScreen from './InquiryScreen'
import QuotesScreen from './QuotesScreen'
import ProductionScreen, { type ProductionOrderDraft } from './ProductionScreen'
import InvoicesScreen, { type InvoiceOrderSeed } from './InvoicesScreen'
import O2CPipelineBoard, { type PipelineStage } from './O2CPipelineBoard'

type Props = {
  mode: 'demo' | 'supabase'
  workspaceId?: string
  workspaceName: string
  userEmail?: string
  onSignOut?: () => void
}

const DEMO_KEY = 'o2c-studio-orders-v1'
const accents = ['#c8e2ff', '#f7d7bd', '#d9d4ff', '#c9eed9', '#ffe2a8', '#f7cbd5']
const dateAfter = (days: number) => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString().slice(0, 10)
}

const demoOrders: Order[] = [
  { id: 'demo-1', order_number: 'ORD-2408', title: 'Letná kampaň · launch', client_name: 'Northstar Coffee', status: 'in_production', amount: 4850, currency: 'EUR', due_date: dateAfter(3), assignee: 'MK', accent: accents[0] },
  { id: 'demo-2', order_number: 'ORD-2407', title: 'Brand refresh & guidelines', client_name: 'Atelier Forma', status: 'ready_for_delivery', amount: 7200, currency: 'EUR', due_date: dateAfter(1), assignee: 'LV', accent: accents[1] },
  { id: 'demo-3', order_number: 'ORD-2406', title: 'Social content · Q3', client_name: 'Vela Skincare', status: 'pending', amount: 2650, currency: 'EUR', due_date: dateAfter(8), assignee: 'AP', accent: accents[2] },
  { id: 'demo-4', order_number: 'ORD-2405', title: 'OOH media & creative', client_name: 'Kinetik', status: 'in_production', amount: 9300, currency: 'EUR', due_date: dateAfter(5), assignee: 'MK', accent: accents[3] },
  { id: 'demo-5', order_number: 'ORD-2404', title: 'Product photography', client_name: 'Morrow Objects', status: 'delivered', amount: 1850, currency: 'EUR', due_date: dateAfter(-2), assignee: 'TN', accent: accents[4] },
  { id: 'demo-6', order_number: 'ORD-2403', title: 'Campaign landing page', client_name: 'Goodwell Health', status: 'ready_for_delivery', amount: 3400, currency: 'EUR', due_date: dateAfter(2), assignee: 'LV', accent: accents[5] },
  { id: 'demo-7', order_number: 'ORD-2402', title: 'Packaging system', client_name: 'Fjord & Field', status: 'pending', amount: 5600, currency: 'EUR', due_date: dateAfter(12), assignee: 'AP', accent: accents[0] },
  { id: 'demo-8', order_number: 'ORD-2401', title: 'Q2 performance creative', client_name: 'Northstar Coffee', status: 'delivered', amount: 4100, currency: 'EUR', due_date: dateAfter(-6), assignee: 'TN', accent: accents[3] },
]
const todayLabel = new Intl.DateTimeFormat('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())

type DbOrder = Omit<Order, 'client_name' | 'assignee' | 'accent'> & { client_id: string | null; client_name?: string | null; assigned_to: string | null }
type DbClient = { id: string; name: string }

export default function Dashboard({ mode, workspaceId, workspaceName, userEmail, onSignOut }: Props) {
  const [activeView, setActiveView] = useState<'overview' | 'inquiries' | 'quotes' | 'production' | 'invoices'>('overview')
  const [inquiryQuoteSeed, setInquiryQuoteSeed] = useState<Inquiry | null>(null)
  const [invoiceOrderSeed, setInvoiceOrderSeed] = useState<InvoiceOrderSeed | null>(null)
  const [requestedCreate, setRequestedCreate] = useState<PipelineStage | null>(null)
  const [orders, setOrders] = useState<Order[]>(demoOrders)
  const [notice, setNotice] = useState('')
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    const client = supabase
    if (mode === 'demo') {
      try {
        const saved = localStorage.getItem(DEMO_KEY)
        if (saved) {
          const normalized = (JSON.parse(saved) as Order[]).map(normalizeOrder)
          setOrders(normalized)
          localStorage.setItem(DEMO_KEY, JSON.stringify(normalized))
        }
      } catch {
        localStorage.removeItem(DEMO_KEY)
      }
      return
    }
    if (!client || !workspaceId) return
    let active = true

    const loadOrders = async () => {
      const [orderResult, clientResult] = await Promise.all([
        client.from('orders')
          .select('id, order_number, title, status, amount, total_amount, currency, due_date, delivery_deadline, client_id, client_name, client_email, supplier_name, internal_notes, assigned_to')
          .eq('workspace_id', workspaceId)
          .order('created_at', { ascending: false }),
        client.from('clients').select('id, name').eq('workspace_id', workspaceId),
      ])
      if (!active) return
      if (orderResult.error || clientResult.error) {
        setLoadError(orderResult.error?.message ?? clientResult.error?.message ?? 'Údaje sa nepodarilo načítať.')
        return
      }
      const clientNames = new Map((clientResult.data as DbClient[]).map((client) => [client.id, client.name]))
      setOrders((orderResult.data as unknown as DbOrder[]).map((order, index) => ({
        ...order,
        status: normalizeOrderStatus(order.status),
        amount: Number(order.amount ?? order.total_amount ?? 0),
        total_amount: Number(order.total_amount ?? order.amount ?? 0),
        client_name: order.client_name || (order.client_id ? clientNames.get(order.client_id) ?? 'Klient' : 'Nepriradený klient'),
        delivery_deadline: order.delivery_deadline ?? order.due_date,
        assignee: '',
        accent: accents[index % accents.length],
      })))
    }

    void loadOrders()
    return () => { active = false }
  }, [mode, workspaceId])

  const activeOrders = orders.filter((order) => !['delivered', 'cancelled'].includes(order.status))
  const pipelineValue = activeOrders.reduce((total, order) => total + order.amount, 0)
  const completedOrders = orders.filter((order) => order.status === 'delivered').length
  const reviewOrders = orders.filter((order) => order.status === 'ready_for_delivery').length

  const moveOrder = async (id: string, status: OrderStatus) => {
    const existing = orders.find((order) => order.id === id)
    if (!existing || existing.status === status) return
    setNotice('')
    setOrders((current) => {
      const next = current.map((order) => order.id === id ? { ...order, status } : order)
      if (mode === 'demo') localStorage.setItem(DEMO_KEY, JSON.stringify(next))
      return next
    })
    if (mode === 'supabase' && supabase && workspaceId) {
      const { error } = await supabase.from('orders').update({ status })
        .eq('id', id).eq('workspace_id', workspaceId)
      if (error) {
        setOrders((current) => current.map((order) => order.id === id ? { ...order, status: existing.status } : order))
        setNotice(`Stav sa nepodarilo uložiť: ${error.message}`)
      }
    }
  }

  const createProductionOrder = async (draft: ProductionOrderDraft) => {
    setNotice('')
    const orderNumber = `ORD-${new Date().getFullYear()}-${crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`
    let order: Order = {
      id: crypto.randomUUID(),
      order_number: orderNumber,
      title: draft.title,
      client_name: draft.client_name,
      client_email: draft.client_email,
      status: 'pending',
      amount: draft.total_amount,
      total_amount: draft.total_amount,
      currency: 'EUR',
      due_date: draft.delivery_deadline,
      delivery_deadline: draft.delivery_deadline,
      supplier_name: draft.supplier_name,
      internal_notes: draft.internal_notes,
      assignee: '',
      accent: accents[orders.length % accents.length],
    }

    if (mode === 'supabase' && supabase && workspaceId) {
      const { data, error } = await supabase.rpc('create_order', {
        target_workspace_id: workspaceId,
        order_title: draft.title,
        client_name: draft.client_name,
        order_number: orderNumber,
        order_amount: draft.total_amount,
        order_due_date: draft.delivery_deadline,
        order_client_email: draft.client_email,
      })
      const result = (data as { order_id: string; client_id: string }[] | null)?.[0]
      if (error || !result) {
        setNotice(`Zákazku sa nepodarilo uložiť: ${error?.message ?? 'neznáma chyba'}`)
        return false
      }
      order = { ...order, id: result.order_id, client_id: result.client_id }
    }

    const next = [order, ...orders]
    setOrders(next)
    if (mode === 'demo') localStorage.setItem(DEMO_KEY, JSON.stringify(next))
    return true
  }

  const updateProductionDetails = async (id: string, values: Pick<ProductionOrderDraft, 'supplier_name' | 'internal_notes'>) => {
    const existing = orders.find((order) => order.id === id)
    if (!existing) return false
    setNotice('')
    const next = orders.map((order) => order.id === id ? { ...order, ...values } : order)
    setOrders(next)
    if (mode === 'demo') localStorage.setItem(DEMO_KEY, JSON.stringify(next))
    if (mode === 'supabase' && supabase && workspaceId) {
      const { error } = await supabase.from('orders').update({
        supplier_name: values.supplier_name || null,
        internal_notes: values.internal_notes || null,
      }).eq('id', id).eq('workspace_id', workspaceId)
      if (error) {
        setOrders((current) => current.map((order) => order.id === id ? existing : order))
        setNotice(`Zmeny zákazky sa nepodarilo uložiť: ${error.message}`)
        return false
      }
    }
    return true
  }

  const requestCreate = (stage: PipelineStage) => {
    setNotice('')
    setInquiryQuoteSeed(null)
    setInvoiceOrderSeed(null)
    setRequestedCreate(stage)
    setActiveView(stage === 'inquiries' ? 'inquiries' : stage === 'quotes' ? 'quotes' : stage === 'orders' ? 'production' : 'invoices')
  }

  const consumeCreateRequest = () => setRequestedCreate(null)

  const openQuoteFromInquiry = (inquiry: Inquiry) => {
    setNotice('')
    setRequestedCreate(null)
    setInvoiceOrderSeed(null)
    setInquiryQuoteSeed(inquiry)
    setActiveView('quotes')
  }

  const consumeInquiryQuoteSeed = () => setInquiryQuoteSeed(null)

  const createOrderFromQuote = async (quote: Quote): Promise<string | null> => {
    const existingOrder = orders.find((order) => order.quote_id === quote.id)
    if (existingOrder) {
      setActiveView('production')
      return existingOrder.id
    }
    setNotice('')
    const proposedNumber = `ORD-${new Date().getFullYear()}-${crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`
    let orderId: string = crypto.randomUUID()
    let orderNumber = proposedNumber

    if (mode === 'supabase' && supabase && workspaceId) {
      const { data, error } = await supabase.rpc('create_order_from_quote', {
        p_workspace_id: workspaceId,
        p_quote_id: quote.id,
        p_order_number: proposedNumber,
      })
      const result = (data as { order_id: string; created: boolean }[] | null)?.[0]
      if (error || !result) {
        setNotice(`Zákazku sa nepodarilo vytvoriť: ${error?.message ?? 'neznáma chyba'}`)
        return null
      }
      orderId = result.order_id
      const { data: existing, error: fetchError } = await supabase.from('orders')
        .select('order_number').eq('workspace_id', workspaceId).eq('id', orderId).single()
      if (fetchError || !existing) {
        setNotice(`Zákazka vznikla, ale nepodarilo sa načítať jej číslo: ${fetchError?.message ?? 'neznáma chyba'}`)
        return null
      }
      orderNumber = existing.order_number
    }

    const order: Order = {
      id: orderId, quote_id: quote.id, client_id: quote.client_id,
      order_number: orderNumber, title: quote.items[0]?.description || quote.quote_number,
      client_name: quote.client_name, client_email: quote.client_email,
      status: 'pending', amount: quote.total_amount, total_amount: quote.total_amount,
      currency: quote.currency, due_date: null, delivery_deadline: null,
      supplier_name: '', internal_notes: '', items: quote.items,
      assignee: '', accent: accents[orders.length % accents.length],
    }
    setOrders((current) => current.some((item) => item.id === order.id) ? current : [order, ...current])
    if (mode === 'demo') {
      const currentOrders = JSON.parse(localStorage.getItem(DEMO_KEY) ?? '[]') as Order[]
      localStorage.setItem(DEMO_KEY, JSON.stringify(currentOrders.some((item) => item.quote_id === quote.id) ? currentOrders : [order, ...currentOrders]))
    }
    setActiveView('production')
    return order.id
  }

  const openInvoiceFromOrder = (order: Order) => {
    setNotice('')
    if (order.status !== 'delivered') {
      setNotice('Faktúru možno vytvoriť až po dodaní zákazky.')
      return
    }
    setRequestedCreate(null)
    setInquiryQuoteSeed(null)
    setInvoiceOrderSeed({
      id: order.id,
      order_number: order.order_number,
      title: order.title,
      client_id: order.client_id ?? null,
      client_name: order.client_name,
      client_email: order.client_email ?? '',
      total_amount: order.total_amount ?? order.amount,
      amount: order.amount,
      currency: order.currency,
      quote_id: order.quote_id ?? null,
      items: order.items,
    })
    setActiveView('invoices')
  }

  const consumeInvoiceOrderSeed = () => setInvoiceOrderSeed(null)

  return (
    <div className="min-h-screen bg-[#f5f5f1] text-[#172523]">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[236px] flex-col bg-[#142321] px-4 py-5 text-white lg:flex">
        <a href="#top" className="flex items-center gap-3 px-2 font-display text-lg font-semibold">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#b7f36a] text-[#172523]">O.</span> O2C Studio
        </a>
        <div className="mt-9 rounded-lg border border-white/10 bg-white/[.04] px-3 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{workspaceName}</p>
              <p className="mt-1 text-[11px] text-white/45">Agentúrny priestor</p>
            </div>
            <ChevronDown size={15} className="shrink-0 text-white/45" />
          </div>
        </div>
        <p className="mb-2 mt-9 px-3 text-[10px] font-bold uppercase tracking-[1.2px] text-white/35">Pracovný priestor</p>
        <nav className="space-y-1">
          <a href="#overview" onClick={() => setActiveView('overview')} className={`flex h-10 items-center gap-3 rounded-md px-3 text-sm font-semibold transition ${activeView === 'overview' ? 'bg-[#b7f36a] text-[#172523]' : 'text-white/65 hover:bg-white/[.07] hover:text-white'}`}>
            <LayoutDashboard size={17} /> Prehľad
          </a>
          <a href="#orders" className="flex h-10 items-center gap-3 rounded-md px-3 text-sm text-white/65 transition hover:bg-white/[.07] hover:text-white">
            <Activity size={17} /> Zákazky <span className="ml-auto rounded bg-white/10 px-1.5 py-0.5 text-[10px]">{activeOrders.length}</span>
          </a>
          <button onClick={() => setActiveView('inquiries')} className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-semibold transition ${activeView === 'inquiries' ? 'bg-[#b7f36a] text-[#172523]' : 'text-white/65 hover:bg-white/[.07] hover:text-white'}`}>
            <Inbox size={17} /> Dopyty
          </button>
          <button onClick={() => setActiveView('quotes')} className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-semibold transition ${activeView === 'quotes' ? 'bg-[#b7f36a] text-[#172523]' : 'text-white/65 hover:bg-white/[.07] hover:text-white'}`}>
            <BadgeEuro size={17} /> Cenové ponuky
          </button>
          <button onClick={() => setActiveView('production')} className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-semibold transition ${activeView === 'production' ? 'bg-[#b7f36a] text-[#172523]' : 'text-white/65 hover:bg-white/[.07] hover:text-white'}`}>
            <Factory size={17} /> Produkcia
          </button>
          <button onClick={() => { setInvoiceOrderSeed(null); setActiveView('invoices') }} className={`flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-semibold transition ${activeView === 'invoices' ? 'bg-[#b7f36a] text-[#172523]' : 'text-white/65 hover:bg-white/[.07] hover:text-white'}`}>
            <FileText size={17} /> Fakturácia
          </button>
        </nav>
        <p className="mb-2 mt-8 px-3 text-[10px] font-bold uppercase tracking-[1.2px] text-white/35">O2C pipeline</p>
        <div className="mt-auto rounded-lg border border-white/10 bg-white/[.04] p-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#d8e5ce] text-[11px] font-bold text-[#28413a]">
              {(userEmail?.slice(0, 2) ?? 'OS').toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">{userEmail ?? 'O2C tím'}</p>
              <p className="mt-0.5 text-[10px] text-white/40">Workspace owner</p>
            </div>
            {onSignOut && <button onClick={onSignOut} title="Odhlásiť sa" className="rounded p-1.5 text-white/45 hover:bg-white/10 hover:text-white"><LogOut size={15} /></button>}
          </div>
        </div>
      </aside>

      <main id="top" className="min-w-0 lg:pl-[236px]">
        <header className="sticky top-0 z-10 flex h-[62px] items-center justify-between border-b border-[#e5e7e1] bg-[#f5f5f1]/95 px-5 backdrop-blur sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#142321] font-display text-sm font-bold text-[#b7f36a] lg:hidden">O.</span>
            <span className="truncate text-xs font-medium text-[#79827e]">{workspaceName}</span>
            <span className="text-[#c4cac3]">/</span>
            <span className="text-xs font-semibold">{activeView === 'inquiries' ? 'Dopyty' : activeView === 'quotes' ? 'Cenové ponuky' : activeView === 'production' ? 'Produkcia' : activeView === 'invoices' ? 'Fakturácia' : 'Dashboard'}</span>
            {mode === 'demo' && <span className="hidden rounded-full bg-[#e6efdc] px-2 py-1 text-[9px] font-bold uppercase tracking-[.7px] text-[#52743b] sm:inline-flex">Demo</span>}
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <span className="hidden items-center gap-1.5 text-xs text-[#79827e] md:flex"><span className="h-1.5 w-1.5 rounded-full bg-[#7bb85b]" />{mode === 'demo' ? 'Uložené v prehliadači' : 'Supabase pripojené'}</span>
            <span aria-label="Notifikácie" className="relative rounded-lg p-2 text-[#65716b]"><Bell size={17} /><span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#e58561]" /></span>
            <div className="grid h-8 w-8 place-items-center rounded-full bg-[#d8e5ce] text-[10px] font-bold text-[#28413a]">{(userEmail?.slice(0, 2) ?? 'OS').toUpperCase()}</div>
          </div>
        </header>

        <nav aria-label="Hlavná navigácia" className="flex items-center gap-1 overflow-x-auto border-b border-[#e5e7e1] px-5 py-2 lg:hidden">
          <button onClick={() => setActiveView('overview')} className={`flex h-8 items-center gap-2 rounded-md px-3 text-xs font-semibold ${activeView === 'overview' ? 'bg-[#e8efdf] text-[#3f5a2a]' : 'text-[#758078]'}`}><LayoutDashboard size={14} />Prehľad</button>
          <button onClick={() => setActiveView('inquiries')} className={`flex h-8 items-center gap-2 rounded-md px-3 text-xs font-semibold ${activeView === 'inquiries' ? 'bg-[#e8efdf] text-[#3f5a2a]' : 'text-[#758078]'}`}><Inbox size={14} />Dopyty</button>
          <button onClick={() => setActiveView('quotes')} className={`flex h-8 items-center gap-2 rounded-md px-3 text-xs font-semibold ${activeView === 'quotes' ? 'bg-[#e8efdf] text-[#3f5a2a]' : 'text-[#758078]'}`}><BadgeEuro size={14} />Ponuky</button>
          <button onClick={() => setActiveView('production')} className={`flex h-8 shrink-0 items-center gap-2 rounded-md px-3 text-xs font-semibold ${activeView === 'production' ? 'bg-[#e8efdf] text-[#3f5a2a]' : 'text-[#758078]'}`}><Factory size={14} />Produkcia</button>
          <button onClick={() => { setInvoiceOrderSeed(null); setActiveView('invoices') }} className={`flex h-8 shrink-0 items-center gap-2 rounded-md px-3 text-xs font-semibold ${activeView === 'invoices' ? 'bg-[#e8efdf] text-[#3f5a2a]' : 'text-[#758078]'}`}><FileText size={14} />Fakturácia</button>
        </nav>

        {activeView === 'inquiries' ? (
          <InquiryScreen mode={mode} workspaceId={workspaceId} startCreate={requestedCreate === 'inquiries'} onStartCreateConsumed={consumeCreateRequest} onCreateQuote={openQuoteFromInquiry} />
        ) : activeView === 'quotes' ? (
          <QuotesScreen mode={mode} workspaceId={workspaceId} inquirySeed={inquiryQuoteSeed} startCreate={requestedCreate === 'quotes'} onStartCreateConsumed={consumeCreateRequest} onInquirySeedConsumed={consumeInquiryQuoteSeed} onCreateOrder={createOrderFromQuote} />
        ) : activeView === 'production' ? (
          <ProductionScreen orders={orders} error={notice} onMove={moveOrder} onCreate={createProductionOrder} onUpdateDetails={updateProductionDetails} onIssueInvoice={openInvoiceFromOrder} startCreate={requestedCreate === 'orders'} onStartCreateConsumed={consumeCreateRequest} />
        ) : activeView === 'invoices' ? (
          <InvoicesScreen mode={mode} workspaceId={workspaceId} orderSeed={invoiceOrderSeed} startCreate={requestedCreate === 'invoices'} onStartCreateConsumed={consumeCreateRequest} onOrderSeedConsumed={consumeInvoiceOrderSeed} />
        ) : (
        <div id="overview" className="mx-auto max-w-[1600px] px-5 pb-10 pt-7 sm:px-8 sm:pt-9">
          <div className="enter flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[1.1px] text-[#7d8780]"><Sparkles size={13} className="text-[#789951]" /> {todayLabel} · pracovný prehľad</p>
              <h1 className="font-display text-[30px] font-semibold leading-tight sm:text-[34px]">Dobrý deň<span className="text-[#90b267]">.</span></h1>
              <p className="mt-1.5 text-sm text-[#79827e]">Tu je aktuálny prehľad vašich zákaziek.</p>
            </div>
            <div className="flex items-center gap-2">
              <span title="Pomoc" className="hidden h-10 w-10 items-center justify-center rounded-lg border border-[#dfe3dc] bg-white text-[#69746d] sm:flex"><CircleHelp size={17} /></span>
              <button onClick={() => requestCreate('inquiries')} className="flex h-10 items-center gap-2 rounded-lg bg-[#172523] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#28413a]"><Plus size={17} /> Nový dopyt</button>
            </div>
          </div>

          <section aria-label="Prehľad metrík" className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric icon={<BadgeEuro size={17} />} label="Hodnota pipeline" value={formatCurrency(pipelineValue)} detail={`${activeOrders.length} aktívnych zákaziek`} accent="lime" />
            <Metric icon={<Activity size={17} />} label="V produkcii" value={String(orders.filter((order) => order.status === 'in_production').length).padStart(2, '0')} detail="Aktívne zákazky" accent="cyan" trend={<ArrowUpRight size={14} />} />
            <Metric icon={<Clock3 size={17} />} label="Pripravené na expedíciu" value={String(reviewOrders).padStart(2, '0')} detail="Čaká na odoslanie" accent="amber" trend={<ArrowDownRight size={14} />} />
            <Metric icon={<Check size={17} />} label="Dodané" value={String(completedOrders).padStart(2, '0')} detail="Celkom v tomto prehľade" accent="green" />
          </section>

          {loadError && <p role="alert" className="mt-6 rounded-lg border border-[#f1c6ba] bg-[#fff4ef] px-4 py-3 text-sm text-[#954b3c]">Nepodarilo sa načítať zákazky: {loadError}</p>}
          {notice && <p role="status" className="mt-3 rounded-lg border border-[#f1c6ba] bg-[#fff4ef] px-4 py-3 text-sm text-[#954b3c]">{notice}</p>}
          <O2CPipelineBoard mode={mode} workspaceId={workspaceId} orders={orders} onNew={requestCreate} onConvertInquiry={openQuoteFromInquiry} onCreateOrder={createOrderFromQuote} onMoveOrder={moveOrder} onCreateInvoice={openInvoiceFromOrder} />

          <div className="mt-1 flex items-center justify-between border-t border-[#e4e7e0] pt-4 text-[10px] text-[#959e97]">
            <span className="flex items-center gap-1.5"><CalendarDays size={12} /> Aktualizované práve teraz</span>
            <span className="hidden sm:inline">O2C Studio · Order-to-Cash</span>
          </div>
        </div>
        )}
      </main>

    </div>
  )
}

function Metric({ icon, label, value, detail, accent, trend }: { icon: ReactNode; label: string; value: string; detail: string; accent: 'lime' | 'cyan' | 'amber' | 'green'; trend?: ReactNode }) {
  const backgrounds = { lime: 'bg-[#edf6e4] text-[#52743b]', cyan: 'bg-[#e0f2ef] text-[#3f8275]', amber: 'bg-[#fbefdc] text-[#a3732d]', green: 'bg-[#e3f0e2] text-[#4b8151]' }
  return (
    <article className="rounded-lg border border-[#e3e6df] bg-white p-4">
      <div className="flex items-start justify-between">
        <span className={`grid h-8 w-8 place-items-center rounded-md ${backgrounds[accent]}`}>{icon}</span>
        {trend && <span className="mt-1 text-[#88968a]">{trend}</span>}
        {!trend && <MoreHorizontal size={17} className="mt-1 text-[#b2b9b3]" />}
      </div>
      <p className="mt-4 text-[11px] font-medium text-[#7e8981]">{label}</p>
      <p className="font-display mt-1 text-[26px] font-semibold leading-none">{value}</p>
      <p className="mt-2 text-[10px] text-[#9aa29c]">{detail}</p>
    </article>
  )
}

function formatCurrency(value: number, currency = 'EUR') {
  return new Intl.NumberFormat('sk-SK', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value)
}

function normalizeOrder(order: Order): Order {
  return {
    ...order,
    status: normalizeOrderStatus(order.status),
    amount: Number(order.total_amount ?? order.amount),
    total_amount: Number(order.total_amount ?? order.amount),
    delivery_deadline: order.delivery_deadline ?? order.due_date,
    due_date: order.due_date ?? order.delivery_deadline ?? null,
    supplier_name: order.supplier_name ?? '',
    internal_notes: order.internal_notes ?? '',
    client_email: order.client_email ?? '',
  }
}

function normalizeOrderStatus(status: string): OrderStatus {
  if (status === 'review') return 'ready_for_delivery'
  if (status === 'completed') return 'delivered'
  return status as OrderStatus
}