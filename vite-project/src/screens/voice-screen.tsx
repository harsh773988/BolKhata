import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { parseVoiceInput } from '../parser'
import { matchPayment } from '../payment-match'
import {
  addCustomer,
  addEntry,
  getDb,
  listCustomers,
  listEntries,
  markPaid,
  revertPayment,
  setUndoWindow,
  undoEntry,
  type Customer,
  type Entry,
} from '../db'

interface SpeechRecognitionInstance {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

interface SpeechRecognitionResultEvent {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string
      }
    }
  }
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance

type DesktopTab = 'dashboard' | 'entries' | 'customers'
type EntryFilter = 'all' | 'overdue' | 'pending' | 'paid'

interface DraftEntry {
  rawText: string
  name: string
  phone: string
  amount: string
  dueDate: string // YYYY-MM-DD or '' when unsure
  dueHour: string // 0-23 or '' when unsure
  errors: string[]
  working: string[]
  splitEntries?: { name: string; amount: string }[]
}

const SHOP_NAME_KEY = 'bolkhata_shop_name'
const BARS_PER_SLOT = 4

const ERROR_LABELS: Record<string, string> = {
  paymentIntent: 'Payment lag raha hai — udhaar nahi banega. Please use Mark Paid on the existing entry.',
  nameUnsure: 'Multiple names detected — please enter the exact customer name.',
  nameMissing: 'Name is missing — please enter the customer name.',
  amountMissing: 'Amount is missing — please enter the amount in ₹.',
  amountUnsure: 'Amount is unclear — please verify the exact amount.',
  dateUnsure: 'Due date is missing — please pick a date.',
  dateConflict: 'Conflicting dates found — please pick the right date.',
  dueTimePast: 'Due time is unclear or already passed — please confirm the hour.',
}

function getStartOfDayMs(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function getStartOfMonthMs(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime()
}

function toDateInputValue(base: Date, deltaDays: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatRupees(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`
}

function formatDueShort(dueDateMs: number, dueHour: number, todayStartMs: number): string {
  const due = new Date(dueDateMs)
  const dueStartMs = getStartOfDayMs(due)
  const diffDays = Math.round((dueStartMs - todayStartMs) / 86_400_000)

  if (diffDays < 0) {
    const daysLate = Math.abs(diffDays)
    return daysLate === 1 ? '1 day overdue' : `${daysLate} days overdue`
  }
  if (diffDays === 0) return `Due today, ${formatHour(dueHour)}`
  if (diffDays === 1) return `Tomorrow, ${formatHour(dueHour)}`
  return `${due.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${formatHour(dueHour)}`
}

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor
    webkitSpeechRecognition?: SpeechRecognitionConstructor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

function getFilledBars(count: number, maxCount: number): number {
  if (count <= 0 || maxCount <= 0) return 0
  return Math.max(1, Math.round((count / maxCount) * BARS_PER_SLOT))
}

function loadShopName(): string {
  if (typeof window === 'undefined') return 'Kirana'
  return window.localStorage.getItem(SHOP_NAME_KEY)?.trim() || 'Kirana'
}

export function VoiceScreen() {
  const [shopName, setShopName] = useState<string>(loadShopName)
  const [editingShop, setEditingShop] = useState(false)
  const [editPaidId, setEditPaidId] = useState<string | null>(null)
  const [editPaidValue, setEditPaidValue] = useState('')
  const [shopDraft, setShopDraft] = useState(shopName)

  const [desktopTab, setDesktopTab] = useState<DesktopTab>('dashboard')
  const [entryFilter, setEntryFilter] = useState<EntryFilter>('all')

  const [searchQuery, setSearchQuery] = useState('')
  const [showTypedSheet, setShowTypedSheet] = useState(false)
  const [typedInput, setTypedInput] = useState('')
  const [showAllEntries, setShowAllEntries] = useState(false)

  const [lang, setLang] = useState<'en-IN' | 'hi-IN'>('hi-IN')
  const [listening, setListening] = useState(false)
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null)

  const [draft, setDraft] = useState<DraftEntry | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [customers, setCustomers] = useState<Record<string, Customer>>({})
  const [undoBanner, setUndoBanner] = useState<{
    id: string
    text: string
    mode: 'entry' | 'payment'
    paymentId: string
    amount: number
  } | null>(null)
  const [saving, setSaving] = useState(false)

  const [loggedIn, setLoggedIn] = useState(false)

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const voiceSupported = getSpeechRecognitionCtor() !== null

  const refreshData = useCallback(async () => {
    const [allCustomers, allEntries] = await Promise.all([listCustomers(), listEntries()])
    const map: Record<string, Customer> = {}
    for (const c of allCustomers) {
      map[c.id] = c
    }
    allEntries.sort((a, b) => b.createdAt - a.createdAt)
    setCustomers(map)
    setEntries(allEntries)
  }, [])

  useEffect(() => {
    let active = true
    void Promise.all([listCustomers(), listEntries()]).then(([allCustomers, allEntries]) => {
      if (!active) return
      const map: Record<string, Customer> = {}
      for (const c of allCustomers) {
        map[c.id] = c
      }
      allEntries.sort((a, b) => b.createdAt - a.createdAt)
      setCustomers(map)
      setEntries(allEntries)
    })

    return () => {
      active = false
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current)
      }
      if (recognitionRef.current) {
        recognitionRef.current.stop()
      }
    }
  }, [])

  const openDraftFromText = useCallback(
    (text: string) => {
      const trimmed = text.trim()
      if (!trimmed) return

      const now = new Date()
      const parsed = parseVoiceInput(trimmed, now)
      const matchedCustomer = parsed.name
        ? Object.values(customers).find(
            (c) => c.name.toLowerCase() === parsed.name!.toLowerCase()
          )
        : undefined

      setDraft({
        rawText: trimmed,
        name: parsed.name ?? '',
        phone: matchedCustomer?.phone ?? '',
        amount: parsed.amount !== null ? String(parsed.amount) : '',
        dueDate: parsed.deltaDays !== null ? toDateInputValue(now, parsed.deltaDays) : '',
        dueHour: parsed.dueHour !== null ? String(parsed.dueHour) : '',
        errors: parsed.errors,
        working: parsed.working ?? [],
        splitEntries: parsed.splitEntries?.map((s) => ({
          name: s.name,
          amount: s.amount !== null ? String(s.amount) : '',
        })),
      })
      setShowTypedSheet(false)
    },
    [customers]
  )

  const openManualDraft = () => {
    setShowTypedSheet(false)
    setDraft({
      rawText: 'Manual entry',
      name: '',
      phone: '',
      amount: '',
      dueDate: toDateInputValue(new Date(), 0),
      dueHour: '18',
      errors: [],
      working: [],
    })
  }

  const handleToggleListening = () => {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      setVoiceStatus('Voice input is not supported in this browser. Tap + to type an entry.')
      return
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      setListening(false)
      return
    }

    try {
      const recognition = new Ctor()
      recognition.continuous = false
      recognition.interimResults = false
      recognition.lang = lang
      recognitionRef.current = recognition

      recognition.onresult = (event) => {
        const spoken = event.results[0]?.[0]?.transcript ?? ''
        setVoiceStatus(null)
        setListening(false)
        if (spoken.trim()) {
          openDraftFromText(spoken)
        } else {
          setVoiceStatus('No speech detected. Please try again.')
        }
      }

      recognition.onerror = (event) => {
        setListening(false)
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceStatus('Microphone permission denied. Allow mic access or tap + to type.')
        } else if (event.error === 'no-speech') {
          setVoiceStatus('No speech detected. Please try again.')
        } else if (event.error === 'network') {
          setVoiceStatus('Network error during voice input. Tap + to type.')
        } else {
          setVoiceStatus('Could not hear clearly. Please try again or tap + to type.')
        }
      }

      recognition.onend = () => {
        setListening(false)
      }

      setVoiceStatus(null)
      setListening(true)
      recognition.start()
    } catch {
      setListening(false)
      setVoiceStatus('Could not start voice input. Tap + to type.')
    }
  }

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!typedInput.trim()) return
    openDraftFromText(typedInput)
    setTypedInput('')
  }

  const handleSaveShopName = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = shopDraft.trim() || 'Kirana'
    setShopName(clean)
    window.localStorage.setItem(SHOP_NAME_KEY, clean)
    setEditingShop(false)
  }

  const handleApplyPayment = async () => {
    if (!draft) return
    const cleanName = draft.name.trim().toLowerCase()
    const payAmount = Number(draft.amount)
    if (!cleanName || !Number.isFinite(payAmount) || payAmount <= 0) return

    const customer = Object.values(customers).find(
      (c) => c.name.toLowerCase() === cleanName
    )

    const match = matchPayment(customer, payAmount, entries)

    if (match.kind === 'noMatch') {
      setVoiceStatus('No pending udhaar found for this customer.')
      return
    }
    if (match.kind === 'several') {
      setVoiceStatus('Several pending entries found — please use Mark Paid on a specific entry.')
      return
    }
    if (match.kind === 'over') {
      setVoiceStatus(
        `Amount exceeds pending balance (${formatRupees(match.remaining)}). Blocked.`
      )
      return
    }

    const applied =
      match.kind === 'exact' ? match.remaining : match.payAmount

    setSaving(true)
    try {
      await markPaid(match.entry.id, applied)
      setDraft(null)
      await refreshData()
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current)
      setUndoBanner({
        id: match.entry.id,
        text: `Recorded ${formatRupees(applied)} payment for ${customer!.name}`,
        mode: 'payment',
        paymentId: match.entry.id,
        amount: applied,
      })
      undoTimerRef.current = window.setTimeout(() => setUndoBanner(null), 5000)
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!draft || draft.errors.includes('paymentIntent')) return

    const hourNum = Number(draft.dueHour)
    const validHour =
      draft.dueHour !== '' && Number.isInteger(hourNum) && hourNum >= 0 && hourNum <= 23
        ? hourNum
        : 18

    if (!draft.dueDate) return
    const [year, month, day] = draft.dueDate.split('-').map(Number)
    const dueDateMs = new Date(year, month - 1, day, validHour, 0, 0).getTime()

    // Multi-person split save (e.g. "Aman aur Aryan dono ke sau sau")
    if (draft.splitEntries && draft.splitEntries.length > 0) {
      const validRows = draft.splitEntries.filter(
        (s) => s.name.trim().length > 0 && Number.isFinite(Number(s.amount)) && Number(s.amount) > 0
      )
      if (validRows.length !== draft.splitEntries.length) return

      setSaving(true)
      try {
        for (const row of validRows) {
          const cleanName = row.name.trim()
          const existing = Object.values(customers).find(
            (c) => c.name.toLowerCase() === cleanName.toLowerCase()
          )
          const customer = existing ?? (await addCustomer(cleanName))
          await addEntry({
            customerId: customer.id,
            amount: Math.round(Number(row.amount)),
            dueDate: dueDateMs,
            dueHour: validHour,
          })
        }
        setDraft(null)
        await refreshData()
      } finally {
        setSaving(false)
      }
      return
    }

    const cleanName = draft.name.trim()
    const cleanPhone = draft.phone.trim()
    const amountNum = Number(draft.amount)

    if (!cleanName || !Number.isFinite(amountNum) || amountNum <= 0) {
      return
    }

    setSaving(true)
    try {
      const existing = Object.values(customers).find(
        (c) => c.name.toLowerCase() === cleanName.toLowerCase()
      )

      let customer: Customer
      if (existing) {
        if (cleanPhone && cleanPhone !== existing.phone) {
          customer = { ...existing, phone: cleanPhone }
          await (await getDb()).put('customers', customer)
        } else {
          customer = existing
        }
      } else {
        customer = await addCustomer(cleanName, cleanPhone || undefined)
      }

      const entry = await addEntry({
        customerId: customer.id,
        amount: Math.round(amountNum),
        dueDate: dueDateMs,
        dueHour: validHour,
      })

      setUndoWindow(entry, 5000)
      await (await getDb()).put('entries', entry)

      setDraft(null)
      await refreshData()

      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current)
      }
      setUndoBanner({
        id: entry.id,
        text: `Saved ${formatRupees(entry.amount)} for ${customer.name}`,
        mode: 'entry',
        paymentId: entry.id,
        amount: entry.amount,
      })
      undoTimerRef.current = window.setTimeout(() => {
        setUndoBanner(null)
      }, 5000)
    } finally {
      setSaving(false)
    }
  }

  const handleUndo = async () => {
    if (!undoBanner) return
    if (undoBanner.mode === 'payment') {
      await revertPayment(undoBanner.paymentId, undoBanner.amount)
    } else {
      await undoEntry(undoBanner.id)
    }
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current)
    }
    setUndoBanner(null)
    await refreshData()
  }

  const handleMarkPaid = async (entry: Entry) => {
    const remaining = Math.max(0, entry.amount - entry.paidAmount)
    if (remaining <= 0) return
    await markPaid(entry.id, remaining)
    if (editPaidId === entry.id) setEditPaidId(null)
    await refreshData()
  }

  const handleEditPaid = async (entry: Entry) => {
    setEditPaidValue(String(entry.paidAmount))
    setEditPaidId(entry.id)
  }

  const handleSavePaid = async (entry: Entry) => {
    if (!editPaidId || editPaidId !== entry.id) return
    const amount = Number(editPaidValue)
    if (!Number.isFinite(amount) || amount < 0 || amount > entry.amount) {
      setVoiceStatus('Invalid amount — must be between 0 and the entry total.')
      return
    }
    if (amount === entry.paidAmount) {
      setEditPaidId(null)
      return
    }
    await markPaid(entry.id, amount - entry.paidAmount)
    setEditPaidId(null)
    setEditPaidValue('')
    await refreshData()
  }

  const now = new Date()
  const todayStartMs = getStartOfDayMs(now)
  const tomorrowStartMs = todayStartMs + 86_400_000
  const monthStartMs = getStartOfMonthMs(now)
  const currentHour = now.getHours()
  const currentSlot = currentHour < 12 ? 0 : currentHour < 17 ? 1 : 2

  const stats = useMemo(() => {
    let collectedToday = 0
    let collectedTodayCount = 0
    let collectedMonth = 0
    let totalDue = 0
    let pendingCount = 0
    let dueTodayCount = 0
    let dueTodayAmount = 0

    const morning = { count: 0, amount: 0 }
    const afternoon = { count: 0, amount: 0 }
    const evening = { count: 0, amount: 0 }

    const overdue: Entry[] = []
    const dueToday: Entry[] = []

    for (const entry of entries) {
      const remaining = Math.max(0, entry.amount - entry.paidAmount)

      if (entry.paidAmount > 0 && entry.paidAt) {
        if (entry.paidAt >= todayStartMs && entry.paidAt < tomorrowStartMs) {
          collectedToday += entry.paidAmount
          collectedTodayCount += 1
        }
        if (entry.paidAt >= monthStartMs) {
          collectedMonth += entry.paidAmount
        }
      }

      if (entry.status !== 'paid' && remaining > 0) {
        totalDue += remaining
        pendingCount += 1

        if (entry.dueDate < todayStartMs) {
          overdue.push(entry)
        } else if (entry.dueDate >= todayStartMs && entry.dueDate < tomorrowStartMs) {
          dueToday.push(entry)
          dueTodayCount += 1
          dueTodayAmount += remaining

          if (entry.dueHour < 12) {
            morning.count += 1
            morning.amount += remaining
          } else if (entry.dueHour < 17) {
            afternoon.count += 1
            afternoon.amount += remaining
          } else {
            evening.count += 1
            evening.amount += remaining
          }
        }
      }
    }

    overdue.sort((a, b) => a.dueDate - b.dueDate)
    dueToday.sort((a, b) => a.dueHour - b.dueHour)

    const allCustomersList = Object.values(customers)
    const customersWithPhone = allCustomersList.filter((c) => c.phone && c.phone.trim()).length

    return {
      collectedToday,
      collectedTodayCount,
      collectedMonth,
      totalDue,
      pendingCount,
      overdueCount: overdue.length,
      customerCount: allCustomersList.length,
      customersWithPhone,
      dueTodayCount,
      dueTodayAmount,
      slots: [
        { label: 'Morning', ...morning },
        { label: 'Afternoon', ...afternoon },
        { label: 'Evening', ...evening },
      ],
      reminders: [...overdue, ...dueToday],
    }
  }, [entries, customers, todayStartMs, tomorrowStartMs, monthStartMs])

  const customerSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        customer: Customer
        due: number
        paid: number
        entriesCount: number
        overdueCount: number
      }
    >()

    for (const c of Object.values(customers)) {
      map.set(c.id, { customer: c, due: 0, paid: 0, entriesCount: 0, overdueCount: 0 })
    }

    for (const entry of entries) {
      let row = map.get(entry.customerId)
      if (!row) {
        row = {
          customer: { id: entry.customerId, name: entry.customerId, createdAt: entry.createdAt },
          due: 0,
          paid: 0,
          entriesCount: 0,
          overdueCount: 0,
        }
        map.set(entry.customerId, row)
      }
      row.entriesCount += 1
      row.paid += entry.paidAmount
      if (entry.status !== 'paid') {
        row.due += Math.max(0, entry.amount - entry.paidAmount)
        if (entry.dueDate < todayStartMs) {
          row.overdueCount += 1
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => b.due - a.due || b.paid - a.paid)
  }, [customers, entries, todayStartMs])

  const normalizedQuery = searchQuery.trim().toLowerCase()

  const matchesCustomer = useCallback(
    (entry: Entry) => {
      if (!normalizedQuery) return true
      const customer = customers[entry.customerId]
      const name = (customer?.name ?? entry.customerId).toLowerCase()
      const phone = (customer?.phone ?? '').toLowerCase()
      return name.includes(normalizedQuery) || phone.includes(normalizedQuery)
    },
    [customers, normalizedQuery]
  )

  const visibleReminders = stats.reminders.filter(matchesCustomer)
  const visibleAllEntries = entries.filter(matchesCustomer)
  const maxSlotCount = Math.max(...stats.slots.map((s) => s.count), 0)

  const recentPaid = useMemo(
    () =>
      entries
        .filter((entry) => entry.status === 'paid' && entry.paidAt)
        .sort((a, b) => (b.paidAt ?? 0) - (a.paidAt ?? 0))
        .slice(0, 4),
    [entries]
  )

  const filteredTableEntries = useMemo(() => {
    return entries.filter((entry) => {
      if (!matchesCustomer(entry)) return false
      if (entryFilter === 'paid') return entry.status === 'paid'
      if (entryFilter === 'pending') return entry.status !== 'paid'
      if (entryFilter === 'overdue') return entry.status !== 'paid' && entry.dueDate < todayStartMs
      return true
    })
  }, [entries, entryFilter, matchesCustomer, todayStartMs])

  const filteredCustomers = useMemo(() => {
    if (!normalizedQuery) return customerSummaries
    return customerSummaries.filter(
      (row) =>
        row.customer.name.toLowerCase().includes(normalizedQuery) ||
        (row.customer.phone ?? '').toLowerCase().includes(normalizedQuery)
    )
  }, [customerSummaries, normalizedQuery])

  const isPaymentDraft = draft?.errors.includes('paymentIntent') ?? false
  const isSplitDraft = (draft?.splitEntries?.length ?? 0) > 0

  const canSaveDraft =
    draft !== null &&
    !isPaymentDraft &&
    draft.dueDate.length > 0 &&
    (isSplitDraft
      ? draft.splitEntries!.every(
          (s) => s.name.trim().length > 0 && Number.isFinite(Number(s.amount)) && Number(s.amount) > 0
        )
      : draft.name.trim().length > 0 &&
        Number.isFinite(Number(draft.amount)) &&
        Number(draft.amount) > 0)

  const oldestPendingMatch = useMemo(() => {
    if (!draft || !isPaymentDraft) return null
    const cleanName = draft.name.trim().toLowerCase()
    if (!cleanName) return null
    const customer = Object.values(customers).find(
      (c) => c.name.toLowerCase() === cleanName
    )
    if (!customer) return null
    return (
      entries
        .filter((entry) => entry.customerId === customer.id && entry.status !== 'paid')
        .sort((a, b) => a.createdAt - b.createdAt)[0] ?? null
    )
  }, [draft, isPaymentDraft, customers, entries])

  const renderEntryRow = (entry: Entry) => {
    const customer = customers[entry.customerId]
    const name = customer?.name ?? entry.customerId
    const phone = customer?.phone?.trim()
    const remaining = Math.max(0, entry.amount - entry.paidAmount)
    const isPaid = entry.status === 'paid'
    const isEditing = editPaidId === entry.id
    const isOverdue = !isPaid && entry.dueDate < todayStartMs

    return (
      <>
        <li
          key={entry.id}
          className={`card-surface p-4 flex items-center gap-3 transition-all duration-300 ${
            isPaid ? 'opacity-65' : ''
          } ${isEditing ? 'border-2 border-[var(--color-accent)] bg-[#eef3ff]' : ''}`}
        >
          <div className="h-11 w-11 shrink-0 rounded-full bg-[#eceeee] flex items-center justify-center text-[13px] font-bold text-[#3f444c]">
            {getInitials(name)}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold truncate">{name}</p>
            <p
              className={`text-[13px] truncate ${
                isOverdue ? 'text-[#b42318] font-medium' : 'text-[var(--color-muted)]'
              }`}
            >
              {isPaid
                ? `Paid · ${formatRupees(entry.amount)}`
                : `${formatDueShort(entry.dueDate, entry.dueHour, todayStartMs)} · ${formatRupees(remaining)}`}
            </p>
          </div>

          {!isPaid ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleMarkPaid(entry)}
                className="min-h-12 px-3 rounded-full bg-[#eceeee] text-[13px] font-semibold text-[var(--color-ink)] hover:bg-[#e1e4e4] cursor-pointer transition-colors"
              >
                Paid
              </button>
              {phone && (
                <a
                  href={`tel:${phone}`}
                  className="min-h-12 px-4 rounded-full bg-[var(--color-accent)] text-white text-[13px] font-semibold inline-flex items-center justify-center hover:opacity-92 transition-opacity"
                >
                  Call
                </a>
              )}
              {isEditing ? (
                <button
                  type="button"
                  onClick={() => setEditPaidId(null)}
                  className="min-h-12 px-3 rounded-full bg-[#fdecec] text-[13px] font-medium text-[#b42318] hover:bg-[#fdecec] cursor-pointer transition-colors"
                  title="Cancel"
                >
                  ✕
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleEditPaid(entry)}
                  className="min-h-12 px-3 rounded-full bg-[#eef3ff] text-[13px] font-medium text-[var(--color-accent)] hover:bg-[#d9e9f7] cursor-pointer transition-colors"
                  title="Edit paid amount"
                >
                  Edit
                </button>
              )}
            </div>
          ) : (
            <span className="px-3 py-1 rounded-full bg-[#e8f5ee] text-[#146c43] text-[12px] font-semibold shrink-0">
              Paid
            </span>
          )}
        </li>

        {/* Animated inline edit row */}
        {isEditing && (
          <li
            key={`${entry.id}-edit`}
            className="card-surface p-4 flex flex-col sm:flex-row sm:items-center gap-3 transition-all duration-300"
          >
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 shrink-0 rounded-full bg-[#eceeee] flex items-center justify-center text-[13px] font-bold text-[#3f444c]">
                {getInitials(name)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold truncate">{name}</p>
                <p className="text-[13px] text-[var(--color-muted)]">Paid amount (₹)</p>
              </div>
            </div>

            <div className="grid grid-cols-[1fr_auto] sm:flex sm:items-center gap-2">
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={editPaidValue}
                onChange={(e) => setEditPaidValue(e.target.value)}
                className="field-input w-full sm:w-32 text-right"
              />
              <span className="hidden sm:inline text-[12px] text-[var(--color-muted)]">
                of ₹{entry.amount}
              </span>
              <div className="col-span-2 grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
                <button
                  type="button"
                  onClick={() => setEditPaidId(null)}
                  className="min-h-12 px-3 rounded-full bg-[#fdecec] text-[13px] font-medium text-[#b42318] hover:bg-[#fdecec] cursor-pointer transition-colors"
                  title="Cancel"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleSavePaid(entry)}
                  className="min-h-12 px-3 rounded-full bg-[#1d55e0] text-white text-[13px] font-medium hover:bg-[#1548b5] cursor-pointer transition-colors"
                >
                  Save
                </button>
              </div>
            </div>
          </li>
        )}
      </>
    )
  }

  return (
    <div className="min-h-screen bg-[var(--color-canvas)] text-[var(--color-ink)]">
      {/* ======================= MOBILE LAYOUT (< md) — UNCHANGED ======================= */}
      <div className="md:hidden mx-auto w-full max-w-[480px] px-4 pt-6 pb-32 space-y-5">
        {/* 1. Header */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logo.png"
              alt="BolKhata"
              className="h-9 w-9 shrink-0 object-contain"
            />
            <button
              type="button"
              onClick={() => {
                setShopDraft(shopName)
                setEditingShop(true)
              }}
              className="text-left cursor-pointer min-h-12 flex items-center min-w-0"
              title="Edit shop name"
            >
              <h1 className="text-[26px] font-bold tracking-tight leading-tight truncate">
                Namaste, {shopName}
              </h1>
            </button>
          </div>

        </header>

        {/* 2. Search customers */}
        <div className="flex items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <svg
              className="absolute left-4 top-1/2 -translate-y-1/2 text-[#7f868d] pointer-events-none"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search customers"
              aria-label="Search customers"
              className="w-full min-h-12 rounded-full bg-[var(--color-pill)] pl-11 pr-4 text-[15px] text-[var(--color-ink)] placeholder:text-[#7f868d] outline-none focus:ring-2 focus:ring-[var(--color-accent)]/25"
            />
          </div>
          {loggedIn ? (
            <button
              type="button"
              onClick={() => setLoggedIn(false)}
              className="h-12 px-3.5 shrink-0 rounded-full bg-white text-[13px] font-semibold text-[var(--color-ink)] cursor-pointer shadow-sm active:scale-95 transition-all"
              title="Logout"
            >
              Logout
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setLoggedIn(true)}
              aria-label="Login"
              className="h-12 px-3.5 shrink-0 rounded-full bg-[var(--color-accent)] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer hover:bg-[#184bc7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 active:scale-95 transition-all"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <path d="m10 17 5-5-5-5" />
                <path d="M15 12H3" />
              </svg>
              <span>Login</span>
            </button>
          )}
        </div>

        <nav className="grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-sm" aria-label="Mobile navigation">
          {(
            [
              { id: 'dashboard', label: 'Home' },
              { id: 'entries', label: 'Entries' },
              { id: 'customers', label: 'Customers' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setDesktopTab(item.id)}
              className={`min-h-12 rounded-xl text-[13px] font-semibold transition-colors ${
                desktopTab === item.id
                  ? 'bg-[#eef3ff] text-[var(--color-accent)]'
                  : 'text-[var(--color-muted)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {desktopTab === 'dashboard' && (
          <>
        {/* 3. Big number: collected today */}
        <section className="pt-1">
          <p className="text-[48px] font-bold leading-none tracking-tight">
            {formatRupees(stats.collectedToday)}
          </p>
          <p className="mt-1.5 text-[15px] text-[var(--color-muted)]">collected today</p>
        </section>

        {/* 4. Three stats */}
        <section className="grid grid-cols-3 gap-3 pt-1">
          <div>
            <p className="text-[19px] font-bold tracking-tight leading-tight">
              {formatRupees(stats.collectedMonth)}
            </p>
            <p className="mt-0.5 text-[13px] text-[var(--color-muted)]">this month</p>
          </div>
          <div>
            <p className="text-[19px] font-bold tracking-tight leading-tight">
              {formatRupees(stats.totalDue)}
            </p>
            <p className="mt-0.5 text-[13px] text-[var(--color-muted)]">total due</p>
          </div>
          <div>
            <p className="text-[19px] font-bold tracking-tight leading-tight">
              {stats.customerCount}
            </p>
            <p className="mt-0.5 text-[13px] text-[var(--color-muted)]">customers</p>
          </div>
        </section>

        {/* 5. Aaj ka udhaar card */}
        <section className="card-surface p-5 space-y-5">
          <h2 className="text-[18px] font-bold tracking-tight">Aaj ka udhaar</h2>

          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[40px] font-bold leading-none tracking-tight">
                {stats.dueTodayCount}
              </p>
              <p className="mt-1 text-[13px] text-[var(--color-muted)]">due today</p>
            </div>
            <div className="text-right">
              <p className="text-[17px] font-bold tracking-tight">
                {formatRupees(stats.dueTodayAmount)}
              </p>
              <p className="text-[13px] text-[var(--color-muted)]">total due today</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {stats.slots.map((slot, slotIdx) => {
              const filled = getFilledBars(slot.count, maxSlotCount)
              const isPastOrNow = slotIdx <= currentSlot
              const isNow = slotIdx === currentSlot

              return (
                <div key={slot.label} className="space-y-2">
                  <div className="grid grid-cols-4 gap-1.5 h-12 items-end">
                    {Array.from({ length: BARS_PER_SLOT }).map((_, barIdx) => {
                      const active = barIdx < filled
                      let bg = 'bg-[#f1f2f3]'
                      if (active) {
                        bg = isPastOrNow ? 'bg-[#1c1f24]' : 'bg-[#8eaaf5]'
                      } else if (isNow && barIdx === 0 && filled === 0) {
                        bg = 'bg-white border-2 border-[#1d55e0]'
                      }
                      return (
                        <div
                          key={barIdx}
                          className={`h-full rounded-lg transition-colors ${bg}`}
                          title={`${slot.label}: ${slot.count} due (${formatRupees(slot.amount)})`}
                        />
                      )
                    })}
                  </div>
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="text-[12px] text-[var(--color-muted)]">{slot.label}</span>
                    {slot.count > 0 && (
                      <span className="text-[12px] font-semibold text-[var(--color-ink)]">
                        {slot.count}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="flex items-center gap-4 text-[12px] text-[var(--color-muted)] pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#1c1f24]" />
              Now / earlier
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#8eaaf5]" />
              Later today
            </span>
          </div>

          {stats.dueTodayCount === 0 && (
            <p className="text-[13px] text-[var(--color-muted)]">No udhaar is due today.</p>
          )}
        </section>

        {/* 6. Aaj yaad dilaayein */}
        <section className="space-y-3 pt-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[18px] font-bold tracking-tight">Aaj yaad dilaayein</h2>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAllEntries((v) => !v)}
                className="text-[14px] font-semibold text-[var(--color-accent)] cursor-pointer min-h-12 px-2 flex items-center"
              >
                {showAllEntries ? 'Due only' : `All entries (${entries.length})`}
              </button>
            )}
          </div>

          {(showAllEntries || normalizedQuery ? visibleAllEntries : visibleReminders).length === 0 ? (
            <div className="card-surface p-6 text-center space-y-1">
              <p className="text-[15px] font-semibold">
                {normalizedQuery ? 'No matching customers' : 'All caught up'}
              </p>
              <p className="text-[13px] text-[var(--color-muted)]">
                {normalizedQuery
                  ? `No entries found for "${searchQuery.trim()}".`
                  : 'No overdue or due-today reminders right now.'}
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {(showAllEntries || normalizedQuery ? visibleAllEntries : visibleReminders).map(
                renderEntryRow
              )}
            </ul>
          )}
        </section>
          </>
        )}

        {desktopTab === 'entries' && (
          <section className="space-y-3">
            <div>
              <h2 className="text-[18px] font-bold tracking-tight">All entries</h2>
              <p className="text-[13px] text-[var(--color-muted)] mt-0.5">
                {entries.length} total · {formatRupees(stats.totalDue)} pending
              </p>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'overdue', label: 'Overdue' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'paid', label: 'Paid' },
                ] as const
              ).map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setEntryFilter(filter.id)}
                  className={`min-h-12 rounded-full px-2 text-[12px] font-semibold ${
                    entryFilter === filter.id
                      ? 'bg-[var(--color-accent)] text-white'
                      : 'bg-white text-[var(--color-muted)]'
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>

            {filteredTableEntries.length === 0 ? (
              <div className="card-surface p-6 text-center space-y-1">
                <p className="text-[15px] font-semibold">No entries found</p>
                <p className="text-[13px] text-[var(--color-muted)]">
                  Try another filter or customer search.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {filteredTableEntries.map(renderEntryRow)}
              </ul>
            )}
          </section>
        )}

        {desktopTab === 'customers' && (
          <section className="space-y-3">
            <div>
              <h2 className="text-[18px] font-bold tracking-tight">Customers</h2>
              <p className="text-[13px] text-[var(--color-muted)] mt-0.5">
                {stats.customerCount} customers · {stats.customersWithPhone} with phone
              </p>
            </div>

            {filteredCustomers.length === 0 ? (
              <div className="card-surface p-6 text-center space-y-1">
                <p className="text-[15px] font-semibold">No customers found</p>
                <p className="text-[13px] text-[var(--color-muted)]">
                  Add an udhaar entry using Speak or the + button.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredCustomers.map((row) => (
                  <div key={row.customer.id} className="card-surface p-4 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="h-11 w-11 shrink-0 rounded-full bg-[#eceeee] flex items-center justify-center text-[13px] font-bold text-[#3f444c]">
                        {getInitials(row.customer.name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-bold truncate">{row.customer.name}</p>
                        <p className="text-[13px] text-[var(--color-muted)] truncate">
                          {row.customer.phone || 'No phone number'}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 border-t border-black/5 pt-3">
                      <div>
                        <p className="text-[12px] text-[var(--color-muted)]">Pending</p>
                        <p className="text-[17px] font-bold">{formatRupees(row.due)}</p>
                      </div>
                      <div>
                        <p className="text-[12px] text-[var(--color-muted)]">Paid</p>
                        <p className="text-[17px] font-bold text-[#146c43]">{formatRupees(row.paid)}</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery(row.customer.name)
                          setEntryFilter('all')
                          setDesktopTab('entries')
                        }}
                        className="min-h-12 px-2 text-[13px] font-semibold text-[var(--color-accent)]"
                      >
                        {row.entriesCount} {row.entriesCount === 1 ? 'entry' : 'entries'}
                      </button>
                      {row.customer.phone && (
                        <a
                          href={`tel:${row.customer.phone}`}
                          className="min-h-12 px-4 rounded-full bg-[var(--color-accent)] text-white text-[13px] font-semibold inline-flex items-center justify-center"
                        >
                          Call
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Fixed bottom thumb-reachable Mic button (mobile only) */}
      <div className="fixed bottom-0 left-0 right-0 z-20 pointer-events-none md:hidden">
        <div className="mx-auto max-w-[480px] px-4 pb-[calc(20px+env(safe-area-inset-bottom))] pt-6 bg-gradient-to-t from-[#f2f3f3] via-[#f2f3f3]/95 to-transparent flex items-center justify-center gap-3 pointer-events-auto">
          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'hi-IN' ? 'en-IN' : 'hi-IN'))}
            aria-label="Toggle voice language"
            className="min-h-12 px-3.5 rounded-full bg-white text-[13px] font-semibold text-[var(--color-ink)] shadow-sm border border-black/5 cursor-pointer"
          >
            {lang === 'hi-IN' ? 'हिन्दी' : 'EN'}
          </button>

          <button
            type="button"
            onClick={() => setShowTypedSheet(true)}
            aria-label="Add udhaar entry"
            className="h-12 w-12 shrink-0 rounded-full bg-white text-[28px] leading-none font-semibold text-[var(--color-accent)] shadow-sm border border-black/5 cursor-pointer"
          >
            +
          </button>

          <button
            type="button"
            onClick={handleToggleListening}
            aria-label={listening ? 'Stop listening' : 'Speak udhaar entry'}
            className={`h-16 px-8 rounded-full text-white font-semibold text-[16px] inline-flex items-center gap-2.5 shadow-lg cursor-pointer active:scale-95 transition-all ${
              listening ? 'bg-[#b42318]' : 'bg-[var(--color-accent)]'
            }`}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" x2="12" y1="19" y2="22" />
            </svg>
            <span>{listening ? 'Listening…' : voiceSupported ? 'Speak entry' : 'Voice N/A'}</span>
          </button>
        </div>
      </div>

      {/* ======================= DESKTOP WORKSPACE (>= md) ======================= */}
      <div className="hidden md:flex min-h-screen w-full">
        {/* Left Sidebar */}
        <aside className="w-60 lg:w-64 shrink-0 bg-white border-r border-black/6 flex flex-col justify-between sticky top-0 h-screen p-5">
          <div className="space-y-8">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <img
                  src="/logo.png"
                  alt="BolKhata"
                  className="h-9 w-9 object-contain"
                />
                <div>
                  <p className="text-[18px] font-bold leading-tight tracking-tight">BolKhata</p>
                  <button
                    type="button"
                    onClick={() => {
                      setShopDraft(shopName)
                      setEditingShop(true)
                    }}
                    className="text-[12px] text-[var(--color-muted)] hover:text-[var(--color-accent)] cursor-pointer text-left"
                    title="Edit shop name"
                  >
                    {shopName} · Edit
                  </button>
                </div>
              </div>
            </div>

            <nav className="space-y-1.5" aria-label="Main navigation">
              {(
                [
                  { id: 'dashboard', label: 'Dashboard', badge: stats.reminders.length || undefined },
                  { id: 'entries', label: 'All entries', badge: entries.length || undefined },
                  { id: 'customers', label: 'Customers', badge: stats.customerCount || undefined },
                ] as const
              ).map((item) => {
                const active = desktopTab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDesktopTab(item.id)}
                    className={`w-full min-h-12 px-4 rounded-2xl flex items-center justify-between text-[14px] font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#eef3ff] text-[var(--color-accent)]'
                        : 'text-[#4b525a] hover:bg-[#f5f6f6] hover:text-[var(--color-ink)]'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.badge !== undefined && (
                      <span
                        className={`text-[12px] font-semibold px-2 py-0.5 rounded-full ${
                          active ? 'bg-[var(--color-accent)] text-white' : 'bg-[#eceeee] text-[#4b525a]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                )
              })}
            </nav>
          </div>

          <div className="space-y-2.5 pt-5 border-t border-black/6">
            <div className="flex items-center justify-between text-[12px] text-[var(--color-muted)] px-1">
              <span>Voice language</span>
              <button
                type="button"
                onClick={() => setLang((prev) => (prev === 'hi-IN' ? 'en-IN' : 'hi-IN'))}
                className="font-semibold text-[var(--color-ink)] hover:text-[var(--color-accent)] cursor-pointer"
              >
                {lang === 'hi-IN' ? 'हिन्दी (hi-IN)' : 'English (en-IN)'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleListening}
              className={`w-full min-h-12 rounded-full text-white font-semibold text-[14px] inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer active:scale-[0.98] transition-all ${
                listening ? 'bg-[#b42318]' : 'bg-[var(--color-accent)] hover:opacity-92'
              }`}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" x2="12" y1="19" y2="22" />
              </svg>
              <span>{listening ? 'Listening…' : voiceSupported ? 'Speak entry' : 'Voice N/A'}</span>
            </button>

            <button
              type="button"
              onClick={openManualDraft}
              className="w-full btn-neutral text-[14px]"
            >
              + New entry
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0">
          <div className="w-full max-w-[1280px] mx-auto px-6 lg:px-10 py-7 space-y-6">
            {/* Top Bar */}
            <header className="flex items-center justify-between gap-4">
              <div>
                <h1 className="text-[28px] lg:text-[32px] font-bold tracking-tight leading-tight">
                  {desktopTab === 'dashboard'
                    ? `Namaste, ${shopName}`
                    : desktopTab === 'entries'
                      ? 'All entries'
                      : 'Customers'}
                </h1>
                <p className="text-[14px] text-[var(--color-muted)] mt-0.5">
                  {desktopTab === 'dashboard'
                    ? now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })
                    : desktopTab === 'entries'
                      ? `${entries.length} total entries · ${formatRupees(stats.totalDue)} pending`
                      : `${stats.customerCount} customers · ${stats.customersWithPhone} with phone number`}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="relative w-[320px] shrink-0">
                  <svg
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-[#7f868d] pointer-events-none"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search customers or phone"
                    aria-label="Search customers"
                    className="w-full min-h-12 rounded-full bg-white border border-black/6 pl-11 pr-4 text-[14px] text-[var(--color-ink)] placeholder:text-[#7f868d] outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/15"
                  />
                </div>
                {loggedIn ? (
                  <button
                    type="button"
                    onClick={() => setLoggedIn(false)}
                    className="h-12 px-3.5 shrink-0 rounded-full bg-white border border-black/6 text-[13px] font-semibold text-[var(--color-ink)] cursor-pointer shadow-sm active:scale-95 transition-all"
                    title="Logout"
                  >
                    Logout
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLoggedIn(true)}
                    aria-label="Login"
                    className="h-12 px-3.5 shrink-0 rounded-full bg-[var(--color-accent)] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer hover:bg-[#184bc7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 active:scale-95 transition-all"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                      <path d="m10 17 5-5-5-5" />
                      <path d="M15 12H3" />
                    </svg>
                    <span>Login</span>
                  </button>
                )}
              </div>
            </header>

            {/* ---------- TAB 1: DASHBOARD ---------- */}
            {desktopTab === 'dashboard' && (
              <>
                {/* 4 KPI Cards */}
                <section className="grid grid-cols-4 gap-4 lg:gap-5">
                  <div className="card-surface p-5 lg:p-6">
                    <p className="text-[13px] font-medium text-[var(--color-muted)]">Collected today</p>
                    <p className="text-[32px] lg:text-[36px] font-bold tracking-tight leading-none mt-3">
                      {formatRupees(stats.collectedToday)}
                    </p>
                    <p className="text-[12px] text-[var(--color-muted)] mt-2.5">
                      {stats.collectedTodayCount}{' '}
                      {stats.collectedTodayCount === 1 ? 'payment' : 'payments'} today
                    </p>
                  </div>

                  <div className="card-surface p-5 lg:p-6">
                    <p className="text-[13px] font-medium text-[var(--color-muted)]">This month</p>
                    <p className="text-[32px] lg:text-[36px] font-bold tracking-tight leading-none mt-3">
                      {formatRupees(stats.collectedMonth)}
                    </p>
                    <p className="text-[12px] text-[var(--color-muted)] mt-2.5">
                      {now.toLocaleDateString('en-IN', { month: 'long' })} collections
                    </p>
                  </div>

                  <div className="card-surface p-5 lg:p-6">
                    <p className="text-[13px] font-medium text-[var(--color-muted)]">Total due</p>
                    <p className="text-[32px] lg:text-[36px] font-bold tracking-tight leading-none mt-3">
                      {formatRupees(stats.totalDue)}
                    </p>
                    <p
                      className={`text-[12px] mt-2.5 ${
                        stats.overdueCount > 0 ? 'text-[#b42318] font-medium' : 'text-[var(--color-muted)]'
                      }`}
                    >
                      {stats.pendingCount} pending
                      {stats.overdueCount > 0 ? ` · ${stats.overdueCount} overdue` : ''}
                    </p>
                  </div>

                  <div className="card-surface p-5 lg:p-6">
                    <p className="text-[13px] font-medium text-[var(--color-muted)]">Customers</p>
                    <p className="text-[32px] lg:text-[36px] font-bold tracking-tight leading-none mt-3">
                      {stats.customerCount}
                    </p>
                    <p className="text-[12px] text-[var(--color-muted)] mt-2.5">
                      {stats.customersWithPhone} with phone number
                    </p>
                  </div>
                </section>

                {/* Main 2-column grid */}
                <section className="grid grid-cols-12 gap-5 lg:gap-6 items-start">
                  {/* Left column */}
                  <div className="col-span-5 space-y-5">
                    <div className="card-surface p-6 space-y-5">
                      <h2 className="text-[18px] font-bold tracking-tight">Aaj ka udhaar</h2>

                      <div className="flex items-end justify-between gap-4">
                        <div>
                          <p className="text-[44px] font-bold leading-none tracking-tight">
                            {stats.dueTodayCount}
                          </p>
                          <p className="mt-1.5 text-[13px] text-[var(--color-muted)]">due today</p>
                        </div>
                        <div className="text-right">
                          <p className="text-[20px] font-bold tracking-tight">
                            {formatRupees(stats.dueTodayAmount)}
                          </p>
                          <p className="text-[13px] text-[var(--color-muted)]">total due today</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3.5">
                        {stats.slots.map((slot, slotIdx) => {
                          const filled = getFilledBars(slot.count, maxSlotCount)
                          const isPastOrNow = slotIdx <= currentSlot
                          const isNow = slotIdx === currentSlot

                          return (
                            <div key={slot.label} className="space-y-2">
                              <div className="grid grid-cols-4 gap-1.5 h-16 items-end">
                                {Array.from({ length: BARS_PER_SLOT }).map((_, barIdx) => {
                                  const active = barIdx < filled
                                  let bg = 'bg-[#f1f2f3]'
                                  if (active) {
                                    bg = isPastOrNow ? 'bg-[#1c1f24]' : 'bg-[#8eaaf5]'
                                  } else if (isNow && barIdx === 0 && filled === 0) {
                                    bg = 'bg-white border-2 border-[#1d55e0]'
                                  }
                                  return (
                                    <div
                                      key={barIdx}
                                      className={`h-full rounded-lg transition-colors ${bg}`}
                                      title={`${slot.label}: ${slot.count} due (${formatRupees(slot.amount)})`}
                                    />
                                  )
                                })}
                              </div>
                              <div className="flex items-baseline justify-between gap-1">
                                <span className="text-[12px] text-[var(--color-muted)]">{slot.label}</span>
                                <span className="text-[12px] font-semibold text-[var(--color-ink)]">
                                  {slot.count}
                                </span>
                              </div>
                            </div>
                          )
                        })}
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--color-muted)] pt-1 border-t border-black/5">
                        <div className="flex items-center gap-4">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-sm bg-[#1c1f24]" />
                            Now / earlier
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-sm bg-[#8eaaf5]" />
                            Later today
                          </span>
                        </div>
                        {stats.dueTodayCount === 0 && <span>Nothing due today</span>}
                      </div>
                    </div>

                    {/* Quick add card */}
                    <div className="card-surface p-6 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-[17px] font-bold tracking-tight">Quick add</h2>
                        <button
                          type="button"
                          onClick={openManualDraft}
                          className="text-[13px] font-semibold text-[var(--color-accent)] cursor-pointer hover:underline"
                        >
                          Manual form
                        </button>
                      </div>
                      <form onSubmit={handleTypedSubmit} className="flex gap-2">
                        <input
                          type="text"
                          value={typedInput}
                          onChange={(e) => setTypedInput(e.target.value)}
                          placeholder="e.g. Javed, 50, kal"
                          aria-label="Quick add udhaar entry"
                          className="field-input flex-1"
                        />
                        <button
                          type="submit"
                          disabled={!typedInput.trim()}
                          className="btn-accent px-5 text-[14px] shrink-0"
                        >
                          Check
                        </button>
                      </form>
                      <p className="text-[12px] text-[var(--color-muted)]">
                        Confirm before saving — parser never guesses silently.
                      </p>
                    </div>
                  </div>

                  {/* Right column */}
                  <div className="col-span-7 space-y-5">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-[18px] font-bold tracking-tight">Aaj yaad dilaayein</h2>
                        <button
                          type="button"
                          onClick={() => setDesktopTab('entries')}
                          className="text-[13px] font-semibold text-[var(--color-accent)] cursor-pointer hover:underline"
                        >
                          View all entries ({entries.length})
                        </button>
                      </div>

                      {visibleReminders.length === 0 ? (
                        <div className="card-surface p-8 text-center space-y-1">
                          <p className="text-[15px] font-semibold">
                            {normalizedQuery ? 'No matching reminders' : 'All caught up'}
                          </p>
                          <p className="text-[13px] text-[var(--color-muted)]">
                            {normalizedQuery
                              ? `No overdue or due-today entries for "${searchQuery.trim()}".`
                              : 'No overdue or due-today reminders right now.'}
                          </p>
                        </div>
                      ) : (
                        <ul className="space-y-2.5">{visibleReminders.map(renderEntryRow)}</ul>
                      )}
                    </div>

                    {recentPaid.length > 0 && (
                      <div className="space-y-3">
                        <h2 className="text-[16px] font-bold tracking-tight text-[var(--color-muted)]">
                          Recently collected
                        </h2>
                        <ul className="grid grid-cols-2 gap-3">
                          {recentPaid.map((entry) => {
                            const name = customers[entry.customerId]?.name ?? entry.customerId
                            return (
                              <li
                                key={entry.id}
                                className="card-surface p-4 flex items-center gap-3"
                              >
                                <div className="h-10 w-10 shrink-0 rounded-full bg-[#e8f5ee] text-[#146c43] flex items-center justify-center text-[12px] font-bold">
                                  {getInitials(name)}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-[14px] font-semibold truncate">{name}</p>
                                  <p className="text-[12px] text-[var(--color-muted)]">
                                    {formatRupees(entry.paidAmount)} collected
                                  </p>
                                </div>
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                </section>

                {/* Bottom full-width card: Customer balances */}
                <section className="card-surface p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[18px] font-bold tracking-tight">Customers overview</h2>
                    <button
                      type="button"
                      onClick={() => setDesktopTab('customers')}
                      className="text-[13px] font-semibold text-[var(--color-accent)] cursor-pointer hover:underline"
                    >
                      Manage customers ({stats.customerCount})
                    </button>
                  </div>

                  {filteredCustomers.length === 0 ? (
                    <p className="text-[14px] text-[var(--color-muted)] py-2">
                      No customers yet. Add your first udhaar entry to see balances here.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="text-[12px] uppercase tracking-wider text-[var(--color-muted)] border-b border-black/6">
                            <th className="py-2.5 pr-4 font-semibold">Customer</th>
                            <th className="py-2.5 px-4 font-semibold">Phone</th>
                            <th className="py-2.5 px-4 font-semibold">Entries</th>
                            <th className="py-2.5 px-4 font-semibold text-right">Paid</th>
                            <th className="py-2.5 pl-4 font-semibold text-right">Pending</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/5">
                          {filteredCustomers.slice(0, 6).map((row) => (
                            <tr key={row.customer.id} className="text-[14px]">
                              <td className="py-3 pr-4">
                                <div className="flex items-center gap-3">
                                  <div className="h-9 w-9 shrink-0 rounded-full bg-[#eceeee] flex items-center justify-center text-[12px] font-bold text-[#3f444c]">
                                    {getInitials(row.customer.name)}
                                  </div>
                                  <span className="font-semibold">{row.customer.name}</span>
                                </div>
                              </td>
                              <td className="py-3 px-4 text-[var(--color-muted)]">
                                {row.customer.phone ? (
                                  <a
                                    href={`tel:${row.customer.phone}`}
                                    className="text-[var(--color-accent)] font-medium hover:underline"
                                  >
                                    {row.customer.phone}
                                  </a>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="py-3 px-4 text-[var(--color-muted)]">
                                {row.entriesCount}
                                {row.overdueCount > 0 && (
                                  <span className="ml-2 text-[#b42318] font-medium">
                                    ({row.overdueCount} overdue)
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right text-[var(--color-muted)]">
                                {formatRupees(row.paid)}
                              </td>
                              <td className="py-3 pl-4 text-right font-bold">
                                {formatRupees(row.due)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </>
            )}

            {/* ---------- TAB 2: ALL ENTRIES ---------- */}
            {desktopTab === 'entries' && (
              <section className="card-surface p-6 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    {(
                      [
                        { id: 'all', label: `All (${entries.length})` },
                        { id: 'overdue', label: `Overdue (${stats.overdueCount})` },
                        { id: 'pending', label: `Pending (${stats.pendingCount})` },
                        { id: 'paid', label: 'Paid' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setEntryFilter(f.id)}
                        className={`min-h-10 px-4 rounded-full text-[13px] font-semibold cursor-pointer transition-colors ${
                          entryFilter === f.id
                            ? 'bg-[var(--color-ink)] text-white'
                            : 'bg-[#f1f2f3] text-[#4b525a] hover:bg-[#e5e7e7]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredTableEntries.length === 0 ? (
                  <div className="py-12 text-center space-y-1">
                    <p className="text-[15px] font-semibold">No entries found</p>
                    <p className="text-[13px] text-[var(--color-muted)]">
                      Try changing the filter or search query.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="text-[12px] uppercase tracking-wider text-[var(--color-muted)] border-b border-black/6">
                          <th className="py-3 pr-4 font-semibold">Customer</th>
                          <th className="py-3 px-4 font-semibold">Due</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold text-right">Amount</th>
                          <th className="py-3 pl-4 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/5">
                        {filteredTableEntries.map((entry) => {
                          const customer = customers[entry.customerId]
                          const name = customer?.name ?? entry.customerId
                          const phone = customer?.phone?.trim()
                          const remaining = Math.max(0, entry.amount - entry.paidAmount)
                          const isPaid = entry.status === 'paid'
                          const isOverdue = !isPaid && entry.dueDate < todayStartMs

                          return (
                            <tr key={entry.id} className="text-[14px]">
                              <td className="py-3.5 pr-4">
                                <div className="flex items-center gap-3">
                                  <div className="h-9 w-9 shrink-0 rounded-full bg-[#eceeee] flex items-center justify-center text-[12px] font-bold text-[#3f444c]">
                                    {getInitials(name)}
                                  </div>
                                  <div>
                                    <p className="font-semibold">{name}</p>
                                    {phone && (
                                      <p className="text-[12px] text-[var(--color-muted)]">{phone}</p>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td
                                className={`py-3.5 px-4 ${
                                  isOverdue ? 'text-[#b42318] font-medium' : 'text-[var(--color-muted)]'
                                }`}
                              >
                                {isPaid
                                  ? entry.paidAt
                                    ? `Paid ${new Date(entry.paidAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
                                    : 'Paid'
                                  : formatDueShort(entry.dueDate, entry.dueHour, todayStartMs)}
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`px-2.5 py-1 rounded-full text-[12px] font-semibold ${
                                    isPaid
                                      ? 'bg-[#e8f5ee] text-[#146c43]'
                                      : isOverdue
                                        ? 'bg-[#fdecec] text-[#b42318]'
                                        : 'bg-[#eef3ff] text-[var(--color-accent)]'
                                  }`}
                                >
                                  {isPaid ? 'Paid' : isOverdue ? 'Overdue' : entry.status}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-right font-bold">
                                {formatRupees(isPaid ? entry.amount : remaining)}
                              </td>
                              <td className="py-3.5 pl-4 text-right">
                                {!isPaid ? (
                                  <div className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void handleMarkPaid(entry)}
                                      className="min-h-10 px-3.5 rounded-full bg-[#eceeee] text-[13px] font-semibold hover:bg-[#e1e4e4] cursor-pointer"
                                    >
                                      Mark Paid
                                    </button>
                                    {phone && (
                                      <a
                                        href={`tel:${phone}`}
                                        className="min-h-10 px-3.5 rounded-full bg-[var(--color-accent)] text-white text-[13px] font-semibold inline-flex items-center"
                                      >
                                        Call
                                      </a>
                                    )}
                                    {editPaidId === entry.id ? (
                                      <button
                                        type="button"
                                        onClick={() => setEditPaidId(null)}
                                        className="min-h-10 px-3.5 rounded-full bg-[#fdecec] text-[13px] font-medium text-[#b42318] hover:bg-[#fdecec] cursor-pointer"
                                        title="Cancel"
                                      >
                                        ✕
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => handleEditPaid(entry)}
                                        className="min-h-10 px-3.5 rounded-full bg-[#eef3ff] text-[13px] font-medium text-[var(--color-accent)] hover:bg-[#d9e9f7] cursor-pointer"
                                        title="Edit paid amount"
                                      >
                                        Edit
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[12px] text-[var(--color-muted)]">—</span>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {/* ---------- TAB 3: CUSTOMERS ---------- */}
            {desktopTab === 'customers' && (
              <section className="space-y-4">
                {filteredCustomers.length === 0 ? (
                  <div className="card-surface p-12 text-center space-y-1">
                    <p className="text-[15px] font-semibold">No customers found</p>
                    <p className="text-[13px] text-[var(--color-muted)]">
                      Add an udhaar entry using Speak or + New entry.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredCustomers.map((row) => (
                      <div key={row.customer.id} className="card-surface p-5 space-y-4">
                        <div className="flex items-center gap-3">
                          <div className="h-12 w-12 shrink-0 rounded-full bg-[#eceeee] flex items-center justify-center text-[14px] font-bold text-[#3f444c]">
                            {getInitials(row.customer.name)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[16px] font-bold truncate">{row.customer.name}</p>
                            <p className="text-[13px] text-[var(--color-muted)] truncate">
                              {row.customer.phone || 'No phone number'}
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 pt-3 border-t border-black/5">
                          <div>
                            <p className="text-[12px] text-[var(--color-muted)]">Pending</p>
                            <p className="text-[18px] font-bold">{formatRupees(row.due)}</p>
                          </div>
                          <div>
                            <p className="text-[12px] text-[var(--color-muted)]">Paid</p>
                            <p className="text-[18px] font-bold text-[#146c43]">
                              {formatRupees(row.paid)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery(row.customer.name)
                              setEntryFilter('all')
                              setDesktopTab('entries')
                            }}
                            className="text-[13px] font-semibold text-[var(--color-accent)] cursor-pointer hover:underline"
                          >
                            {row.entriesCount} {row.entriesCount === 1 ? 'entry' : 'entries'}
                          </button>

                          {row.customer.phone && (
                            <a
                              href={`tel:${row.customer.phone}`}
                              className="min-h-10 px-4 rounded-full bg-[var(--color-accent)] text-white text-[13px] font-semibold inline-flex items-center"
                            >
                              Call
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        </main>
      </div>

      {/* ======================= SHARED TOASTS & SHEETS ======================= */}
      {undoBanner && (
        <div className="fixed bottom-28 md:bottom-6 left-1/2 -translate-x-1/2 w-[calc(100%-32px)] max-w-[448px] z-30">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#111315] text-white px-4 py-3 shadow-lg">
            <span className="text-[14px] font-medium">{undoBanner.text}</span>
            <button
              type="button"
              onClick={() => void handleUndo()}
              className="min-h-12 px-4 rounded-full bg-white text-[#111315] text-[13px] font-bold cursor-pointer shrink-0"
            >
              Undo
            </button>
          </div>
        </div>
      )}

      {voiceStatus && (
        <div className="fixed bottom-28 md:bottom-6 left-1/2 -translate-x-1/2 w-[calc(100%-32px)] max-w-[448px] z-20">
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-white border border-black/10 px-4 py-3 shadow-md text-[13px] text-[var(--color-ink)]">
            <span>{voiceStatus}</span>
            <button
              type="button"
              onClick={() => setVoiceStatus(null)}
              className="min-h-12 px-2 font-semibold text-[var(--color-accent)] cursor-pointer shrink-0"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {showTypedSheet && (
        <div className="fixed inset-0 z-40 bg-black/35 flex items-end sm:items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-[448px] max-h-[calc(100dvh-32px)] overflow-y-auto bg-white rounded-3xl p-5 space-y-4 shadow-xl my-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-[20px] font-bold">New udhaar entry</h2>
              <button
                type="button"
                onClick={() => setShowTypedSheet(false)}
                className="min-h-12 px-3 text-[14px] font-semibold text-[var(--color-muted)] cursor-pointer"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleTypedSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="typed-entry"
                  className="block text-[13px] font-medium text-[var(--color-muted)] mb-1.5"
                >
                  Type name, amount, and due day
                </label>
                <input
                  id="typed-entry"
                  type="text"
                  value={typedInput}
                  onChange={(e) => setTypedInput(e.target.value)}
                  placeholder="e.g. Javed, 50, kal"
                  className="field-input"
                  autoFocus
                />
              </div>

              <p className="text-[12px] text-[var(--color-muted)]">
                Voice input requires an internet connection in supported browsers.
              </p>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={openManualDraft}
                  className="btn-neutral flex-1 text-[14px]"
                >
                  Fill manually
                </button>
                <button
                  type="submit"
                  disabled={!typedInput.trim()}
                  className="btn-accent flex-1 text-[14px]"
                >
                  Check
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingShop && (
        <div className="fixed inset-0 z-40 bg-black/35 flex items-end sm:items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-[448px] max-h-[calc(100dvh-32px)] overflow-y-auto bg-white rounded-3xl p-5 space-y-4 shadow-xl my-auto">
            <h2 className="text-[20px] font-bold">Shop name</h2>
            <form onSubmit={handleSaveShopName} className="space-y-4">
              <input
                type="text"
                value={shopDraft}
                onChange={(e) => setShopDraft(e.target.value)}
                placeholder="e.g. Sharma Kirana"
                className="field-input"
                autoFocus
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingShop(false)}
                  className="btn-neutral flex-1 text-[14px]"
                >
                  Cancel
                </button>
                <button type="submit" className="btn-accent flex-1 text-[14px]">
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {draft && (
        <div className="fixed inset-0 z-50 bg-black/35 flex items-end sm:items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-[448px] max-h-[calc(100dvh-32px)] overflow-y-auto bg-white rounded-3xl p-5 space-y-4 shadow-xl my-auto">
            <div>
              <h2 className="text-[20px] font-bold">Confirm before saving</h2>
              <p className="text-[13px] text-[var(--color-muted)] mt-0.5">
                From: &ldquo;{draft.rawText}&rdquo;
              </p>
            </div>

            {draft.working.length > 0 && (
              <div className="rounded-2xl bg-[#eef3ff] border border-[#c9dafc] px-3.5 py-2.5 text-[13px] text-[#153e9e] space-y-0.5">
                {draft.working.map((line, i) => (
                  <p key={i} className="font-medium">
                    Calculated: {line}
                  </p>
                ))}
              </div>
            )}

            {draft.errors.length > 0 && (
              <ul className="space-y-1 rounded-2xl bg-[#fff4e5] border border-[#f7d7a8] px-3.5 py-2.5 text-[13px] text-[#8a4b00]">
                {draft.errors.map((err) => (
                  <li key={err}>{ERROR_LABELS[err] ?? err}</li>
                ))}
              </ul>
            )}

            <form onSubmit={(e) => void handleConfirmSave(e)} className="space-y-3.5">
              {isSplitDraft && draft.splitEntries ? (
                <div className="space-y-2.5">
                  {draft.splitEntries.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-medium text-[var(--color-muted)] mb-1">
                          Person {idx + 1}
                        </label>
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) => {
                            const next = [...draft.splitEntries!]
                            next[idx] = { ...next[idx], name: e.target.value }
                            setDraft({ ...draft, splitEntries: next })
                          }}
                          className="field-input"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-medium text-[var(--color-muted)] mb-1">
                          Amount (₹)
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          inputMode="numeric"
                          value={row.amount}
                          onChange={(e) => {
                            const next = [...draft.splitEntries!]
                            next[idx] = { ...next[idx], amount: e.target.value }
                            setDraft({ ...draft, splitEntries: next })
                          }}
                          className="field-input"
                          required
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="confirm-name"
                      className="block text-[13px] font-medium text-[var(--color-muted)] mb-1"
                    >
                      Customer name
                    </label>
                    <input
                      id="confirm-name"
                      type="text"
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      placeholder="Enter name"
                      className="field-input"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="confirm-amount"
                        className="block text-[13px] font-medium text-[var(--color-muted)] mb-1"
                      >
                        Amount (₹)
                      </label>
                      <input
                        id="confirm-amount"
                        type="number"
                        min="1"
                        step="1"
                        inputMode="numeric"
                        value={draft.amount}
                        onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
                        placeholder="50"
                        className="field-input"
                        required
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="confirm-phone"
                        className="block text-[13px] font-medium text-[var(--color-muted)] mb-1"
                      >
                        Phone (optional)
                      </label>
                      <input
                        id="confirm-phone"
                        type="tel"
                        inputMode="tel"
                        value={draft.phone}
                        onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                        placeholder="9876543210"
                        className="field-input"
                      />
                    </div>
                  </div>
                </>
              )}

              {!isPaymentDraft && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="confirm-date"
                      className="block text-[13px] font-medium text-[var(--color-muted)] mb-1"
                    >
                      Due date
                    </label>
                    <input
                      id="confirm-date"
                      type="date"
                      value={draft.dueDate}
                      onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })}
                      className="field-input"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="confirm-hour"
                      className="block text-[13px] font-medium text-[var(--color-muted)] mb-1"
                    >
                      Due hour (0–23)
                    </label>
                    <input
                      id="confirm-hour"
                      type="number"
                      min="0"
                      max="23"
                      step="1"
                      inputMode="numeric"
                      value={draft.dueHour}
                      onChange={(e) => setDraft({ ...draft, dueHour: e.target.value })}
                      placeholder="18"
                      className="field-input"
                    />
                  </div>
                </div>
              )}

              {isPaymentDraft && oldestPendingMatch && (
                <p className="text-[13px] text-[var(--color-muted)]">
                  Oldest pending entry for <strong>{draft.name}</strong>:{' '}
                  <strong>
                    {formatRupees(oldestPendingMatch.amount - oldestPendingMatch.paidAmount)}
                  </strong>
                </p>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="btn-neutral flex-1 text-[15px]"
                >
                  Cancel
                </button>
                {isPaymentDraft ? (
                  <button
                    type="button"
                    disabled={!oldestPendingMatch || saving}
                    onClick={() => void handleApplyPayment()}
                    className="btn-accent flex-1 text-[15px]"
                  >
                    {saving ? 'Applying…' : 'Apply to oldest due'}
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!canSaveDraft || saving}
                    className="btn-accent flex-1 text-[15px]"
                  >
                    {saving ? 'Saving…' : isSplitDraft ? 'Save 2 Entries' : 'Confirm & Save'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
