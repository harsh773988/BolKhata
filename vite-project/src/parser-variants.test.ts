import { describe, it, expect } from 'vitest'
import { parseVoiceInput } from './parser'

const NOW = new Date(2026, 11, 30, 11, 55, 0)

type Case = {
  input: string
  name?: string | null
  amount?: number | null
  deltaDays?: number | null
  dueHour?: number | null
  errors?: string[]
  notErrors?: string[]
}

function run(c: Case) {
  const r = parseVoiceInput(c.input, NOW)
  if (c.name !== undefined) expect(r.name, c.input).toBe(c.name)
  if (c.amount !== undefined) expect(r.amount, c.input).toBe(c.amount)
  if (c.deltaDays !== undefined) expect(r.deltaDays, c.input).toBe(c.deltaDays)
  if (c.dueHour !== undefined) expect(r.dueHour, c.input).toBe(c.dueHour)
  if (c.errors) for (const e of c.errors) expect(r.errors, c.input).toContain(e)
  if (c.notErrors) for (const e of c.notErrors) expect(r.errors, c.input).not.toContain(e)
}

const cases: Case[] = [
  { input: 'Javed 50 13 tarik', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13 tarikh', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13 tareekh', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13 taarikh', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13 tareek', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13 tarkh', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13 date', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13 तारीख', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13 तारिख', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 aaj', name: 'Javed', amount: 50, deltaDays: 0, dueHour: 18 },
  { input: 'Javed 50 aj', name: 'Javed', amount: 50, deltaDays: 0, dueHour: 18 },
  { input: 'Javed 50 kal', name: 'Javed', amount: 50, deltaDays: 1, dueHour: 18 },
  { input: 'Javed 50 kl', name: 'Javed', amount: 50, deltaDays: 1, dueHour: 18 },
  { input: 'Javed 50 parso', name: 'Javed', amount: 50, deltaDays: 2, dueHour: 18 },
  { input: 'Javed 50 parson', name: 'Javed', amount: 50, deltaDays: 2, dueHour: 18 },
  { input: 'Javed 50 parsoo', name: 'Javed', amount: 50, deltaDays: 2, dueHour: 18 },
  { input: 'Javed 50 narso', name: 'Javed', amount: 50, deltaDays: 2, dueHour: 18 },
  { input: 'Javed 50 shaam', name: 'Javed', amount: 50, deltaDays: 0, dueHour: 18 },
  { input: 'Javed 50 sham', name: 'Javed', amount: 50, deltaDays: 0, dueHour: 18 },
  { input: 'Javed 50 saam', name: 'Javed', amount: 50, deltaDays: 0, dueHour: 18 },
  { input: 'Javed 50 5 baje', name: 'Javed', amount: 50, deltaDays: 0, dueHour: 17 },
  { input: 'Javed 50 5 baje kal', name: 'Javed', amount: 50, deltaDays: 1, dueHour: 17 },
  { input: 'Javed 50 somvar', name: 'Javed', amount: 50, deltaDays: 5, dueHour: 18 },
  { input: 'Javed 50 somwar', name: 'Javed', amount: 50, deltaDays: 5, dueHour: 18 },
  { input: 'Javed 50 mangalvar', name: 'Javed', amount: 50, deltaDays: 6, dueHour: 18 },
  { input: 'Javed 50 mangal', name: 'Javed', amount: 50, deltaDays: 6, dueHour: 18 },
  { input: 'Javed 50 guruvar', name: 'Javed', amount: 50, deltaDays: 1, dueHour: 18 },
  { input: 'Javed 50 veervar', name: 'Javed', amount: 50, deltaDays: 1, dueHour: 18 },
  { input: 'Javed 50 shukravar', name: 'Javed', amount: 50, deltaDays: 2, dueHour: 18 },
  { input: 'Javed 50 jumma', name: 'Javed', amount: 50, deltaDays: 2, dueHour: 18 },
  { input: 'Javed 50 shanivar', name: 'Javed', amount: 50, deltaDays: 3, dueHour: 18 },
  { input: 'Javed 50 ravivar', name: 'Javed', amount: 50, deltaDays: 4, dueHour: 18 },
  { input: 'Javed 50 itwar', name: 'Javed', amount: 50, deltaDays: 4, dueHour: 18 },
  { input: 'Javed 50 13 jan', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13 january', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13 janvari', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13 feb', name: 'Javed', amount: 50, deltaDays: 45, dueHour: 18 },
  { input: 'Javed 50 13 february', name: 'Javed', amount: 50, deltaDays: 45, dueHour: 18 },
  { input: 'Javed 50 13 farvari', name: 'Javed', amount: 50, deltaDays: 45, dueHour: 18 },
  { input: 'Javed 50 13 apr', name: 'Javed', amount: 50, deltaDays: 104, dueHour: 18 },
  { input: 'Javed 50 13 april', name: 'Javed', amount: 50, deltaDays: 104, dueHour: 18 },
  { input: 'Javed 50 13 aprail', name: 'Javed', amount: 50, deltaDays: 104, dueHour: 18 },
  { input: 'Javed 50 13 aug', name: 'Javed', amount: 50, deltaDays: 226, dueHour: 18 },
  { input: 'Javed 50 13 august', name: 'Javed', amount: 50, deltaDays: 226, dueHour: 18 },
  { input: 'Javed 50 13 agast', name: 'Javed', amount: 50, deltaDays: 226, dueHour: 18 },
  { input: 'Javed 50 13 sep', name: 'Javed', amount: 50, deltaDays: 257, dueHour: 18 },
  { input: 'Javed 50 13 september', name: 'Javed', amount: 50, deltaDays: 257, dueHour: 18 },
  { input: 'Javed 50 13 sitambar', name: 'Javed', amount: 50, deltaDays: 257, dueHour: 18 },
  { input: 'Javed 50 13 oct', name: 'Javed', amount: 50, deltaDays: 287, dueHour: 18 },
  { input: 'Javed 50 13 october', name: 'Javed', amount: 50, deltaDays: 287, dueHour: 18 },
  { input: 'Javed 50 13 aktubar', name: 'Javed', amount: 50, deltaDays: 287, dueHour: 18 },
  { input: 'Javed 50 13 nov', name: 'Javed', amount: 50, deltaDays: 318, dueHour: 18 },
  { input: 'Javed 50 13 november', name: 'Javed', amount: 50, deltaDays: 318, dueHour: 18 },
  { input: 'Javed 50 13 navambar', name: 'Javed', amount: 50, deltaDays: 318, dueHour: 18 },
  { input: 'Javed 50 13 dec', name: 'Javed', amount: 50, deltaDays: 348, dueHour: 18 },
  { input: 'Javed 50 13 december', name: 'Javed', amount: 50, deltaDays: 348, dueHour: 18 },
  { input: 'Javed 50 13 disambar', name: 'Javed', amount: 50, deltaDays: 348, dueHour: 18 },
  { input: 'Javed 50 rupaya', name: 'Javed', amount: 50 },
  { input: 'Javed 50 rupaye', name: 'Javed', amount: 50 },
  { input: 'Javed 50 rupay', name: 'Javed', amount: 50 },
  { input: 'Javed 50 rupe', name: 'Javed', amount: 50 },
  { input: 'Javed 50 rs', name: 'Javed', amount: 50 },
  { input: 'Javed ₹50', name: 'Javed', amount: 50 },
  { input: 'Javed 50 taka', name: 'Javed', amount: 50 },
  { input: 'Javed pachas', name: 'Javed', amount: 50 },
  { input: 'Javed pachaas', name: 'Javed', amount: 50 },
  { input: 'Javed pchas', name: 'Javed', amount: 50 },
  { input: 'Javed sau', name: 'Javed', amount: 100 },
  { input: 'Javed so', name: 'Javed', amount: 100 },
  { input: 'Javed hazar', name: 'Javed', amount: 1000 },
  { input: 'Javed hazaar', name: 'Javed', amount: 1000 },
  { input: 'Javed hajar', name: 'Javed', amount: 1000 },
  { input: 'Javed 1.5k', name: 'Javed', amount: 1500 },
  { input: 'Javed 1,500', name: 'Javed', amount: 1500 },
  { input: 'Javed १,५००', name: 'Javed', amount: 1500 },
  { input: 'Javed 1.5 lakh', name: 'Javed', amount: 150000 },
  { input: 'Javed 1,50', name: 'Javed', amount: null, errors: ['amountUnsure'] },
  { input: 'Javed 1,5000', name: 'Javed', amount: null, errors: ['amountUnsure'] },
  { input: 'Javed 50, 200', name: 'Javed', amount: null, errors: ['amountUnsure'] },
  { input: 'Javed 50,200', name: 'Javed', amount: null, errors: ['amountUnsure'] },
  { input: 'Javed 1.5', name: 'Javed', amount: null, errors: ['amountUnsure'] },
  { input: 'Javed 2 kg', name: 'Javed', amount: null, errors: ['amountMissing'] },
  { input: 'Javed 1.5kg', name: 'Javed', amount: null, errors: ['amountMissing'] },
  { input: 'Javed 5 kilo', name: 'Javed', amount: null, errors: ['amountMissing'] },
  { input: 'Javed 50 dega kal', name: 'Javed', amount: 50, deltaDays: 1 },
  { input: 'Javed 50 degi kal', name: 'Javed', amount: 50, deltaDays: 1 },
  { input: 'Javed 50 denge kal', name: 'Javed', amount: 50, deltaDays: 1 },
  { input: 'Javed 50 dungi kal', name: 'Javed', amount: 50, deltaDays: 1 },
  { input: 'Javed 50 dunga kal', name: 'Javed', amount: 50, deltaDays: 1 },
  { input: 'Javed 50 de dega kal', name: 'Javed', amount: 50, deltaDays: 1 },
  { input: 'Javed 50 lautayega kal', name: 'Javed', amount: 50, deltaDays: 1 },
  { input: 'Javed ka purana 50 mila khata saaf karo', name: 'Javed', amount: 50, errors: ['paymentIntent'] },
  { input: 'Javed 50 jama kiya', name: 'Javed', amount: 50, errors: ['paymentIntent'] },
  { input: 'Javed 50 chuka diya', name: 'Javed', amount: 50, errors: ['paymentIntent'] },
  { input: 'Javed 50 de diya', name: 'Javed', amount: 50, errors: ['paymentIntent'] },
  { input: 'Javed 50 13 ko', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13/1', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 13-01', name: 'Javed', amount: 50, deltaDays: 14, dueHour: 18 },
  { input: 'Javed 50 2 din baad', name: 'Javed', amount: 50, deltaDays: 2, dueHour: 18 },
  { input: 'Javed 50 agle hafte', name: 'Javed', amount: 50, deltaDays: 7, dueHour: 18 },
  { input: 'Javed 50 agle mahine 5', name: 'Javed', amount: 50, deltaDays: 6, dueHour: 18 },
  { input: 'Kalu 50 kal', name: 'Kalu', amount: 50, deltaDays: 1 },
  { input: 'Sham 50 shaam', name: 'Sham', amount: 50, deltaDays: 0, dueHour: 18 },
  { input: 'Das 50 das', name: 'Das', amount: 50 },
  { input: 'Javed de diya', name: 'Javed', amount: null, errors: ['amountMissing'] },
  { input: 'Javed 50 200 kal', name: 'Javed', amount: null, errors: ['amountUnsure'] },
  { input: 'Javed 50 100 aaj', name: 'Javed', amount: null, errors: ['amountUnsure'] },
  { input: 'Javed 50 5 tarik', name: 'Javed', amount: 50, deltaDays: 6 },
]

describe('BolKhata Parser — real-world variants', () => {
  for (const c of cases) {
    it(`"${c.input}"`, () => run(c))
  }
})
