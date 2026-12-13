// Udhaar on Kipps — SQLite ledger (node:sqlite, zero cost).
// Ledger core reused as boilerplate; NEW for Kipps: payday, receipts
// (dispute-proof confirmation), reminders queue, campaigns, trust score.
const { DatabaseSync } = require('node:sqlite');
const path = require('path');

const db = new DatabaseSync(path.join(__dirname, 'udhaar-kipps.db'));

db.exec(`
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT UNIQUE,
  credit_limit INTEGER NOT NULL DEFAULT 1000,
  upi_id TEXT,
  payday INTEGER,               -- NEW: day of month salary arrives (1-31)
  kipps_contact_id TEXT,        -- NEW: id in Kipps Contacts (CMS)
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  item TEXT, qty TEXT,
  amount INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('credit','payment')),
  entry_date TEXT NOT NULL,
  note TEXT,
  source TEXT NOT NULL DEFAULT 'whatsapp',  -- whatsapp|voice|notebook|dashboard
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS promises (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  promise_date TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','kept','missed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id INTEGER NOT NULL REFERENCES entries(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','disputed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  confirmed_at TEXT
);
CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  scheduled_for TEXT NOT NULL,
  reason TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  message TEXT NOT NULL,
  audience TEXT NOT NULL,
  recipients INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  direction TEXT NOT NULL,
  from_phone TEXT, text TEXT, reply TEXT,
  channel TEXT NOT NULL DEFAULT 'simulator',  -- simulator|kipps-whatsapp
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

function daysAgo(n) {
  const d = new Date(); d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}
function daysAhead(n) {
  const d = new Date(); d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function seed(force) {
  const count = db.prepare('SELECT COUNT(*) c FROM customers').get().c;
  if (count > 0 && !force) return false;
  if (force) db.exec('DELETE FROM campaigns; DELETE FROM reminders; DELETE FROM receipts; DELETE FROM promises; DELETE FROM entries; DELETE FROM customers; DELETE FROM messages;');
  const addC = db.prepare('INSERT INTO customers (name, phone, credit_limit, upi_id, payday) VALUES (?,?,?,?,?)');
  const addE = db.prepare('INSERT INTO entries (customer_id,item,qty,amount,kind,entry_date,note,source) VALUES (?,?,?,?,?,?,?,?)');
  const addP = db.prepare('INSERT INTO promises (customer_id,promise_date,note,status) VALUES (?,?,?,?)');

  const ramesh = addC.run('Ramesh', '919999999901', 2000, 'ramesh@okhdfc', 1).lastInsertRowid;
  const lakshmi = addC.run('Lakshmi', '919999999902', 1500, 'lakshmi@okaxis', 5).lastInsertRowid;
  const anil = addC.run('Anil', '919999999903', 3000, 'anil@okicici', 10).lastInsertRowid;
  const suresh = addC.run('Suresh', '919999999904', 1000, 'suresh@okhdfc', 1).lastInsertRowid;
  const priya = addC.run('Priya', '919999999905', 2500, 'priya@okhdfc', 7).lastInsertRowid;

  addE.run(ramesh, 'Rice', '5 kg', 260, 'credit', daysAgo(35), 'seed', 'notebook');
  addE.run(ramesh, 'Rice', '2 kg', 180, 'credit', daysAgo(2), 'seed', 'whatsapp');
  addE.run(ramesh, 'Sugar', '1 kg', 45, 'credit', daysAgo(1), 'seed', 'voice');
  addE.run(ramesh, null, null, 100, 'payment', daysAgo(1), 'cash', 'whatsapp');
  addE.run(lakshmi, 'Oil', '1 L', 140, 'credit', daysAgo(3), 'seed', 'whatsapp');
  addE.run(lakshmi, 'Dal', '2 kg', 220, 'credit', daysAgo(0), 'seed', 'whatsapp');
  addE.run(lakshmi, null, null, 140, 'payment', daysAgo(2), 'upi', 'whatsapp');
  addE.run(anil, 'Wheat flour', '10 kg', 420, 'credit', daysAgo(5), 'seed', 'whatsapp');
  addE.run(anil, 'Rice', '25 kg', 1250, 'credit', daysAgo(4), 'seed', 'notebook');
  addE.run(anil, 'Ghee', '1 kg', 730, 'credit', daysAgo(2), 'seed', 'whatsapp');
  addE.run(suresh, 'Tea powder', '500 g', 160, 'credit', daysAgo(6), 'seed', 'whatsapp');
  addE.run(suresh, null, null, 160, 'payment', daysAgo(0), 'paid in full', 'whatsapp');
  addE.run(priya, 'Milk', '10 L', 300, 'credit', daysAgo(4), 'seed', 'voice');
  addE.run(priya, null, null, 300, 'payment', daysAgo(3), 'upi', 'whatsapp');
  addE.run(priya, 'Atta', '5 kg', 210, 'credit', daysAgo(1), 'seed', 'whatsapp');

  addP.run(ramesh, daysAgo(2), 'Friday ki istha', 'missed');
  addP.run(anil, daysAhead(1), 'Monday ki istha', 'open');
  addP.run(priya, daysAgo(3), 'repu istha', 'kept');
  return true;
}

function customerBalance(id) {
  return db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN kind='credit' THEN amount ELSE -amount END),0) balance,
            COALESCE(SUM(CASE WHEN kind='credit' THEN amount ELSE 0 END),0) total_credit,
            COALESCE(SUM(CASE WHEN kind='payment' THEN amount ELSE 0 END),0) total_paid
     FROM entries WHERE customer_id=?`).get(id);
}

function daysOverdue(id) {
  if (customerBalance(id).balance <= 0) return 0;
  const row = db.prepare("SELECT MIN(entry_date) d FROM entries WHERE customer_id=? AND kind='credit'").get(id);
  if (!row || !row.d) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(row.d + 'T00:00:00').getTime()) / 86400000));
}

// NEW: trust score 0-100 from payment ratio, promise keeping, overdue age,
// receipt confirmations. Also suggests a credit limit.
function trustScore(id) {
  const bal = customerBalance(id);
  const promises = db.prepare('SELECT status, COUNT(*) c FROM promises WHERE customer_id=? GROUP BY status').all(id);
  const kept = (promises.find(p => p.status === 'kept') || {}).c || 0;
  const missed = (promises.find(p => p.status === 'missed') || {}).c || 0;
  const receipts = db.prepare("SELECT COUNT(*) c FROM receipts WHERE customer_id=? AND status='confirmed'").get(id).c;
  let score = 60;
  if (bal.total_credit > 0) score += Math.round(25 * Math.min(1, bal.total_paid / bal.total_credit));
  score += kept * 5 - missed * 12;
  score += Math.min(10, receipts * 2);
  const overdue = daysOverdue(id);
  if (overdue > 30) score -= 20; else if (overdue > 14) score -= 10; else if (overdue > 7) score -= 5;
  score = Math.max(0, Math.min(100, score));
  const label = score >= 80 ? 'Excellent' : score >= 65 ? 'Good' : score >= 45 ? 'Average' : 'Risky';
  const suggestedLimit = score >= 80 ? 5000 : score >= 65 ? 3000 : score >= 45 ? 1500 : 500;
  return { score, label, suggestedLimit, kept, missed, confirmedReceipts: receipts };
}

// NEW: salary-day aware next reminder date (day after payday, else +3 days;
// overdue >14 days reminds tomorrow regardless).
function nextReminderDate(customer) {
  const overdue = daysOverdue(customer.id);
  const today = new Date();
  if (overdue > 14) return daysAhead(1);
  if (customer.payday) {
    const d = new Date(today.getFullYear(), today.getMonth(), Math.min(28, customer.payday) + 1);
    if (d <= today) d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 10);
  }
  return daysAhead(3);
}

module.exports = { db, seed, customerBalance, daysOverdue, trustScore, nextReminderDate, daysAgo, daysAhead };
