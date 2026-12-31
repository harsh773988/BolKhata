# BolKhata: Technical Report

**Team Kalki**, K. K. College of Engineering & Management, Dhanbad
Harsh Kumar, Akash Kumar, Misha Kumari, Hazra Parween

- Live website: https://mybolkhata.vercel.app
- Repository: https://github.com/harsh773988/BolKhata
- Status: early prototype, checked on 31 December 2026

## 1. Problem

Kirana shops give small credit all day, often at a busy counter. An amount that is not written down immediately can be forgotten, and a paper register does not show who is due today.

## 2. Solution

The owner speaks or types one sentence, such as "Javed, pachaas, shaam ko". The app extracts the name, amount and due time, shows an editable confirm card, and saves only after confirmation.

## 3. Architecture

```
Speech or typing -> Parser -> Confirm card -> IndexedDB -> Due lists
```

The app runs entirely in the browser. It has no backend of its own, and it is hosted as a static site on Vercel.

| Layer | Technology |
|---|---|
| UI | React 19, TypeScript, Tailwind CSS 4 |
| Build | Vite 8 |
| Voice | Browser Web Speech API |
| Parsing | Own rule-based parser (`parser.ts`) |
| Storage | IndexedDB through `idb` |
| Tests | Vitest |

## 4. Parser

`parseVoiceInput(spokenText, now)` is a pure function, so tests can fix the current time. It returns the name, amount, due hour, day offset, error flags, any calculation steps, and split entries when a sentence names more than one person.

It handles:

- Hindi and Hinglish input, in Latin and Devanagari script
- Number words such as sau, sava sau, dedh sau, dhai sau, paune do sau and hazaar
- Spoken dates and times such as kal, parso, weekdays, "13 tarik" and "5 baje"
- Spelling variants of date and number words
- Calculations such as "kam" (less) and added items
- Payment sentences, which are kept apart from new credit

Missing or unclear fields are flagged for the owner to fill in.

## 5. Data model

| Store | Fields |
|---|---|
| `customers` | id, name, phone (optional), createdAt |
| `entries` | id, customerId, amount (rupees), dueDate, dueHour, status (pending, partial, paid), paidAmount, paidAt, createdAt, undoUntil |

Entries are indexed by customer and due date. Payments update `paidAmount` and the status, and can be reverted.

Payment matching returns one of five results: no match, several pending entries, exact, partial or excess. The matcher only reads pending entries and never creates new credit.

## 6. Testing

221 automated tests in 7 files pass, and the production build succeeds. They cover parsing of written sentences, storage and payment matching.

These tests do **not** measure speech recognition. Accuracy on live speech in a noisy shop has not been measured.

To run:

```bash
cd vite-project
npm ci
npx vitest run
npm run build
```

## 7. Limitations

- No accounts or cloud sync yet.
- `database.sql` drafts a Supabase schema with row-level security, but the app is not connected to it and the schema has not been verified.
- Data stays in one browser and is lost if browser storage is cleared.
- Speech recognition may need internet, and browser support varies.
- No shopkeeper trial results yet.

## 8. Next steps

1. Real sign-in and per-shop sync
2. A two-user security test before storing real data
3. Voice testing in noisy conditions
4. Trials with shopkeepers, including a target of a confirmed entry in under 5 seconds
5. Optional LLM help for sentences the parser cannot resolve

## 9. Note on the event build

This prototype was built to check feasibility. The event build will be written during the 36-hour window.