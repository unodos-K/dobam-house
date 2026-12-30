import { useState } from 'react';
import type { DashboardData } from '../types';
import { accounts, draftTotals, throughMonth, won, type DraftRow } from '../utils/ledger';

export default function BalanceWidget({ data, month, rows, year, stale }: {
  data: DashboardData; month: string; rows: DraftRow[]; year: number; stale: boolean;
}) {
  const [monthly, setMonthly] = useState(false);
  const { changes } = draftTotals(rows, year);
  const base = monthly ? data[month] : throughMonth(data, Number(month));
  return (
    <section aria-label="예상 잔액" className="pt-2">
      <div className="flex items-center justify-between text-xs">
        <strong>{stale ? '잔액 갱신 필요' : rows.length ? '저장 후 예상 잔액' : '현재 잔액'}</strong>
        <div className="flex gap-1">
          {[false, true].map(m => <button key={String(m)} aria-pressed={monthly === m}
            className={`rounded-lg px-2 py-1.5 font-semibold ${monthly === m ? 'bg-slate-800 text-white' : 'text-slate-500'}`}
            onClick={() => setMonthly(m)}>{m ? month + '월만' : month + '월까지 누적'}</button>)}
        </div>
      </div>
      <div className="mt-1 grid grid-cols-3 divide-x rounded-xl border bg-white py-2 text-center">
        {accounts.map(category => {
          const saved = base?.[category]?.balance ?? 0;
          const delta = changes[category] ?? 0;
          return <div key={category} className="min-w-0">
            <div className="text-xs font-medium text-slate-500">{category}</div>
            <div className={`money font-bold ${saved + delta < 0 ? 'text-rose-700' : 'text-slate-900'}`}>{stale ? '—' : won(saved + delta)}</div>
            {delta !== 0 && !stale && <div className="text-[11px] text-slate-500">현재 {won(saved)}</div>}
          </div>;
        })}
      </div>
    </section>
  );
}
