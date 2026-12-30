import { useState, useRef, useEffect, useMemo } from 'react'
import { parseVoiceInput } from '../parser'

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

type WrongReason = 'speech' | 'parser'

interface TestLogItem {
  id: string
  timestamp: string
  heardText: string
  parsedName: string | null
  parsedAmount: number | null
  parsedDate: string | null
  parsedHour: number | null
  errors: string[]
  verdict: 'sahi' | 'galat' | null
  wrongReason: WrongReason | null
}

const STORAGE_KEY = 'bolkhata_test_log'

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor
    webkitSpeechRecognition?: SpeechRecognitionConstructor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

function loadLog(): TestLogItem[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as TestLogItem[]) : []
  } catch {
    return []
  }
}

function formatParsedDate(now: Date, deltaDays: number | null): string | null {
  if (deltaDays === null) return null
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + deltaDays)
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function csvCell(value: string | number | null | undefined): string {
  const str = value == null ? '' : String(value)
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function TestLogScreen() {
  const [items, setItems] = useState<TestLogItem[]>(loadLog)
  const [lang, setLang] = useState<'hi-IN' | 'en-IN'>('hi-IN')
  const [listening, setListening] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [manualText, setManualText] = useState('')
  const [pickingReasonId, setPickingReasonId] = useState<string | null>(null)

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null)
  const voiceSupported = getSpeechRecognitionCtor() !== null

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    } catch {
      // Ignore storage quota errors in dev log
    }
  }, [items])

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop()
      }
    }
  }, [])

  const recordSentence = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return

    const now = new Date()
    const result = parseVoiceInput(trimmed, now)
    const entry: TestLogItem = {
      id: crypto.randomUUID(),
      timestamp: now.toISOString(),
      heardText: trimmed,
      parsedName: result.name,
      parsedAmount: result.amount,
      parsedDate: formatParsedDate(now, result.deltaDays),
      parsedHour: result.dueHour,
      errors: result.errors,
      verdict: null,
      wrongReason: null,
    }
    setItems((prev) => [entry, ...prev])
  }

  const handleToggleListening = () => {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      setStatus('Voice input is not supported in this browser.')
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
        setListening(false)
        setStatus(null)
        if (spoken.trim()) {
          recordSentence(spoken)
        } else {
          setStatus('No speech detected. Try again.')
        }
      }

      recognition.onerror = (event) => {
        setListening(false)
        setStatus(`Voice error: ${event.error ?? 'unknown'}`)
      }

      recognition.onend = () => {
        setListening(false)
      }

      setStatus(null)
      setListening(true)
      recognition.start()
    } catch {
      setListening(false)
      setStatus('Could not start voice recognition.')
    }
  }

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualText.trim()) return
    recordSentence(manualText)
    setManualText('')
  }

  const markSahi = (id: string) => {
    setPickingReasonId(null)
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, verdict: 'sahi', wrongReason: null } : item
      )
    )
  }

  const markGalatReason = (id: string, reason: WrongReason) => {
    setPickingReasonId(null)
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, verdict: 'galat', wrongReason: reason } : item
      )
    )
  }

  const handleExportCsv = () => {
    const header = [
      'timestamp',
      'heard_text',
      'parsed_name',
      'parsed_amount',
      'parsed_date',
      'parsed_hour',
      'errors',
      'verdict',
      'wrong_reason',
    ].join(',')

    const rows = items.map((item) =>
      [
        csvCell(item.timestamp),
        csvCell(item.heardText),
        csvCell(item.parsedName),
        csvCell(item.parsedAmount),
        csvCell(item.parsedDate),
        csvCell(item.parsedHour != null ? `${String(item.parsedHour).padStart(2, '0')}:00` : ''),
        csvCell(item.errors.join('; ')),
        csvCell(item.verdict ?? 'unreviewed'),
        csvCell(
          item.wrongReason === 'speech'
            ? 'speech heard wrong'
            : item.wrongReason === 'parser'
              ? 'parser wrong'
              : ''
        ),
      ].join(',')
    )

    const csv = [header, ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `bolkhata-test-log-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const totals = useMemo(() => {
    let sahi = 0
    let galat = 0
    let speechWrong = 0
    let parserWrong = 0
    let pending = 0

    for (const item of items) {
      if (item.verdict === 'sahi') sahi += 1
      else if (item.verdict === 'galat') {
        galat += 1
        if (item.wrongReason === 'speech') speechWrong += 1
        if (item.wrongReason === 'parser') parserWrong += 1
      } else {
        pending += 1
      }
    }
    return { total: items.length, sahi, galat, speechWrong, parserWrong, pending }
  }, [items])

  return (
    <div className="min-h-screen bg-[var(--color-canvas)] text-[var(--color-ink)] px-4 py-6 md:px-8 md:py-10">
      <div className="mx-auto w-full max-w-[960px] space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-[28px] md:text-[32px] font-bold tracking-tight">
                Voice Test Log
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-[#eef3ff] text-[var(--color-accent)] text-[12px] font-semibold">
                DEV ONLY
              </span>
            </div>
            <p className="text-[14px] text-[var(--color-muted)] mt-0.5">
              Speak sentences, check parsed output, and export results as CSV.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <a href="/" className="btn-neutral px-4 text-[14px]">
              Back to app
            </a>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={items.length === 0}
              className="btn-accent px-5 text-[14px]"
            >
              Export CSV
            </button>
          </div>
        </header>

        {/* Totals */}
        <section className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
          <div className="card-surface p-4">
            <p className="text-[12px] text-[var(--color-muted)]">Total</p>
            <p className="text-[24px] font-bold mt-1">{totals.total}</p>
          </div>
          <div className="card-surface p-4">
            <p className="text-[12px] text-[var(--color-muted)]">Sahi</p>
            <p className="text-[24px] font-bold text-[#146c43] mt-1">{totals.sahi}</p>
          </div>
          <div className="card-surface p-4">
            <p className="text-[12px] text-[var(--color-muted)]">Galat</p>
            <p className="text-[24px] font-bold text-[#b42318] mt-1">{totals.galat}</p>
          </div>
          <div className="card-surface p-4">
            <p className="text-[12px] text-[var(--color-muted)]">Speech wrong</p>
            <p className="text-[24px] font-bold mt-1">{totals.speechWrong}</p>
          </div>
          <div className="card-surface p-4">
            <p className="text-[12px] text-[var(--color-muted)]">Parser wrong</p>
            <p className="text-[24px] font-bold mt-1">{totals.parserWrong}</p>
          </div>
          <div className="card-surface p-4">
            <p className="text-[12px] text-[var(--color-muted)]">Unreviewed</p>
            <p className="text-[24px] font-bold text-[var(--color-muted)] mt-1">{totals.pending}</p>
          </div>
        </section>

        {/* Controls */}
        <section className="card-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleToggleListening}
              className={`min-h-12 px-6 rounded-full text-white font-semibold text-[15px] inline-flex items-center gap-2 cursor-pointer ${
                listening ? 'bg-[#b42318]' : 'bg-[var(--color-accent)]'
              }`}
            >
              {listening ? 'Stop listening…' : voiceSupported ? 'Speak sentence' : 'Voice N/A'}
            </button>

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'hi-IN' ? 'en-IN' : 'hi-IN'))}
              className="btn-neutral px-4 text-[14px]"
            >
              {lang === 'hi-IN' ? 'हिन्दी (hi-IN)' : 'English (en-IN)'}
            </button>

            {items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPickingReasonId(null)
                  setItems([])
                }}
                className="min-h-12 px-3 text-[13px] font-semibold text-[#b42318] cursor-pointer ml-auto"
              >
                Clear log
              </button>
            )}
          </div>

          {status && (
            <p className="text-[13px] text-[#8a4b00] bg-[#fff4e5] border border-[#f7d7a8] rounded-xl px-3.5 py-2">
              {status}
            </p>
          )}

          <form onSubmit={handleManualSubmit} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Or type test sentence: 1500 15 january ko akash dega"
              className="field-input flex-1"
            />
            <button type="submit" disabled={!manualText.trim()} className="btn-neutral px-5 text-[14px]">
              Log & Parse
            </button>
          </form>
        </section>

        {/* Log Items */}
        <section className="space-y-3">
          {items.length === 0 ? (
            <div className="card-surface p-10 text-center text-[14px] text-[var(--color-muted)]">
              No test sentences logged yet. Speak or type a sentence above.
            </div>
          ) : (
            <ul className="space-y-3">
              {items.map((item) => (
                <li key={item.id} className="card-surface p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <p className="text-[12px] text-[var(--color-muted)]">
                        Heard ({new Date(item.timestamp).toLocaleTimeString('en-IN')})
                      </p>
                      <p className="text-[17px] font-semibold break-words">
                        &ldquo;{item.heardText}&rdquo;
                      </p>
                    </div>

                    {item.verdict && (
                      <span
                        className={`px-3 py-1 rounded-full text-[12px] font-semibold shrink-0 ${
                          item.verdict === 'sahi'
                            ? 'bg-[#e8f5ee] text-[#146c43]'
                            : 'bg-[#fdecec] text-[#b42318]'
                        }`}
                      >
                        {item.verdict === 'sahi'
                          ? 'Sahi'
                          : item.wrongReason === 'speech'
                            ? 'Galat · Speech heard wrong'
                            : 'Galat · Parser wrong'}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-2 border-t border-black/6 text-[14px]">
                    <div>
                      <p className="text-[12px] text-[var(--color-muted)]">Name</p>
                      <p className="font-semibold">{item.parsedName ?? '—'}</p>
                    </div>
                    <div>
                      <p className="text-[12px] text-[var(--color-muted)]">Amount</p>
                      <p className="font-semibold">
                        {item.parsedAmount != null ? `₹${item.parsedAmount}` : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[12px] text-[var(--color-muted)]">Date</p>
                      <p className="font-semibold">
                        {item.parsedDate
                          ? `${item.parsedDate}${item.parsedHour != null ? `, ${String(item.parsedHour).padStart(2, '0')}:00` : ''}`
                          : '—'}
                      </p>
                    </div>
                  </div>

                  {item.errors.length > 0 && (
                    <p className="text-[12px] text-[#8a4b00]">
                      Errors: {item.errors.join(', ')}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => markSahi(item.id)}
                      className={`min-h-12 px-5 rounded-full text-[14px] font-semibold cursor-pointer transition-colors ${
                        item.verdict === 'sahi'
                          ? 'bg-[#146c43] text-white'
                          : 'bg-[#e8f5ee] text-[#146c43] hover:bg-[#d6ede0]'
                      }`}
                    >
                      Sahi
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickingReasonId(item.id)}
                      className={`min-h-12 px-5 rounded-full text-[14px] font-semibold cursor-pointer transition-colors ${
                        item.verdict === 'galat'
                          ? 'bg-[#b42318] text-white'
                          : 'bg-[#fdecec] text-[#b42318] hover:bg-[#fad8d8]'
                      }`}
                    >
                      Galat
                    </button>
                  </div>

                  {pickingReasonId === item.id && (
                    <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[#f7f8f8] border border-black/8 p-3">
                      <span className="text-[13px] font-medium text-[var(--color-muted)] mr-1">
                        What went wrong?
                      </span>
                      <button
                        type="button"
                        onClick={() => markGalatReason(item.id, 'speech')}
                        className="btn-neutral px-4 text-[13px]"
                      >
                        Speech heard wrong
                      </button>
                      <button
                        type="button"
                        onClick={() => markGalatReason(item.id, 'parser')}
                        className="btn-neutral px-4 text-[13px]"
                      >
                        Parser wrong
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
