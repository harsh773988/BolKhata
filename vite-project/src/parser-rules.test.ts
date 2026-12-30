import { describe, it, expect } from 'vitest'
import { parseVoiceInput } from './parser'

// Fixed now: Wed 30 Dec 2026 11:55 IST
const NOW = new Date(2026, 11, 30, 11, 55, 0)

describe('BolKhata Parser — 9 General Rules', () => {
  it('Rule 1: self-correction picks the later number with working', () => {
    const r = parseVoiceInput('Javed ko pachaas nahi nahi saath likho kal', NOW)
    expect(r.name).toBe('Javed')
    expect(r.amount).toBe(60)
    expect(r.deltaDays).toBe(1)
    expect(r.working?.some((w) => w.includes('50') && w.includes('60'))).toBe(true)
  })

  it('Rule 2: items joined by "aur" sum amounts with working', () => {
    const r = parseVoiceInput('Sonu ke pachaas aur biscuit ke bees aaj', NOW)
    expect(r.name).toBe('Sonu')
    expect(r.amount).toBe(70)
    expect(r.deltaDays).toBe(0)
    expect(r.working?.some((w) => w.includes('50 + 20 = 70'))).toBe(true)
  })

  it('Rule 3: part payment at purchase computes remaining balance with working', () => {
    const r = parseVoiceInput('Ramesh ne do sau ka liya sau de diya baaki kal', NOW)
    expect(r.name).toBe('Ramesh')
    expect(r.amount).toBe(100)
    expect(r.deltaDays).toBe(1)
    expect(r.errors).not.toContain('amountUnsure')
    expect(r.working?.some((w) => w.includes('200 - 100 = 100'))).toBe(true)
  })

  it('Rule 4: "Aman aur Aryan dono ke sau sau" splits into two entries', () => {
    const r = parseVoiceInput('Aman aur Aryan dono ke sau sau', NOW)
    expect(r.splitEntries).toEqual([
      { name: 'Aman', amount: 100 },
      { name: 'Aryan', amount: 100 },
    ])
  })

  it('Rule 5: "Do ko do sau do kal" -> name Do, amount 200, 31 Dec', () => {
    const r = parseVoiceInput('Do ko do sau do kal', NOW)
    expect(r.name).toBe('Do')
    expect(r.amount).toBe(200)
    expect(r.deltaDays).toBe(1)
  })

  it('Rule 6: "Javed ka purana pachaas mila khata saaf karo" -> payment of 50, no new udhaar', () => {
    const r = parseVoiceInput('Javed ka purana pachaas mila khata saaf karo', NOW)
    expect(r.name).toBe('Javed')
    expect(r.amount).toBe(50)
    expect(r.errors).toContain('paymentIntent')
  })

  it('Rule 7: "mahine ke end" -> last day of current month (31 Dec 2026)', () => {
    const r = parseVoiceInput('Chai wale ko dedh sau mahine ke end mein', NOW)
    expect(r.name).toBe('Chai wale')
    expect(r.amount).toBe(150)
    expect(r.deltaDays).toBe(1) // 31 Dec 2026
    expect(r.errors).not.toContain('dateUnsure')
    expect(r.working?.some((w) => w.toLowerCase().includes('end'))).toBe(true)
  })

  it('Rule 8: "shayad parso" after "kal" picks later date (1 Jan), amount stays ask', () => {
    const r = parseVoiceInput('Rahul bolta hai kal dega shayad parso', NOW)
    expect(r.name).toBe('Rahul')
    expect(r.amount).toBeNull()
    expect(r.errors).toContain('amountMissing')
    expect(r.deltaDays).toBe(2) // 1 Jan 2027
    expect(r.errors).not.toContain('dateUnsure')
    expect(r.working?.some((w) => w.toLowerCase().includes('parso'))).toBe(true)
  })

  it('Rule 9: "holi ke baad" stays dateUnsure with Verma ji, 2500', () => {
    const r = parseVoiceInput('Verma ji ka 2.5 hazaar holi ke baad', NOW)
    expect(r.name).toBe('Verma ji')
    expect(r.amount).toBe(2500)
    expect(r.deltaDays).toBeNull()
    expect(r.errors).toContain('dateUnsure')
    expect(r.errors).not.toContain('dueTimePast')
  })
})
