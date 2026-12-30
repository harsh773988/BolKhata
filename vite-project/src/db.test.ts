import { describe, it, expect, beforeEach } from 'vitest'
import { getDb, addCustomer, listCustomers, addEntry, listEntries, getEntriesByCustomer, markPaid, undoEntry, setUndoWindow } from './db'

describe('BolKhata DB', () => {
  beforeEach(async () => {
    const db = await getDb()
    await db.clear('customers')
    await db.clear('entries')
  })

  it('adds and lists customers', async () => {
    const c = await addCustomer('Javed')
    expect(c.name).toBe('Javed')
    const all = await listCustomers()
    expect(all.length).toBe(1)
  })

  it('adds entry and lists by customer', async () => {
    const c = await addCustomer('Javed')
    const e = await addEntry({ customerId: c.id, amount: 50, dueDate: Date.now(), dueHour: 18 })
    expect(e.status).toBe('pending')
    const list = await getEntriesByCustomer(c.id)
    expect(list.length).toBe(1)
  })

  it('marks paid fully', async () => {
    const c = await addCustomer('Javed')
    const e = await addEntry({ customerId: c.id, amount: 50, dueDate: Date.now(), dueHour: 18 })
    await markPaid(e.id, 50)
    const all = await listEntries()
    expect(all[0].status).toBe('paid')
    expect(all[0].paidAmount).toBe(50)
  })

  it('marks partial payment', async () => {
    const c = await addCustomer('Javed')
    const e = await addEntry({ customerId: c.id, amount: 50, dueDate: Date.now(), dueHour: 18 })
    await markPaid(e.id, 20)
    const all = await listEntries()
    expect(all[0].status).toBe('partial')
    expect(all[0].paidAmount).toBe(20)
  })

  it('over-payment capped at amount', async () => {
    const c = await addCustomer('Javed')
    const e = await addEntry({ customerId: c.id, amount: 50, dueDate: Date.now(), dueHour: 18 })
    await markPaid(e.id, 100)
    const all = await listEntries()
    expect(all[0].status).toBe('paid')
  })

  it('undo within window deletes entry', async () => {
    const c = await addCustomer('Javed')
    const e = await addEntry({ customerId: c.id, amount: 50, dueDate: Date.now(), dueHour: 18 })
    setUndoWindow(e, 5000)
    await (await getDb()).put('entries', e)
    const ok = await undoEntry(e.id)
    expect(ok).toBe(true)
    const all = await listEntries()
    expect(all.length).toBe(0)
  })

  it('undo after window returns false', async () => {
    const c = await addCustomer('Javed')
    const e = await addEntry({ customerId: c.id, amount: 50, dueDate: Date.now(), dueHour: 18 })
    setUndoWindow(e, -1)
    await (await getDb()).put('entries', e)
    const ok = await undoEntry(e.id)
    expect(ok).toBe(false)
    const all = await listEntries()
    expect(all.length).toBe(1)
  })
})