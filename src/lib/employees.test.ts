import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches, ownerOf, type Emp } from './employees.ts';

const e = (id: number, name: string, bank_names: string[] = []): Emp => ({ id, name, site: null, bank_names, monthly_salary: null, active: true });
const t = (narration: string, payee = '') => ({ account: 'A', txn_date: '2026-11-02', narration, payee, debit: 1, credit: 0 });

test('name words in any order, whole words only', () => {
  assert.ok(matches(e(1, 'Ramesh Kumar'), t('UPI/XXXX5678/KUMAR RAMESH/ybl')));
  assert.ok(!matches(e(1, 'Ram'), t('UPI/XXXX5678/RAMESH KUMAR/ybl')));
  assert.ok(matches(e(1, 'Sundar Lal', ['SUNDAR CANTIN']), t('NEFT-XXXX2345-SUNDAR CANTIN-XXXX1820')));
});
test('most specific employee wins', () => {
  const emps = [e(1, 'Ramesh'), e(2, 'Ramesh Kumar')];
  assert.equal(ownerOf(emps, t('IMPS/RAMESH KUMAR/sal'))?.id, 2);
  assert.equal(ownerOf(emps, t('IMPS/RAMESH SAINI/sal'))?.id, 1);
  assert.equal(ownerOf(emps, t('NEFT HPCL')), null);
});
