# Phase 1: Parser — Revised Plan (Amounts in rupees)

## Rules (revised)

1. **Amounts in rupees**: ₹50 → 50 (no paise conversion)
2. **Two different amounts → ALWAYS unsure**. Mark amount as unsure in errors list
3. **No date → mark date unsure** (don't default; UI asks). Date without time → may use 18:00 visible on confirm card
4. **"aaj" or "shaam ko" after 18:00 → mark due time unsure** (user must confirm)
5. **Names kept as spoken** — no script conversion. "मुझे" = noise word, not a name
6. **"3 baje" → 15:00** (not 3 AM). If no date present → mark date unsure
7. **Unrecognized amount → unsure** (keep raw text, mark in errors)
8. **Conflicting dates → unsure** (e.g., "abhi" + "parso")
9. **Never fail the whole result** — return every parsed field + list of missing/unsure fields
10. **Fixed "now" in every test**

## Number Words (rupee values)

| Hindi word | Value (₹) |
|-----------|-----------|
| ek / one | 1 |
| do / two | 2 |
| pachaas / fifty | 50 |
| sau / hundred | 100 |
| sava sau / sava hazaar | 125 |
| dedh sau / dedh hazaar | 150 |
| paune do sau | 175 |
| dhai sau / dhai hazaar | 250 |
| saadhe teen sau | 350 |
| do hazaar / do hazar | 2000 |

## Due Date Words

| Hindi/English | Meaning | Time (default) |
|---------------|---------|----------------|
| aaj / आज | today | 18:00 |
| shaam ko / शाम को | today evening | 18:00 |
| kal / कल | tomorrow | 18:00 |
| parso / परसो | day after tomorrow | 18:00 |
| somvaar / सोमवार | next Monday | 18:00 |
| mangalvaar / मंगलवार | next Tuesday | 18:00 |
| budhvaar / बुधवार | next Wednesday | 18:00 |
| gurvvaar / गुरुवार | next Thursday | 18:00 |
| shukravaar / शुक्रवार | next Friday | 18:00 |
| shaniwar / शनिवार | next Saturday | 18:00 |
| ravivar / रविवार | next Sunday | 18:00 |

## Test Sentences (80 total)

**Fixed "now" A: `new Date(2027, 0, 1, 14, 30, 0)` — Jan 1 2027 14:30 (Friday)**
**Fixed "now" B: `new Date(2027, 0, 1, 19, 0, 0)` — Jan 1 2027 19:00 (after 18:00)**

Each entry: `{ input, expected {name?, amount?, dueAt? hour?, deltaDays?}, errors[] }`

| # | Input | Expected |
|---|-------|----------|
| 1 | `"Javed, pachaas"` | `{ Javed, 50, dateUnsure }` |
| 2 | `"Javed, pachaas, shaam ko"` | `{ Javed, 50, 18:00, deltaDays: 0 }` |
| 3 | `"rahim, do hazaar, kal"` | `{ rahim, 2000, 18:00, deltaDays: 1 }` |
| 4 | `"Pari, one hazaar, tomorrow"` | `{ Pari, 1000, 18:00, deltaDays: 1 }` |
| 5 | `"feni, 350, parso"` | `{ feni, 350, 18:00, deltaDays: 2 }` |
| 6 | `"rahima, 100, aaj"` | `{ rahima, 100, 18:00, deltaDays: 0 }` |
| 7 | `"साढ़े तीन सौ, आज, शाम को"` | `{ amount: 350, errors: [nameMissing] }` |
| 8 | `"Ali, do, aaj 3 baje"` | `{ Ali, 2, 15:00, deltaDays: 0 }` |
| 9 | `"Ramesh, 125, kal"` | `{ Ramesh, 125, 18:00, deltaDays: 1 }` |
| 10 | `"Ali, do, shaam ko"` | `{ Ali, 2, 18:00, deltaDays: 0 }` |
| 11 | `"Pari, 230, aaj"` | `{ Pari, 230, 18:00, deltaDays: 0 }` |
| 12 | `"madam, 150, parso"` | `{ madam, 150, 18:00, deltaDays: 2 }` |
| 13 | `"sita, 430, kal"` | `{ sita, 430, 18:00, deltaDays: 1 }` |
| 14 | `"anand, 125, aaj"` | `{ anand, 125, 18:00, deltaDays: 0 }` |
| 15 | `"sarah, 75, kal"` | `{ sarah, 75, 18:00, deltaDays: 1 }` |
| 16 | `"tomri, 130, shaam ko"` | `{ tomri, 130, 18:00, deltaDays: 0 }` |
| 17 | `"arsh, 176, parso"` | `{ arsh, 176, 18:00, deltaDays: 2 }` |
| 18 | `"mohan, 96, aaj"` | `{ mohan, 96, 18:00, deltaDays: 0 }` |
| 19 | `"rahim, fuir, kal"` | `{ rahim, amountUnsure("fuir"), 18:00, deltaDays: 1 }` |
| 20 | `"rehan, 230, parso"` | `{ rehan, 230, 18:00, deltaDays: 2 }` |
| 21 | `"kamal, 151, aaj"` | `{ kamal, 151, 18:00, deltaDays: 0 }` |
| 22 | `"zarina, 74, kal"` | `{ zarina, 74, 18:00, deltaDays: 1 }` |
| 23 | `"piano, 230, shaam ko"` | `{ piano, 230, 18:00, deltaDays: 0 }` |
| 24 | `"hassan, 45, aaj"` | `{ hassan, 45, 18:00, deltaDays: 0 }` |
| 25 | `"ravali, 89, kal"` | `{ ravali, 89, 18:00, deltaDays: 1 }` |
| 26 | `"shashti, 62, parso"` | `{ shashti, 62, 18:00, deltaDays: 2 }` |
| 27 | `"amir, 123, aaj"` | `{ amir, 123, 18:00, deltaDays: 0 }` |
| 28 | `"minu, 45, kal"` | `{ minu, 45, 18:00, deltaDays: 1 }` |
| 29 | `"kiran, 230, shaam ko"` | `{ kiran, 230, 18:00, deltaDays: 0 }` |
| 30 | `"ajay, 50, aaj"` | `{ ajay, 50, 18:00, deltaDays: 0 }` |
| 31 | `"sharma, 120, kal"` | `{ sharma, 120, 18:00, deltaDays: 1 }` |
| 32 | `"Sarita, 230, parso"` | `{ Sarita, 230, 18:00, deltaDays: 2 }` |
| 33 | `"rohit, 52, aaj"` | `{ rohit, 52, 18:00, deltaDays: 0 }` |
| 34 | `"kiran, 130, kal"` | `{ kiran, 130, 18:00, deltaDays: 1 }` |
| 35 | `"meera, 230, shaam ko"` | `{ meera, 230, 18:00, deltaDays: 0 }` |
| 36 | `"Javed, 50, 200"` | `{ Javed, amountUnsure("50, 200"), dateUnsure }` |
| 37 | `"Pari, 10, 100, aaj"` | `{ Pari, amountUnsure("10, 100"), 18:00, deltaDays: 0 }` |
| 38 | `"feni, 200, 300, kal"` | `{ feni, amountUnsure("200, 300"), 18:00, deltaDays: 1 }` |
| 39 | `"Sita, 50, abhi, parso"` | `{ Sita, 50, dateUnsure("abhi vs parso"), errors: [dateConflict] }` |
| 40 | `"rahim, 300, 600, aaj"` | `{ rahim, amountUnsure("300, 600"), 18:00, deltaDays: 0 }` |
| 41 | `"madam, 150, 250, kal"` | `{ madam, amountUnsure("150, 250"), 18:00, deltaDays: 1 }` |
| 42 | `"kamal, 4-we, 6, aaj"` | `{ kamal, amountUnsure("4-we"), 18:00, deltaDays: 0 }` |
| 43 | `"Javed, 150, 200, kal"` | `{ Javed, amountUnsure("150, 200"), 18:00, deltaDays: 1 }` |
| 44 | `"Pari, 400, 150, aaj"` | `{ Pari, amountUnsure("400, 150"), 18:00, deltaDays: 0 }` |
| 45 | `"Monal, 200, 300, parso"` | `{ Monal, amountUnsure("200, 300"), 18:00, deltaDays: 2 }` |
| 46 | `"kanu, 200, kal"` | `{ kanu, 200, 18:00, deltaDays: 1 }` |
| 47 | `"kanu, 200, today"` | `{ kanu, 200, 18:00, deltaDays: 0 }` |
| 48 | `"kanu, 200, tomorrow"` | `{ kanu, 200, 18:00, deltaDays: 1 }` |
| 49 | `"kanu, 200, Tuesday"` | `{ kanu, 200, 18:00, deltaDays: 3 }` (next Tue Jan 4) |
| 50 | `"Javed ka pachaas likh lo"` | `{ Javed, 50, dateUnsure }` |
| 51 | `"tailor wale Javed ko sau, kal"` | `{ Javed, 100, 18:00, deltaDays: 1 }` |
| 52 | `"sau"` | `{ amount: 100, errors: [nameMissing, dateUnsure] }` |
| 53 | `"sava sau"` | `{ amount: 125, errors: [nameMissing, dateUnsure] }` |
| 54 | `"dedh sau"` | `{ amount: 150, errors: [nameMissing, dateUnsure] }` |
| 55 | `"paune do sau"` | `{ amount: 175, errors: [nameMissing, dateUnsure] }` |
| 56 | `"dhai sau"` | `{ amount: 250, errors: [nameMissing, dateUnsure] }` |
| 57 | `"saadhe teen sau"` | `{ amount: 350, errors: [nameMissing, dateUnsure] }` |
| 58 | `"do hazaar"` | `{ amount: 2000, errors: [nameMissing, dateUnsure] }` |
| 59 | `"somvaar"` | `{ errors: [nameMissing, amountMissing, dateUnsure("weekday only")] }` |
| 60 | `"mangalvaar"` | `{ errors: [nameMissing, amountMissing, dateUnsure("weekday only")] }` |
| 61 | `"Friday"` | `{ errors: [nameMissing, amountMissing, dateUnsure("same day Friday")] }` |
| 62 | `"Javed, do, likh do"` | `{ Javed, amountUnsure("do"), dateUnsure }` |
| 63 | `""` | `{ errors: [nameMissing, amountMissing, dateUnsure] }` |
| 64 | `"dekho batao mera khata banayo"` | `{ errors: [nameMissing, amountMissing, dateUnsure] }` |
| 65 | `"राहम, दो हज़ार, कल"` | `{ राहम, 2000, 18:00, deltaDays: 1 }` |
| 66 | `"अली, सौ, आज शाम को"` | `{ अली, 100, 18:00, deltaDays: 0 }` |
| 67 | `"पारि, पाँचसौ, परसो"` | `{ पारि, 500, 18:00, deltaDays: 2 }` |
| 68 | `"मेहर, सवा सौ, कल"` | `{ मेहर, 125, 18:00, deltaDays: 1 }` |
| 69 | `"सरिद, पाँच सौ, आज"` | `{ सरिद, 500, 18:00, deltaDays: 0 }` |
| 70 | `"शान, दस सौ, कल"` | `{ शान, 1000, 18:00, deltaDays: 1 }` |
| 71 | `"बन्टी, पचहत्तर, आज"` | `{ बन्टी, 75, 18:00, deltaDays: 0 }` |
| 72 | `"सोनम, हज़ार, परसो"` | `{ सोनम, 1000, 18:00, deltaDays: 2 }` |
| 73 | `"अमन, दो सौ पचास, कल"` | `{ अमन, 250, 18:00, deltaDays: 1 }` |
| 74 | `"फातिमा, पाँच हज़ार, आज शाम को"` | `{ फातिमा, 5000, 18:00, deltaDays: 0 }` |
| 75 | `"Javed, 50, aaj"` with now=B (19:00) | `{ Javed, 50, dueTimeUnsure("aaj past 18:00"), errors: [dueTimePast] }` |
| 76 | `"Javed, 50, shaam ko"` with now=B (19:00) | `{ Javed, 50, dueTimeUnsure("shaam ko past 18:00"), errors: [dueTimePast] }` |
| 77 | `"Javed, 50, Monday"` | `{ Javed, 50, 18:00, deltaDays: 3 }` (next Mon Jan 3) |
| 78 | `"Javed, 50, Friday"` | `{ Javed, 50, dueTimeUnsure("same day Friday"), errors: [sameDayWeekday] }` |
| 79 | `"Javed, 50, somvaar"` | `{ Javed, 50, 18:00, deltaDays: 3 }` (next Mon Jan 3) |
| 80 | `"Javed, 50, somvaar"` with now=B (19:00) | `{ Javed, 50, 18:00, deltaDays: 3 }` |

## Edge Cases Added
- Empty input → all fields missing
- Noise only → all fields missing, no amount extracted
- "do" vs "likh do" → "likh do" is noise; if "do" appears as amount candidate, flag as unsure
- Same weekday as today → mark unsure
- After 18:00 tests (#75‑#76) → due time unsure
- Conflicting dates (#39) → date unsure
- Ten full Devanagari sentences (#65‑#74)