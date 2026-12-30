import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  amountText, draftTotals, hasEntry, ledgerMonth, matchesSearch, summary, throughMonth, validRow
} from '../src/utils/ledger.ts';

const row = { type:'지출', date:'2027-01-31', amount:'1,000', category:'생활비', subCategory:'식비', memo:'' };

test('빈 메모를 허용하고 빈 행, 잘못된 연도, 0원과 DB 범위 밖 금액은 제외한다', () => {
  assert.equal(validRow(row, 2027), true);
  assert.equal(validRow(row, 2026), false);
  assert.equal(hasEntry({ ...row, amount:'' }), false);
  assert.equal(hasEntry({ ...row, amount:'', memo:'이자' }), true);
  for (const amount of ['', '0', '2,147,483,648']) assert.equal(validRow({ ...row, amount },2027), false);
  assert.equal(amountText('0012345원'), '12,345');
});

test('서로 다른 분류의 지출과 소액 이자를 각각 한 번 반영한다', () => {
  const rows = [row, { ...row, type:'수입', amount:'9' }, { ...row, category:'교통비', amount:'111' }, { ...row, amount:'' }];
  assert.deepEqual(draftTotals(rows,2027), { changes:{ 생활비:-991, 교통비:-111 }, expense:1111, income:9 });
});

test('선택 월 이후 금액과 연간 합계를 다시 더하지 않는다', () => {
  const bucket = expense => ({ 생활비:{ totalIncome:100, totalExpense:expense, balance:100-expense,
    items:[{ name:'식비', income:100, expense, balance:100-expense }] } });
  const data = { 1:bucket(50), 2:bucket(70), 3:bucket(200), all:bucket(320) };
  const two = throughMonth(data, 2);
  assert.deepEqual(summary(two),{income:200,expense:120,balance:80});
  assert.equal(two.생활비.items[0].balance,80);
  assert.equal(data[1].생활비.items[0].balance,50);
});

test('거래일과 반영 월을 구분하고 금액·세부 분류·메모를 함께 검색한다', () => {
  const record = { ...row, month:'02', amount:1000, memo:'저녁' };
  assert.equal(ledgerMonth(record),'2');
  assert.equal(ledgerMonth(row),'1');
  assert.ok(matchesSearch(record,'식비 저녁 1,000'));
  assert.ok(!matchesSearch(record,'교통비'));
});

test('환급액은 수입에 더하지 않고 같은 분류의 지출에서 차감한다', () => {
  const refund = { ...row, refund:true, amount:'300' };
  assert.deepEqual(draftTotals([row,refund],2027), { changes:{ 생활비:-700 }, expense:700, income:0 });
  assert.ok(matchesSearch({ ...row, amount:-300 }, '환급'));
});
