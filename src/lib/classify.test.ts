import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, detectIssue, extractAmount, maskNumbers } from './classify.ts';

const m = (from: string, subject: string, body = '', sentByUs = false) => ({ from, to: '', subject, body, sentByUs });

test('HDFC payment advice → Payments Received', () => {
  const c = classify(m('enetadvicemailing@hdfcbank.net', 'Payment from HINDUSTAN PETROLEUM CORPORATION LTD to VAISHNAV ELECTRICALS'));
  assert.equal(c.category, 'Payments Received');
  assert.equal(c.organisation, 'HPCL');
});
test('GST u/s 46 notice → GST & Tax + High issue', () => {
  const s = 'Notice to return defaulters u/s 46 for not filing GSTR-3B for return period October, 2026';
  assert.equal(classify(m('donotreply@gst.gov.in', s)).category, 'GST & Tax');
  assert.equal(detectIssue(s, '')?.severity, 'High');
});
test('Axis KYC → Bank Notices & KYC', () => {
  assert.equal(classify(m('alerts@axisbank.com', 'KYC update needed to prevent debit freeze')).category, 'Bank Notices & KYC');
});
test('Bank credit alert → Credit', () => {
  const c = classify(m('alerts@icicibank.com', 'Transaction alert', 'Your A/c XX0989 is credited with INR 70,000.00 by NEFT'));
  assert.equal(c.category, 'Bank Transactions');
  assert.equal(c.type, 'Credit');
});
test('routine ARN intimation is not an issue', () => {
  assert.equal(detectIssue('Intimation of ARN generated on submission of Return', ''), null);
});
test('legal notice in body is High', () => {
  assert.equal(detectIssue('Regarding contract', 'This is a legal notice under section 138')?.type, 'Legal notice');
});
test('amount and masking', () => {
  assert.equal(extractAmount('Net Amount: Rs. 1,90,198.39 credited'), 190198.39);
  assert.equal(maskNumbers('A/c 50200012345678 debited'), 'A/c XXXX5678 debited');
});
test('HDFC payment advice PDF text → total credited', () => {
  const t = 'We have initiated a credit thru NEFT to your A/c No.X vide ref. no HDFCH1 for Rs 72,395.00(Rupees Seventy Two Thousand) Invoice Number Invoice Amount Deductions Net Amount ____ VE/2025-26/0222 18880.00 16.00 18864.00';
  assert.equal(extractAmount(t), 72395);
});

test('HPCL advice: payment document number is not the amount', () => {
  const t = 'Payment Doc No :XXXX8508 Value date :03.12.2026 We have initiated a credit thru NEFT to your A/c No.XXXX6364 for Rs 39,227.70(Rupees Thirty Nine Thousand) Invoice Number Invoice Amount Deductions Net Amount ____ VE/2026-2027/170 19687.50 19.00 19668.50 Payment document Payment Date Currency Payment amount 5500817747 03.12.2026 INR 39,227.70';
  assert.equal(extractAmount(t), 39227.7);
  assert.equal(extractAmount('Amount 123456789012345678 only'), null);
});
