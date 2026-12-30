/**
 * BolKhata Voice Parser — pure function: spoken text → structured data
 *
 * Signature: parseVoiceInput(spokenText: string, now: Date): ParseResult
 *
 * Rules:
 * 1. Amounts in rupees (₹50 → 50)
 * 2. Two different amounts → always unsure
 * 3. No date → dateUnsure (never dueTimePast without a date)
 * 4. "aaj"/"shaam ko" after 18:00 → due time unsure (dueTimePast)
 * 5. Names kept as spoken — no script conversion
 * 6. "X baje" → X:00 (24-hour)
 * 7. Number words (1–99 in Hindi/Devanagari/Roman), decimals, fractions,
 *    calendar dates, quantity+unit stripping, date corrections, payment intent.
 * 8. Never fail whole result — return every parsed field + errors list
 * 9. Fixed "now" passed as parameter
 */

type Token = {
  raw: string
  norm: string
  isNumber?: boolean
  numValue?: number
  hadLikhDoNoise?: boolean
  note?: string
}

// Hindi numbers 0–99 (Roman ASCII)
const ROMAN_NUMBERS: Record<string, number> = {
  shunya: 0, zero: 0,
  ek: 1, one: 1,
  do: 2, two: 2,
  teen: 3, three: 3,
  chaar: 4, char: 4, four: 4,
  paanch: 5, panch: 5, five: 5,
  chhah: 6, chhe: 6, che: 6, six: 6,
  saat: 7, sat: 7, seven: 7,
  aath: 8, ath: 8, eight: 8,
  nau: 9, nine: 9,
  das: 10, ten: 10,
  gyarah: 11, eleven: 11,
  barah: 12, twelve: 12,
  terah: 13, thirteen: 13,
  chaudah: 14, choudah: 14, fourteen: 14,
  pandrah: 15, fifteen: 15,
  solah: 16, sixteen: 16,
  satrah: 17, seventeen: 17,
  atharah: 18, eighteen: 18,
  unnis: 19, nineteen: 19,
  bees: 20, bis: 20, twenty: 20,
  ikkis: 21, bais: 22, teis: 23, chaubis: 24, pachis: 25, pacchis: 25,
  chhabbis: 26, sattais: 27, atthais: 28, untis: 29,
  tees: 30, tis: 30, thirty: 30,
  ikattis: 31, battis: 32, taintis: 33, chautis: 34, paintis: 35,
  chhattis: 36, saintis: 37, adtis: 38, untalis: 39,
  chaalis: 40, chalis: 40, forty: 40,
  iktalis: 41, bayalis: 42, taintalis: 43, chawalis: 44, paintalis: 45,
  chhiyalis: 46, saintalis: 47, adtalis: 48, unchas: 49,
  pachaas: 50, pachas: 50, fifty: 50,
  ikyavan: 51, bavan: 52, tirpan: 53, chauvan: 54, pachpan: 55,
  chhappan: 56, sattavan: 57, atthavan: 58, unsath: 59,
  saath: 60, sath: 60, sixty: 60,
  iksath: 61, basath: 62, tirsath: 63, chausath: 64, painsath: 65,
  chhiyasath: 66, sarsath: 67, adsath: 68, unhattar: 69,
  sattar: 70, seventy: 70,
  ikhattar: 71, bahattar: 72, tihattar: 73, chauhattar: 74,
  pachahattar: 75, pachhattar: 75,
  chhihattar: 76, satahattar: 77, athahattar: 78, unyasi: 79,
  assi: 80, eighty: 80,
  ikyasi: 81, bayasi: 82, tirasi: 83, chaurasi: 84, pachasi: 85,
  chhiyasi: 86, satasi: 87, athasi: 88, nawasi: 89,
  nabbe: 90, nabbay: 90, ninety: 90,
  ikyanve: 91, banve: 92, tiranve: 93, chauranve: 94, pachanve: 95,
  chhiyanve: 96, satanve: 97, athanve: 98, ninyanve: 99,
  hundred: 100,
  thousand: 1000,
}

// Devanagari whole-token map -> Roman ASCII
const DEVANAGARI_TOKENS: Record<string, string> = {
  // Digits & numbers 0–99
  शून्य: 'shunya',
  एक: 'ek', दो: 'do', तीन: 'teen', चार: 'chaar', पाँच: 'paanch', पांच: 'paanch',
  छह: 'chhah', छः: 'chhah', सात: 'saat', आठ: 'aath', नौ: 'nau', दस: 'das',
  ग्यारह: 'gyarah', बारह: 'barah', तेरह: 'terah', चौदह: 'chaudah', पंद्रह: 'pandrah', पन्द्रह: 'pandrah',
  सोलह: 'solah', सत्रह: 'satrah', अठारह: 'atharah', उन्नीस: 'unnis',
  बीस: 'bees', इक्कीस: 'ikkis', बाईस: 'bais', तेईस: 'teis', चौबीस: 'chaubis', पच्चीस: 'pachis',
  छब्बीस: 'chhabbis', सत्ताईस: 'sattais', अट्ठाईस: 'atthais', उनतीस: 'untis',
  तीस: 'tees', इकतीस: 'ikattis', बत्तीस: 'battis', तैंतीस: 'taintis', चौंतीस: 'chautis', पैंतीस: 'paintis',
  छत्तीस: 'chhattis', सैंतीस: 'saintis', अड़तीस: 'adtis', उनतालीस: 'untalis',
  चालीस: 'chaalis', इकतालीस: 'iktalis', बयालीस: 'bayalis', तैंतालीस: 'taintalis', चौवालीस: 'chawalis', पैंतालीस: 'paintalis',
  छियालीस: 'chhiyalis', सैंतालीस: 'saintalis', अड़तालीस: 'adtalis', उनचास: 'unchas',
  पचास: 'pachaas', इक्यावन: 'ikyavan', बावन: 'bavan', तिरेपन: 'tirpan', चौवन: 'chauvan', पचपन: 'pachpan',
  छप्पन: 'chhappan', सत्तावन: 'sattavan', अट्ठावन: 'atthavan', उनसठ: 'unsath',
  साठ: 'saath', इकसठ: 'iksath', बासठ: 'basath', तिरसठ: 'tirsath', चौंसठ: 'chausath', पैंसठ: 'painsath',
  छियासठ: 'chhiyasath', सड़सठ: 'sarsath', अड़सठ: 'adsath', उनहत्तर: 'unhattar',
  सत्तर: 'sattar', इकहत्तर: 'ikhattar', बहत्तर: 'bahattar', तिहत्तर: 'tihattar', चौहत्तर: 'chauhattar', पचहत्तर: 'pachahattar',
  छिहत्तर: 'chhihattar', सतहत्तर: 'satahattar', अठहत्तर: 'athahattar', उन्नासी: 'unyasi',
  अस्सी: 'assi', इक्यासी: 'ikyasi', बयासी: 'bayasi', तिरासी: 'tirasi', चौरासी: 'chaurasi', पचासी: 'pachasi',
  छियासी: 'chhiyasi', सतासी: 'satasi', अठासी: 'athasi', नवासी: 'nawasi',
  नब्बे: 'nabbe', इक्यानवे: 'ikyanve', बानवे: 'banve', तिरानवे: 'tiranve', चौरानवे: 'chauranve', पचानवे: 'pachanve',
  छियानवे: 'chhiyanve', सतानवे: 'satanve', अठानवे: 'athanve', निन्यानवे: 'ninyanve',
  // Scales & fractions
  सौ: 'sau',
  हज़ार: 'hazaar', हजार: 'hazaar',
  सवा: 'sava', डेढ़: 'dedh', डेढ: 'dedh', ढाई: 'dhai', ढाइ: 'dhai',
  पौने: 'paune', साढ़े: 'saadhe', साढे: 'saadhe',
  // Due & calendar words
  आज: 'aaj', कल: 'kal', परसो: 'parso', परसों: 'parso',
  शाम: 'shaam', तारीख: 'tarikh', बजे: 'baje', अभी: 'abhi',
  सोमवार: 'somvaar', मंगलवार: 'mangalvaar', बुधवार: 'budhvaar',
  गुरुवार: 'gurvvaar', शुक्रवार: 'shukravaar', शनिवार: 'shaniwaar', रविवार: 'ravivar',
  तारिख: 'tarikh',
  जनवरी: 'january', फ़रवरी: 'february', फरवरी: 'february', मार्च: 'march',
  अप्रैल: 'april', मई: 'may', जून: 'june', जुलाई: 'july', अगस्त: 'august',
  सितंबर: 'september', सितम्बर: 'september', अक्टूबर: 'october',
  नवंबर: 'november', नवम्बर: 'november', दिसंबर: 'december', दिसम्बर: 'december',
  // Units & currency
  किलो: 'kilo', ग्राम: 'gram', लीटर: 'litre', पैकेट: 'packet', पीस: 'piece', दर्जन: 'dozen',
  रुपये: 'rupaye', रुपए: 'rupaye', रुपया: 'rupaye',
  // Verbs, connectors & fillers
  का: 'ka', की: 'ki', के: 'ke', को: 'ko', से: 'se', में: 'mein', पर: 'par',
  और: 'aur', नहीं: 'nahi', पिछले: 'pichle', हफ्ते: 'hafte', हफ़्ते: 'hafte',
  महीने: 'mahine', अगले: 'agle', पुराना: 'purana', शायद: 'shayad', बाद: 'baad', होली: 'holi',
  कम: 'kam', जी: 'ji', भाई: 'bhai', साहब: 'sahab',
  देगा: 'dega', देगी: 'degi', देंगे: 'denge', दिया: 'diya', बाकी: 'baaki', बाक़ी: 'baaki',
  मिला: 'mila', मिले: 'mile', साफ: 'saaf', साफ़: 'saaf', खाता: 'khata',
  लिख: 'likh', लिखो: 'likho', लो: 'lo', करो: 'karo', आटा: 'aata',
  // Compound glued words seen in speech transcripts
  पाँचसौ: 'panch sau', पांचसौ: 'panch sau',
}

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
}

const MONTH_MAP: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
}

const WEEKDAY_MAP: Record<string, number> = {
  somvaar: 1, somvar: 1, monday: 1,
  mangalvaar: 2, mangalvar: 2, tuesday: 2,
  budhvaar: 3, budhvar: 3, wednesday: 3,
  gurvvaar: 4, guruvaar: 4, guruvar: 4, thursday: 4,
  shukravaar: 5, shukravar: 5, friday: 5,
  shaniwaar: 6, shanivaar: 6, shanivar: 6, saturday: 6,
  ravivar: 0, ravivaar: 0, sunday: 0,
}

const UNIT_WORDS = new Set([
  'kilo', 'kg', 'kgs', 'gram', 'grams', 'gm', 'gms', 'g',
  'litre', 'liter', 'litres', 'liters', 'ltr', 'l',
  'packet', 'packets', 'pkt', 'piece', 'pieces', 'pcs',
  'dozen', 'darjan', 'bottle', 'bag', 'box', 'bori',
])

const SCALE_WORDS = new Set(['sau', 'hazaar', 'hazar', 'lakh'])
const FRACTION_WORDS = new Set(['sava', 'dedh', 'dhai', 'paune', 'saadhe'])

const HONORIFICS = new Set(['ji', 'bhai', 'sahab', 'didi', 'chacha', 'uncle'])

const NOISE_WORDS = new Set([
  'dekho', 'batao', 'samjho', 'samjhiye', 'suniye', 'sunao', 'kaho', 'bolo',
  'yeh', 'woh', 'iska', 'uska', 'mera', 'mere', 'main', 'mai', 'mein', 'par',
  'ka', 'ki', 'ke', 'ko', 'se', 'khata', 'banayo',
  'lagao', 'likh', 'likho', 'likh_do', 'lo', 'karo', 'banao', 'wale', 'tarikh',
  'dega', 'degi', 'denge', 'diya', 'liya', 'liye', 'baaki', 'mila', 'mile', 'saaf', 'jama', 'wapas', 'chukta', 'paid',
  'abhi', 'now', 'immediately', 'baje', 'khana', 'khayenge',
  'aur', 'dono', 'nahi', 'pichle', 'hafte', 'mahine', 'agle', 'kam', 'purana', 'shayad', 'baad', 'end', 'holi', 'bolta', 'hai',
  'ji', 'bhai', 'sahab', 'didi', 'chacha', 'uncle',
  'rupaye', 'rupee', 'rupees', 'rs', 'inr',
  'aata', 'atta', 'chini', 'tel', 'doodh', 'biscuit', 'chawal', 'dal', 'sabji', 'saude', 'sauda',
  'aaj', 'today', 'shaam', 'shaam_ko', 'tonight', 'kal', 'tomorrow', 'parso', 'day_after_tomorrow',
])

const PAYMENT_KEYWORDS = new Set(['mila', 'mile', 'jama', 'wapas', 'chukta', 'chuka', 'paid'])

function normalizeDigits(text: string): string {
  return text.replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch)
}

const ALIASES: Record<string, string> = {
  // Date word
  tarik: 'tarikh', tareekh: 'tarikh', taarikh: 'tarikh', tareek: 'tarikh',
  tarkh: 'tarikh', date: 'tarikh',
  // Days
  aj: 'aaj', aaz: 'aaj', kl: 'kal', parson: 'parso', parsoo: 'parso', narso: 'parso',
  // Time
  sham: 'shaam', saam: 'shaam',
  // Weekdays
  somvar: 'somvaar', somwar: 'somvaar', mangal: 'mangalvaar', mangalvar: 'mangalvaar',
  budhvar: 'budhvaar', guruvar: 'gurvvaar', veervar: 'gurvvaar', shukravar: 'shukravaar',
  jumma: 'shukravaar', shanivar: 'shaniwaar', itwar: 'ravivar', ravivaar: 'ravivar',
  // Months
  janvari: 'january', farvari: 'february', aprail: 'april', agast: 'august',
  sitambar: 'september', aktubar: 'october', navambar: 'november', disambar: 'december',
  // Money words -> noise (handled in NOISE_WORDS too)
  // Numbers
  pchas: 'pachaas', so: 'sau', hajar: 'hazaar', hazar: 'hazaar', lakh: 'lakh',
  // Pay/receive aliases
  dungi: 'degi', dunga: 'dega', de: 'de',
}

function cleanToken(raw: string): string {
  const base = raw.toLowerCase().replace(/^[.,।!?'"()₹]+|[.,।!?'"()₹]+$/g, '')
  return ALIASES[base] ?? base
}

function validCommaGroup(groups: string[]): boolean {
  if (groups.length < 2) return false
  if (!groups.every((g) => /^\d+$/.test(g))) return false
  if (groups[groups.length - 1].length !== 3) return false
  for (let i = 0; i < groups.length - 1; i++) {
    if (groups[i].length < 1 || groups[i].length > 3) return false
  }
  return true
}

function tokenizeAndNormalize(text: string): Token[] {
  const digitNorm = normalizeDigits(text)
    .replace(/(\d),(\d)/g, '$1COMMA$2')
  const rawParts = digitNorm.split(/\s+/).filter(Boolean)
  const out: Token[] = []

  for (const part of rawParts) {
    if (part === ',') {
      out.push({ raw: ',', norm: ',' })
      continue
    }
    // Handle attached comma grouping like "1,500" / "1,50,000"
    if (part.includes('COMMA')) {
      const groups = part.split('COMMA')
      const joined = groups.join('')
      if (validCommaGroup(groups)) {
        const stripped = joined.replace(/^[.,।!?'"()₹]+|[.,।!?'"()₹]+$/g, '')
        // Two groups both >= 2 digits ("50,200") may be two spoken amounts -> mark unsure
        const ambiguous =
          groups.length === 2 && groups[0].length >= 2 && groups[1].length >= 2
        out.push({
          raw: part,
          norm: stripped,
          isNumber: true,
          numValue: parseFloat(stripped),
          note: ambiguous ? 'amountUnsure' : undefined,
        })
        continue
      }
      // Invalid grouping ("1,50" / "1,5000") -> marked number with NaN => amountUnsure
      out.push({ raw: part, norm: part.toLowerCase(), isNumber: true, numValue: NaN, note: 'amountUnsure' })
      continue
    }
    const stripped = part.replace(/^[.,।!?'"()₹]+|[.,।!?'"()₹]+$/g, '')
    if (!stripped) continue

    const mapped = DEVANAGARI_TOKENS[stripped]
    if (mapped) {
      for (const sub of mapped.split(' ')) {
        out.push({ raw: stripped, norm: sub.toLowerCase() })
      }
      continue
    }

    const norm = cleanToken(stripped).replace(/^hazar$/, 'hazaar')
    out.push({ raw: stripped, norm })
  }

  return out
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 0 || month > 11 || day < 1 || day > 31) return false
  const d = new Date(year, month, day)
  return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day
}

function computeNextDayMonthDelta(month: number, day: number, now: Date): { deltaDays: number | null; invalid: boolean } {
  if (!isValidCalendarDate(2024, month, day)) {
    return { deltaDays: null, invalid: true }
  }
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  for (let offset = 0; offset <= 8; offset++) {
    const y = now.getFullYear() + offset
    if (!isValidCalendarDate(y, month, day)) continue
    const candStart = new Date(y, month, day).getTime()
    if (candStart >= todayStart) {
      return { deltaDays: Math.round((candStart - todayStart) / 86_400_000), invalid: false }
    }
  }
  return { deltaDays: null, invalid: true }
}

function computeNextTarikhDelta(day: number, now: Date): { deltaDays: number | null; invalid: boolean } {
  if (day < 1 || day > 31) {
    return { deltaDays: null, invalid: true }
  }
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  for (let offset = 0; offset <= 12; offset++) {
    const totalMonths = now.getMonth() + offset
    const y = now.getFullYear() + Math.floor(totalMonths / 12)
    const m = totalMonths % 12
    if (!isValidCalendarDate(y, m, day)) continue
    const candStart = new Date(y, m, day).getTime()
    if (candStart >= todayStart) {
      return { deltaDays: Math.round((candStart - todayStart) / 86_400_000), invalid: false }
    }
  }
  return { deltaDays: null, invalid: true }
}

function getBaseNumber(tok: Token | undefined): number | null {
  if (!tok) return null
  if (tok.norm in ROMAN_NUMBERS) return ROMAN_NUMBERS[tok.norm]
  let norm = tok.norm
  // "1.5k" -> 1500 (whole attached k only)
  const km = norm.match(/^(\d+(?:\.\d+)?)k$/)
  if (km) return parseFloat(km[1]) * 1000
  if (/^\d+(\.\d+)?$/.test(norm)) return parseFloat(norm)
  return null
}

function isScale(tok: Token | undefined): number | null {
  if (!tok) return null
  if (tok.norm === 'sau' || tok.norm === 'hundred') return 100
  if (tok.norm === 'hazaar' || tok.norm === 'thousand') return 1000
  if (tok.norm === 'lakh') return 100000
  return null
}

/**
 * Mark "likh do" / "shaam ko" phrases and collapse compound number expressions
 * into single numeric tokens.
 */
function collapseNumbersAndPhrases(tokens: Token[]): { tokens: Token[]; hasLikhDo: boolean } {
  const out: Token[] = []
  let hasLikhDo = false

  // Remove commas after recording phrase boundaries
  const clean = tokens.filter((t) => t.norm !== ',')

  for (let i = 0; i < clean.length; i++) {
    const t0 = clean[i]
    const t1 = clean[i + 1]
    const t2 = clean[i + 2]
    const t3 = clean[i + 3]

    // Phrase: "shaam ko"
    if (t0.norm === 'shaam' && t1?.norm === 'ko') {
      out.push({ raw: `${t0.raw} ${t1.raw}`, norm: 'shaam_ko' })
      i += 1
      continue
    }

    // Phrase: "likh do" (noise verb, NOT the number 2)
    if (t0.norm === 'likh' && t1?.norm === 'do') {
      hasLikhDo = true
      out.push({ raw: `${t0.raw} ${t1.raw}`, norm: 'likh_do', hadLikhDoNoise: true })
      i += 1
      continue
    }

    // Fraction phrases: sava / paune / saadhe + optional number + scale (sau/hazaar)
    if (t0.norm === 'sava' || t0.norm === 'paune' || t0.norm === 'saadhe') {
      const frac = t0.norm === 'sava' ? 0.25 : t0.norm === 'paune' ? -0.25 : 0.5
      const n1 = getBaseNumber(t1)
      const s1 = isScale(t1)
      const s2 = isScale(t2)

      // e.g. "sava do sau" -> 225, "paune do hazaar" -> 1750, "saadhe teen sau" -> 350
      if (n1 !== null && n1 > 0 && n1 < 100 && s2 !== null) {
        out.push({
          raw: `${t0.raw} ${t1.raw} ${t2.raw}`,
          norm: String(Math.round((n1 + frac) * s2)),
          isNumber: true,
          numValue: Math.round((n1 + frac) * s2),
        })
        i += 2
        continue
      }

      // e.g. "sava sau" -> 125, "sava hazaar" -> 1250
      if (s1 !== null) {
        out.push({
          raw: `${t0.raw} ${t1.raw}`,
          norm: String(Math.round((1 + frac) * s1)),
          isNumber: true,
          numValue: Math.round((1 + frac) * s1),
        })
        i += 1
        continue
      }

      // Standalone fraction word — drop from name candidates
      out.push(t0)
      continue
    }

    // dedh (1.5) / dhai (2.5) + scale
    if (t0.norm === 'dedh' || t0.norm === 'dhai') {
      const mult = t0.norm === 'dedh' ? 1.5 : 2.5
      const s1 = isScale(t1)
      if (s1 !== null) {
        out.push({
          raw: `${t0.raw} ${t1.raw}`,
          norm: String(Math.round(mult * s1)),
          isNumber: true,
          numValue: Math.round(mult * s1),
        })
        i += 1
        continue
      }
      out.push(t0)
      continue
    }

    // "<number> <scale> [<sub-100>]" e.g. "2.5 hazaar" -> 2500, "pandrah sau" -> 1500, "do sau pachaas" -> 250
    const n0 = getBaseNumber(t0)
    const s1 = isScale(t1)
    if (n0 !== null && s1 !== null) {
      let total = Math.round(n0 * s1)
      let consumed = 1
      const n2 = getBaseNumber(t2)
      const s3 = isScale(t3)
      const t3IsDateMarker = t3?.norm === 'tarikh' || t3?.norm === 'ko' || (t3 !== undefined && t3.norm in MONTH_MAP)
      const t2IsAmbiguousDo = t2?.norm === 'do'
      if (n2 !== null && n2 > 0 && n2 < s1 && s3 === null && !t3IsDateMarker && !t2IsAmbiguousDo && t2?.norm !== 'tarikh') {
        total += Math.round(n2)
        consumed = 2
      }
      out.push({
        raw: t0.raw,
        norm: String(total),
        isNumber: true,
        numValue: total,
      })
      i += consumed
      continue
    }

    // Standalone "sau" (100) / "hazaar" (1000)
    const s0 = isScale(t0)
    if (s0 !== null) {
      out.push({
        raw: t0.raw,
        norm: String(s0),
        isNumber: true,
        numValue: s0,
      })
      continue
    }

    // Standalone number word or numeric literal
    if (n0 !== null) {
      out.push({
        raw: t0.raw,
        norm: t0.norm,
        isNumber: true,
        numValue: n0,
        note: t0.note,
      })
      continue
    }

    // Date forms "13-01" / "13/1" are dates, not amounts — pass through untouched
    if (/^\d{1,2}[/-]\d{1,2}$/.test(t0.norm)) {
      out.push(t0)
      continue
    }

    // Digit-prefixed unsure token like "4-we"
    if (/^\d+-/.test(t0.norm) || /^\d+[a-z]+$/i.test(t0.norm)) {
      const m = t0.norm.match(/^\d+/)
      if (m) {
        out.push({
          raw: t0.raw,
          norm: t0.norm,
          isNumber: true,
          numValue: parseInt(m[0], 10),
        })
        continue
      }
    }

    out.push(t0)
  }

  // Post-pass: "<big> mein <small> kam" -> big - small (e.g. "hazaar mein pachaas kam" -> 950)
  const subtracted: Token[] = []
  for (let i = 0; i < out.length; i++) {
    const a = out[i]
    const b = out[i + 1]
    const c = out[i + 2]
    const d = out[i + 3]
    if (
      a.isNumber && a.numValue !== undefined &&
      b?.norm === 'mein' &&
      c?.isNumber && c.numValue !== undefined &&
      d?.norm === 'kam' &&
      c.numValue > 0 && c.numValue < a.numValue
    ) {
      const diff = Math.round(a.numValue - c.numValue)
      subtracted.push({
        raw: `${a.raw} ${b.raw} ${c.raw} ${d.raw}`,
        norm: String(diff),
        isNumber: true,
        numValue: diff,
      })
      i += 3
      continue
    }
    subtracted.push(a)
  }

  return { tokens: subtracted, hasLikhDo }
}

/**
 * Strip quantity+unit pairs like "2 kilo", "do kilo", "5 kg".
 */
function stripQuantities(tokens: Token[]): Token[] {
  const out: Token[] = []
  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i]
    const next = tokens[i + 1]
    if (cur.isNumber && next && UNIT_WORDS.has(next.norm)) {
      i += 1
      continue
    }
    out.push(cur)
  }
  return out
}

/**
 * Extract time from "X baje" patterns (e.g., "3 baje" → 15:00).
 */
function extractBajeTime(tokens: Token[]): {
  hour: number | null
  unsure: boolean
  remainingTokens: Token[]
} {
  const remaining: Token[] = []
  let hour: number | null = null
  let unsure = false

  const hasSubah = tokens.some(
    (t) => t.norm === 'subah' || t.norm === 'subha' || t.norm === 'suba'
  )
  const hasRaat = tokens.some((t) => t.norm === 'raat')

  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i]
    const next = tokens[i + 1]

    if (cur.isNumber && cur.numValue !== undefined && next?.norm === 'baje') {
      const n = Math.round(cur.numValue)
      if (n >= 1 && n <= 7) {
        hour = n + 12 // 1-7 baje = PM
      } else if (n >= 8 && n <= 11) {
        if (hasSubah) hour = n
        else if (hasRaat) hour = n + 12
        else unsure = true // 8-11 without subah/raat is unclear: ask
      } else if (n === 12) {
        hour = hasSubah ? 0 : 12
      }
      i += 1
      continue
    }
    remaining.push(cur)
  }

  return { hour, unsure, remainingTokens: remaining }
}

/**
 * Extract calendar dates:
 * - "<day> <month>" / "<month> <day>" (e.g., 15 january, 15 jan, 31 february)
 * - "<day> tarikh" (e.g., 15 tarikh, pandrah tarikh)
 * - "<day> ko" (e.g., "Akash 15 ko 1500 dega")
 */
function extractCalendarDate(
  tokens: Token[],
  now: Date
): {
  found: boolean
  deltaDays: number | null
  invalid: boolean
  conflict: boolean
  remainingTokens: Token[]
} {
  const remaining: Token[] = []
  const matches: { deltaDays: number | null; invalid: boolean }[] = []

  const totalNumberTokens = tokens.filter((t) => t.isNumber).length

  // Slash/dash dates: "13/1" or "13-01" (day/month or month/day)
  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i]
    const m = /^(\d{1,2})([/-])(\d{1,2})$/.exec(cur.norm)
    if (m && m[2] === '/') {
      const d1 = parseInt(m[1], 10)
      const d2 = parseInt(m[3], 10)
      if (d1 >= 1 && d1 <= 31 && d2 >= 1 && d2 <= 12) {
        matches.push(computeNextDayMonthDelta(d2 - 1, d1, now))
        continue
      }
    }
    if (m && m[2] === '-') {
      const d1 = parseInt(m[1], 10)
      const d2 = parseInt(m[3], 10)
      if (d1 >= 1 && d1 <= 31 && d2 >= 1 && d2 <= 12) {
        matches.push(computeNextDayMonthDelta(d2 - 1, d1, now))
        continue
      }
    }
  }

  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i]
    const next = tokens[i + 1]

    // Relative day offsets: "<n> din baad" (e.g. "2 din baad" -> +2 days)
    if (
      cur.isNumber &&
      cur.numValue !== undefined &&
      (next?.norm === 'din' || next?.norm === 'din' || next?.norm === 'din') &&
      tokens[i + 2]?.norm === 'baad'
    ) {
      const total = tokens.slice(i + 1).filter((t) => t.norm === 'din').length
      const n = cur.numValue * total
      matches.push({ deltaDays: n, invalid: false })
      i += 2
      continue
    }

    // "agle hafte" / "agle hafte" -> +7 days
    if (cur.norm === 'agle' && tokens[i + 1]?.norm === 'hafte') {
      matches.push({ deltaDays: 7, invalid: false })
      i += 1
      continue
    }

    // "agle mahine [ki|ko] <day>" (e.g. "agle mahine ki paanch" -> 5th of next month)
    if (cur.norm === 'agle' && next?.norm === 'mahine') {
      const third = tokens[i + 2]
      const fourth = tokens[i + 3]
      const dayTok = third && (third.norm === 'ki' || third.norm === 'ko') ? fourth : third
      const skipCount = dayTok === fourth ? 3 : 2
      if (dayTok?.isNumber && dayTok.numValue !== undefined && Number.isInteger(dayTok.numValue)) {
        const nextTotalMonths = now.getMonth() + 1
        const targetYear = now.getFullYear() + Math.floor(nextTotalMonths / 12)
        const targetMonth = nextTotalMonths % 12
        const day = dayTok.numValue
        if (!isValidCalendarDate(targetYear, targetMonth, day)) {
          matches.push({ deltaDays: null, invalid: true })
        } else {
          const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
          const candStart = new Date(targetYear, targetMonth, day).getTime()
          matches.push({ deltaDays: Math.round((candStart - todayStart) / 86_400_000), invalid: false })
        }
        i += skipCount
        continue
      }
    }

    // "<day> <month>"
    if (cur.isNumber && cur.numValue !== undefined && Number.isInteger(cur.numValue) && next && next.norm in MONTH_MAP) {
      matches.push(computeNextDayMonthDelta(MONTH_MAP[next.norm], cur.numValue, now))
      i += 1
      continue
    }

    // "<month> <day>"
    if (cur.norm in MONTH_MAP && next?.isNumber && next.numValue !== undefined && Number.isInteger(next.numValue)) {
      matches.push(computeNextDayMonthDelta(MONTH_MAP[cur.norm], next.numValue, now))
      i += 1
      continue
    }

    // "<day> tarikh"
    if (cur.isNumber && cur.numValue !== undefined && Number.isInteger(cur.numValue) && next?.norm === 'tarikh') {
      matches.push(computeNextTarikhDelta(cur.numValue, now))
      i += 1
      continue
    }

    // "<digits 1..31> ko" when another number is present (e.g. "Akash 15 ko 1500 dega")
    if (
      cur.isNumber &&
      /^\d+$/.test(cur.norm) &&
      cur.numValue !== undefined &&
      cur.numValue >= 1 &&
      cur.numValue <= 31 &&
      next?.norm === 'ko' &&
      totalNumberTokens >= 2
    ) {
      matches.push(computeNextTarikhDelta(cur.numValue, now))
      i += 1
      continue
    }

    remaining.push(cur)
  }

  if (matches.length === 0) {
    return { found: false, deltaDays: null, invalid: false, conflict: false, remainingTokens: remaining }
  }
  if (matches.length > 1) {
    return { found: true, deltaDays: null, invalid: false, conflict: true, remainingTokens: remaining }
  }
  return {
    found: true,
    deltaDays: matches[0].deltaDays,
    invalid: matches[0].invalid,
    conflict: false,
    remainingTokens: remaining,
  }
}

function getRelativeDueValue(norm: string): 'today' | 'kal' | 'parso' | { weekday: number } | null {
  if (norm === 'aaj' || norm === 'today' || norm === 'shaam' || norm === 'shaam_ko' || norm === 'tonight') return 'today'
  if (norm === 'kal' || norm === 'tomorrow') return 'kal'
  if (norm === 'parso' || norm === 'day_after_tomorrow') return 'parso'
  if (norm in WEEKDAY_MAP) return { weekday: WEEKDAY_MAP[norm] }
  return null
}

function extractDue(
  tokens: Token[],
  now: Date
): {
  hour: number | null
  deltaDays: number | null
  unsure: boolean
  conflict: boolean
  pastTime: boolean
  working: string[]
} {
  const working: string[] = []
  const hasAbhi = tokens.some((t) => t.norm === 'abhi')
  const hasHoli = tokens.some((t) => t.norm === 'holi')
  const hasMahineEnd =
    tokens.some((t) => t.norm === 'mahine') && tokens.some((t) => t.norm === 'end')

  // Rule 7: "mahine ke end" -> last day of current month
  if (hasMahineEnd) {
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const deltaDays = Math.round((lastDay.getTime() - todayStart) / 86_400_000)
    const monthName = lastDay.toLocaleDateString('en-IN', { month: 'long' })
    const shortLabel = lastDay.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    working.push(`End of ${monthName} (${shortLabel})`)
    return { hour: 18, deltaDays, unsure: false, conflict: false, pastTime: false, working }
  }

  // Rule 9: festival / vague dates like "holi ke baad" stay unsure
  if (hasHoli) {
    return { hour: null, deltaDays: null, unsure: true, conflict: false, pastTime: false, working }
  }

  // Collect relative due occurrences with index
  const found: { idx: number; label: string; val: 'today' | 'kal' | 'parso' | { weekday: number } }[] = []
  for (let i = 0; i < tokens.length; i++) {
    const v = getRelativeDueValue(tokens[i].norm)
    if (v !== null) {
      found.push({ idx: i, label: tokens[i].norm, val: v })
    }
  }

  // Handle "aaj nahi kal" style date correction AND Rule 8 ("kal ... shayad parso" -> later wins)
  const effective: typeof found = []
  for (let i = 0; i < found.length; i++) {
    const cur = found[i]
    const next = found[i + 1]
    if (next) {
      const between = tokens.slice(cur.idx + 1, next.idx).map((t) => t.norm)
      if (between.includes('nahi')) {
        working.push(`${cur.label} → ${next.label}`)
        continue
      }
      if (between.includes('shayad')) {
        working.push(`${cur.label} → ${next.label}`)
        continue
      }
    }
    effective.push(cur)
  }

  // Single "shayad parso" with no earlier date stays unsure
  const hasShayadOnly = found.length === 1 && tokens.some((t) => t.norm === 'shayad')
  if (hasShayadOnly) {
    return { hour: null, deltaDays: null, unsure: true, conflict: false, pastTime: false, working }
  }

  // Deduplicate identical meanings (e.g. "aaj" + "shaam_ko")
  const keys = new Set(
    effective.map((f) => (typeof f.val === 'string' ? f.val : `wd:${f.val.weekday}`))
  )

  if (hasAbhi && keys.size > 0) {
    return { hour: null, deltaDays: null, unsure: true, conflict: true, pastTime: false, working }
  }

  if (keys.size === 0) {
    return { hour: null, deltaDays: null, unsure: true, conflict: false, pastTime: false, working }
  }

  if (keys.size > 1) {
    return { hour: null, deltaDays: null, unsure: true, conflict: true, pastTime: false, working }
  }

  const chosen = effective[0].val
  if (chosen === 'today') {
    if (now.getHours() >= 18) {
      return { hour: null, deltaDays: null, unsure: true, conflict: false, pastTime: true, working }
    }
    return { hour: 18, deltaDays: 0, unsure: false, conflict: false, pastTime: false, working }
  }

  if (chosen === 'kal') {
    return { hour: 18, deltaDays: 1, unsure: false, conflict: false, pastTime: false, working }
  }

  if (chosen === 'parso') {
    return { hour: 18, deltaDays: 2, unsure: false, conflict: false, pastTime: false, working }
  }

  // Weekday
  const todayWd = now.getDay()
  if (chosen.weekday === todayWd) {
    return { hour: null, deltaDays: null, unsure: true, conflict: false, pastTime: false, working }
  }
  const delta = (chosen.weekday - todayWd + 7) % 7 || 7
  return { hour: 18, deltaDays: delta, unsure: false, conflict: false, pastTime: false, working }
}

// Words that are also common Indian names (Kalu/Das/Sham/Mangal/Jumma/Kal).
const AMBIGUOUS_NAME_WORDS = new Set(['kal', 'das', 'sham', 'shaam', 'mangal', 'jumma'])

function hasOtherDateOrTime(sentence: Token[], excludeIdx: number): boolean {
  for (let i = 0; i < sentence.length; i++) {
    if (i === excludeIdx) continue
    const t = sentence[i]
    if (getRelativeDueValue(t.norm) !== null || t.norm === 'tarikh' || t.norm in MONTH_MAP || t.norm in WEEKDAY_MAP) {
      return true
    }
  }
  return false
}

function hasOtherNameCandidate(sentence: Token[], excludeIdx: number): boolean {
  for (let i = 0; i < sentence.length; i++) {
    if (i === excludeIdx) continue
    const t = sentence[i]
    if (AMBIGUOUS_NAME_WORDS.has(t.norm)) continue
    if (t.isNumber) continue
    if (t.norm in MONTH_MAP) continue
    if (t.norm in WEEKDAY_MAP) continue
    if (UNIT_WORDS.has(t.norm)) continue
    if (SCALE_WORDS.has(t.norm)) continue
    if (FRACTION_WORDS.has(t.norm)) continue
    if (NOISE_WORDS.has(t.norm)) continue
    if (PAYMENT_KEYWORDS.has(t.norm)) continue
    if (/^\d/.test(t.norm)) continue
    return true
  }
  return false
}

function isNameCandidate(tok: Token, sentence?: Token[]): boolean {
  if (AMBIGUOUS_NAME_WORDS.has(tok.norm) && sentence) {
    const idx = sentence.indexOf(tok)
    // Another unambiguous name exists -> ambiguous word is NOT a name
    if (hasOtherNameCandidate(sentence, idx)) return false
    // Same ambiguous word repeats later (e.g. "Das 50 das") -> first is a name
    if (sentence.slice(idx + 1).some((t) => t.norm === tok.norm)) return true
    // Needs a date/time elsewhere to justify being a name
    if (!hasOtherDateOrTime(sentence, idx)) return false
    return true
  }
  if (AMBIGUOUS_NAME_WORDS.has(tok.norm)) return true
  if (tok.isNumber) return false
  if (tok.norm in MONTH_MAP) return false
  if (tok.norm in WEEKDAY_MAP) return false
  if (UNIT_WORDS.has(tok.norm)) return false
  if (SCALE_WORDS.has(tok.norm)) return false
  if (FRACTION_WORDS.has(tok.norm)) return false
  if (NOISE_WORDS.has(tok.norm)) return false
  if (PAYMENT_KEYWORDS.has(tok.norm)) return false
  if (/^\d/.test(tok.norm)) return false
  return true
}

function extractName(tokens: Token[]): {
  name: string | null
  nameUnsure: boolean
  pairNames: [string, string] | null
} {
  // Rule 5: Leading "<word> ko <big-amount> ..." where first token is "do" (e.g. "Do ko do sau do kal")
  if (
    tokens.length >= 3 &&
    tokens[0].norm === 'do' &&
    tokens[1].norm === 'ko' &&
    tokens.slice(2).some((t) => t.isNumber && (t.numValue ?? 0) >= 10)
  ) {
    return { name: tokens[0].raw, nameUnsure: false, pairNames: null }
  }

  // "X wale Y" → Y is the name if a name candidate follows "wale" (e.g. "tailor wale Javed" → Javed).
  // Otherwise keep "X wale" (e.g. "Chai wale ko..." → "Chai wale").
  let start = 0
  let waleIdx = -1
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].norm === 'wale') {
      waleIdx = i
      break
    }
  }
  if (waleIdx !== -1) {
    const hasNameAfterWale = tokens.slice(waleIdx + 1).some((t) => isNameCandidate(t, tokens))
    if (hasNameAfterWale) {
      start = waleIdx + 1
    }
  }

  // Check "<person1> aur <person2>" pattern (Rule 4)
  for (let i = start + 1; i < tokens.length - 1; i++) {
    if (tokens[i].norm === 'aur' && isNameCandidate(tokens[i - 1], tokens) && isNameCandidate(tokens[i + 1], tokens)) {
      return { name: null, nameUnsure: true, pairNames: [tokens[i - 1].raw, tokens[i + 1].raw] }
    }
  }

  for (let i = start; i < tokens.length; i++) {
    if (isNameCandidate(tokens[i], tokens)) {
      const next = tokens[i + 1]
      if (next && (next.norm === 'wale' || HONORIFICS.has(next.norm))) {
        return { name: `${tokens[i].raw} ${next.raw}`, nameUnsure: false, pairNames: null }
      }
      return { name: tokens[i].raw, nameUnsure: false, pairNames: null }
    }
  }

  return { name: null, nameUnsure: false, pairNames: null }
}

function extractAmount(
  tokens: Token[],
  hasLikhDo: boolean,
  name?: string | null
): { value: number | null; unsure: boolean; working: string[] } {
  const working: string[] = []
  const candidates: { idx: number; tok: Token }[] = []

  // Rule 5: skip leading "Do" before "ko" if a larger amount appears later,
  // and skip trailing standalone "do" (verb "give") right after a >=100 amount.
  // Also skip a trailing number that repeats the detected name (e.g. "Das 50 das"
  // — the trailing "das" is the name, not a second amount).
  const nameNorm = name ? cleanToken(name) : null
  const hasLargerLater = tokens.slice(2).some((t) => t.isNumber && (t.numValue ?? 0) >= 10)
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (!t.isNumber || t.numValue === undefined) continue
    // Skip a token that is actually the detected name (leading "Das" or trailing "das")
    if (nameNorm && t.norm === nameNorm) continue
    if (i === 0 && t.norm === 'do' && tokens[1]?.norm === 'ko' && hasLargerLater) {
      continue
    }
    if (t.norm === 'do' && i > 0 && tokens[i - 1].isNumber && (tokens[i - 1].numValue ?? 0) >= 100) {
      continue
    }
    candidates.push({ idx: i, tok: t })
  }

  // Rule 1: Self-correction "<num1> nahi [nahi] <num2>" -> later number wins
  if (candidates.length >= 2) {
    const effective: typeof candidates = []
    for (let i = 0; i < candidates.length; i++) {
      const cur = candidates[i]
      const next = candidates[i + 1]
      if (next) {
        const between = tokens.slice(cur.idx + 1, next.idx).map((t) => t.norm)
        if (between.includes('nahi')) {
          working.push(`${cur.tok.numValue} → ${next.tok.numValue}`)
          continue
        }
      }
      effective.push(cur)
    }
    if (effective.length === 1 && working.length > 0) {
      return { value: effective[0].tok.numValue!, unsure: false, working }
    }
  }

  // Rule 3: Part payment at purchase "<total> ... diya baaki" -> balance = total - paid
  const hasDiyaBaaki =
    tokens.some((t) => t.norm === 'diya') && tokens.some((t) => t.norm === 'baaki')
  if (hasDiyaBaaki && candidates.length === 2) {
    const total = candidates[0].tok.numValue!
    const paid = candidates[1].tok.numValue!
    if (paid > 0 && paid < total) {
      const balance = Math.round(total - paid)
      working.push(`${total} - ${paid} = ${balance}`)
      return { value: balance, unsure: false, working }
    }
  }

  // Rule 2: Items added "<num1> aur ... <num2>" -> sum (only when NOT two people with "dono")
  const hasAur = tokens.some((t) => t.norm === 'aur')
  const hasDono = tokens.some((t) => t.norm === 'dono')
  if (hasAur && !hasDono && candidates.length >= 2) {
    const vals = candidates.map((c) => c.tok.numValue!)
    const sum = vals.reduce((acc, v) => acc + v, 0)
    working.push(`${vals.join(' + ')} = ${sum}`)
    return { value: Math.round(sum), unsure: false, working }
  }

  if (candidates.length >= 2) {
    const uniqueValues = [...new Set(candidates.map((c) => c.tok.numValue!))]
    if (uniqueValues.length >= 2) {
      return { value: null, unsure: true, working }
    }
  }

  if (candidates.some((c) => c.tok.note === 'amountUnsure')) {
    return { value: null, unsure: true, working }
  }
  if (
    candidates.some(
      (c) => typeof c.tok.numValue === 'number' && !Number.isInteger(c.tok.numValue)
    )
  ) {
    return { value: null, unsure: true, working }
  }

  if (candidates.length >= 1) {
    const chosen = candidates[0].tok
    // "do" alongside "likh do" noise → ambiguous, mark unsure
    if (chosen.norm === 'do' && hasLikhDo) {
      return { value: null, unsure: true, working }
    }
    return { value: chosen.numValue!, unsure: false, working }
  }

  return { value: null, unsure: false, working }
}

function detectPaymentIntent(tokens: Token[]): { isPayment: boolean; isPurchaseBalance: boolean } {
  const norms = new Set(tokens.map((t) => t.norm))
  const hasKhataSaaf = norms.has('khata') && norms.has('saaf')
  const hasKeyword = tokens.some((t) => PAYMENT_KEYWORDS.has(t.norm))
  const hasDeDiya = norms.has('de') && norms.has('diya')
  const hasChukaDiya = norms.has('chuka') && norms.has('diya')
  const isPurchaseBalance = norms.has('diya') && norms.has('baaki')
  return {
    isPayment: (hasKeyword || hasKhataSaaf || hasDeDiya || hasChukaDiya) && !isPurchaseBalance,
    isPurchaseBalance,
  }
}

/**
 * Main parser: spoken text + "now" date → structured result
 */
export function parseVoiceInput(spokenText: string, now: Date): {
  name: string | null
  amount: number | null
  unsure: boolean
  errors: string[]
  dueHour: number | null
  deltaDays: number | null
  conflict: boolean
  working?: string[]
  splitEntries?: { name: string; amount: number | null }[]
} {
  const text = spokenText.trim()

  if (!text) {
    return {
      name: null,
      amount: null,
      unsure: true,
      errors: ['nameMissing', 'amountMissing', 'dateUnsure'],
      dueHour: null,
      deltaDays: null,
      conflict: false,
      working: [],
    }
  }

  // Step 1: Tokenize and normalize Devanagari whole tokens to ASCII (preserving names)
  const rawTokens = tokenizeAndNormalize(text)

  // Step 2: Collapse phrases and compound number expressions
  const { tokens: collapsedTokens, hasLikhDo } = collapseNumbersAndPhrases(rawTokens)

  // Step 3: Strip quantity+unit pairs (e.g. "2 kilo", "दो किलो")
  const noQtyTokens = stripQuantities(collapsedTokens)

  // Step 4: Extract "X baje" time
  const { hour: bajeHour, unsure: bajeUnsure, remainingTokens: afterBaje } = extractBajeTime(noQtyTokens)

  // Step 5: Extract calendar dates ("15 january", "15 jan", "15 tarikh", "15 ko", "agle mahine ki 5")
  const calDate = extractCalendarDate(afterBaje, now)
  const remainingTokens = calDate.remainingTokens

  // Step 6: Extract fields
  const { name, nameUnsure, pairNames } = extractName(remainingTokens)
  const hasDono = remainingTokens.some((t) => t.norm === 'dono')

  // Rule 4: Split entries for "<name1> aur <name2> dono ke <amt> [<amt>]"
  let splitEntries: { name: string; amount: number | null }[] | undefined
  const working: string[] = []
  if (pairNames && hasDono) {
    const numVals = remainingTokens
      .filter((t) => t.isNumber && t.numValue !== undefined)
      .map((t) => t.numValue!)
    const a1 = numVals[0] ?? null
    const a2 = numVals[1] ?? a1
    splitEntries = [
      { name: pairNames[0], amount: a1 },
      { name: pairNames[1], amount: a2 },
    ]
    working.push(`${pairNames[0]} ₹${a1 ?? '?'} + ${pairNames[1]} ₹${a2 ?? '?'}`)
  }

  const { value: amount, unsure: amountUnsureFromNums, working: amountWorking } = extractAmount(
    remainingTokens,
    hasLikhDo,
    name
  )
  working.push(...amountWorking)

  const relDue = extractDue(remainingTokens, now)
  working.push(...relDue.working)

  const { isPayment } = detectPaymentIntent(remainingTokens)

  let dueHour: number | null = relDue.hour
  let deltaDays: number | null = relDue.deltaDays
  let dateUnsure = relDue.unsure
  let conflict = relDue.conflict || calDate.conflict
  let pastTime = relDue.pastTime

  if (calDate.found) {
    const hasRelativeDue = !relDue.unsure || relDue.conflict
    if (hasRelativeDue || calDate.conflict) {
      conflict = true
      dateUnsure = true
      deltaDays = null
      dueHour = null
      pastTime = false
    } else if (calDate.invalid) {
      dateUnsure = true
      deltaDays = null
      dueHour = null
      pastTime = false
    } else {
      deltaDays = calDate.deltaDays
      dueHour = 18
      dateUnsure = false
      pastTime = false
    }
  }

  // Rule: a time without a date means today
  if (bajeHour !== null && !calDate.found && relDue.unsure) {
    deltaDays = 0
    dateUnsure = false
  }
  if (bajeUnsure) dateUnsure = true

  // If the resolved time has already passed today, ask (do not silently move)
  if (bajeHour !== null && bajeHour < now.getHours() && deltaDays === 0 && !bajeUnsure) {
    dateUnsure = true
    pastTime = true
  }

  const finalHour: number | null = bajeUnsure ? null : bajeHour !== null ? bajeHour : dueHour
  const amountUnsure = !splitEntries && amountUnsureFromNums

  const errors: string[] = []
  if (isPayment) {
    errors.push('paymentIntent')
  }
  if (nameUnsure) {
    errors.push('nameUnsure')
  } else if (!name) {
    errors.push('nameMissing')
  }
  if (amountUnsure) {
    errors.push('amountUnsure')
  } else if (amount === null && !splitEntries) {
    errors.push('amountMissing')
  }
  if (dateUnsure) {
    errors.push('dateUnsure')
  }
  if (conflict) {
    errors.push('dateConflict')
  }
  if (pastTime) {
    errors.push('dueTimePast')
  }

  return {
    name,
    amount: amountUnsure ? null : amount,
    unsure: nameUnsure || amountUnsure || dateUnsure || conflict || isPayment,
    errors,
    dueHour: finalHour,
    deltaDays,
    conflict,
    working,
    ...(splitEntries ? { splitEntries } : {}),
  }
}
