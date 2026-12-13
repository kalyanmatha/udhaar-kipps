// Udhaar on Kipps — message parser. Base rules reused as boilerplate from the
// Rack It Up build; NEW intents added for Kipps (Dec 13–20 2026):
//   8. Weekly summary: "ee vaaram summary" / "weekly report"
//   9. Receipt confirm: "confirm 4821" / "ok 4821" (customer confirms entry)
//  10. Trust query: "Ramesh trust entha?" / "Ramesh score?"
// Voice notes: browser speech-to-text transcript is fed into this same parser.
//   1. Credit entry:  "Ramesh 2 kg rice, ₹180"
//                     "Ramesh ki 2 kg rice ichanu 180"   (ichanu = I gave)
//                     "Ramesh ki rice 2kg ichanu ₹180"
//   2. Payment:       "Ramesh 200 ichadu"  (ichadu = he gave / paid)
//                     "Ramesh paid 200" / "Ramesh ₹200 kattadu"
//   3. Balance query: "Ramesh total entha?" / "Ramesh balance?"
//   4. Statement:     "Ramesh statement" / "Ramesh lekka" / "naa lekka"
//   5. Daily summary: "ivvala summary" / "today summary"
//   6. Self-check:    "naa balance entha?" (customer asks about themselves)
//   7. Promise:       "Ramesh Friday ki istha" / "Ramesh repu istha"
//                      / "Ramesh will pay Monday"

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function nextDateForDay(dayName, from = new Date()) {
  const target = DAY_NAMES.indexOf(dayName.toLowerCase());
  const d = new Date(from);
  const add = (target - d.getDay() + 7) % 7; // 0 = today
  d.setDate(d.getDate() + add);
  return d.toISOString().slice(0, 10);
}

function parsePromiseDate(text) {
  const t = text.toLowerCase();
  if (/\b(today|ivvala|ipude)\b/.test(t)) return new Date().toISOString().slice(0, 10);
  if (/\b(tomorrow|repu)\b/.test(t)) {
    const d = new Date(); d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  }
  for (const day of DAY_NAMES) {
    if (t.includes(day)) return nextDateForDay(day);
  }
  return null;
}

const UNIT_RE = '(?:kg|g|gm|grams?|l|litre|litres|liter|liters|ml|packet|packets|pack|pcs|pieces?|dozen)';

function extractAmount(text) {
  // 1. Explicit money: ₹180, Rs 180, 180 rupees
  let m = text.match(/(?:₹|rs\.?)\s*([\d,]+)/i) || text.match(/([\d,]+)\s*rupees?\b/i);
  if (m) return parseInt(m[1].replace(/,/g, ''), 10);
  // 2. Bare trailing number: "Ramesh 2 kg rice 180"
  m = text.match(/([\d,]+)\s*$/);
  if (m) return parseInt(m[1].replace(/,/g, ''), 10);
  // 3. Last standalone number that is not a quantity (not followed by a unit),
  //    e.g. "Ramesh ki 2 kg rice 180 ichanu" / "Ramesh 200 ichadu".
  //    A lone quantity ("Ramesh 2 kg rice") is NOT an amount.
  const numbers = [...text.matchAll(/([\d,]+)(?!\s*(?:kg|g|gm|grams?|l|litre|litres|liter|liters|ml|packet|packets|pack|pcs|pieces?|dozen)\b)/gi)];
  if (numbers.length) {
    const last = numbers[numbers.length - 1][1];
    return parseInt(last.replace(/,/g, ''), 10);
  }
  return null;
}

function extractName(text, knownNames) {
  const lower = text.toLowerCase();
  for (const n of knownNames || []) {
    if (lower.includes(n.toLowerCase())) return n;
  }
  // Fallback: first word, capitalised
  const first = text.trim().split(/\s+/)[0].replace(/[^A-Za-z]/g, '');
  return first ? first[0].toUpperCase() + first.slice(1).toLowerCase() : null;
}

// Past-tense "paid" verbs. Note the key Telugu distinction:
//   ichanu / icchanu  = "I gave"   -> shopkeeper gave goods -> CREDIT
//   ichadu / icchadu  = "he gave"  -> customer gave money   -> PAYMENT
//   kattadu/kattindi  = "he/she paid"
const PAYMENT_RE = /\b(paid|pay\s+chesadu|pay\s+chesindi|payment\s+chesadu|kattadu|kattindi|kattesadu|kattesindi|ichadu|icchadu|ichindi|icchindi|dabbu\s+ichadu)\b/i;
// Future-tense promise verbs (istha = will give, chestha = will do/pay).
const PROMISE_RE = /\b(istha|isthanu|isthadu|isthundi|kattistha|kattisthanu|will\s+pay|pay\s+(?:on|by)|pay\s+chestha|pay\s+chesthadu|chestha)\b/i;

function parseMessage(text, knownNames) {
  const t = (text || '').trim();
  const lower = t.toLowerCase();

  // --- NEW (Kipps): receipt confirmation "confirm 4821" ---
  const confirmMatch = t.match(/\b(?:confirm|ok|yes|sare)\s*#?\s*(\d{4})\b/i);
  if (confirmMatch) return { intent: 'confirm_receipt', code: confirmMatch[1] };

  // --- NEW (Kipps): weekly summary ---
  if (/\b(ee\s*vaaram|weekly|week)\b.*\b(summary|report|lekka)\b/i.test(t) ||
      /\b(summary|report)\b.*\b(vaaram|week)\b/i.test(t)) {
    return { intent: 'weekly_summary' };
  }

  // --- NEW (Kipps): trust score query ---
  if (/\b(trust|score|rating)\b/i.test(t)) {
    const name = extractName(t, knownNames);
    if (name) return { intent: 'trust', name };
  }

  // --- Daily summary (shopkeeper asks for today's numbers) ---
  if (/^(ivvala|today|daily)\b.*\b(summary|lekka|report)\b/i.test(t) ||
      /\b(ivvala|today)\s+summary\b/i.test(t) || lower === 'summary') {
    return { intent: 'daily_summary' };
  }

  // --- Self statement: "naa lekka" / "naa statement" ---
  if (/naa\s+(lekka|statement)|my\s+statement/i.test(t)) {
    return { intent: 'statement', name: null, self: true };
  }

  // --- Self-check (customer asks about their own balance) ---
  if (/naa balance|naa total|nenu entha|my balance|how much do i owe/i.test(t)) {
    return { intent: 'self_check' };
  }

  // --- Statement for a named customer ---
  if (/\b(statement|lekka)\b/i.test(t)) {
    const name = extractName(t, knownNames);
    if (name) return { intent: 'statement', name };
  }

  // --- Payment (past tense) — must run before promise & credit ---
  if (PAYMENT_RE.test(t)) {
    const name = extractName(t, knownNames);
    return { intent: 'payment', name, amount: extractAmount(t) };
  }

  // --- Promise to pay (future tense) ---
  if (PROMISE_RE.test(t)) {
    const date = parsePromiseDate(t);
    if (date) {
      const name = extractName(t, knownNames);
      return { intent: 'promise', name, promise_date: date };
    }
  }

  // --- Balance query ---
  if (/total|balance|entha|how much|due|bakaya/i.test(t) && !extractAmount(t)) {
    const name = extractName(t, knownNames);
    if (name) return { intent: 'balance', name };
  }

  // --- Credit entry ---
  const amount = extractAmount(t);
  if (amount) {
    const name = extractName(t, knownNames);
    // Item + qty: text between name and amount, e.g. "2 kg rice"
    let rest = t;
    if (name) rest = rest.replace(new RegExp(name, 'i'), ' ');
    rest = rest
      .replace(/(?:₹|rs\.?)\s*[\d,]+/i, ' ')
      .replace(/[\d,]+\s*rupees?\b/i, ' ')
      .replace(new RegExp('\\b' + amount + '\\b'), ' ');
    rest = rest
      .replace(/\b(took|gave|tesukunnadu|tesukundi|konnadu|konindi|ichanu|icchanu|ki|ku|lo|nunchi)\b/gi, ' ')
      .replace(/[,.?]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const qtyMatch = rest.match(new RegExp('(\\d+(?:\\.\\d+)?\\s*' + UNIT_RE + '?)\\b', 'i'));
    const qty = qtyMatch && qtyMatch[1].trim() ? qtyMatch[1].trim() : null;
    const item = (qty ? rest.replace(qtyMatch[0], ' ') : rest).replace(/\s+/g, ' ').trim();
    return {
      intent: 'credit',
      name,
      item: item || null,
      qty,
      amount,
    };
  }

  return { intent: 'unknown' };
}

module.exports = { parseMessage, parsePromiseDate, extractAmount };
