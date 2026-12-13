// Udhaar on Kipps — server (Express 5, SQLite, ₹0).
// Dashboard + chat/voice simulator + Kipps webhook receiver.
const express = require('express');
const path = require('path');
const { db, seed, customerBalance, daysOverdue, trustScore } = require('./db');
const { handleMessage, weeklySummary, queueReminder, upiLink } = require('./agent');
const { parseMessage } = require('./parse');
const kipps = require('./kipps');

seed(false);
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/customers', (req, res) => {
  const rows = db.prepare('SELECT * FROM customers ORDER BY name').all().map(c => ({
    ...c,
    balance: customerBalance(c.id).balance,
    overdueDays: daysOverdue(c.id),
    trust: trustScore(c.id),
  }));
  res.json(rows);
});

app.get('/api/customers/:id', (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'not found' });
  res.json({
    ...c, balance: customerBalance(c.id).balance, overdueDays: daysOverdue(c.id),
    trust: trustScore(c.id),
    entries: db.prepare('SELECT * FROM entries WHERE customer_id=? ORDER BY entry_date DESC, id DESC').all(c.id),
    receipts: db.prepare('SELECT * FROM receipts WHERE customer_id=? ORDER BY id DESC').all(c.id),
    upiLink: upiLink(Math.max(0, customerBalance(c.id).balance), 'Udhaar balance'),
  });
});

app.post('/api/customers', async (req, res) => {
  const { name, phone, credit_limit, payday } = req.body || {};
  if (!name) return res.status(400).json({ error: 'name required' });
  const id = db.prepare('INSERT INTO customers (name,phone,credit_limit,payday) VALUES (?,?,?,?)')
    .run(name, phone || null, credit_limit || 1000, payday || null).lastInsertRowid;
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(id);
  await kipps.syncContact(c, 0, trustScore(c.id)).catch(() => {});
  res.json(c);
});

// Chat / voice simulator (labelled in UI; real channel = Kipps WhatsApp Agent)
app.post('/api/message', async (req, res) => {
  const { text, source } = req.body || {};
  if (!text) return res.status(400).json({ error: 'text required' });
  res.json(await handleMessage(text, { source: source || 'whatsapp' }));
});

// Kipps WhatsApp webhook receiver — TODO(kipps): confirm payload shape from
// API docs; tolerant parser accepts {text|message|body, from|phone}.
app.post('/webhook/kipps', async (req, res) => {
  const b = req.body || {};
  const text = b.text || b.message || b.body || '';
  const from = b.from || b.phone || null;
  if (!text) return res.json({ ok: true, ignored: true });
  const out = await handleMessage(text, { from, channel: 'kipps-whatsapp' });
  if (from) await kipps.sendWhatsApp(from, out.reply).catch(() => {});
  res.json({ ok: true, reply: out.reply });
});

// Notebook import: photo is reviewed side-by-side in UI; lines are bulk-parsed
// with preview before saving. TODO: OCR (free tier) to pre-fill lines.
app.post('/api/notebook/preview', (req, res) => {
  const names = db.prepare('SELECT name FROM customers').all().map(r => r.name);
  const lines = (req.body.lines || []).filter(l => l.trim());
  res.json(lines.map(line => ({ line, parsed: parseMessage(line, names) })));
});
app.post('/api/notebook/import', async (req, res) => {
  const results = [];
  for (const line of (req.body.lines || [])) {
    if (line.trim()) results.push(await handleMessage(line, { source: 'notebook' }));
  }
  res.json({ imported: results.length, results });
});

app.get('/api/reminders', (req, res) => {
  res.json(db.prepare(
    `SELECT r.*, c.name FROM reminders r JOIN customers c ON c.id=r.customer_id
     ORDER BY r.scheduled_for, r.id DESC LIMIT 50`).all());
});

// Send all due reminders through Kipps WhatsApp (mock until key set).
app.post('/api/reminders/send-due', async (req, res) => {
  const due = db.prepare(
    `SELECT r.*, c.phone, c.name FROM reminders r JOIN customers c ON c.id=r.customer_id
     WHERE r.status='queued' AND r.scheduled_for<=date('now')`).all();
  for (const r of due) {
    if (r.phone) await kipps.sendWhatsApp(r.phone, r.message).catch(() => {});
    db.prepare("UPDATE reminders SET status='sent' WHERE id=?").run(r.id);
  }
  res.json({ sent: due.length, mock: kipps.MOCK });
});

app.get('/api/weekly-summary', (req, res) => res.json({ text: weeklySummary() }));

// Festival campaign: build audience + message, queue via Kipps agent.
app.post('/api/campaigns', async (req, res) => {
  const { name, message, audience } = req.body || {};
  if (!name || !message) return res.status(400).json({ error: 'name + message required' });
  let customers = db.prepare('SELECT * FROM customers').all();
  if (audience === 'balance') customers = customers.filter(c => customerBalance(c.id).balance > 0);
  if (audience === 'trusted') customers = customers.filter(c => trustScore(c.id).score >= 65);
  for (const c of customers) {
    if (c.phone) await kipps.sendWhatsApp(c.phone, message.replace('{name}', c.name)).catch(() => {});
  }
  const id = db.prepare('INSERT INTO campaigns (name,message,audience,recipients) VALUES (?,?,?,?)')
    .run(name, message, audience || 'all', customers.length).lastInsertRowid;
  res.json({ id, recipients: customers.length, mock: kipps.MOCK });
});

app.get('/api/status', (req, res) => res.json({
  shop: 'Sri Sai Kirana Store', kippsMock: kipps.MOCK,
  customers: db.prepare('SELECT COUNT(*) c FROM customers').get().c,
  queuedReminders: db.prepare("SELECT COUNT(*) c FROM reminders WHERE status='queued'").get().c,
}));

const PORT = process.env.PORT || 3100;
if (require.main === module) app.listen(PORT, () => console.log(`Udhaar on Kipps: http://localhost:${PORT} (Kipps ${kipps.MOCK ? 'MOCK' : 'LIVE'})`));
module.exports = app;
