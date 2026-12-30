import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronRight, RefreshCw, ShoppingBag, Bus, Umbrella, Wallet } from 'lucide-react';
import YearSelect from '../components/YearSelect';
import LoadingSpinner from '../components/LoadingSpinner';
import DataLoadError from '../components/DataLoadError';
import { useYear } from '../store/useStore';
import { getBudgets, getDashboard } from '../services/api';
import { monthInYear } from '../utils/budgetYear';
import { accounts, summary, throughMonth, won } from '../utils/ledger';
import type { Budget, DashboardData } from '../types';

const modes = { month:'월별', cumulative:'누적', matrix:'월별 비교', annual:'연간 결산' };
type Mode = keyof typeof modes;
const months = Array.from({ length:12 }, (_,i) => String(i+1));
const colors = ['#067c70','#4167bc','#bd6a1e'];

function Breakdown({ data, plan, period, month, factor }: {
  data: DashboardData[string]; plan: Budget[] | null; period: string; month: string; factor: number;
}) {
  const names = Array.from(new Set([...accounts, ...Object.keys(data)]));
  return <div className="panel divide-y divide-slate-100">
    {names.map((cat,index) => {
      const group = data[cat];
      const color = colors[index] || '#64748b';
      const Icon = [ShoppingBag, Bus, Umbrella][index] || Wallet;
      const expense = group?.totalExpense ?? 0;
      const income = group?.totalIncome ?? 0;
      const balance = income - expense;
      const budget = (plan ?? []).filter(b => b.category===cat).reduce((s,b) => s+b.amount,0)*factor;
      const over = budget > 0 && expense > budget;
      const query = new URLSearchParams({month,category:cat});
      return <details key={cat} className="breakdown">
        <summary className="cursor-pointer list-none p-4">
          <div className="flex items-center gap-2 text-sm">
            <span className="rounded-lg p-2" style={{color,background:color+'10'}}><Icon size={17} /></span>
            <strong className="mr-auto">{cat}</strong>
            <span className="text-xs text-slate-500">{period} 잔액</span>
            <b className={balance < 0 ? 'text-rose-700' : ''}>{won(balance)}</b>
            <ChevronDown className="angle text-slate-400" size={15}/>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 text-xs text-slate-600">
            <span>지출 <b className="text-slate-900">{won(expense)}</b>{budget>0 && ' / '+won(budget)}</span>
            <strong className={over ? 'text-rose-700' : 'text-slate-600'}>
              {!plan ? '예산 조회 실패' : !budget ? '예산 미설정' : over ? won(expense-budget)+' 초과' : expense < 0 ? '환급 초과' : Math.round(expense/budget*100)+'% 사용'}
            </strong>
          </div>
          {budget>0 && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full" style={{background: over ? '#e14253' : color,width:Math.max(0,Math.min(100,expense/budget*100))+'%'}} />
          </div>}
        </summary>
        <div className="bg-slate-50 px-4 py-3 text-xs">
          <div className="mb-2 flex justify-between text-sm font-bold"><span>수입 {won(income)}</span><span>지출 {won(expense)}</span></div>
          {group?.items.slice().sort((a,b)=>b.expense-a.expense).map(item => (
            <div key={item.name} className="border-t py-2">
              <div className="flex justify-between gap-2"><strong className="break-all">{item.name.replace(/☑/g,'').trim()}</strong>
                <span className={item.balance<0?'text-rose-700':''}>잔액 {won(item.balance)}</span></div>
              <div className="mt-1 flex flex-wrap gap-x-4 text-slate-600"><span>수입 {won(item.income)}</span><span>지출 {won(item.expense)}</span></div>
            </div>
          ))}
          {!group && <p className="py-2">이 기간에 등록한 거래가 없습니다.</p>}
          {month && <div className="mt-1 flex gap-2">
            {['지출','수입'].map(type => <Link className="flex-1 rounded-lg border bg-white py-2.5 text-center font-bold"
              key={type} to={`/transactions?${query}&type=${type}`}>{type} 내역 보기</Link>)}
          </div>}
        </div>
      </details>;
    })}
  </div>;
}

export default function HistoryPage() {
  const year = useYear(s => s.year);
  const [data,setData] = useState<DashboardData>();
  const [plan,setPlan] = useState<Budget[] | null>(null);
  const [failed,setFailed] = useState(false);
  const [refreshing,setRefreshing] = useState(false);
  const [month,setMonth] = useState(() => monthInYear(year));
  const [mode,setMode] = useState<Mode>('month');
  const seq = useRef(0);
  const load = useCallback(async () => {
    const request = ++seq.current;
    setRefreshing(true);
    try {
      const [report,budgets] = await Promise.all([getDashboard(year),getBudgets(year).catch(()=>null)]);
      if (seq.current!==request) return;
      setData(report); setPlan(budgets); setFailed(false);
    } catch { if (seq.current===request) setFailed(true); }
    finally { if (seq.current===request) setRefreshing(false); }
  },[year]);
  useEffect(() => {
    void load();
    const refresh = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange',refresh);
    return () => document.removeEventListener('visibilitychange',refresh);
  },[load]);
  if (!data) return failed ? <DataLoadError onRetry={load} isRetrying={refreshing} /> : <LoadingSpinner />;
  const annual = mode==='annual' || mode==='matrix';
  const period = annual ? '연간' : mode==='month' ? month+'월' : '1~'+month+'월';
  const end = annual ? 12 : Number(month);
  const cumulative = throughMonth(data,end);
  const view = mode==='month' ? data[month] ?? {} : cumulative;
  const totals = summary(view);
  const available = summary(cumulative).balance;
  const maxExpense = Math.max(...months.map(m=>summary(data[m]).expense),1);
  const prevExpense = summary(data[Number(month)-1]).expense;
  const diff = totals.expense - prevExpense;
  const ledger = mode==='month' ? month : mode==='annual' ? '전체' : '';

  return <div className="pb-6">
    <header className="screen-head space-y-3">
      <div className="flex items-center gap-2">
        <h1 className="mr-auto text-xl font-extrabold tracking-tight">도밤하우스</h1>
        <button className="icon-btn" disabled={refreshing} onClick={load} aria-label="대시보드 새로고침"><RefreshCw className={refreshing?'animate-spin':''} size={16}/></button>
        <YearSelect />
        {!annual && <select className="period" aria-label="조회 월" value={month} onChange={e=>setMonth(e.target.value)}>
          {months.map(m=><option key={m} value={m}>{m}월</option>)}
        </select>}
      </div>
      <div className="segments">
        {(Object.keys(modes) as Mode[]).map(key=><button key={key} aria-pressed={key===mode}
          onClick={()=>{ setMode(key); window.scrollTo(0,0); }}>{modes[key]}</button>)}
      </div>
    </header>
    <main className="space-y-4 p-4">
      {failed && <p role="alert" className="text-sm text-amber-800">새로고침하지 못해 이전 잔액을 표시합니다.</p>}
      <section className="summary-card">
        <h2 className="text-sm font-medium text-emerald-100">{annual ? year+'년 결산' : month+'월까지 누적 잔액'}</h2>
        <strong className="mt-1 block text-[29px] font-extrabold tracking-tight">{won(available)}</strong>
        {mode==='month' && <div className="mt-1 text-sm text-emerald-50">{month}월 순증감 {totals.balance>0?'+':''}{won(totals.balance)}</div>}
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/20 pt-3">
          {(['수입','지출'] as const).map((type,i)=>{
            const Icon = i ? ArrowUpRight : ArrowDownLeft;
            const body = <><span className="flex items-center gap-1 text-xs text-slate-100">
              <Icon size={15} className={i?'text-rose-200':'text-teal-200'}/>{period} {type}{ledger && <ChevronRight size={12}/>}</span>
              <strong className="mt-1 block text-base">{won(i ? totals.expense : totals.income)}</strong></>;
            return ledger ? <Link key={type} to={`/transactions?month=${ledger}&type=${type}`}>{body}</Link> : <div key={type}>{body}</div>;
          })}
        </div>
      </section>
      {mode === 'matrix' ? <>
        <h2 className="text-base font-bold">월별 지출 비교</h2>
        <div className="panel divide-y px-4">
          {months.map(m=>{
            const sum = summary(data[m]);
            return <button key={m} className="block w-full py-3 text-left" onClick={()=>{ setMonth(m); setMode('month'); window.scrollTo(0,0); }}>
              <span className="flex items-center gap-3 text-sm font-bold"><span className="w-8">{m}월</span>
                <span className="h-2 flex-1 overflow-hidden rounded-lg bg-slate-100">
                  <span className="block h-full rounded-lg bg-rose-400" style={{width:Math.max(0,sum.expense)/maxExpense*100+'%'}}/>
                </span>{data[m]?won(sum.expense):'기록 없음'}<ChevronRight size={14}/></span>
              {data[m] && <span className="mt-1.5 flex justify-between text-xs text-slate-500">수입 {won(sum.income)}<span>순증감 {won(sum.balance)}</span></span>}
            </button>;
          })}
        </div>
      </> : <>
        {mode==='month' && <>
          <div className="grid grid-cols-2 gap-2">
            <Link className="quick-link bg-rose-50 text-rose-700" to={'/input-expense?month='+month}><ArrowUpRight size={18}/>지출 입력</Link>
            <Link className="quick-link bg-blue-50 text-blue-700" to={'/input-income?month='+month}><ArrowDownLeft size={18}/>수입 입력</Link>
          </div>
          {!data[month] ? <p className="text-sm text-slate-600">{month}월에 등록된 내역이 없습니다.</p> :
            data[Number(month)-1] && <p className="text-sm text-slate-600">{Number(month)-1}월 전체 지출과 비교해 <b>{diff ? won(Math.abs(diff))+(diff>0?' 더 썼습니다.':' 덜 썼습니다.') : '같은 금액을 썼습니다.'}</b></p>}
        </>}
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">{period} 분류별 잔액과 예산</h2>
          <Link to="/budget" className="py-1 text-sm font-bold text-teal-800">예산 보기 ›</Link>
        </div>
        <Breakdown key={mode+month} data={view} plan={plan} period={period} month={ledger} factor={mode==='month'?1:end} />
      </>}
      <p className="text-xs leading-5 text-slate-500">잔액은 정기 예산 입금을 포함한 수입에서 지출을 뺀 금액입니다. 누적 잔액은 선택한 연도의 1월부터 선택한 기간까지 합산합니다. 예산 사용률은 해당 기간의 편성액을 기준으로 합니다.</p>
    </main>
  </div>;
}
