# Udhaar on Kipps — features

Kipps.AI Developer Hackathon Season 2 · build Dec 13–20, 2026 · solo · Kalyan Matha
Theme: Build for New Age India. Udhaar = WhatsApp credit (udhaar) ledger for small
Indian shops, in romanised Telugu + English.

## What the Rack It Up version already had (base, reused as boilerplate)
- Node/Express + SQLite ledger, white/black Google-style dashboard
- Rule-based Telugu/English parser: credit, payment, balance, statement,
  daily summary, self-check, promise dates (26 tests)
- Chat simulator, credit-limit warnings, overdue flags, UPI pay links in statements
- Seed shop "Sri Sai Kirana Store", demo video, presentation

## NEW in the Kipps build (not in Rack version)
Implemented and working in this repo (mock Kipps mode until API key is set):
1. **Voice-note entries** — shopkeeper taps 🎙 and speaks Telugu; browser
   speech-to-text transcript feeds the same parser and saves the entry
   (`source=voice`). Demo: speak "Ramesh ki sugar ichanu 45".
2. **Dispute-proof digital receipts** — every credit entry issues a 4-digit
   receipt code; customer replies "confirm 4821" on WhatsApp; confirmed
   receipts raise trust. Ends "nenu teesukoledu" disputes.
3. **Customer trust score (0–100)** — from payment ratio, promises kept/missed,
   overdue age, confirmed receipts; label Excellent/Good/Average/Risky plus a
   suggested credit limit. Ask the agent: "Ramesh trust entha?"
4. **Salary-day aware smart reminders** — each customer has a payday; reminders
   are scheduled the day after salary arrives (overdue >14 days → tomorrow),
   queued with reason, sent via Kipps WhatsApp with UPI collect link.
5. **Weekly shop summary on WhatsApp** — "ee vaaram summary": week's credit,
   payments, entries, total outstanding, top credit customers.
6. **Notebook import** — photo of the paper notebook page shown side-by-side;
   lines bulk-parsed with preview, then imported in one tap. (OCR pre-fill planned.)
7. **Festival campaigns** — Sankranti/Diwali offer broadcast via Kipps agent to
   all / balance-holding / trusted customers, personalised with {name}.
8. **Auto UPI collect link** in every reminder/statement (amount pre-filled).

Planned (Dec 14–19, if time):
- OCR pre-fill for notebook photos (free tier)
- Real Kipps API wiring (contacts sync + WhatsApp send + webhook payload)
- Multi-shop / staff roles; low-stock nudge from credit patterns

## How the Kipps rules map
- **Dual channel (mandatory):** Kipps **Contacts (CMS)** holds every customer
  with custom fields Balance / Trust Score / Payday / Credit Limit, synced on
  every entry (`kipps.js: syncContact`); Kipps **WhatsApp Agent** is the
  conversation channel — inbound via `POST /webhook/kipps`, outbound reminders,
  receipts and campaigns via `kipps.js: sendWhatsApp`.
- **3 automated steps:** SAVE (message/voice → ledger entry + receipt) →
  ACTION (balance/statement/UPI link/trust reply + Contacts sync) →
  FOLLOW-UP (promise-date + salary-day reminder queued and sent on WhatsApp).
  Not a single-turn chatbot: state persists across days and channels.
- **Indian-language bonus:** romanised Telugu + English throughout, voice in Telugu.
- **Original work this week:** trust score, receipts, smart reminders, weekly
  summary, notebook import, campaigns, Kipps layer — all new; only the ledger
  core/parser base is reused boilerplate. Separate repo/deploy from Rack It Up.

## Run
```
npm install && npm start   # http://localhost:3100
npm test
```
Kipps live mode: set `KIPPS_API_KEY` (and `KIPPS_BASE_URL` if needed) — see
`kipps.js` TODOs for endpoint confirmation from https://backend.kipps.ai/api/docs/
