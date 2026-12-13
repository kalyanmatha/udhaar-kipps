// Kipps layer tests — payload mapping + live-path calls with stubbed fetch.
// Env must be set before requiring kipps.js so it loads in LIVE mode;
// no real network: fetch is stubbed via _setFetch.
process.env.KIPPS_API_KEY = 'test-key';
const { test } = require('node:test');
const assert = require('node:assert');
const kipps = require('./kipps');

const customer = { name: 'Ramesh', phone: '+919876543210', payday: 1, credit_limit: 2000 };
const trust = { score: 72, label: 'Good' };

test('payload maps to Kipps contact + exact custom-field names', () => {
  const p = kipps.contactPayload(customer, 1240, trust, '2026-12-20');
  assert.equal(p.name, 'Ramesh');
  assert.equal(p.phone_number, '+919876543210');
  assert.deepEqual(p.custom_fields, {
    Balance: 1240, 'Trust Score': 72, Payday: 1, 'Promise Date': '2026-12-20',
  });
});

test('payload drops null custom fields (partial sync never wipes Kipps)', () => {
  const p = kipps.contactPayload({ name: 'Anil', phone: null, payday: null }, 0, null, null);
  assert.deepEqual(p.custom_fields, { Balance: 0 });
  assert.equal(p.phone_number, undefined);
});

test('syncContact creates when view-details 404s, ApiKey header raw', async () => {
  const calls = [];
  kipps._setFetch(async (url, opts) => {
    calls.push({ url, opts });
    if (opts.method === 'GET') return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 201, json: async () => ({ id: 42 }) };
  });
  const out = await kipps.syncContact(customer, 1240, trust, '2026-12-20');
  assert.equal(out.id, 42);
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /\/api\/v1\/contacts\/view-details\/%2B919876543210\/$/);
  assert.equal(calls[1].opts.method, 'POST');
  assert.match(calls[1].url, /\/api\/v1\/contacts\/contacts\/$/);
  assert.equal(calls[1].opts.headers.Authorization, 'test-key'); // no "Bearer " prefix
  assert.equal(JSON.parse(calls[1].opts.body).custom_fields.Balance, 1240);
});

test('syncContact PATCHes when contact already exists in Kipps', async () => {
  const calls = [];
  kipps._setFetch(async (url, opts) => {
    calls.push({ url, opts });
    if (opts.method === 'GET') return { ok: true, status: 200, json: async () => ({ id: 7 }) };
    return { ok: true, status: 200, json: async () => ({ id: 7 }) };
  });
  await kipps.syncContact(customer, 500, trust, null);
  assert.equal(calls[1].opts.method, 'PATCH');
  assert.match(calls[1].url, /\/api\/v1\/contacts\/contacts\/7\/$/);
});

test('syncContact skips phoneless customer in live mode (Kipps requires Phone)', async () => {
  let called = false;
  kipps._setFetch(async () => { called = true; return { ok: true, json: async () => ({}) }; });
  const out = await kipps.syncContact({ name: 'Anil', phone: null }, 100, trust, null);
  assert.equal(out.skipped, 'no-phone');
  assert.equal(called, false);
});

test('sendWhatsApp is honestly queued (no number connected, no send endpoint)', async () => {
  const out = await kipps.sendWhatsApp('+919876543210', 'Namaste');
  assert.equal(out.queued, true);
  assert.equal(out.ok, false);
});
