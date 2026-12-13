// Kipps integration layer — real API shape per https://backend.kipps.ai/api/docs/
// (Kipps AI API 1.0.0, checked 2026-12-13):
//   Base: https://backend.kipps.ai
//   Auth: ApiKey scheme — API key as the raw "Authorization" header value
//         (docs state no prefix; do NOT add "Bearer ").
//   Contacts:      GET/POST /api/v1/contacts/contacts/
//                  GET/PUT/PATCH /api/v1/contacts/contacts/{id}/
//                  GET /api/v1/contacts/view-details/{phone_number}/
//   Custom fields: GET/POST /api/v1/contacts/custom-fields/
//   WhatsApp send: NO plain send endpoint exists (campaign + chatbot-session
//                  routes only), and no WhatsApp number is connected to the
//                  Udhaar agent — outbound messages stay queued locally and
//                  are shown in the simulator, labelled honestly.
//
// Default: MOCK mode (no KIPPS_API_KEY, nothing leaves this machine).
// Set KIPPS_API_KEY (Developers → Generate API Key in the Kipps dashboard)
// to sync contacts live. Failures never break the ledger: callers catch.
const BASE = process.env.KIPPS_BASE_URL || 'https://backend.kipps.ai';
const KEY = process.env.KIPPS_API_KEY || '';
const MOCK = !KEY;

// Injectable for tests (stubbed fetch); real code uses global fetch.
let fetchImpl = (...args) => fetch(...args);
function _setFetch(fn) { fetchImpl = fn; }

async function call(method, path, body) {
  if (MOCK) {
    console.log(`[kipps:mock] ${method} ${path}`, body ? JSON.stringify(body).slice(0, 200) : '');
    return { mock: true, ok: true };
  }
  const res = await fetchImpl(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: KEY },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Kipps ${method} ${path} -> ${res.status}`);
  return data;
}

// Custom fields created in the Kipps dashboard (Contacts → Custom Fields):
//   Balance (Number), Promise Date (Date), Trust Score (Number), Payday (Number)
// Kipps identifies custom-field values by field name; keep names exact.
function contactPayload(customer, balance, trust, promiseDate) {
  const custom = {
    Balance: balance,
    'Trust Score': trust && trust.score != null ? trust.score : null,
    Payday: customer.payday != null ? customer.payday : null,
    'Promise Date': promiseDate || null,
  };
  // Drop nulls so a partial sync never wipes a value already in Kipps.
  for (const k of Object.keys(custom)) if (custom[k] == null) delete custom[k];
  return {
    name: customer.name,
    phone_number: customer.phone || undefined,
    custom_fields: custom,
  };
}

// Dual channel 1/2 — Kipps Contacts (CMS): upsert customer + ledger state.
// Lookup by phone (view-details) → PATCH if found, POST if not. Without a
// phone we can only create (Name + Phone are required by Kipps), so a
// phoneless customer is logged and skipped in live mode.
async function syncContact(customer, balance, trust, promiseDate) {
  const payload = contactPayload(customer, balance, trust, promiseDate);
  if (MOCK) return call('POST', '/api/v1/contacts/contacts/', payload);
  if (!customer.phone) {
    console.log(`[kipps] skip sync for ${customer.name}: no phone (Kipps requires Phone)`);
    return { ok: false, skipped: 'no-phone' };
  }
  let existing = null;
  try {
    existing = await call('GET', `/api/v1/contacts/view-details/${encodeURIComponent(customer.phone)}/`);
  } catch (e) { /* 404 = not in Kipps yet; fall through to create */ }
  const id = existing && (existing.id || (existing.contact && existing.contact.id));
  if (id) return call('PATCH', `/api/v1/contacts/contacts/${id}/`, payload);
  return call('POST', '/api/v1/contacts/contacts/', payload);
}

// Dual channel 2/2 — Kipps WhatsApp Agent outbound.
// Honest status: Kipps has no plain send-message endpoint and the Udhaar
// agent has no connected WhatsApp number (owner declined Business-number
// onboarding), so messages are queued in our reminders table and displayed
// in the labelled simulator instead of being sent. When a number is
// connected, route this through the agent's Send WhatsApp Notification
// function / campaign API.
async function sendWhatsApp(phone, message) {
  console.log(`[kipps:${MOCK ? 'mock' : 'queued'}] WhatsApp -> ${phone}: ${String(message).slice(0, 120)}`);
  return { ok: false, queued: true, mock: MOCK, reason: 'no connected WhatsApp number / no plain send endpoint' };
}

module.exports = { MOCK, BASE, syncContact, sendWhatsApp, contactPayload, _setFetch };
