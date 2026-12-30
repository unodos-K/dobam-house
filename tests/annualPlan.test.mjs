// Run with Node 24: node --test tests/annualPlan.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { dateInYear } from '../src/utils/budgetYear.ts';
import { parsePlan, readPlan, savePlan, serializePlan } from '../src/utils/annualPlan.ts';

const item = { category: '생활비', subCategory: '식비', amount: 1000, bank: 'bank', account: 'account' };
const plan = { items: [item], revision: 1 };

test('한국 시간 자정 전후 및 과거·미래 연도의 기본일', () => {
  const time = new Date('2026-12-31T15:00:00Z');
  assert.equal(dateInYear(2027, time), '2027-01-01');
  assert.equal(dateInYear(2026, time), '2026-12-31');
  assert.equal(dateInYear(2028, time), '2028-01-01');
});

test('예산 파일에 계좌 정보를 포함하지 않으며 다른 연도로 덮어쓰지 않는다', () => {
  const raw = serializePlan(2027, plan);
  assert.doesNotMatch(raw, /bank|account/);
  assert.equal(parsePlan(2027, raw).items[0].amount, item.amount);
  for (const year of [2026, 2028]) assert.throws(() => parsePlan(year, raw));
});

test('잘못된 금액과 보이지 않는 문자에 의한 중복 항목을 거부한다', () => {
  for (const amount of [-1, 0.5, 2147483648, '1']) {
    assert.throws(() => parsePlan(2027, serializePlan(2027, { ...plan, items: [{ ...item, amount }] })));
  }
  for (const subCategory of ['식비\u200b', '\u00a0식비', '식비\u3000']) {
    const items = [item, { ...item, subCategory }];
    assert.throws(() => parsePlan(2027, serializePlan(2027, { ...plan, items })));
  }
});

test('이전 버전을 저장하거나 2026년 예산을 덮어쓸 수 없다', t => {
  const storage = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value)
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const first = { ...plan, revision: 0 };
  assert.throws(() => savePlan(2026, first));
  assert.equal(savePlan(2027, first), 1);
  assert.throws(() => savePlan(2027, first), /PLAN_CONFLICT/);
  assert.equal(readPlan(2027).items[0].amount, item.amount);
  assert.equal(readPlan(2028).items.length, 0);
});
