import { useCallback, useEffect, useState } from 'react';
import { cancelBudgetOneClick, createBudgetOneClick, getBudgetOneClickStatus } from '../services/api';
import type { Budget, BudgetOneClickStatus } from '../types';
import { accounts, won } from '../utils/ledger';
import { dateInYear, inYear, yearBounds } from '../utils/budgetYear';
import ConfirmModal from './ConfirmModal';

export default function MonthlyDeposit({ year, month, budgets, busy, setBusy, refresh, notify }: {
  year: number; month: string; budgets: Budget[]; busy: boolean;
  setBusy: (value: boolean) => void; refresh: () => Promise<boolean>; notify: (text: string) => void;
}) {
  const [date, setDate] = useState(() => dateInYear(year));
  const [statuses, setStatuses] = useState<Record<string, BudgetOneClickStatus>>({});
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState('');
  const load = useCallback(async () => {
    setError(false);
    try {
      const pairs = await Promise.all(accounts.map(async cat =>
        [cat, await getBudgetOneClickStatus(year, month, cat)] as const));
      setStatuses(Object.fromEntries(pairs));
    } catch {
      setStatuses({});
      setError(true);
    }
  }, [year, month]);
  useEffect(() => { void load(); }, [load]);
  const items = (cat: string) => budgets.filter(b => b.category === cat && b.amount > 0);
  const sum = (cat: string) => items(cat).reduce((s, b) => s + b.amount, 0);
  const active = statuses[selected]?.activeBatchId;
  const submit = async () => {
    if (busy || !selected) return;
    if (!active && !inYear(date, year)) return notify('입금 날짜를 확인해 주세요.');
    setBusy(true);
    try {
      if (active) await cancelBudgetOneClick(active);
      else await createBudgetOneClick({ month, date, category: selected, memo: '정기 예산 원클릭' }, items(selected));
      notify(`${month}월 ${selected} 입금을 ${active ? '취소' : '저장'}했습니다.`);
    } catch (err) {
      notify(err instanceof Error && err.message === 'PLAN_CHANGED'
        ? '예산이 변경됐습니다. 금액을 다시 확인해 주세요.' : '입금 상태를 다시 확인해 주세요.');
    } finally {
      await Promise.all([load(), refresh()]);
      setBusy(false);
    }
  };
  return (
    <section className="panel p-3">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 className="text-sm font-bold">{month}월 정기 예산 입금</h2>
        <input aria-label="입금 날짜" type="date" {...yearBounds(year)} className="field !w-auto" value={date}
          onChange={e => setDate(e.target.value)} disabled={busy} />
      </div>
      {error ? <button onClick={load} className="py-2 text-sm text-rose-700">입금 상태 다시 불러오기</button> :
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {accounts.map(cat => {
            const status = statuses[cat];
            const done = !!status?.activeBatchId;
            return <button key={cat} onClick={() => setSelected(cat)}
              disabled={busy || !status || status.legacyUnmanaged || (!done && !sum(cat))}
              className={`rounded-xl border py-2 text-xs font-semibold disabled:opacity-60 ${done ? 'bg-emerald-50 text-emerald-800' : 'bg-blue-50 text-blue-800'}`}>
              {cat}
              <span className="mt-1 block">{!status ? '확인 중' : status.legacyUnmanaged ? '기존 입금 완료' :
                done ? '완료 · 취소하기' : sum(cat) ? won(sum(cat)) : '예산 없음'}</span>
            </button>;
          })}
        </div>}
      <ConfirmModal isOpen={!!selected} onClose={() => setSelected('')} onConfirm={submit}
        title={active ? '정기 입금 취소' : '정기 예산 입금'} confirmText={active ? '입금 취소' : '입금하기'}
        message={active ? `${year}년 ${month}월 ${selected}의 정기 입금 내역 전체를 삭제하시겠습니까?`
          : `${year}년 ${month}월 ${selected} 예산 ${won(sum(selected))}을 입금하시겠습니까?\n입금일 ${date}`} />
    </section>
  );
}
