import { useEffect, useMemo, useState, type DragEvent, type FormEvent } from 'react'
import { CalendarDays, Columns3, Factory, List, Mail, Plus, Search, Truck, X } from 'lucide-react'
import type { Order, ProductionStatus } from '../types'

export type ProductionOrderDraft = {
  title: string
  client_name: string
  client_email: string
  total_amount: number
  supplier_name: string
  internal_notes: string
  delivery_deadline: string | null
}

type Props = {
  orders: Order[]
  error: string
  onMove: (id: string, status: ProductionStatus) => Promise<void> | void
  onCreate: (draft: ProductionOrderDraft) => Promise<boolean>
  onUpdateDetails: (id: string, values: Pick<ProductionOrderDraft, 'supplier_name' | 'internal_notes'>) => Promise<boolean>
  onIssueInvoice: (order: Order) => void
  startCreate: boolean
  onStartCreateConsumed: () => void
}

const COLUMNS: { id: ProductionStatus; label: string; dot: string; tone: string }[] = [
  { id: 'pending', label: 'Čaká na štart', dot: 'bg-[#a7ada8]', tone: 'bg-[#eceee8]' },
  { id: 'in_production', label: 'Vo výrobe', dot: 'bg-[#55bca7]', tone: 'bg-[#e4f1ee]' },
  { id: 'ready_for_delivery', label: 'Pripravené na expedíciu', dot: 'bg-[#e7ad4f]', tone: 'bg-[#f7f0e4]' },
  { id: 'delivered', label: 'Dodané', dot: 'bg-[#71b96c]', tone: 'bg-[#e8f1e5]' },
]

export default function ProductionScreen({ orders, error, onMove, onCreate, onUpdateDetails, onIssueInvoice, startCreate, onStartCreateConsumed }: Props) {
  const [view, setView] = useState<'kanban' | 'list'>('kanban')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<ProductionStatus | 'all'>('all')
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [createError, setCreateError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (startCreate) {
      setCreateError('')
      setCreateOpen(true)
      onStartCreateConsumed()
    }
  }, [startCreate, onStartCreateConsumed])

  const visibleOrders = useMemo(() => {
    const query = search.trim().toLowerCase()
    return orders.filter((order) => {
      const matchesQuery = !query || `${order.order_number} ${order.title} ${order.client_name} ${order.client_email ?? ''} ${order.supplier_name ?? ''}`.toLowerCase().includes(query)
      return matchesQuery && (statusFilter === 'all' || order.status === statusFilter)
    })
  }, [orders, search, statusFilter])

  const selectedOrder = orders.find((order) => order.id === selectedId) ?? null

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const draft: ProductionOrderDraft = {
      title: String(form.get('title') ?? '').trim(),
      client_name: String(form.get('client_name') ?? '').trim(),
      client_email: String(form.get('client_email') ?? '').trim(),
      total_amount: Number(form.get('total_amount')),
      supplier_name: String(form.get('supplier_name') ?? '').trim(),
      internal_notes: String(form.get('internal_notes') ?? '').trim(),
      delivery_deadline: String(form.get('delivery_deadline') ?? '') || null,
    }
    if (!draft.title || !draft.client_name || !draft.client_email || !Number.isFinite(draft.total_amount) || draft.total_amount < 0) return
    setSaving(true)
    setCreateError('')
    const created = await onCreate(draft)
    setSaving(false)
    if (created) setCreateOpen(false)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>, status: ProductionStatus) => {
    event.preventDefault()
    if (draggedId) void onMove(draggedId, status)
    setDraggedId(null)
  }

  return (
    <section className="mx-auto max-w-[1600px] px-5 pb-10 pt-7 sm:px-8 sm:pt-9">
      <div className="enter flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[1px] text-[#7d8780]"><Factory size={14} className="text-[#789951]" /> O2C · realizácia</p>
          <h1 className="font-display text-[30px] font-semibold leading-tight sm:text-[34px]">Produkcia<span className="text-[#90b267]">.</span></h1>
          <p className="mt-1.5 text-sm text-[#79827e]">Výroba, termíny a expedícia zákaziek.</p>
        </div>
        <button onClick={() => { setCreateError(''); setCreateOpen(true) }} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#172523] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#28413a]"><Plus size={17} /> Nová zákazka</button>
      </div>

      <div className="mt-7 flex flex-col gap-3 border-b border-[#e4e7e0] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2 text-xs text-[#79827e]">{visibleOrders.length} {pluralize(visibleOrders.length)} <span className="text-[#bbc2bb]">·</span> {orders.filter((order) => order.status === 'in_production').length} vo výrobe</div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative min-w-0 sm:w-[270px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8b958e]" />
            <input aria-label="Hľadať zákazku" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Číslo, názov, klient…" className="h-10 w-full rounded-lg border border-[#e0e4dd] bg-white pl-9 pr-3 text-xs outline-none placeholder:text-[#9aa29c] focus:border-[#9bac83]" />
          </label>
          <label className="flex h-10 items-center gap-2 rounded-lg border border-[#e0e4dd] bg-white px-3 text-[#647069]">
            <span className="text-[10px] font-semibold text-[#8b958e]">Stav</span>
            <select aria-label="Filtrovať zákazky podľa stavu" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as ProductionStatus | 'all')} className="max-w-[170px] bg-transparent text-xs font-medium outline-none">
              <option value="all">Všetky</option>
              {COLUMNS.map((column) => <option key={column.id} value={column.id}>{column.label}</option>)}
            </select>
          </label>
          <div role="group" aria-label="Zobrazenie zákaziek" className="flex h-10 items-center gap-1 rounded-lg border border-[#e0e4dd] bg-white p-1">
            <button aria-label="Kanban pohľad" aria-pressed={view === 'kanban'} onClick={() => setView('kanban')} className={`grid h-8 w-9 place-items-center rounded-md ${view === 'kanban' ? 'bg-[#e8efdf] text-[#486437]' : 'text-[#89938c] hover:bg-[#f5f6f2]'}`}><Columns3 size={16} /></button>
            <button aria-label="Zoznam zákaziek" aria-pressed={view === 'list'} onClick={() => setView('list')} className={`grid h-8 w-9 place-items-center rounded-md ${view === 'list' ? 'bg-[#e8efdf] text-[#486437]' : 'text-[#89938c] hover:bg-[#f5f6f2]'}`}><List size={16} /></button>
          </div>
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-[#f1c6ba] bg-[#fff4ef] px-4 py-3 text-sm text-[#954b3c]">{error}</p>}

      {view === 'kanban' ? (
        <div className="board-scroll -mx-5 mt-4 flex items-start gap-3 overflow-x-auto px-5 pb-4 sm:-mx-8 sm:gap-4 sm:px-8">
          {COLUMNS.map((column) => {
            const columnOrders = visibleOrders.filter((order) => order.status === column.id)
            const columnTotal = columnOrders.reduce((total, order) => total + orderValue(order), 0)
            return (
              <div key={column.id} onDragOver={(event) => event.preventDefault()} onDrop={(event) => handleDrop(event, column.id)} className={`min-h-[440px] w-[290px] shrink-0 rounded-lg border p-3 transition-colors ${draggedId ? 'border-dashed border-[#aab99a]' : 'border-[#e3e6df]'} ${column.tone}`}>
                <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
                  <div className="flex min-w-0 items-center gap-2"><span className={`h-2 w-2 shrink-0 rounded-full ${column.dot}`} /><h2 className="truncate text-xs font-bold">{column.label}</h2><span className="grid h-[19px] min-w-[19px] place-items-center rounded-full bg-white px-1 text-[10px] font-semibold text-[#718078]">{columnOrders.length}</span></div>
                </div>
                <p className="mb-3 px-0.5 text-[10px] text-[#8b958e]">{formatCurrency(columnTotal)} v tejto fáze</p>
                <div className="space-y-2.5">
                  {columnOrders.map((order) => <OrderCard key={order.id} order={order} onOpen={() => setSelectedId(order.id)} onDragStart={() => setDraggedId(order.id)} onDragEnd={() => setDraggedId(null)} />)}
                  {columnOrders.length === 0 && <div className="grid min-h-[100px] place-items-center rounded-lg border border-dashed border-[#d6dbd3] text-xs text-[#9aa29c]">Sem presuňte zákazku</div>}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="mt-4 overflow-hidden rounded-lg border border-[#e3e6df] bg-white">
          <div className="hidden grid-cols-[minmax(115px,.8fr)_minmax(160px,1.15fr)_minmax(155px,1.1fr)_minmax(130px,.9fr)_minmax(110px,.75fr)_minmax(120px,.8fr)_150px] gap-3 border-b border-[#e8ebe5] bg-[#fafbf8] px-4 py-3 text-[10px] font-bold uppercase tracking-[.6px] text-[#8a948d] 2xl:grid">
            <span>Číslo</span><span>Zákazka</span><span>Klient</span><span>Subdodávateľ</span><span>Hodnota</span><span>Termín</span><span>Stav</span>
          </div>
          {visibleOrders.length === 0 ? <EmptyOrders /> : <div className="divide-y divide-[#edf0eb]">{visibleOrders.map((order) => <OrderRow key={order.id} order={order} onOpen={() => setSelectedId(order.id)} />)}</div>}
        </div>
      )}

      {view === 'kanban' && visibleOrders.length === 0 && <EmptyOrders />}
      {createOpen && <OrderFormDialog busy={saving} error={createError || error} onClose={() => setCreateOpen(false)} onSubmit={submit} />}
      {selectedOrder && <OrderDetail order={selectedOrder} onClose={() => setSelectedId(null)} onMove={onMove} onUpdateDetails={onUpdateDetails} onIssueInvoice={onIssueInvoice} />}
    </section>
  )
}

function OrderCard({ order, onOpen, onDragStart, onDragEnd }: { order: Order; onOpen: () => void; onDragStart: () => void; onDragEnd: () => void }) {
  return (
    <article draggable onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={onOpen} className="cursor-grab rounded-lg border border-[#e5e8e2] bg-white p-3.5 shadow-[0_2px_5px_rgba(21,37,31,.025)] transition hover:-translate-y-0.5 hover:border-[#cdd7c4] hover:shadow-[0_8px_20px_rgba(21,37,31,.07)] active:cursor-grabbing">
      <div className="flex items-start justify-between gap-2"><span className="rounded bg-[#eaf0e5] px-1.5 py-1 text-[9px] font-bold tracking-[.3px] text-[#50634d]">{order.order_number}</span><StatusBadge status={order.status} /></div>
      <h3 className="mt-3 text-[13px] font-semibold leading-[1.4] text-[#27342f]">{order.title}</h3>
      <p className="mt-1 text-[11px] text-[#8a948d]">{order.client_name}</p>
      <div className="mt-3 flex items-center gap-1.5 text-[10px] text-[#87928a]"><Factory size={12} />{order.supplier_name || 'Bez subdodávateľa'}</div>
      <div className="mt-3 flex items-end justify-between gap-2 border-t border-[#f0f1ee] pt-2.5"><span className="text-[13px] font-semibold tabular-nums">{formatCurrency(orderValue(order))}</span><span className="flex items-center gap-1 text-[10px] text-[#87928a]"><CalendarDays size={12} />{order.delivery_deadline || order.due_date ? formatDate((order.delivery_deadline ?? order.due_date)!) : 'Bez termínu'}</span></div>
    </article>
  )
}

function OrderRow({ order, onOpen }: { order: Order; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="grid w-full grid-cols-1 gap-2 px-4 py-4 text-left transition hover:bg-[#fbfcf9] sm:px-5 2xl:grid-cols-[minmax(115px,.8fr)_minmax(160px,1.15fr)_minmax(155px,1.1fr)_minmax(130px,.9fr)_minmax(110px,.75fr)_minmax(120px,.8fr)_150px] 2xl:items-center 2xl:gap-3 2xl:py-3.5">
      <span className="flex items-center justify-between gap-2 text-[10px] font-bold tracking-[.3px] text-[#50634d] 2xl:block">{order.order_number}<span className="2xl:hidden"><StatusBadge status={order.status} /></span></span>
      <span className="truncate text-[13px] font-semibold text-[#293831]">{order.title}</span>
      <span className="min-w-0"><span className="block truncate text-xs font-medium text-[#526058]">{order.client_name}</span><span className="block truncate text-[10px] text-[#929c94]">{order.client_email}</span></span>
      <span className="flex items-center gap-1.5 text-xs text-[#718078]"><Factory size={13} />{order.supplier_name || 'Nepriradený'}</span>
      <span className="text-xs font-semibold tabular-nums text-[#46544b]">{formatCurrency(orderValue(order))}</span>
      <span className="flex items-center gap-1.5 text-xs text-[#79827e]"><CalendarDays size={13} />{order.delivery_deadline || order.due_date ? formatDate((order.delivery_deadline ?? order.due_date)!) : 'Bez termínu'}</span>
      <span className="hidden 2xl:block"><StatusBadge status={order.status} /></span>
    </button>
  )
}

function OrderFormDialog({ busy, error, onClose, onSubmit }: { busy: boolean; error: string; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-[#12201d]/45 p-4 backdrop-blur-[2px]" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section role="dialog" aria-modal="true" aria-labelledby="new-production-order-title" className="enter my-auto w-full max-w-[600px] rounded-xl bg-white p-5 shadow-[0_24px_80px_rgba(12,28,23,.24)] sm:p-7">
        <div className="flex items-start justify-between"><div><p className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[#849087]">Výrobný záznam</p><h2 id="new-production-order-title" className="font-display text-xl font-semibold">Nová zákazka</h2></div><button onClick={onClose} aria-label="Zavrieť" className="rounded-md p-1.5 text-[#87928a] hover:bg-[#f1f3ef]"><X size={18} /></button></div>
        <form onSubmit={onSubmit} className="mt-5 space-y-3.5">
          <label className="block text-xs font-semibold text-[#435149]">Názov zákazky<input name="title" required maxLength={160} autoFocus className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b] focus:ring-2 focus:ring-[#b7f36a]/30" /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-[#435149]">Meno klienta<input name="client_name" required maxLength={160} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
            <label className="block text-xs font-semibold text-[#435149]">E-mail klienta<input name="client_email" type="email" required maxLength={254} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-[#435149]">Celková hodnota · EUR<input name="total_amount" type="number" required min="0" step="0.01" defaultValue="0" className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
            <label className="block text-xs font-semibold text-[#435149]">Subdodávateľ / výrobca<input name="supplier_name" maxLength={160} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
          </div>
          <label className="block text-xs font-semibold text-[#435149]">Termín dodania<input name="delivery_deadline" type="date" className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
          <label className="block text-xs font-semibold text-[#435149]">Interná poznámka / špecifikácia<textarea name="internal_notes" rows={4} maxLength={5000} className="mt-1.5 w-full resize-y rounded-md border border-[#dfe4dc] px-3 py-2.5 text-sm font-normal leading-5 outline-none focus:border-[#91a77b]" /></label>
          {error && <p role="alert" className="rounded-md bg-[#fff4ef] px-3 py-2 text-xs text-[#954b3c]">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-[#edf0eb] pt-4"><button type="button" onClick={onClose} className="h-10 rounded-md px-4 text-sm font-medium text-[#6f7b72] hover:bg-[#f4f5f1]">Zrušiť</button><button disabled={busy} className="flex h-10 items-center gap-2 rounded-md bg-[#172523] px-4 text-sm font-semibold text-white hover:bg-[#28413a] disabled:opacity-60"><Plus size={15} />{busy ? 'Ukladám…' : 'Vytvoriť zákazku'}</button></div>
        </form>
      </section>
    </div>
  )
}

function OrderDetail({ order, onClose, onMove, onUpdateDetails, onIssueInvoice }: { order: Order; onClose: () => void; onMove: Props['onMove']; onUpdateDetails: Props['onUpdateDetails']; onIssueInvoice: Props['onIssueInvoice'] }) {
  const [supplier, setSupplier] = useState(order.supplier_name ?? '')
  const [notes, setNotes] = useState(order.internal_notes ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    const saved = await onUpdateDetails(order.id, { supplier_name: supplier.trim(), internal_notes: notes.trim() })
    setSaving(false)
    if (saved) onClose()
    else setError('Zmeny sa nepodarilo uložiť.')
  }

  return (
    <div className="fixed inset-0 z-40 bg-[#12201d]/35 backdrop-blur-[1px]" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <aside role="dialog" aria-modal="true" aria-labelledby="production-order-detail-title" className="enter absolute inset-y-0 right-0 flex w-full max-w-[580px] flex-col overflow-y-auto bg-[#fbfcf9] shadow-[-20px_0_60px_rgba(12,28,23,.16)]">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#e5e8e2] bg-[#fbfcf9]/95 px-5 py-4 backdrop-blur sm:px-7"><div><p className="text-[10px] font-bold uppercase tracking-[1px] text-[#849087]">Detail zákazky</p><p className="mt-1 text-xs text-[#89938c]">{order.order_number}</p></div><button onClick={onClose} aria-label="Zavrieť detail" className="rounded-md p-2 text-[#76827a] hover:bg-[#eef1eb]"><X size={18} /></button></header>
        <div className="flex-1 px-5 py-6 sm:px-7">
          <StatusBadge status={order.status} />
          <h2 id="production-order-detail-title" className="font-display mt-4 text-2xl font-semibold leading-tight text-[#1e2b26]">{order.title}</h2>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#e4e8e1] bg-white p-3.5"><p className="text-[10px] font-semibold uppercase tracking-[.6px] text-[#929c94]">Klient</p><p className="mt-1.5 text-sm font-semibold text-[#34423a]">{order.client_name}</p></div>
            <div className="rounded-lg border border-[#e4e8e1] bg-white p-3.5"><p className="text-[10px] font-semibold uppercase tracking-[.6px] text-[#929c94]">Hodnota</p><p className="mt-1.5 text-sm font-semibold text-[#34423a]">{formatCurrency(orderValue(order))}</p></div>
          </div>
          {order.client_email && <a href={`mailto:${order.client_email}`} className="mt-3 flex items-center gap-2 rounded-lg border border-[#e4e8e1] bg-white px-3.5 py-3 text-xs font-medium text-[#58744a] hover:bg-[#f8faf5]"><Mail size={15} />{order.client_email}</a>}
          <div className="mt-3 rounded-lg border border-[#e4e8e1] bg-white p-3.5"><p className="text-[10px] font-semibold uppercase tracking-[.6px] text-[#929c94]">Termín dodania</p><p className="mt-1.5 flex items-center gap-2 text-sm font-semibold text-[#34423a]"><CalendarDays size={15} />{order.delivery_deadline || order.due_date ? formatDate((order.delivery_deadline ?? order.due_date)!) : 'Bez termínu'}</p></div>
          <div className="mt-7 border-t border-[#e4e8e1] pt-5"><label className="block text-[11px] font-bold uppercase tracking-[.8px] text-[#7b877e]">Stav výroby<select value={order.status} onChange={(event) => void onMove(order.id, event.target.value as ProductionStatus)} className="mt-2 h-11 w-full rounded-lg border border-[#dfe4dc] bg-white px-3 text-sm font-medium normal-case tracking-normal text-[#34423a] outline-none focus:border-[#91a77b]">{COLUMNS.map((column) => <option key={column.id} value={column.id}>{column.label}</option>)}</select></label></div>
          <form onSubmit={save} className="mt-6 space-y-4">
            <label className="block text-xs font-semibold text-[#435149]">Subdodávateľ / výrobca<input value={supplier} onChange={(event) => setSupplier(event.target.value)} maxLength={160} className="mt-1.5 h-10 w-full rounded-md border border-[#dfe4dc] bg-white px-3 text-sm font-normal outline-none focus:border-[#91a77b]" /></label>
            <label className="block text-xs font-semibold text-[#435149]">Interná poznámka / špecifikácia<textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={5} maxLength={5000} className="mt-1.5 w-full resize-y rounded-md border border-[#dfe4dc] bg-white px-3 py-2.5 text-sm font-normal leading-5 outline-none focus:border-[#91a77b]" /></label>
            {error && <p role="alert" className="rounded-md bg-[#fff4ef] px-3 py-2 text-xs text-[#954b3c]">{error}</p>}
            <button disabled={saving} className="h-10 w-full rounded-lg bg-[#172523] text-sm font-semibold text-white hover:bg-[#28413a] disabled:opacity-60">{saving ? 'Ukladám…' : 'Uložiť zmeny'}</button>
          </form>
          <button disabled={order.status !== 'delivered'} title={order.status !== 'delivered' ? 'Faktúru možno vytvoriť po dodaní zákazky' : undefined} onClick={() => onIssueInvoice(order)} className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#dfe4dc] bg-[#f0f2ed] text-sm font-semibold text-[#52634f] hover:bg-[#e8efdf] disabled:cursor-not-allowed disabled:text-[#9aa29c]"><Truck size={16} />Vystaviť faktúru</button>
        </div>
      </aside>
    </div>
  )
}

function StatusBadge({ status }: { status: Order['status'] }) {
  const column = COLUMNS.find((item) => item.id === status)
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-[#52634f]"><span className={`h-1.5 w-1.5 rounded-full ${column?.dot ?? 'bg-[#a7ada8]'}`} />{column?.label ?? 'Zrušená'}</span>
}

function EmptyOrders() {
  return <div className="mt-3 grid min-h-56 place-items-center rounded-lg border border-dashed border-[#d6dbd3] bg-white px-5 text-center text-xs text-[#8a948d]">Pre zvolené filtre sa nenašli žiadne zákazky.</div>
}

function orderValue(order: Order) {
  return order.total_amount ?? order.amount
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('sk-SK', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('sk-SK', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T12:00:00`))
}

function pluralize(count: number) {
  if (count === 1) return 'zákazka'
  if (count > 1 && count < 5) return 'zákazky'
  return 'zákaziek'
}