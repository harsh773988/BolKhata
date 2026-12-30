import { openDB, type IDBPDatabase } from 'idb'

const DB_NAME = 'bolkhata'
const DB_VERSION = 1

export interface Customer {
  id: string
  name: string
  phone?: string
  createdAt: number
}

export interface Entry {
  id: string
  customerId: string
  amount: number // rupees
  dueDate: number // unix ms
  dueHour: number
  createdAt: number
  status: 'pending' | 'paid' | 'partial'
  paidAmount: number
  paidAt?: number
  undoUntil?: number
}

let dbPromise: Promise<IDBPDatabase> | null = null

export function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('customers')) {
          db.createObjectStore('customers', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('entries')) {
          const store = db.createObjectStore('entries', { keyPath: 'id' })
          store.createIndex('by-customer', 'customerId')
          store.createIndex('by-due', 'dueDate')
        }
      },
    })
  }
  return dbPromise
}

export async function addCustomer(name: string, phone?: string): Promise<Customer> {
  const db = await getDb()
  const cleanPhone = phone?.trim()
  const customer: Customer = {
    id: crypto.randomUUID(),
    name,
    ...(cleanPhone ? { phone: cleanPhone } : {}),
    createdAt: Date.now(),
  }
  await db.put('customers', customer)
  return customer
}

export async function listCustomers(): Promise<Customer[]> {
  const db = await getDb()
  return db.getAll('customers')
}

export async function addEntry(entry: Omit<Entry, 'id' | 'createdAt' | 'status' | 'paidAmount'>): Promise<Entry> {
  const db = await getDb()
  const e: Entry = {
    id: crypto.randomUUID(),
    customerId: entry.customerId,
    amount: entry.amount,
    dueDate: entry.dueDate,
    dueHour: entry.dueHour,
    createdAt: Date.now(),
    status: 'pending',
    paidAmount: 0,
  }
  await db.put('entries', e)
  return e
}

export async function listEntries(): Promise<Entry[]> {
  const db = await getDb()
  return db.getAll('entries')
}

export async function getEntriesByCustomer(customerId: string): Promise<Entry[]> {
  const db = await getDb()
  return db.getAllFromIndex('entries', 'by-customer', customerId)
}

export async function markPaid(id: string, amount: number): Promise<void> {
  const db = await getDb()
  const e = await db.get('entries', id)
  if (!e) return
  e.paidAmount += amount
  e.paidAt = Date.now()
  if (e.paidAmount >= e.amount) {
    e.status = 'paid'
  } else {
    e.status = 'partial'
  }
  await db.put('entries', e)
}

export async function revertPayment(id: string, amount: number): Promise<boolean> {
  const db = await getDb()
  const e = await db.get('entries', id)
  if (!e) return false
  e.paidAmount = Math.max(0, e.paidAmount - amount)
  if (e.paidAmount === 0) {
    e.status = 'pending'
    e.paidAt = undefined
  } else {
    e.status = 'partial'
  }
  await db.put('entries', e)
  return true
}

export async function undoEntry(id: string): Promise<boolean> {
  const db = await getDb()
  const e = await db.get('entries', id)
  if (!e || !e.undoUntil || Date.now() > e.undoUntil) return false
  await db.delete('entries', id)
  return true
}

export function setUndoWindow(entry: Entry, ms: number = 5000): Entry {
  entry.undoUntil = Date.now() + ms
  return entry
}