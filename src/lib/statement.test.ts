import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStatement, payeeOf, parseDate, accountLabel } from './statement.ts';

test('dates in bank formats', () => {
  assert.equal(parseDate('01-11-2026 NEFT'), '2026-11-01');
  assert.equal(parseDate('5/11/26 x'), '2026-11-05');
  assert.equal(parseDate('07 Nov 2026 UPI'), '2026-11-07');
  assert.equal(parseDate('NEFT 01-11-2026'), null);
});

test('ICICI-style statement: debit/credit from running balance, multi-line narration', () => {
  const lines = [
    'DATE MODE PARTICULARS DEPOSITS WITHDRAWALS BALANCE',
    '01-11-2026 B/F 1,00,000.00',
    '02-11-2026 NEFT-ICICN52026110200012345-SUNDAR',
    'CANTIN-XXXXXXX1820-ICIC0000123 24,436.00 75,564.00',
    '03-11-2026 UPI/634512345678/RAMESH KUMAR/ybl/Payment 12,000.00 63,564.00',
    '05-11-2026 NEFT-HDFCH01465053574-HPCL HINDUSTAN BHAVAN 1,90,198.39 2,53,762.39',
    '06-11-2026 MMT/IMPS/631012345678/SALARY NOV/SURESH 15,000.00 2,38,762.39',
    'Page 1 of 2',
    'Total 2,90,198.39 51,436.00',
  ];
  const t = parseStatement(lines);
  assert.equal(t.length, 4);
  assert.deepEqual([t[0].debit, t[0].credit, t[0].balance], [24436, 0, 75564]);
  assert.equal(t[0].payee, 'SUNDAR CANTIN');
  assert.equal(t[1].payee, 'RAMESH KUMAR');
  assert.deepEqual([t[2].debit, t[2].credit], [0, 190198.39]);
  assert.equal(t[3].debit, 15000);
  assert.equal(t[3].salary, true);
  assert.equal(t[1].salary, false);
  assert.ok(!/\d{8,}/.test(t[0].narration), 'long numbers are masked');
});

test('Axis-style with opening balance line and Dr/Cr columns', () => {
  const t = parseStatement([
    'OPENING BALANCE 50,000.00',
    '04-11-2026 INB/IFT/MOHAN LAL/AXIS 8,500.00 41,500.00',
    '05-11-2026 BY CLG ABC TRADERS 10,000.00 51,500.00',
    'CLOSING BALANCE 51,500.00',
  ]);
  assert.equal(t.length, 2);
  assert.equal(t[0].debit, 8500);
  assert.equal(t[1].credit, 10000);
});

test('payee and account helpers', () => {
  assert.equal(payeeOf('UPI/123456789012/PRAKASH SAINI/okaxis/sal'), 'PRAKASH SAINI');
  assert.equal(accountLabel('ICICI Bank', 'ICICI Bank Statement ... for XXXXXXXX0989', null), 'ICICI Bank XX0989');
});
