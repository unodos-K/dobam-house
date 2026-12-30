import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Search, SlidersHorizontal } from 'lucide-react';
import { useYear } from '../store/useStore';
import { getBudgets, getTransactions } from '../services/api';
import { currentYear, monthInYear, yearBounds } from '../utils/budgetYear';
import { accounts, ledgerMonth, matchesSearch, won } from '../utils/ledger';
import type { Budget, Transaction } from '../types';
import YearSelect from '../components/YearSelect';
import TransactionList from '../components/TransactionList';
import LoadingSpinner from '../components/LoadingSpinner';
import DataLoadError from '../components/DataLoadError';

export default function TransactionsPage() {
  const year = useYear(s => s.year);
  const [params] = useSearchParams();
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [rows, setRows] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState('');
  const [type, setType] = useState(params.get('type') === '수입' ? '수입' : '지출');
  const requested = params.get('month') ?? '';
  const [month, setMonth] = useState(/^(?:[1-9]|1[0-2]|전체)$/.test(requested) ? requested : year === currentYear() ? monthInYear(year) : '전체');
  const [category, setCategory] = useState(params.get('category') || '');
  const [sub, setSub] = useState('');
  const [query, setQuery] = useState('');
  const [cutoff, setCutoff] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [sorting, setSorting] = useState('최신순');
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const [plan, list] = await Promise.all([getBudgets(year), getTransactions(year)]);
      setBudgets(plan);
      setRows(list);
    } catch { setFailed(true); }
    finally { setLoading(false); }
  }, [year]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const id = setTimeout(() => setNotice(''), 3000);
    return () => clearTimeout(id);
  }, [notice]);

  if (loading) return <LoadingSpinner text="거래를 불러오는 중…" />;
  if (failed) return <DataLoadError onRetry={load} isRetrying={false} />;
  const categories = Array.from(new Set([...accounts, ...rows.map(t => t.category)]));
  const subs = Array.from(new Set(rows.filter(t => !category || t.category === category).map(t => t.subCategory).filter(Boolean)));
  const until = rows.filter(t => !cutoff || t.date <= cutoff);
  const matches = until.filter(t => (month === '전체' || ledgerMonth(t) === month)
    && (!category || t.category === category) && (!sub || t.subCategory === sub) && matchesSearch(t, query));
  const filtered = matches.filter(t => type === '전체' || t.type === type);
  filtered.sort((a, b) => sorting === '큰 금액순' ? b.amount - a.amount :
    sorting === '작은 금액순' ? a.amount - b.amount : (sorting === '오래된순' ? 1 : -1) * a.date.localeCompare(b.date));
  const total = (kind: string) => matches.reduce((n, t) => n + (t.type === kind ? t.amount : 0), 0);
  const reset = () => {
    setMonth('전체'); setCategory(''); setSub(''); setQuery(''); setCutoff(''); setSorting('최신순');
  };

  return <div className="pb-10">
    <header className="screen-head space-y-2">
      <div className="flex items-center gap-2">
        <h1 className="mr-auto text-xl font-bold">거래 내역</h1>
        <button onClick={load} disabled={editing} className="icon-btn" aria-label="내역 새로고침"><RefreshCw size={16} /></button>
        <YearSelect disabled={editing} />
        <select disabled={editing} aria-label="조회 월" className="period" value={month} onChange={e => setMonth(e.target.value)}>
          <option value="전체">전체 월</option>
          {Array.from({length:12}, (_,i) => <option key={i} value={i+1}>{i+1}월</option>)}
        </select>
      </div>
      <div className="segments">
        {['지출','수입','전체'].map(tab => <button key={tab} aria-pressed={type===tab} disabled={editing}
          onClick={() => { setType(tab); window.scrollTo(0, 0); }}>
          {tab} <span className="text-xs">{tab === '전체' ? matches.length : matches.filter(t => t.type === tab).length}</span>
        </button>)}
      </div>
    </header>
    <main className="space-y-3 p-4">
      <fieldset disabled={editing} className="min-w-0 space-y-2">
        <div className="flex gap-2">
          <label className="relative min-w-0 flex-1">
            <Search size={17} className="absolute left-3 top-3.5 text-slate-400" />
            <input type="search" aria-label="거래 검색" className="field !pl-9" placeholder="메모, 분류, 금액 검색"
              value={query} onChange={e => setQuery(e.target.value)} />
          </label>
          <button className="flex items-center gap-1 rounded-xl border bg-white px-3 text-sm font-semibold"
            aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}><SlidersHorizontal size={16} /> 필터</button>
        </div>
        {showFilters && <div className="panel grid grid-cols-2 gap-2 p-3 text-xs">
          <select aria-label="분류 필터" className="field" value={category} onChange={e => {setCategory(e.target.value); setSub('');}}>
            <option value="">전체 분류</option>{categories.map(c => <option key={c}>{c}</option>)}
          </select>
          <select aria-label="세부 분류 필터" className="field" value={sub} onChange={e => setSub(e.target.value)}>
            <option value="">전체 세부</option>{subs.map(c => <option key={c}>{c}</option>)}
          </select>
          <label>기준일 이전 거래 포함<input type="date" {...yearBounds(year)} className="field mt-1"
            value={cutoff} onChange={e => setCutoff(e.target.value)} /></label>
          <label>정렬<select className="field mt-1" value={sorting} onChange={e => setSorting(e.target.value)}>
            {['최신순','오래된순','큰 금액순','작은 금액순'].map(name => <option key={name}>{name}</option>)}
          </select></label>
        </div>}
        <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
          <span className="min-w-0 break-all">{[month==='전체' ? '연간' : month+'월', category, sub, cutoff && cutoff+'까지',sorting].filter(Boolean).join(' · ')}</span>
          <button className="shrink-0 p-1 font-bold text-primary" onClick={reset}>조건 초기화</button>
        </div>
      </fieldset>
      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-100 p-3 text-sm">
        <strong>{type === '전체' ? '순증감' : type + ' 합계'} · {filtered.length}건</strong>
        <b className={type==='수입' ? 'text-blue-700' : type==='지출' ? 'text-rose-700' : ''}>
          {won(type === '전체' ? total('수입') - total('지출') : total(type))}
        </b>
      </div>
      <details className="panel p-3 text-sm">
        <summary className="cursor-pointer font-semibold">{cutoff || year+'년 전체'} 기준 누적 잔액</summary>
        <p className="my-2 text-xs text-slate-500">선택한 연도의 수입과 지출을 합산합니다. 검색 조건은 제외합니다.</p>
        {accounts.map(c => <div key={c} className="flex justify-between py-1">{c}
          <strong>{won(until.reduce((s,t) => t.category===c ? s + (t.type==='수입' ? t.amount : -t.amount) : s,0))}</strong>
        </div>)}
      </details>
      <TransactionList transactions={filtered} budgets={budgets} onEditing={setEditing} onToast={setNotice}
        onTransactionDeleted={t => setRows(prev => prev.filter(r => r.type!==t.type || r.id!==t.id))}
        onTransactionUpdated={t => setRows(prev => prev.map(r => r.type===t.type && r.id===t.id ? t : r))} />
    </main>
    {notice && <div className="toast" role="status">{notice}</div>}
  </div>;
}
