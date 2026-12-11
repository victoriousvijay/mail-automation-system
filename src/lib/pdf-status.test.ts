import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overallPdfStatus, describePdfs, senderAddress } from './pdf-status.ts';

test('overall PDF status', () => {
  assert.equal(overallPdfStatus([]), 'none');
  assert.equal(overallPdfStatus([{ file: 'a.pdf', status: 'opened' }]), 'opened');
  assert.equal(overallPdfStatus([{ file: 'a.pdf', status: 'locked_no_password' }]), 'locked_no_password');
  assert.equal(overallPdfStatus([{ file: 'a.pdf', status: 'opened' }, { file: 'b.pdf', status: 'locked_no_password' }]), 'partial');
  assert.equal(overallPdfStatus([{ file: 'a.pdf', status: 'failed' }]), 'failed');
});
test('describe PDFs and sender', () => {
  assert.equal(describePdfs([{ file: 'advice.pdf', status: 'locked_no_password' }, { file: 'x.pdf', status: 'opened' }]), 'advice.pdf: LOCKED; x.pdf: opened');
  assert.equal(describePdfs([]), null);
  assert.equal(senderAddress('HDFC Bank <EnetAdviceMailing@hdfcbank.bank.in>'), 'enetadvicemailing@hdfcbank.bank.in');
});
