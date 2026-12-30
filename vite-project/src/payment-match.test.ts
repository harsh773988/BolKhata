import { describe, it, expect } from 'vitest'
import { matchPayment } from './payment-match'
import type { Customer, Entry } from './db'

const customer: Customer = { id: 'c1', name: 'Javed', createdAt: 1 }

function makeEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'e1',
    customerId: 'c1',
    amount: 50,
    dueDate: 1000,
    dueHour: 18,
    createdAt: 1,
    status: 'pending',
    paidAmount: 0,
    ...overrides,
  }
}

describe('matchPayment', () => {
  it('noMatch when customer missing', () => {
    expect(matchPayment(undefined, 50, [makeEntry()])).toEqual({ kind: 'noMatch' })
  })

  it('noMatch when no pending entries', () => {
    const paid = makeEntry({ status: 'paid', paidAmount: 50 })
    expect(matchPayment(customer, 50, [paid])).toEqual({ kind: 'noMatch' })
  })

  it('noMatch when payAmount invalid', () => {
    expect(matchPayment(customer, 0, [makeEntry()])).toEqual({ kind: 'noMatch' })
    expect(matchPayment(customer, -5, [makeEntry()])).toEqual({ kind: 'noMatch' })
  })

  it('exact when payAmount equals pending', () => {
    const r = matchPayment(customer, 50, [makeEntry()])
    expect(r.kind).toBe('exact')
    if (r.kind === 'exact') expect(r.remaining).toBe(50)
  })

  it('partial when payAmount less than pending', () => {
    const r = matchPayment(customer, 20, [makeEntry()])
    expect(r.kind).toBe('partial')
    if (r.kind === 'partial') {
      expect(r.payAmount).toBe(20)
      expect(r.remaining).toBe(50)
    }
  })

  it('over when payAmount greater than pending (warn & block)', () => {
    const r = matchPayment(customer, 100, [makeEntry()])
    expect(r.kind).toBe('over')
    if (r.kind === 'over') {
      expect(r.payAmount).toBe(100)
      expect(r.remaining).toBe(50)
    }
  })

  it('several when multiple pending entries', () => {
    const r = matchPayment(customer, 50, [makeEntry({ id: 'e1' }), makeEntry({ id: 'e2', createdAt: 2 })])
    expect(r.kind).toBe('several')
    if (r.kind === 'several') expect(r.pendingEntries.length).toBe(2)
  })

  it('accounts for already paid partial amount', () => {
    const entry = makeEntry({ amount: 50, paidAmount: 20 })
    const r = matchPayment(customer, 30, [entry])
    expect(r.kind).toBe('exact')
  })
})
