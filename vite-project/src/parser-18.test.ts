import { describe, it, expect } from 'vitest'
import { parseVoiceInput } from './parser'

// Fixed now: Wed 30 Dec 2026 11:55 IST
const NOW = new Date(2026, 11, 30, 11, 55, 0)

describe('BolKhata Parser — 18 Benchmark Sentences', () => {
  it('1. Javed ko pachaas nahi nahi saath likho kal -> Javed, 60 or ask, 31 Dec', () => {
    const r = parseVoiceInput('Javed ko pachaas nahi nahi saath likho kal', NOW)
    expect(r.name).toBe('Javed')
    expect(r.amount === 60 || (r.amount === null && r.errors.includes('amountUnsure'))).toBe(true)
    expect(r.deltaDays).toBe(1) // 31 Dec
  })

  it('2. Ramesh ne do sau ka liya sau de diya baaki kal -> Ramesh, 100 (200 - 100), 31 Dec', () => {
    const r = parseVoiceInput('Ramesh ne do sau ka liya sau de diya baaki kal', NOW)
    expect(r.name).toBe('Ramesh')
    expect(r.amount).toBe(100)
    expect(r.deltaDays).toBe(1) // 31 Dec
    expect(r.working?.some((w) => w.includes('200 - 100 = 100'))).toBe(true)
  })

  it('3. Hazaar mein pachaas kam Irfan parso -> Irfan, 950 or ask, 1 Jan', () => {
    const r = parseVoiceInput('Hazaar mein pachaas kam Irfan parso', NOW)
    expect(r.name).toBe('Irfan')
    expect(r.amount === 950 || (r.amount === null && r.errors.includes('amountUnsure'))).toBe(true)
    expect(r.deltaDays).toBe(2) // 1 Jan
  })

  it('4. Sonu ke pachaas aur biscuit ke bees aaj -> Sonu, 70 or ask, 30 Dec', () => {
    const r = parseVoiceInput('Sonu ke pachaas aur biscuit ke bees aaj', NOW)
    expect(r.name).toBe('Sonu')
    expect(r.amount === 70 || (r.amount === null && r.errors.includes('amountUnsure'))).toBe(true)
    expect(r.deltaDays).toBe(0) // 30 Dec
  })

  it('5. दो किलो आटा सौ रुपये गीता कल -> गीता, 100, 31 Dec', () => {
    const r = parseVoiceInput('दो किलो आटा सौ रुपये गीता कल', NOW)
    expect(r.name).toBe('गीता')
    expect(r.amount).toBe(100)
    expect(r.deltaDays).toBe(1) // 31 Dec
  })

  it('6. Akash 15 ko 1500 dega -> Akash, 1500, 15 Jan', () => {
    const r = parseVoiceInput('Akash 15 ko 1500 dega', NOW)
    expect(r.name).toBe('Akash')
    expect(r.amount).toBe(1500)
    expect(r.deltaDays).toBe(16) // 15 Jan
  })

  it('7. Pandrah sau pandrah tarikh ko Salim -> Salim, 1500, 15 Jan', () => {
    const r = parseVoiceInput('Pandrah sau pandrah tarikh ko Salim', NOW)
    expect(r.name).toBe('Salim')
    expect(r.amount).toBe(1500)
    expect(r.deltaDays).toBe(16) // 15 Jan
  })

  it('8. Paune do hazaar Nasir ke agle mahine ki paanch -> Nasir, 1750, 5 Jan', () => {
    const r = parseVoiceInput('Paune do hazaar Nasir ke agle mahine ki paanch', NOW)
    expect(r.name).toBe('Nasir')
    expect(r.amount).toBe(1750)
    expect(r.deltaDays).toBe(6) // 5 Jan
  })

  it('9. सवा दो सौ मुन्ना आज नहीं कल -> मुन्ना, 225, 31 Dec', () => {
    const r = parseVoiceInput('सवा दो सौ मुन्ना आज नहीं कल', NOW)
    expect(r.name).toBe('मुन्ना')
    expect(r.amount).toBe(225)
    expect(r.deltaDays).toBe(1) // 31 Dec
  })

  it('10. Do ko do sau do kal -> name Do or ask, 200 or ask, 31 Dec', () => {
    const r = parseVoiceInput('Do ko do sau do kal', NOW)
    expect(r.name === 'Do' || r.name === null).toBe(true)
    expect(r.amount === 200 || (r.amount === null && r.errors.includes('amountUnsure'))).toBe(true)
    expect(r.deltaDays).toBe(1) // 31 Dec
  })

  it('11. Javed ka purana pachaas mila khata saaf karo -> payment, no new udhaar', () => {
    const r = parseVoiceInput('Javed ka purana pachaas mila khata saaf karo', NOW)
    expect(r.errors).toContain('paymentIntent')
  })

  it('12. Rahul bolta hai kal dega shayad parso -> Rahul, ask amount, 1 Jan', () => {
    const r = parseVoiceInput('Rahul bolta hai kal dega shayad parso', NOW)
    expect(r.name).toBe('Rahul')
    expect(r.amount).toBeNull()
    expect(r.errors).toContain('amountMissing')
    expect(r.deltaDays).toBe(2) // 1 Jan
  })

  it('13. Chai wale ko dedh sau mahine ke end mein -> Chai wale, 150, 31 Dec', () => {
    const r = parseVoiceInput('Chai wale ko dedh sau mahine ke end mein', NOW)
    expect(r.name).toBe('Chai wale')
    expect(r.amount).toBe(150)
    expect(r.deltaDays).toBe(1) // 31 Dec
    expect(r.errors).not.toContain('dateUnsure')
    expect(r.errors).not.toContain('dueTimePast')
  })

  it('14. Verma ji ka 2.5 hazaar holi ke baad -> Verma ji, 2500, ask date', () => {
    const r = parseVoiceInput('Verma ji ka 2.5 hazaar holi ke baad', NOW)
    expect(r.name).toBe('Verma ji')
    expect(r.amount).toBe(2500)
    expect(r.errors).toContain('dateUnsure')
    expect(r.errors).not.toContain('dueTimePast')
  })

  it('15. Kal Kalu ne kal ke liye nabbe liye -> Kalu, 90, 31 Dec', () => {
    const r = parseVoiceInput('Kal Kalu ne kal ke liye nabbe liye', NOW)
    expect(r.name).toBe('Kalu')
    expect(r.amount).toBe(90)
    expect(r.deltaDays).toBe(1) // 31 Dec
  })

  it('16. Aman aur Aryan dono ke sau sau -> ask, do not save as one person', () => {
    const r = parseVoiceInput('Aman aur Aryan dono ke sau sau', NOW)
    expect(r.name).toBeNull()
    expect(r.errors).toContain('nameUnsure')
  })

  it('17. Soni ko sau ka sona sabun somvaar -> Soni, 100, 4 Jan', () => {
    const r = parseVoiceInput('Soni ko sau ka sona sabun somvaar', NOW)
    expect(r.name).toBe('Soni')
    expect(r.amount).toBe(100)
    expect(r.deltaDays).toBe(5) // Mon 4 Jan 2027
  })

  it('18. पिछले हफ्ते का तीन सौ रिंकू आज देगा -> रिंकू, 300, 30 Dec', () => {
    const r = parseVoiceInput('पिछले हफ्ते का तीन सौ रिंकू आज देगा', NOW)
    expect(r.name).toBe('रिंकू')
    expect(r.amount).toBe(300)
    expect(r.deltaDays).toBe(0) // 30 Dec
  })
})
