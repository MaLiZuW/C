export type ProductionStatus = 'pending' | 'in_production' | 'ready_for_delivery' | 'delivered'
export type OrderStatus = ProductionStatus | 'cancelled'

export type Order = {
  id: string
  order_number: string
  client_id?: string | null
  title: string
  client_name: string
  status: OrderStatus
  amount: number
  total_amount?: number
  currency: string
  due_date: string | null
  delivery_deadline?: string | null
  client_email?: string | null
  supplier_name?: string | null
  internal_notes?: string | null
  quote_id?: string | null
  items?: QuoteItem[]
  assignee: string
  accent: string
}

export type Workspace = { id: string; name: string }

export type InquiryStatus = 'new' | 'in_review' | 'quoted' | 'rejected'

export type Inquiry = {
  id: string
  client_name: string
  client_email: string
  subject: string
  raw_text: string
  status: InquiryStatus
  estimated_value: number
  created_at: string
}

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'declined'

export type QuoteItem = {
  id: string
  description: string
  quantity: number
  unit_price: number
  unit_cost: number | null
  tax_rate: number
}

export type Quote = {
  id: string
  workspace_id: string
  client_id: string | null
  inquiry_id?: string | null
  order_id?: string | null
  client_name: string
  client_email: string | null
  quote_number: string
  status: QuoteStatus
  currency: string
  subtotal: number
  tax_amount: number
  total_amount: number
  valid_until: string | null
  notes: string | null
  created_at: string
  items: QuoteItem[]
}

export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'overdue' | 'cancelled'

export type InvoiceItem = {
  id: string
  description: string
  quantity: number
  unit_price: number
  tax_rate: number
}

export type Payment = {
  id: string
  amount: number
  currency: string
  paid_at: string
  reference: string | null
  idempotency_key?: string | null
}

export type Invoice = {
  id: string
  workspace_id: string
  order_id: string | null
  order_number?: string | null
  client_id: string | null
  client_name: string
  client_email: string | null
  billing_address: string | null
  tax_id: string | null
  invoice_number: string
  status: InvoiceStatus
  currency: string
  subtotal: number
  tax_amount: number
  total_amount: number
  issued_at: string | null
  due_at: string | null
  paid_at: string | null
  notes: string | null
  created_at: string
  items: InvoiceItem[]
  payments: Payment[]
}

export const ORDER_STATUSES: { id: ProductionStatus; label: string; color: string }[] = [
  { id: 'pending', label: 'Čaká na štart', color: 'stone' },
  { id: 'in_production', label: 'V produkcii', color: 'cyan' },
  { id: 'ready_for_delivery', label: 'Pripravené na expedíciu', color: 'amber' },
  { id: 'delivered', label: 'Dodané', color: 'emerald' },
]

export const QUOTE_STATUSES: { id: QuoteStatus; label: string }[] = [
  { id: 'draft', label: 'Koncept' },
  { id: 'sent', label: 'Odoslaná' },
  { id: 'accepted', label: 'Prijatá' },
  { id: 'declined', label: 'Odmietnutá' },
]