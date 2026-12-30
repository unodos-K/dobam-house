import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';
import { useYear } from '../store/useStore';
import { yearBounds, inYear } from '../utils/budgetYear';
import { accounts, amountText, digits, ledgerMonth, validAmount, won } from '../utils/ledger';
import { getSubOptionsByCategory } from '../utils/budgetCategories';
import { deleteTransaction, updateTransaction } from '../services/api';
import type { Budget, Transaction } from '../types';
import LoadingSpinner from './LoadingSpinner';
import ConfirmModal from './ConfirmModal';

interface Props {
  budgets: Budget[];
  transactions: Transaction[];
  onTransactionDeleted: (t: Transaction) => void;
  onTransactionUpdated: (t: Transaction) => void;
  onToast: (msg: string) => void;
  onEditing: (active: boolean) => void;
}

export default function TransactionList({ budgets, transactions, onTransactionDeleted, onTransactionUpdated, onToast, onEditing }: Props) {
  const year = useYear(s => s.year);
  const [edit, setEdit] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(30);
  const change = (row: Transaction | null) => { setEdit(row); onEditing(!!row); };
  const save = async () => {
    if (!edit || busy) return;
    if (!validAmount(Math.abs(edit.amount)) || !edit.subCategory?.trim() || !inYear(edit.date,year)) {
      onToast('날짜, 세부 분류와 1원 이상 금액을 확인해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const saved = await updateTransaction({ ...edit, content: edit.memo || '' });
      onTransactionUpdated(saved);
      change(null);
      onToast('수정했습니다.');
    } catch { onToast('수정하지 못했습니다. 잠시 후 다시 시도해 주세요.'); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!deleting || busy || deleting.source === 'budget_one_click') return;
    setBusy(true);
    try {
      await deleteTransaction(deleting.id, deleting.type);
      onTransactionDeleted(deleting);
      onToast('삭제했습니다.');
    } catch { onToast('삭제하지 못했습니다. 내역을 다시 확인해 주세요.'); }
    finally { setBusy(false); }
  };
  if (!transactions.length) return <div className="panel p-6 text-center text-sm">조건에 맞는 거래가 없습니다.</div>;

  return <section aria-label="거래 목록" className="space-y-2">
    {busy && <LoadingSpinner overlay text="처리 중…" />}
    {transactions.slice(0,limit).map((t,i) => {
      const income = t.type === '수입';
      const refund = !income && t.amount < 0;
      const signed = income ? t.amount : -t.amount;
      const monthsDiffer = Number(ledgerMonth(t)) !== Number(t.date.slice(5,7));
      const options = (cat: string) => Array.from(new Set([...getSubOptionsByCategory(budgets,cat),
        ...(t.category===cat && t.subCategory ? [t.subCategory] : [])]));
      return <div key={t.type+t.id}>
        {transactions[i-1]?.date !== t.date && <h3 className="mb-2 mt-4 text-xs font-bold text-slate-500">{t.date.split('-').join('. ')}</h3>}
        {edit?.id===t.id && edit.type===t.type ?
          <form data-dirty="true" className="panel space-y-2 p-3" onSubmit={e => {e.preventDefault(); void save();}}>
            {refund && <p className="text-sm font-bold text-teal-800">환급 거래 · 입력한 금액만큼 지출에서 차감합니다.</p>}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label>거래일<input type="date" className="field" {...yearBounds(year)} value={edit.date}
                onChange={e => setEdit({...edit,date:e.target.value})} /></label>
              <label>반영 월<select className="field" value={ledgerMonth(edit)} onChange={e => setEdit({...edit,month:e.target.value})}>
                {Array.from({length:12},(_,m)=><option key={m} value={m+1}>{m+1}월</option>)}
              </select></label>
              <select className="field" aria-label="분류" value={edit.category}
                onChange={e => setEdit({...edit,category:e.target.value,subCategory:options(e.target.value)[0] || e.target.value})}>
                {Array.from(new Set([...accounts,...(income ? ['월급','부수입','이자','캐시백','기타'] : []), t.category])).map(c=><option key={c}>{c}</option>)}
              </select>
              {income ? <><input className="field" aria-label="세부 분류" list="income-options" value={edit.subCategory || ''}
                onChange={e => setEdit({...edit,subCategory:e.target.value})} />
                <datalist id="income-options">{options(edit.category).map(c=><option key={c}>{c}</option>)}</datalist></> :
                <select aria-label="세부 분류" className="field" value={edit.subCategory || ''} onChange={e => setEdit({...edit,subCategory:e.target.value})}>
                  {options(edit.category).map(c=><option key={c}>{c}</option>)}
                </select>}
              <input className="field" aria-label="금액" inputMode="numeric" value={edit.amount ? amountText(String(edit.amount)) : ''}
                onChange={e => setEdit({...edit,amount:(t.amount < 0 ? -1 : 1) * Number(digits(e.target.value))})} />
              <input className="field" aria-label="메모" placeholder="메모 (선택)" value={edit.memo || ''} onChange={e => setEdit({...edit,memo:e.target.value})} />
            </div>
            <div className="flex gap-2"><button type="button" className="w-1/2 rounded-xl bg-slate-100" onClick={()=>change(null)}>취소</button>
              <button className="cta flex-1" disabled={busy}>저장</button></div>
          </form> :
          <article className="panel px-3 py-2">
            <div className="flex justify-between gap-2 py-1">
              <strong className="min-w-0 break-all text-sm">{t.subCategory?.replace(/☑/g,'').trim() || t.category}</strong>
              <strong className={`shrink-0 ${refund ? 'text-teal-800' : income ? 'text-blue-700' : 'text-rose-700'}`}>{signed > 0 ? '+' : '−'}{won(Math.abs(signed))}</strong>
            </div>
            <div className="flex items-center gap-1">
              <div className="min-w-0 flex-1 break-all text-xs leading-5 text-slate-600">
                <span className="font-semibold">{refund && '환급 · '}{t.category}{monthsDiffer && ' · '+ledgerMonth(t)+'월 반영'}</span>
                {t.memo && <span> · {t.memo}</span>}
              </div>
              {t.source === 'budget_one_click' ?
                <Link to={`/input-income?month=${ledgerMonth(t)}`} className="shrink-0 py-2 text-xs font-bold text-blue-700">입금 관리</Link> :
                <>
                  <button disabled={!!edit} className="icon-btn" aria-label="거래 수정" onClick={()=>change({...t, month:ledgerMonth(t)})}><Pencil size={16}/></button>
                  <button disabled={!!edit} className="icon-btn" aria-label="거래 삭제" onClick={()=>setDeleting(t)}><Trash2 size={16}/></button>
                </>}
            </div>
          </article>}
      </div>;
    })}
    {transactions.length > limit && <button className="w-full rounded-xl border bg-white p-3 text-sm font-bold" onClick={()=>setLimit(limit+30)}>더 보기 · {transactions.length-limit}건 남음</button>}
    <ConfirmModal isOpen={!!deleting} title="거래 삭제" confirmText="삭제하기" onClose={()=>setDeleting(null)} onConfirm={remove}
      message={deleting ? `${deleting.date} · ${deleting.subCategory || deleting.category}\n${deleting.type === '지출' && deleting.amount < 0 ? '환급' : deleting.type} ${won(Math.abs(deleting.amount))}을 삭제하시겠습니까?\n삭제한 거래는 복구할 수 없습니다.` : ''} />
  </section>;
}
