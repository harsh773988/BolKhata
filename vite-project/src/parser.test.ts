import { describe, it, expect } from 'vitest'
import { parseVoiceInput } from './parser'

const nowA = new Date(2027, 0, 1, 14, 30, 0)  // 14:30 Friday — before 18:00
const nowB = new Date(2027, 0, 1, 19, 0, 0)   // 19:00 Friday — past 18:00

describe('BolKhata Voice Parser', () => {
  // ===== Amount in rupees (not paise) =====

  it('should parse "Javed, pachaas" with amount 50', () => {
    const result = parseVoiceInput('Javed, pachaas', nowA)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBe(50)
    expect(result.errors).not.toContain('amountUnsure')
    expect(result.errors).not.toContain('amountMissing')
  })

  it('should parse "Javed, pachaas, shaam ko" with 18:00 due', () => {
    const result = parseVoiceInput('Javed, pachaas, shaam ko', nowA)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBe(50)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(0)
    expect(result.errors).toEqual([])
  })

  it('should parse "rahim, do hazaar, kal" with amount 2000, tomorrow', () => {
    const result = parseVoiceInput('rahim, do hazaar, kal', nowA)
    expect(result.name).toBe('rahim')
    expect(result.amount).toBe(2000)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(1)
    expect(result.errors).toEqual([])
  })

  it('should parse "Pari, one hazaar, tomorrow" with amount 1000', () => {
    const result = parseVoiceInput('Pari, one hazaar, tomorrow', nowA)
    expect(result.name).toBe('Pari')
    expect(result.amount).toBe(1000)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(1)
  })

  it('should parse "feni, 350, parso" with amount 350, day after tomorrow', () => {
    const result = parseVoiceInput('feni, 350, parso', nowA)
    expect(result.name).toBe('feni')
    expect(result.amount).toBe(350)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(2)
  })

  it('should parse "rahima, 100, aaj" with amount 100, today', () => {
    const result = parseVoiceInput('rahima, 100, aaj', nowA)
    expect(result.name).toBe('rahima')
    expect(result.amount).toBe(100)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(0)
    expect(result.errors).toEqual([])
  })

  // ===== Devanagari sentences =====

  it('should parse "साढ़े तीन सौ, आज, शाम को" with amount 350, nameMissing', () => {
    const result = parseVoiceInput('साढ़े तीन सौ, आज, शाम को', nowA)
    expect(result.amount).toBe(350)
    expect(result.errors).toContain('nameMissing')
    expect(result.name).toBeNull()
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(0)
  })

  it('should parse "अली, सौ, आज शाम को" with amount 100, today', () => {
    const result = parseVoiceInput('अली, सौ, आज शाम को', nowA)
    expect(result.name).toBe('अली')
    expect(result.amount).toBe(100)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(0)
    expect(result.errors).toEqual([])
  })

  it('should parse "पारि, पाँचसौ, परसो" with amount 500, day after tomorrow', () => {
    const result = parseVoiceInput('पारि, पाँचसौ, परसो', nowA)
    expect(result.name).toBe('पारि')
    expect(result.amount).toBe(500)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(2)
    expect(result.errors).toEqual([])
  })

  it('should parse "मेहर, सवा सौ, कल" with amount 125, tomorrow', () => {
    const result = parseVoiceInput('मेहर, सवा सौ, कल', nowA)
    expect(result.name).toBe('मेहर')
    expect(result.amount).toBe(125)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(1)
    expect(result.errors).toEqual([])
  })

  it('should parse "सरिद, पाँच सौ, आज" with amount 500, today', () => {
    const result = parseVoiceInput('सरिद, पाँच सौ, आज', nowA)
    expect(result.name).toBe('सरिद')
    expect(result.amount).toBe(500)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(0)
    expect(result.errors).toEqual([])
  })

  it('should parse "शान, दस सौ, कल" with amount 1000, tomorrow', () => {
    const result = parseVoiceInput('शान, दस सौ, कल', nowA)
    expect(result.name).toBe('शान')
    expect(result.amount).toBe(1000)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(1)
    expect(result.errors).toEqual([])
  })

  it('should parse "बन्टी, पचहत्तर, आज" with amount 75, today', () => {
    const result = parseVoiceInput('बन्टी, पचहत्तर, आज', nowA)
    expect(result.name).toBe('बन्टी')
    expect(result.amount).toBe(75)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(0)
    expect(result.errors).toEqual([])
  })

  it('should parse "सोनम, हज़ार, परसो" with amount 1000, day after tomorrow', () => {
    const result = parseVoiceInput('सोनम, हज़ार, परसो', nowA)
    expect(result.name).toBe('सोनम')
    expect(result.amount).toBe(1000)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(2)
    expect(result.errors).toEqual([])
  })

  it('should parse "अमन, दो सौ पचास, कल" with amount 250, tomorrow', () => {
    const result = parseVoiceInput('अमन, दो सौ पचास, कल', nowA)
    expect(result.name).toBe('अमन')
    expect(result.amount).toBe(250)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(1)
    expect(result.errors).toEqual([])
  })

  it('should parse "फातिमा, पाँच हज़ार, आज शाम को" with amount 5000, today', () => {
    const result = parseVoiceInput('फातिमा, पाँच हज़ार, आज शाम को', nowA)
    expect(result.name).toBe('फातिमा')
    expect(result.amount).toBe(5000)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(0)
    expect(result.errors).toEqual([])
  })

  it('should parse "राहम, दो हज़ार, कल" with amount 2000, tomorrow', () => {
    const result = parseVoiceInput('राहम, दो हज़ार, कल', nowA)
    expect(result.name).toBe('राहम')
    expect(result.amount).toBe(2000)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(1)
    expect(result.errors).toEqual([])
  })

  // ===== Two amounts → always unsure =====

  it('should mark amount unsure when two amounts said: "Javed, 50, 200"', () => {
    const result = parseVoiceInput('Javed, 50, 200', nowA)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBeNull()
    expect(result.errors).toContain('amountUnsure')
  })

  it('should mark amount unsure when "Pari, 10, 100, aaj"', () => {
    const result = parseVoiceInput('Pari, 10, 100, aaj', nowA)
    expect(result.name).toBe('Pari')
    expect(result.amount).toBeNull()
    expect(result.errors).toContain('amountUnsure')
  })

  it('should mark amount unsure when "feni, 200, 300, kal"', () => {
    const result = parseVoiceInput('feni, 200, 300, kal', nowA)
    expect(result.name).toBe('feni')
    expect(result.amount).toBeNull()
    expect(result.errors).toContain('amountUnsure')
  })

  it('should mark amount unsure when "madam, 150, 250, kal"', () => {
    const result = parseVoiceInput('madam, 150, 250, kal', nowA)
    expect(result.name).toBe('madam')
    expect(result.amount).toBeNull()
    expect(result.errors).toContain('amountUnsure')
  })

  it('should mark amount unsure when "kamal, 4-we, 6, aaj"', () => {
    const result = parseVoiceInput('kamal, 4-we, 6, aaj', nowA)
    expect(result.name).toBe('kamal')
    expect(result.amount).toBeNull()
    expect(result.errors).toContain('amountUnsure')
  })

  it('should mark amount unsure when "Javed, 150, 200, kal"', () => {
    const result = parseVoiceInput('Javed, 150, 200, kal', nowA)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBeNull()
    expect(result.errors).toContain('amountUnsure')
  })

  it('should mark amount unsure when "Pari, 400, 150, aaj"', () => {
    const result = parseVoiceInput('Pari, 400, 150, aaj', nowA)
    expect(result.name).toBe('Pari')
    expect(result.amount).toBeNull()
    expect(result.errors).toContain('amountUnsure')
  })

  it('should mark amount unsure when "Monal, 200, 300, parso"', () => {
    const result = parseVoiceInput('Monal, 200, 300, parso', nowA)
    expect(result.name).toBe('Monal')
    expect(result.amount).toBeNull()
    expect(result.errors).toContain('amountUnsure')
  })

  // ===== No date → date unsure =====

  it('should mark date unsure when no due word: "Javed, pachaas"', () => {
    const result = parseVoiceInput('Javed, pachaas', nowA)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBe(50)
    expect(result.dueHour).toBeNull()
    expect(result.errors).toContain('dateUnsure')
  })

  // ===== After 18:00: aaj/shaam ko → due time unsure =====

  it('should mark due time unsure when "aaj" after 18:00', () => {
    const result = parseVoiceInput('Javed, 50, aaj', nowB)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBe(50)
    expect(result.dueHour).toBeNull()
    expect(result.errors).toContain('dueTimePast')
  })

  it('should mark due time unsure when "shaam ko" after 18:00', () => {
    const result = parseVoiceInput('Javed, 50, shaam ko', nowB)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBe(50)
    expect(result.dueHour).toBeNull()
    expect(result.errors).toContain('dueTimePast')
  })

  // ===== Natural speech patterns =====

  it('should parse "Javed ka pachaas likh lo"', () => {
    const result = parseVoiceInput('Javed ka pachaas likh lo', nowA)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBe(50)
    expect(result.errors).toContain('dateUnsure')
  })

  it('should parse "tailor wale Javed ko sau, kal"', () => {
    const result = parseVoiceInput('tailor wale Javed ko sau, kal', nowA)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBe(100)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(1)
    expect(result.errors).toEqual([])
  })

  // ===== Number word tests =====

  it('should parse "sau" alone with nameMissing and dateUnsure', () => {
    const result = parseVoiceInput('sau', nowA)
    expect(result.amount).toBe(100)
    expect(result.errors).toContain('nameMissing')
    expect(result.errors).toContain('dateUnsure')
    expect(result.name).toBeNull()
  })

  it('should parse "sava sau" alone with nameMissing and dateUnsure', () => {
    const result = parseVoiceInput('sava sau', nowA)
    expect(result.amount).toBe(125)
    expect(result.errors).toContain('nameMissing')
    expect(result.errors).toContain('dateUnsure')
    expect(result.name).toBeNull()
  })

  it('should parse "dedh sau" alone with nameMissing and dateUnsure', () => {
    const result = parseVoiceInput('dedh sau', nowA)
    expect(result.amount).toBe(150)
    expect(result.errors).toContain('nameMissing')
    expect(result.errors).toContain('dateUnsure')
    expect(result.name).toBeNull()
  })

  it('should parse "paune do sau" alone with nameMissing and dateUnsure', () => {
    const result = parseVoiceInput('paune do sau', nowA)
    expect(result.amount).toBe(175)
    expect(result.errors).toContain('nameMissing')
    expect(result.errors).toContain('dateUnsure')
    expect(result.name).toBeNull()
  })

  it('should parse "dhai sau" alone with nameMissing and dateUnsure', () => {
    const result = parseVoiceInput('dhai sau', nowA)
    expect(result.amount).toBe(250)
    expect(result.errors).toContain('nameMissing')
    expect(result.errors).toContain('dateUnsure')
    expect(result.name).toBeNull()
  })

  it('should parse "saadhe teen sau" alone with nameMissing and dateUnsure', () => {
    const result = parseVoiceInput('saadhe teen sau', nowA)
    expect(result.amount).toBe(350)
    expect(result.errors).toContain('nameMissing')
    expect(result.errors).toContain('dateUnsure')
    expect(result.name).toBeNull()
  })

  it('should parse "do hazaar" alone with nameMissing and dateUnsure', () => {
    const result = parseVoiceInput('do hazaar', nowA)
    expect(result.amount).toBe(2000)
    expect(result.errors).toContain('nameMissing')
    expect(result.errors).toContain('dateUnsure')
    expect(result.name).toBeNull()
  })

  // ===== Hindi weekdays =====

  it('should parse "somvaar" as next Monday with nameMissing and amountMissing', () => {
    const result = parseVoiceInput('somvaar', nowA)
    expect(result.errors).toContain('nameMissing')
    expect(result.errors).toContain('amountMissing')
    expect(result.errors).not.toContain('dateUnsure')
    expect(result.deltaDays).toBe(3) // Fri 1 Jan -> Mon 4 Jan 2027
    expect(result.dueHour).toBe(18)
    expect(result.name).toBeNull()
    expect(result.amount).toBeNull()
  })

  it('should parse "mangalvaar" as next Tuesday with nameMissing and amountMissing', () => {
    const result = parseVoiceInput('mangalvaar', nowA)
    expect(result.errors).toContain('nameMissing')
    expect(result.errors).toContain('amountMissing')
    expect(result.errors).not.toContain('dateUnsure')
    expect(result.deltaDays).toBe(4) // Fri 1 Jan -> Tue 5 Jan 2027
    expect(result.dueHour).toBe(18)
    expect(result.name).toBeNull()
    expect(result.amount).toBeNull()
  })

  it('should parse "Friday" when today is Friday → same day weekday → unsure', () => {
    const result = parseVoiceInput('Friday', nowA)
    expect(result.errors).toContain('dateUnsure')
    expect(result.name).toBeNull()
    expect(result.amount).toBeNull()
  })

  it('should parse "Javed, 50, Monday" with next Monday 18:00', () => {
    const result = parseVoiceInput('Javed, 50, Monday', nowA)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBe(50)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(3)
    expect(result.errors).toEqual([])
  })

  // ===== Empty input and noise =====

  it('should return errors for empty input', () => {
    const result = parseVoiceInput('', nowA)
    expect(result.name).toBeNull()
    expect(result.amount).toBeNull()
    expect(result.errors).toContain('nameMissing')
    expect(result.errors).toContain('amountMissing')
    expect(result.errors).toContain('dateUnsure')
  })

  it('should return errors for noise only: "dekho batao mera khata banayo"', () => {
    const result = parseVoiceInput('dekho batao mera khata banayo', nowA)
    expect(result.name).toBeNull()
    expect(result.amount).toBeNull()
    expect(result.errors).toContain('nameMissing')
    expect(result.errors).toContain('amountMissing')
    expect(result.errors).toContain('dateUnsure')
  })

  // ===== "3 baje" → 15:00 =====

  it('should parse "Ali, do, aaj 3 baje" with 15:00', () => {
    const result = parseVoiceInput('Ali, do, aaj 3 baje', nowA)
    expect(result.name).toBe('Ali')
    expect(result.amount).toBe(2)
    expect(result.dueHour).toBe(15)
    expect(result.deltaDays).toBe(0)
    expect(result.errors).toEqual([])
  })

  // ===== "do" vs "likh do" =====

  it('should mark amount unsure when "Javed, do, likh do"', () => {
    const result = parseVoiceInput('Javed, do, likh do', nowA)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBeNull()
    expect(result.errors).toContain('amountUnsure')
  })

  // ===== Conflicting dates =====

  it('should mark date unsure when "Sita, 50, abhi, parso"', () => {
    const result = parseVoiceInput('Sita, 50, abhi, parso', nowA)
    expect(result.name).toBe('Sita')
    expect(result.amount).toBe(50)
    expect(result.errors).toContain('dateUnsure')
  })

  // ===== Combined natural speech =====

  it('should parse full sentence: "Javed, 50, aaj, shaam ko khana khayenge" → today evening, no conflict', () => {
    const result = parseVoiceInput('Javed, 50, aaj, shaam ko khana khayenge', nowA)
    expect(result.name).toBe('Javed')
    expect(result.amount).toBe(50)
    expect(result.dueHour).toBe(18)
    expect(result.deltaDays).toBe(0)
    expect(result.errors).toEqual([])
  })

  // ===== Specific calendar dates, months, tarikh, dega/degi/denge =====

  it('should parse "1500 15 january ko akash dega" → akash, 1500, next 15 Jan, 18:00', () => {
    const result = parseVoiceInput('1500 15 january ko akash dega', nowA)
    expect(result.name).toBe('akash')
    expect(result.amount).toBe(1500)
    expect(result.deltaDays).toBe(14)
    expect(result.dueHour).toBe(18)
    expect(result.errors).toEqual([])
  })

  it('should parse "1500 15 jan ko akash degi"', () => {
    const result = parseVoiceInput('1500 15 jan ko akash degi', nowA)
    expect(result.name).toBe('akash')
    expect(result.amount).toBe(1500)
    expect(result.deltaDays).toBe(14)
    expect(result.dueHour).toBe(18)
    expect(result.errors).toEqual([])
  })

  it('should parse "1500 15 जनवरी ko akash denge"', () => {
    const result = parseVoiceInput('1500 15 जनवरी ko akash denge', nowA)
    expect(result.name).toBe('akash')
    expect(result.amount).toBe(1500)
    expect(result.deltaDays).toBe(14)
    expect(result.dueHour).toBe(18)
    expect(result.errors).toEqual([])
  })

  it('should parse "1500 15 tarikh ko akash dega"', () => {
    const result = parseVoiceInput('1500 15 tarikh ko akash dega', nowA)
    expect(result.name).toBe('akash')
    expect(result.amount).toBe(1500)
    expect(result.deltaDays).toBe(14)
    expect(result.dueHour).toBe(18)
    expect(result.errors).toEqual([])
  })

  it('should roll "15 january" to next year if already passed', () => {
    const febNow = new Date(2027, 1, 1, 14, 30, 0) // Feb 1, 2027
    const result = parseVoiceInput('1500 15 january ko akash dega', febNow)
    expect(result.name).toBe('akash')
    expect(result.amount).toBe(1500)
    expect(result.deltaDays).toBe(348) // Jan 15, 2028
    expect(result.dueHour).toBe(18)
    expect(result.errors).toEqual([])
  })

  it('should roll "15 tarikh" to next month if already passed', () => {
    const jan20 = new Date(2027, 0, 20, 14, 30, 0)
    const result = parseVoiceInput('1500 15 tarikh ko akash dega', jan20)
    expect(result.name).toBe('akash')
    expect(result.amount).toBe(1500)
    expect(result.deltaDays).toBe(26) // Feb 15, 2027
    expect(result.dueHour).toBe(18)
    expect(result.errors).toEqual([])
  })

  it('should support Hindi month names like "500 10 मार्च ko Ravi dega"', () => {
    const result = parseVoiceInput('500 10 मार्च ko Ravi dega', nowA)
    expect(result.name).toBe('Ravi')
    expect(result.amount).toBe(500)
    expect(result.deltaDays).toBe(68) // Mar 10, 2027 - Jan 1, 2027 = 30+28+10 = 68
    expect(result.dueHour).toBe(18)
    expect(result.errors).toEqual([])
  })

  it('should mark invalid date "31 february" as dateUnsure and NOT treat 31 as amount', () => {
    const result = parseVoiceInput('1500 31 february ko akash dega', nowA)
    expect(result.name).toBe('akash')
    expect(result.amount).toBe(1500)
    expect(result.deltaDays).toBeNull()
    expect(result.errors).toContain('dateUnsure')
    expect(result.errors).not.toContain('amountUnsure')
  })

  it('should support "tarikh" in Devanagari: "800 15 तारीख ko Mohan देगा"', () => {
    const result = parseVoiceInput('800 15 तारीख ko Mohan देगा', nowA)
    expect(result.name).toBe('Mohan')
    expect(result.amount).toBe(800)
    expect(result.deltaDays).toBe(14)
    expect(result.dueHour).toBe(18)
    expect(result.errors).toEqual([])
  })
})