import type { Customer, Entry } from './db'

export type PaymentMatch =
  | { kind: 'noMatch' }
  | { kind: 'several'; pendingEntries: Entry[] }
  | { kind: 'exact'; entry: Entry; remaining: number }
  | { kind: 'partial'; entry: Entry; remaining: number; payAmount: number }
  | { kind: 'over'; entry: Entry; remaining: number; payAmount: number }

/**
 * Pure matcher for a payment/ "khata saaf" draft.
 * Never creates a new udhaar — only inspects existing pending entries.
 */
export function matchPayment(
  customer: Customer | undefined,
  payAmount: number,
  entries: Entry[]
): PaymentMatch {
  if (!customer || !Number.isFinite(payAmount) || payAmount <= 0) {
    return { kind: 'noMatch' }
  }

  const pending = entries
    .filter((e) => e.customerId === customer.id && e.status !== 'paid')
    .sort((a, b) => a.createdAt - b.createdAt)

  if (pending.length === 0) return { kind: 'noMatch' }
  if (pending.length > 1) return { kind: 'several', pendingEntries: pending }

  const entry = pending[0]
  const remaining = Math.max(0, entry.amount - entry.paidAmount)

  if (payAmount > remaining) {
    return { kind: 'over', entry, remaining, payAmount }
  }
  if (payAmount === remaining) {
    return { kind: 'exact', entry, remaining }
  }
  return { kind: 'partial', entry, remaining, payAmount }
}
