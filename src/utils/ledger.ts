import type { DashboardCategory, DashboardData, Transaction, TransactionType } from '../types';

export const accounts = ['생활비', '교통비', '예비비'];
export const won = (amount: number) => amount.toLocaleString('ko-KR') + '원';
export const digits = (s: string) => s.replace(/[^0-9]/g, '');
export const amountText = (s: string) => digits(s).replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const validAmount = (n: number) => Number.isInteger(n) && n > 0 && n <= 2147483647;
export const ledgerMonth = (t: Pick<Transaction,'month'|'date'>) => String(Number(t.month || t.date.slice(5, 7)));

export interface DraftRow {
  id: string;
  type: TransactionType;
  refund?: boolean;
  date: string;
  category: string;
  subCategory: string;
  amount: string;
  memo: string;
}

export const hasEntry = (r: DraftRow) => Boolean(r.amount || r.memo.trim());
export const rowAmount = (r: DraftRow) =>
  (r.type === '지출' && r.refund ? -1 : 1) * Number(digits(r.amount));
export const validRow = (r: DraftRow, year: number) =>
  r.date.startsWith(year + '-') && !!r.subCategory && validAmount(Math.abs(rowAmount(r)));

export function draftTotals(rows: DraftRow[], year: number) {
  const changes: Record<string, number> = {};
  let income = 0, expense = 0;
  for (const row of rows) {
    if (!validRow(row, year)) continue;
    const n = rowAmount(row);
    if (row.type === '수입') income += n;
    else expense += n;
    changes[row.category] = (changes[row.category] ?? 0) + (row.type === '수입' ? n : -n);
  }
  return { changes, income, expense };
}

export function throughMonth(data: DashboardData, month: number) {
  const result: Record<string, DashboardCategory> = {};
  for (let m = 1; m <= month; m++) {
    for (const [name, cat] of Object.entries(data[m] ?? {})) {
      const sum = result[name] ??= { totalIncome: 0, totalExpense: 0, balance: 0, items: [] };
      sum.totalIncome += cat.totalIncome;
      sum.totalExpense += cat.totalExpense;
      sum.balance += cat.balance;
      for (const item of cat.items) {
        const prev = sum.items.find(i => i.name === item.name);
        if (!prev) sum.items.push({ ...item });
        else {
          prev.income += item.income;
          prev.expense += item.expense;
          prev.balance += item.balance;
        }
      }
    }
  }
  return result;
}

export const summary = (categories: DashboardData[string] = {}) =>
  Object.values(categories).reduce((s, c) => ({
    income: s.income + c.totalIncome, expense: s.expense + c.totalExpense, balance: s.balance + c.balance
  }), { income: 0, expense: 0, balance: 0 });

export function matchesSearch(t: Transaction, query: string) {
  const text = [t.type === '지출' && t.amount < 0 ? '환급 취소' : '', t.category, t.subCategory, t.memo, t.content, t.amount, t.date].join(' ').toLowerCase();
  return query.trim().toLowerCase().replace(/(\d),(?=\d)/g, '$1').split(/\s+/).every(word => text.includes(word));
}
