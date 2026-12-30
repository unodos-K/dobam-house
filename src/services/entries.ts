import { appendExpense, appendIncome } from './api';
import { supabase } from '../lib/supabase';
import { rowAmount, type DraftRow } from '../utils/ledger';
import type { TransactionType } from '../types';

// Each table receives one atomic insert. Reuse row UUIDs across network retries.
export async function submitEntries(rows: DraftRow[], month: string) {
  const groups: TransactionType[] = ['지출', '수입'];
  const results = await Promise.all(groups.map(async type => {
    const batch = rows.filter(row => row.type === type).map(row => ({
      id: row.id, month, date: row.date, category: row.category,
      subCategory: row.subCategory, amount: rowAmount(row), memo: row.memo.trim()
    }));
    if (!batch.length) return [];
    const ids = batch.map(row => row.id);
    try {
      if (type === '지출') await appendExpense(batch);
      else await appendIncome(batch.map(row => ({ ...row, source: 'manual' as const, batch_id: null })));
      return ids;
    } catch {
      // The server may have committed even if its response never arrived.
      try {
        const { data, error } = await supabase.from(type === '지출' ? 'expenses' : 'incomes')
          .select('id,month,date,category,subCategory,amount,memo').in('id', ids);
        if (!error && data) return batch.filter(row => data.some(saved =>
          Object.entries(row).every(([key, value]) => saved[key as keyof typeof saved] === value)
        )).map(row => row.id);
      } catch { /* keep unconfirmed rows available for retry */ }
      return [];
    }
  }));
  return new Set(results.flat());
}
