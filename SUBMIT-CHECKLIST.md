# Kipps submission checklist — Dec 20, 2026, 23:59 IST

Form: https://forms.gle/evkAvZajzZC7c4UFA
Project: Udhaar on Kipps — WhatsApp credit-ledger agent for small shops
(Telugu + English). Simulator demo, honestly labelled (no WhatsApp number
connected — Kalyan's number is personal WhatsApp, not Business).

## Submission items

- [ ] **Working demo link** — deploy `udhaar-kipps` on Render (free, no
      badge) from this repo via `render.yaml` (New → Blueprint).
      Separate service from the frozen Rack It Up `udhaar-ssqk` — never
      push to that repo or redeploy that service.
      Check after deploy: dashboard loads, `/demo.html` guided flow runs,
      SIMULATOR badge visible. (Free tier cold-starts ~50s; SQLite
      re-seeds demo data on restart — expected.)
- [ ] **Demo video ≤ 5 min** — English narration + line-by-line captions
      (small, one line at a time). Script: `DEMO-SCRIPT.md` (~4:30).
      Record Dec 18–19 from the guided demo page + Kipps agent/Contacts
      screens. Upload (YouTube unlisted is fine), paste link in form.
- [ ] **Public GitHub repo** — push this repo (separate from
      `kalyanmatha/udhaar`). Verify no secrets, no `.db`, no
      `node_modules` tracked before making public.
- [ ] **README explains Kipps usage** — done in `README.md` (WhatsApp
      Agent + Contacts CMS dual channel, SAVE → ACTION → FOLLOW-UP,
      honest no-number status). Re-read once before submitting.

## API-key step (before recording, so Contacts sync is live in the video)

1. Kipps dashboard → **Developers → Generate API Key** (name it e.g.
   `udhaar-kipps`).
2. Set it as Render env var **`KIPPS_API_KEY`** on the `udhaar-kipps`
   service (dashboard → Environment). Redeploy/restart.
3. Verify one entry syncs: add a credit in the demo, then check Kipps
   **Contacts** — customer appears with Balance / Promise Date /
   Trust Score / Payday custom fields.
4. The key value never goes in chat, the repo, or the video.

Without the key the app runs in mock mode (sync logged, WhatsApp queued)
— demo still works, but live Contacts sync is the stronger proof.

## Kalyan must ok

- [ ] Final demo video — watches it, says ok (his only task).
- [ ] Then submit the form well before 23:59 IST, Dec 20.

## After submission

- Demos Dec 21–22, results Dec 23.
- Keep the Render service live through judging; don't push breaking
  changes after submitting.
