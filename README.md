# Udhaar on Kipps

WhatsApp credit-ledger agent for small Indian shops — built on Kipps.AI for
the **Kipps.AI Developer Hackathon Season 2** (solo, "Build for New Age
India"). Shopkeepers message in romanised Telugu or English — *"Ramesh ki
2 kg rice ichanu 180"*, *"Ramesh 200 ichadu"*, *"ee vaaram summary"* — or
send a voice note. Udhaar saves the entry, issues a dispute-proof receipt
the customer confirms, keeps a trust score per customer, syncs everything
to Kipps Contacts, and queues salary-day aware reminders with UPI collect
links.

## The 3 automated steps
1. **SAVE** — text/voice message → ledger entry + 4-digit receipt code.
2. **ACTION** — balance, statement, trust score, UPI collect link replies.
3. **FOLLOW-UP** — promise-date + salary-day aware reminders, weekly summary,
   festival campaigns.

## How Kipps is used (dual channel)
- **Kipps WhatsApp Agent** — agent **"Udhaar"** created in the Kipps
  dashboard (Gemini 3.1 Flash Lite) with Telugu/English ledger instructions;
  it is the conversation channel. Inbound webhook receiver: `POST
  /webhook/kipps`. *Honest status: no WhatsApp number is connected to the
  agent yet (the owner's number is personal WhatsApp, not Business), so the
  demo runs through the clearly labelled simulator at `/demo.html`, and
  outbound messages are queued locally — Kipps also has no plain
  send-message API endpoint.*
- **Kipps Contacts (CMS)** — every customer is upserted via the Kipps API
  (`/api/v1/contacts/contacts/`, ApiKey `Authorization` header) with custom
  fields **Balance, Promise Date, Trust Score, Payday** created in the
  dashboard. Lookup by phone (`view-details/{phone}`) → PATCH, else POST.
- Integration is isolated in `kipps.js`. **Mock mode** (default, zero
  credentials) logs syncs; set `KIPPS_API_KEY` to go live. See
  `.env.example` and `FEATURES.md`.

## Run
```
npm install
npm start        # dashboard http://localhost:3100 · guided demo /demo.html
npm test         # parser + Kipps payload/API tests (stubbed fetch)
npm run seed     # reset demo data
```
Stack: Node.js (≥22, built-in `node:sqlite`) + Express 5, plain HTML/CSS/JS.
₹0 to run. Deploy: any Node host, `npm start`, set `PORT` + `KIPPS_API_KEY`.
