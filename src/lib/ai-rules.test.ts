import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAmount, checkDeadline, isPrivate, noteWithAi, redact, type NoticeAnswer } from './ai-rules.ts';
import { classify, isSureMatch } from './classify.ts';

const ans = (o: Partial<NoticeAnswer>): NoticeAnswer => ({ summary: 's', action: 'a', amount: null, deadline_date: null, deadline_days: null, deadline_quote: null, ...o });

test('salary data and bank statements are private; tax notices are not', () => {
  assert.ok(isPrivate({ category: 'Bank Statements', subject: 'x', text: '' }));
  assert.ok(isPrivate({ category: null, subject: 'Salary for March', text: '' }));
  assert.ok(isPrivate({ category: null, subject: 'Docs', files: 'HDFC_statement.pdf: opened', text: '' }));
  assert.ok(isPrivate({ category: null, subject: 'Docs', text: 'Opening Balance 10 ... Closing Balance 20' }));
  assert.ok(!isPrivate({ category: 'GST & Tax', subject: 'Intimation u/s 143(1)', text: 'Income from salaries: nil. Demand 5,000' }));
});

test('redact masks account, card, phone and PAN but keeps dates and amounts', () => {
  const r = redact('A/c 123456789 AC50100234567890 card 4111 1111 1111 1234 PAN ABCDE1234F GSTIN 08ABCDE1234F1Z5 due 15-01-2027 Rs 1,25,000.50');
  for (const x of ['123456789', '50100234567890', '4111 1111', 'ABCDE1234F']) assert.ok(!r.includes(x), x);
  assert.ok(r.includes('15-01-2027') && r.includes('1,25,000.50'));
});

test('deadline needs a real quote and a plausible date', () => {
  const text = 'You must reply within 30 days of this notice. Last date: 15-01-2027.';
  const at = '2026-12-20T10:00:00Z';
  assert.equal(checkDeadline(ans({ deadline_date: '2027-01-15', deadline_quote: 'Last date: 15-01-2027' }), text, at).date, '2027-01-15');
  assert.equal(checkDeadline(ans({ deadline_days: 30, deadline_quote: 'within 30 days' }), text, at).date, '2027-01-19');
  assert.equal(checkDeadline(ans({ deadline_date: '2027-01-15', deadline_quote: 'reply by Friday' }), text, at).date, null);
  assert.equal(checkDeadline(ans({ deadline_date: '2027-02-31', deadline_quote: 'Last date: 15-01-2027' }), text, at).date, null);
});

test('amount must be written in the notice', () => {
  assert.equal(checkAmount(125000, 'demand of Rs 1,25,000.00'), 125000);
  assert.equal(checkAmount(999, 'demand of Rs 1,25,000.00'), null);
});

test('sheet note always starts with the rule note, never with AI text', () => {
  assert.equal(noteWithAi({ issue_note: 'Rule', ai_summary: '=1+1', ai_deadline: '2027-01-15', ai_action: 'Reply' }), 'Rule | AI: =1+1 | Deadline (AI, verify): 2027-01-15 | To do: Reply');
  assert.equal(noteWithAi({ issue_note: 'Rule' }), 'Rule');
});

test('a match found only in the mail body is not a sure match', () => {
  const m = { from: 'a@b.com', to: '', subject: 'Hello', body: 'please see the invoice', sentByUs: false };
  assert.equal(classify(m).category, 'Invoices & Billing');
  assert.equal(isSureMatch(m), false);
  assert.equal(isSureMatch({ ...m, subject: 'Invoice 12' }), true);
});
