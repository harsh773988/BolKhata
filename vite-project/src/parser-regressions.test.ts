import { describe, it, expect } from 'vitest'
import { parseVoiceInput } from './parser'

// Fixed now: 30 Dec 2026 11:55 IST (Wednesday)
const nowDec30 = new Date(2026, 11, 30, 11, 55, 0)

describe('BolKhata Parser Regressions (30 Dec 2026)', () => {
  // ===== Priority 1: Silent wrong values =====

  it('parses "पिछले हफ्ते का तीन सौ रिंकू आज देगा" → रिंकू, 300, today', () => {
    const result = parseVoiceInput('पिछले हफ्ते का तीन सौ रिंकू आज देगा', nowDec30)
    expect(result.name).toBe('रिंकू')
    expect(result.amount).toBe(300)
    expect(result.deltaDays).toBe(0)
    expect(result.dueHour).toBe(18)
    expect(result.errors).toEqual([])
  })

  it('sums items for "Sonu ke pachaas aur biscuit ke bees aaj"', () => {
    const result = parseVoiceInput('Sonu ke pachaas aur biscuit ke bees aaj', nowDec30)
    expect(result.name).toBe('Sonu')
    expect(result.amount).toBe(70)
    expect(result.working?.some((w) => w.includes('50 + 20 = 70'))).toBe(true)
  })

  it('uses later amount for self-correction "Javed ko pachaas nahi nahi saath likho kal"', () => {
    const result = parseVoiceInput('Javed ko pachaas nahi nahi saath likho kal', nowDec30)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBe(60)
    expect(result.working?.some((w) => w.includes('50') && w.includes('60'))).toBe(true)
  })

  it('parses "Pandrah sau pandrah tarikh ko Salim" → Salim, 1500, 15 Jan 2027', () => {
    const result = parseVoiceInput('Pandrah sau pandrah tarikh ko Salim', nowDec30)
    expect(result.name).toBe('Salim')
    expect(result.amount).toBe(1500)
    expect(result.deltaDays).toBe(16) // 30 Dec 2026 -> 15 Jan 2027
    expect(result.dueHour).toBe(18)
    expect(result.errors).toEqual([])
  })

  it('flags payment intent for "Javed ka purana pachaas mila khata saaf karo"', () => {
    const result = parseVoiceInput('Javed ka purana pachaas mila khata saaf karo', nowDec30) as ReturnType<typeof parseVoiceInput> & {
      intent?: string
    }
    expect(result.name).toBe('Javed')
    expect(result.amount).toBe(50)
    expect(result.errors).toContain('paymentIntent')
  })

  // ===== Priority 2: Wrong names =====

  it('never picks number words, units, or filler words as names', () => {
    const cases = [
      'sava sau kal',
      'paune do sau kal',
      'pandrah sau kal',
      'kilo aata sau kal',
      'mein kal',
      'mahine ke end',
      'pichle hafte pachaas kal',
    ]
    const forbidden = new Set([
      'sava',
      'paune',
      'pandrah',
      'kilo',
      'mein',
      'mahine',
      'pichle',
    ])
    for (const input of cases) {
      const result = parseVoiceInput(input, nowDec30)
      if (result.name !== null) {
        expect(forbidden.has(result.name.toLowerCase()), `"${input}" got forbidden name "${result.name}"`).toBe(false)
      }
    }
  })

  // ===== Priority 3: Missing values =====

  it('parses Hindi number words like "nabbe" and Devanagari "नब्बे"', () => {
    const r1 = parseVoiceInput('Ramesh nabbe kal', nowDec30)
    expect(r1.name).toBe('Ramesh')
    expect(r1.amount).toBe(90)
    expect(r1.deltaDays).toBe(1)

    const r2 = parseVoiceInput('रमेश नब्बे कल', nowDec30)
    expect(r2.name).toBe('रमेश')
    expect(r2.amount).toBe(90)
    expect(r2.deltaDays).toBe(1)
  })

  it('parses decimal hazaar "2.5 hazaar" as 2500', () => {
    const result = parseVoiceInput('Raju 2.5 hazaar kal', nowDec30)
    expect(result.name).toBe('Raju')
    expect(result.amount).toBe(2500)
    expect(result.deltaDays).toBe(1)
  })

  it('parses "paune do hazaar" as 1750 and "सवा दो सौ" as 225', () => {
    const r1 = parseVoiceInput('Amit paune do hazaar kal', nowDec30)
    expect(r1.name).toBe('Amit')
    expect(r1.amount).toBe(1750)

    const r2 = parseVoiceInput('अमित सवा दो सौ कल', nowDec30)
    expect(r2.name).toBe('अमित')
    expect(r2.amount).toBe(225)
  })

  it('ignores quantity unit in "दो किलो आटा सौ रुपये" → amount 100', () => {
    const result = parseVoiceInput('दो किलो आटा सौ रुपये', nowDec30)
    expect(result.amount).toBe(100)
    expect(result.errors).not.toContain('amountUnsure')
  })

  it('treats "15 ko" as date in "Akash 15 ko 1500 dega"', () => {
    const result = parseVoiceInput('Akash 15 ko 1500 dega', nowDec30)
    expect(result.name).toBe('Akash')
    expect(result.amount).toBe(1500)
    expect(result.deltaDays).toBe(16) // 30 Dec 2026 -> 15 Jan 2027
    expect(result.dueHour).toBe(18)
  })

  it('parses "somvaar" as next Monday (4 Jan 2027, deltaDays 5)', () => {
    const result = parseVoiceInput('Ramesh 50 somvaar', nowDec30)
    expect(result.name).toBe('Ramesh')
    expect(result.amount).toBe(50)
    expect(result.deltaDays).toBe(5)
    expect(result.dueHour).toBe(18)
    expect(result.errors).toEqual([])
  })

  it('handles date correction "aaj nahi kal" as kal', () => {
    const result = parseVoiceInput('Ramesh 50 aaj nahi kal', nowDec30)
    expect(result.name).toBe('Ramesh')
    expect(result.amount).toBe(50)
    expect(result.deltaDays).toBe(1)
    expect(result.dueHour).toBe(18)
    expect(result.errors).toEqual([])
  })

  // ===== Priority 4: dueTimePast must not appear when there is no date =====

  it('does not include dueTimePast when there is no date', () => {
    const result = parseVoiceInput('Javed, pachaas', nowDec30)
    expect(result.errors).toContain('dateUnsure')
    expect(result.errors).not.toContain('dueTimePast')
  })

  // ===== Keep unsure =====

  it('keeps uncertain phrases unsure', () => {
    const twoPeople = parseVoiceInput('Aman aur Aryan 200 kal', nowDec30)
    expect(twoPeople.errors.length).toBeGreaterThan(0)

    const maybeDay = parseVoiceInput('Javed 100 shayad parso', nowDec30)
    expect(maybeDay.errors).toContain('dateUnsure')

    const monthEnd = parseVoiceInput('Javed 100 mahine ke end', nowDec30)
    expect(monthEnd.deltaDays).toBe(1) // 31 Dec 2026
    expect(monthEnd.errors).not.toContain('dateUnsure')

    const holi = parseVoiceInput('Javed 100 holi ke baad', nowDec30)
    expect(holi.errors).toContain('dateUnsure')

    const partPay = parseVoiceInput('Javed 200 saude diya baaki', nowDec30)
    expect(partPay.errors.length).toBeGreaterThan(0)
  })
})
