// Udhaar agent brain — the 3 automated steps Kipps requires:
//   SAVE     : message (text or voice transcript) -> ledger entry + receipt
//   ACTION   : balance / statement / UPI collect link / trust reply
//   FOLLOW-UP: promise-date + salary-day aware reminder queued in Kipps
// Every save also syncs the customer to Kipps Contacts (dual channel).
const { db, customerBalance, daysOverdue, trustScore, nextReminderDate } = require('./db');
const { parseMessage } = require('./parse');
const kipps = require('./kipps');

const SHOP = { name: 'Sri Sai Kirana Store', upi: 'srisai.kirana@okhdfc' };
const inr = n => '₹' + Number(n).toLocaleString('en-IN');
const today = () => new Date().toISOString().slice(0, 10);

function findCustomer(name) {
  if (!name) return null;
  return db.prepare('SELECT * FROM customers WHERE lower(name)=lower(?)').get(name) || null;
}
function ensureCustomer(name) {
  let c = findCustomer(name);
  if (!c) {
    const id = db.prepare('INSERT INTO customers (name) VALUES (?)').run(name).lastInsertRowid;
    c = db.prepare('SELECT * FROM customers WHERE id=?').get(id);
  }
  return c;
}
function upiLink(amount, note) {
  return `upi://pay?pa=${SHOP.upi}&pn=${encodeURIComponent(SHOP.name)}&am=${amount}&cu=INR&tn=${encodeURIComponent(note)}`;
}

async function syncToKipps(customer) {
  try {
    const p = db.prepare(
      "SELECT promise_date FROM promises WHERE customer_id=? AND status='open' ORDER BY promise_date LIMIT 1"
    ).get(customer.id);
    await kipps.syncContact(customer, customerBalance(customer.id).balance, trustScore(customer.id),
      p ? p.promise_date : null);
  } catch (e) { console.warn('Kipps sync failed:', e.message); }
}

// FOLLOW-UP: queue a smart reminder (salary-day aware) for a customer.
function queueReminder(customer, reason) {
  const bal = customerBalance(customer.id).balance;
  if (bal <= 0) return null;
  const when = nextReminderDate(customer);
  const msg = `Namaste ${customer.name} garu, ${SHOP.name} lo mee udhaar ${inr(bal)}. ` +
    `Pay cheyadaniki: ${upiLink(bal, 'Udhaar balance')} — Dhanyavaadaalu!`;
  db.prepare('INSERT INTO reminders (customer_id,scheduled_for,reason,message) VALUES (?,?,?,?)')
    .run(customer.id, when, reason, msg);
  return { when, msg };
}

function statementText(customer) {
  const rows = db.prepare('SELECT * FROM entries WHERE customer_id=? ORDER BY entry_date, id').all(customer.id);
  const bal = customerBalance(customer.id).balance;
  const lines = rows.map(r =>
    `${r.entry_date}  ${r.kind === 'credit' ? '+' : '-'}${inr(r.amount)}  ${r.item || (r.kind === 'payment' ? 'Payment' : '')}${r.qty ? ' ' + r.qty : ''}`);
  return `${customer.name} lekka — ${SHOP.name}\n${lines.join('\n')}\nTotal balance: ${inr(bal)}` +
    (bal > 0 ? `\nPay: ${upiLink(bal, 'Udhaar balance')}` : '\nAntha clear, dhanyavaadaalu!');
}

function weeklySummary() {
  const since = new Date(); since.setDate(since.getDate() - 7);
  const s = since.toISOString().slice(0, 10);
  const agg = db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN kind='credit' THEN amount ELSE 0 END),0) credit,
            COALESCE(SUM(CASE WHEN kind='payment' THEN amount ELSE 0 END),0) paid,
            COUNT(*) entries FROM entries WHERE entry_date>=?`).get(s);
  const top = db.prepare(
    `SELECT c.name, SUM(e.amount) amt FROM entries e JOIN customers c ON c.id=e.customer_id
     WHERE e.kind='credit' AND e.entry_date>=? GROUP BY c.id ORDER BY amt DESC LIMIT 3`).all(s);
  const outstanding = db.prepare('SELECT id FROM customers').all()
    .reduce((sum, c) => sum + Math.max(0, customerBalance(c.id).balance), 0);
  return `Ee vaaram summary — ${SHOP.name}\n` +
    `Credit ichindi: ${inr(agg.credit)} · Payments vachindi: ${inr(agg.paid)} · Entries: ${agg.entries}\n` +
    `Total outstanding: ${inr(outstanding)}\n` +
    `Top credit: ${top.map(t => `${t.name} ${inr(t.amt)}`).join(', ') || '—'}`;
}

// Main entry: one incoming message -> reply. source: whatsapp|voice|simulator
async function handleMessage(text, opts = {}) {
  const names = db.prepare('SELECT name FROM customers').all().map(r => r.name);
  const p = parseMessage(text, names);
  let reply;

  switch (p.intent) {
    case 'credit': {
      const c = ensureCustomer(p.name);
      const entryId = db.prepare(
        'INSERT INTO entries (customer_id,item,qty,amount,kind,entry_date,note,source) VALUES (?,?,?,?,?,?,?,?)')
        .run(c.id, p.item, p.qty, p.amount, 'credit', today(), text, opts.source || 'whatsapp').lastInsertRowid;
      // Dispute-proof receipt: customer confirms with the 4-digit code.
      const code = String(1000 + (entryId * 7919) % 9000);
      db.prepare('INSERT INTO receipts (entry_id,customer_id,code) VALUES (?,?,?)').run(entryId, c.id, code);
      const bal = customerBalance(c.id).balance;
      const over = bal > c.credit_limit ? `\n⚠ Credit limit ${inr(c.credit_limit)} daatindi!` : '';
      reply = `Save ayyindi ✓ ${c.name} — ${p.item || 'items'}${p.qty ? ' ' + p.qty : ''} ${inr(p.amount)}. ` +
        `Balance: ${inr(bal)}.${over}\nReceipt #${code}: ${c.name} garu "confirm ${code}" ani reply cheyandi.`;
      await syncToKipps(c);
      queueReminder(c, 'new credit');
      break;
    }
    case 'payment': {
      const c = ensureCustomer(p.name);
      db.prepare('INSERT INTO entries (customer_id,amount,kind,entry_date,note,source) VALUES (?,?,?,?,?,?)')
        .run(c.id, p.amount, 'payment', today(), text, opts.source || 'whatsapp');
      const bal = customerBalance(c.id).balance;
      reply = bal > 0
        ? `Payment save ayyindi ✓ ${c.name} ${inr(p.amount)}. Migilina balance: ${inr(bal)}.`
        : `Payment save ayyindi ✓ ${c.name} ${inr(p.amount)}. Balance clear! Dhanyavaadaalu.`;
      await syncToKipps(c);
      break;
    }
    case 'balance': {
      const c = findCustomer(p.name);
      reply = c ? `${c.name} total balance: ${inr(customerBalance(c.id).balance)}` +
        (daysOverdue(c.id) > 14 ? ` (${daysOverdue(c.id)} days overdue)` : '')
        : `${p.name} customer ledu.`;
      break;
    }
    case 'statement':
      reply = p.self ? 'Mee lekka kosam shop ki message cheyandi.' :
        (findCustomer(p.name) ? statementText(findCustomer(p.name)) : `${p.name} customer ledu.`);
      break;
    case 'self_check':
      reply = 'Mee balance telusukovalante mee peru cheppandi, e.g. "Ramesh balance entha?"';
      break;
    case 'promise': {
      const c = ensureCustomer(p.name);
      db.prepare('INSERT INTO promises (customer_id,promise_date,note) VALUES (?,?,?)')
        .run(c.id, p.promise_date, text);
      const r = queueReminder(c, 'promise date');
      reply = `Sare ${c.name} garu, ${p.promise_date} ki note chesa. Aa roju gentle ga remind chestha.`;
      if (r) reply += ` (Reminder queued: ${r.when})`;
      await syncToKipps(c);
      break;
    }
    case 'confirm_receipt': {
      const r = db.prepare("SELECT * FROM receipts WHERE code=? AND status='pending' ORDER BY id DESC").get(p.code);
      if (r) {
        db.prepare("UPDATE receipts SET status='confirmed', confirmed_at=datetime('now') WHERE id=?").run(r.id);
        const c = db.prepare('SELECT * FROM customers WHERE id=?').get(r.customer_id);
        reply = `Receipt #${p.code} confirm ayyindi ✓ Dhanyavaadaalu ${c.name} garu. Trust score perigindi: ${trustScore(c.id).score}/100.`;
        await syncToKipps(c);
      } else reply = `Receipt #${p.code} kanipinchaledu. Code check cheyandi.`;
      break;
    }
    case 'trust': {
      const c = findCustomer(p.name);
      if (!c) { reply = `${p.name} customer ledu.`; break; }
      const t = trustScore(c.id);
      reply = `${c.name} trust score: ${t.score}/100 (${t.label}). ` +
        `Promises kept ${t.kept}, missed ${t.missed}. Suggested credit limit: ${inr(t.suggestedLimit)}.`;
      break;
    }
    case 'weekly_summary': reply = weeklySummary(); break;
    case 'daily_summary': {
      const agg = db.prepare(
        `SELECT COALESCE(SUM(CASE WHEN kind='credit' THEN amount ELSE 0 END),0) credit,
                COALESCE(SUM(CASE WHEN kind='payment' THEN amount ELSE 0 END),0) paid
         FROM entries WHERE entry_date=?`).get(today());
      reply = `Ivvala summary: credit ${inr(agg.credit)}, payments ${inr(agg.paid)}.`;
      break;
    }
    default:
      reply = 'Ardam kaledu. Ila try cheyandi: "Ramesh ki 2 kg rice ichanu 180", "Ramesh 200 ichadu", "Ramesh total entha?", "ee vaaram summary".';
  }

  db.prepare('INSERT INTO messages (direction,from_phone,text,reply,channel) VALUES (?,?,?,?,?)')
    .run('in', opts.from || null, text, reply, opts.channel || 'simulator');
  return { intent: p.intent, reply };
}

module.exports = { handleMessage, weeklySummary, statementText, queueReminder, upiLink, SHOP };
