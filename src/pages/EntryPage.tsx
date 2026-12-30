import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, RefreshCw, Trash2, Undo2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { getBudgets, getDashboard } from '../services/api';
import { submitEntries } from '../services/entries';
import { useYear } from '../store/useStore';
import { useEntryDrafts } from '../store/entryDrafts';
import type { Budget, DashboardData, TransactionType } from '../types';
import { dateInYear, monthInYear, yearBounds } from '../utils/budgetYear';
import { accounts, amountText, draftTotals, hasEntry, validRow, won, type DraftRow } from '../utils/ledger';
import { getDefaultSubCategory, getSubOptionsByCategory } from '../utils/budgetCategories';
import YearSelect from '../components/YearSelect';
import BalanceWidget from '../components/BalanceWidget';
import MonthlyDeposit from '../components/MonthlyDeposit';
import DataLoadError from '../components/DataLoadError';
import LoadingSpinner from '../components/LoadingSpinner';

const newRow = (type: TransactionType, date: string, category = '생활비'): DraftRow =>
  ({ id: crypto.randomUUID(), type, date, category, subCategory: '', amount: '', memo: '' });

export default function EntryPage({ defaultType }: { defaultType: TransactionType }) {
  const year = useYear(s => s.year);
  const [params] = useSearchParams();
  const key = year + defaultType;
  const draft = useEntryDrafts(s => s.drafts[key]);
  const put = useEntryDrafts(s => s.put);
  const [initial] = useState(() => [newRow(defaultType, dateInYear(year))]);
  const rows = draft?.rows ?? initial;
  const requested = params.get('month') || '';
  const [initialMonth] = useState(() => draft?.rows.some(hasEntry) ? draft.month :
    /^([1-9]|1[0-2])$/.test(requested) ? requested : draft?.month ?? monthInYear(year));
  const [month, setMonth] = useState(initialMonth);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [data, setData] = useState<DashboardData | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [invalid, setInvalid] = useState('');
  const [undo, setUndo] = useState<DraftRow[]>();
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const pendingFocus = useRef('');
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++seq.current;
    try {
      const [report, plan] = await Promise.all([getDashboard(year), getBudgets(year)]);
      if (request === seq.current) {
        setData(report);
        setBudgets(plan);
        setStale(false);
      }
      return true;
    } catch {
      if (request === seq.current) setStale(true);
      return false;
    }
  }, [year]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (busy) return;
    const update = () => { if (!document.hidden) void refresh(); };
    const timer = setInterval(update, 30000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [busy, refresh]);
  useEffect(() => {
    if (pendingFocus.current) {
      inputs.current.get(pendingFocus.current)?.focus();
      pendingFocus.current = '';
    }
  }, [rows]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(''), 4200);
    return () => clearTimeout(id);
  }, [notice]);

  if (!data) return stale ? <DataLoadError onRetry={refresh} isRetrying={false} /> : <LoadingSpinner />;
  const resolved = rows.map(r => ({ ...r, subCategory: r.subCategory || getDefaultSubCategory(budgets, r.category) }));
  const entries = resolved.filter(hasEntry);
  const totals = draftTotals(entries, year);
  const store = (next: DraftRow[]) => {
    setUndo(undefined);
    put(key, { rows: next, month });
  };
  const patch = (id: string, change: Partial<DraftRow>) => {
    setInvalid('');
    store(resolved.map(r => r.id === id ? { ...r, ...change } : r));
  };
  const add = (type: TransactionType, interest = false) => {
    const last = resolved[resolved.length - 1];
    const reuse = !hasEntry(last);
    if (!reuse && rows.length >= 20) return setNotice('한 번에 20건까지 저장할 수 있습니다.');
    const next = reuse ? { ...last, type, refund:false } : newRow(type, last.date, last.category);
    if (interest) {
      next.memo = '이자';
      const options = getSubOptionsByCategory(budgets, next.category);
      const other = next.category === '예비비' ? '기타예비비' : next.category + ' 기타';
      next.subCategory = options.includes('이자') ? '이자' : other;
    }
    pendingFocus.current = next.id;
    store([...(reuse ? resolved.slice(0, -1) : resolved), next]);
  };
  const enter = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    e.preventDefault();
    if (e.repeat || busy || !validRow(resolved[index], year)) return;
    if (rows[index + 1]) inputs.current.get(rows[index + 1].id)?.focus();
    else add(defaultType);
  };
  const save = async () => {
    if (busy || !entries.length) return;
    const bad = entries.find(r => !validRow(r, year) || !getSubOptionsByCategory(budgets, r.category).includes(r.subCategory));
    if (bad) {
      setInvalid(bad.id);
      inputs.current.get(bad.id)?.focus();
      return;
    }
    setBusy(true);
    setUndo(undefined);
    try {
      const saved = await submitEntries(entries, month);
      const remaining = entries.filter(row => !saved.has(row.id));
      const next = remaining.length ? remaining : [newRow(defaultType, dateInYear(year))];
      put(key, { month, rows: next });
      setNotice(remaining.length ? `${saved.size}건 저장 · 미확인 ${remaining.length}건은 내역을 확인해 주세요.` : `${saved.size}건을 저장했습니다.`);
      await refresh();
      if (!remaining.length) window.scrollTo?.(0, 0);
    } finally { setBusy(false); }
  };
  return (
    <div className="entry-screen" aria-busy={busy}>
      <header className="screen-head">
        <div className="flex items-center gap-2">
          <h1 className="mr-auto text-lg font-bold">{defaultType} 입력</h1>
          <button aria-label="잔액 새로고침" className="icon-btn" disabled={busy} onClick={refresh}><RefreshCw size={16} /></button>
          <YearSelect disabled={busy} />
          <select className="period" aria-label="반영 월" disabled={busy} value={month}
            onChange={e => {
              setMonth(e.target.value);
              put(key, { month: e.target.value, rows: resolved });
            }}>
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i+1}>{i+1}월</option>)}
          </select>
        </div>
        <BalanceWidget year={year} data={data} rows={entries} month={month} stale={stale} />
      </header>
      <main className="space-y-3 px-4 pt-3">
        {defaultType === '수입' && <MonthlyDeposit key={month} {...{ year, month, budgets, busy, setBusy, refresh }} notify={setNotice} />}
        {requested && month === initialMonth && month !== requested && entries.length > 0 && <p role="status" className="text-sm text-amber-800">작성 중인 {month}월 내역을 유지했습니다.</p>}
        {resolved.map((row, index) => {
          const options = getSubOptionsByCategory(budgets, row.category);
          const income = row.type === '수입';
          const mismatch = Number(row.date.slice(5, 7)) !== Number(month);
          return (
            <fieldset key={row.id} disabled={busy} className={`panel min-w-0 space-y-2.5 p-3 ${invalid === row.id ? 'ring-2 ring-rose-500' : ''}`}>
              <div className="row-controls flex items-center justify-between gap-1.5">
                <span className="text-xs font-bold text-slate-500">{index + 1}</span>
                <div className="flex rounded-xl bg-slate-100 p-1">
                  {(['지출','수입','환급'] as const).map(type =>
                    <button key={type} aria-pressed={type === (row.refund ? '환급' : row.type)}
                      onClick={() => patch(row.id, { type: type === '수입' ? '수입' : '지출', refund:type === '환급' })}
                      className={`rounded-lg px-2 py-1.5 text-sm font-bold ${type !== (row.refund ? '환급' : row.type) ? 'text-slate-500' : row.refund ? 'bg-white text-teal-800 shadow-sm' : income ? 'bg-white text-blue-700 shadow-sm' : 'bg-white text-rose-700 shadow-sm'}`}>{type}</button>)}
                </div>
                <input type="date" className="field min-w-0 flex-1" aria-label={`${index+1}번 거래일`}
                  {...yearBounds(year)} value={row.date} onChange={e => patch(row.id, { date: e.target.value })} />
                <button className="icon-btn" aria-label={`${index+1}번 입력 삭제`} onClick={() => {
                  store(rows.length === 1 ? [newRow(defaultType, dateInYear(year))] : resolved.filter(r => r.id !== row.id));
                  setUndo(resolved);
                }}><Trash2 size={17} /></button>
              </div>
              {row.refund && <p className="text-xs font-semibold text-teal-800">환급액을 입력하면 해당 분류의 지출에서 차감합니다.</p>}
              {mismatch && <p className="text-xs text-amber-800">거래일과 별도로 {month}월에 반영됩니다.</p>}
              <div className="grid grid-cols-[2fr_3fr] gap-2">
                <select className="field" aria-label="분류" value={row.category} onChange={e => patch(row.id, { category: e.target.value, subCategory: '' })}>
                  {accounts.map(cat => <option key={cat}>{cat}</option>)}
                </select>
                <select className="field" aria-label="세부 분류" value={row.subCategory} onChange={e => patch(row.id, { subCategory: e.target.value })}>
                  {!options.includes(row.subCategory) && <option disabled value={row.subCategory}>다시 선택</option>}
                  {options.map(opt => <option key={opt}>{opt}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="relative">
                  <input className={`field !pr-7 font-bold ${row.refund ? 'text-teal-800' : income ? 'text-blue-700' : 'text-rose-700'}`}
                    ref={el => { if (el) inputs.current.set(row.id, el); else inputs.current.delete(row.id); }}
                    aria-label={`${index+1}번 ${row.type} 금액`} placeholder={(row.refund ? '환급' : row.type)+' 금액'} inputMode="numeric" enterKeyHint="next"
                    value={row.amount} onKeyDown={e => enter(e, index)} onChange={e => patch(row.id, { amount: amountText(e.target.value) })} />
                  <span className="absolute right-2 top-3 text-sm text-slate-500">원</span>
                </div>
                <input className="field" aria-label={`${index+1}번 메모`} placeholder="메모 (선택)" value={row.memo} enterKeyHint="next"
                  onKeyDown={e => enter(e, index)} onChange={e => patch(row.id, { memo: e.target.value })} />
              </div>
              {invalid === row.id && <p role="alert" className="text-sm text-rose-700">{year}년 날짜, 세부 분류와 1원 이상 금액을 확인해 주세요.</p>}
            </fieldset>
          );
        })}
        <div className="grid grid-cols-3 gap-2">
          {(['지출','수입','이자'] as const).map(label =>
            <button key={label} disabled={busy} className={`flex items-center justify-center gap-1 rounded-xl border bg-white py-3 text-sm font-bold ${label === '지출' ? 'text-rose-700' : 'text-blue-700'}`}
              onClick={() => add(label === '지출' ? label : '수입', label === '이자')}><Plus size={16} />{label} 추가</button>)}
        </div>
        <p className="text-center text-xs text-slate-500">금액 또는 메모에서 Enter를 누르면 다음 {defaultType}으로 이동합니다.</p>
      </main>
      <div className="action-bar">
        {notice && <p className="mb-2 text-center text-sm font-semibold" role="status">{notice}</p>}
        {undo && <button className="mb-2 flex items-center gap-2 text-sm font-bold" onClick={() => store(undo)}><Undo2 size={16} /> 입력 삭제 취소</button>}
        <div className="mb-2 flex flex-wrap justify-between gap-1 text-sm font-bold">
          <span className="text-rose-700">지출 {won(totals.expense)}</span>
          <span className="text-blue-700">수입 {won(totals.income)}</span>
        </div>
        <button className="cta" disabled={busy || !entries.length} onClick={save}>{busy ? '처리 중…' : `${month}월에 ${entries.length}건 저장`}</button>
      </div>
      {busy && <LoadingSpinner overlay text="저장 중…" />}
    </div>
  );
}
