const { test } = require('node:test');
const assert = require('node:assert');
const { parseMessage } = require('./parse');
const names = ['Ramesh', 'Lakshmi', 'Anil'];

test('credit Telugu', () => {
  const p = parseMessage('Ramesh ki 2 kg rice ichanu 180', names);
  assert.equal(p.intent, 'credit'); assert.equal(p.amount, 180); assert.equal(p.name, 'Ramesh');
});
test('payment vs credit verb', () => {
  assert.equal(parseMessage('Ramesh 200 ichadu', names).intent, 'payment');
});
test('NEW weekly summary', () => {
  assert.equal(parseMessage('ee vaaram summary', names).intent, 'weekly_summary');
});
test('NEW receipt confirm', () => {
  const p = parseMessage('confirm 4821', names);
  assert.equal(p.intent, 'confirm_receipt'); assert.equal(p.code, '4821');
});
test('NEW trust query', () => {
  const p = parseMessage('Ramesh trust entha?', names);
  assert.equal(p.intent, 'trust'); assert.equal(p.name, 'Ramesh');
});
test('promise', () => {
  assert.equal(parseMessage('Anil Monday ki istha', names).intent, 'promise');
});
