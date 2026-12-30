import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { getBudgets } from '../services/api';
import { saveSharedPlan } from '../services/sharedPlans';
import { planCategories, parsePlan, type BudgetPlan } from '../utils/annualPlan';
import { normalizeCategoryLabel } from '../utils/categoryLabels';
import type { Budget } from '../types';

interface Props {
  year: number;
  plan: BudgetPlan;
  legacy: Budget[];
  onSaved: () => void;
  onCancel: () => void;
}

const total = (items: Budget[]) => items.reduce((sum, item) => sum + item.amount, 0);

export default function PlanEditor({ year, plan, legacy, onSaved, onCancel }: Props) {
  const [items, setItems] = useState(plan.revision ? plan.items : legacy);
  const [previous, setPrevious] = useState<Budget[]>();
  const newIndex = useRef(-1);
  const pendingName = useRef<HTMLInputElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dirty = items !== (plan.revision ? plan.items : legacy);
  const monthly = total(items);
  const diff = monthly - total(previous || []);

  useEffect(() => {
    getBudgets(year - 1).then(setPrevious).catch(() => setError('전년도 예산을 불러오지 못했습니다.'));
  }, [year]);

  useEffect(() => {
    pendingName.current?.focus();
    pendingName.current = null;
    newIndex.current = -1;
  }, [items]);

  const update = (index: number, change: Partial<Budget>) =>
    setItems(rows => rows.map((row, i) => i === index ? { ...row, ...change } : row));

  const copyPrevious = () => {
    if (!previous?.length || (items.length && !window.confirm('현재 편집 내용을 전년도 예산으로 바꾸시겠습니까?'))) return;
    setItems(previous.map(row => ({ ...row, category: row.category === '헌금' ? '곳간' : row.category })));
    setError('');
  };

  const importFile = async (file: File) => {
    try {
      if (file.size > 200000) throw new Error();
      const imported = parsePlan(year, await file.text());
      if (items.length && !window.confirm('편집 중인 항목을 파일 내용으로 바꾸시겠습니까? 저장 전까지 기존 예산은 유지됩니다.')) return;
      setItems(imported.items);
      setError('');
    } catch {
      setError(`도밤하우스에서 내보낸 ${year}년 예산 파일을 선택해 주세요.`);
    }
  };

  const save = async () => {
    if (saving) return;
    const rows = items.map(row => ({ ...row, subCategory: normalizeCategoryLabel(row.subCategory) }));
    if (!rows.length || rows.some(row => !row.subCategory || row.amount > 2147483647)) {
      setError('항목 이름과 월 예산을 확인해 주세요.'); return;
    }
    if (new Set(rows.map(row => JSON.stringify([row.category, row.subCategory]))).size !== rows.length) {
      setError('같은 분류에 이름이 같은 항목이 있습니다.'); return;
    }
    setSaving(true);
    setError('');
    try {
      await saveSharedPlan(year, { items: rows, revision: plan.revision });
      onSaved();
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setError(code === 'PLAN_CONFLICT' ? '다른 기기에서 예산이 변경됐습니다. 취소를 누르면 최신 예산을 불러옵니다.'
        : '저장 여부를 확인하지 못했습니다. 네트워크 연결과 항목 수(최대 200개)를 확인해 주세요.');
      setSaving(false);
    }
  };

  return (
    <div data-dirty={dirty} className="mx-auto max-w-[480px] px-4 pb-44">
      <header className="sticky top-0 z-30 bg-[#f8f9fa] pb-3 pt-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">{year}년 예산 편성</h1>
          <button disabled={saving} className="p-2 text-sm text-gray-600" onClick={() => { if (!dirty || window.confirm('수정한 예산을 저장하지 않고 닫으시겠습니까?')) onCancel(); }}>취소</button>
        </div>
        <div className="mt-2 rounded-2xl bg-[#40583c] p-4 text-white">
          <div className="flex justify-between text-sm"><span>매월 입금할 금액</span><b>{monthly.toLocaleString()}원</b></div>
          <div className="mt-1 flex justify-between"><span>연간 예산</span><b>{(monthly * 12).toLocaleString()}원</b></div>
          {previous && previous.length > 0 && <p className="mt-2 text-xs text-white/90">전년 대비 월 {diff > 0 ? '+' : ''}{diff.toLocaleString()}원</p>}
        </div>
      </header>
      <fieldset disabled={saving} className="space-y-4">
        <button type="button" disabled={!previous?.length} onClick={copyPrevious}
          className="w-full rounded-xl border border-primary bg-white p-3 text-sm font-bold text-primary disabled:opacity-40">
          {year - 1}년 예산 불러오기
        </button>
        {legacy.length > 0 && (plan.revision ? (
          <button type="button" className="w-full rounded-xl border bg-white p-3 text-sm font-bold"
            onClick={() => {
              if (window.confirm('이 기기에 남은 이전 예산을 불러오시겠습니까? 저장하면 공유 예산이 변경됩니다.')) {
                setItems(legacy);
                setError('');
              }
            }}>이 기기의 이전 예산 불러오기</button>
        ) : <p className="text-sm text-primary">이 기기에 저장한 예산을 불러왔습니다. 검토 후 저장하면 두 기기에서 함께 사용할 수 있습니다.</p>)}
        <label className="block cursor-pointer rounded-xl border bg-white p-3 text-center text-sm font-bold">
          예산 파일 불러오기
          <input type="file" accept=".json,application/json" className="sr-only"
            onChange={e => {
              const file = e.target.files?.[0];
              if (file) void importFile(file);
              e.target.value = '';
            }} />
        </label>
        <p className="text-xs leading-relaxed text-gray-600">항목별 월 예산을 입력하세요. 연간 예산은 월 예산의 12배입니다. 기존 거래와 이미 등록한 입금액은 바뀌지 않습니다.</p>
        {planCategories.map(category => (
          <section key={category} className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <h2 className="flex justify-between text-sm font-bold"><span>{category}</span>
              <span>{total(items.filter(row => row.category === category)).toLocaleString()}원</span>
            </h2>
            {items.map((row, i) => row.category === category && (
              <div key={i} className="flex items-center gap-1">
                <input className="min-w-0 flex-1 rounded-lg border bg-gray-50 p-2 text-sm" aria-label={`${category} 항목 이름`}
                  ref={el => { if (i === newIndex.current) pendingName.current = el; }}
                  maxLength={80} placeholder="항목 이름" value={row.subCategory} onChange={e => update(i, { subCategory: e.target.value })} />
                <input className="min-w-0 flex-1 rounded-lg border bg-gray-50 p-2 text-right text-sm" aria-label={`${category} ${row.subCategory} 월 예산`}
                  inputMode="numeric" placeholder="0" value={row.amount ? row.amount.toLocaleString('ko-KR') : ''}
                  onChange={e => update(i, { amount: Number(e.target.value.replace(/\D/g, '').slice(0, 10)) })} />
                <span className="text-xs">원</span>
                <button aria-label={`${category} ${row.subCategory} 삭제`} className="p-2 text-red-400"
                  onClick={() => {
                    if ((!row.amount && !row.subCategory) || window.confirm(`${row.subCategory || '이 항목'}을 예산에서 제외하시겠습니까?`)) {
                      setItems(items.filter((_, j) => j !== i));
                    }
                  }}><Trash2 size={16} /></button>
              </div>
            ))}
            <button className="flex items-center gap-1 py-1 text-xs font-bold text-primary"
              onClick={() => { newIndex.current = items.length; setItems([...items, { category, subCategory: '', amount: 0, bank: '', account: '' }]); }}>
              <Plus size={14} /> {category} 항목 추가
            </button>
          </section>
        ))}
        <p className="text-xs leading-relaxed text-gray-600">저장하면 두 기기에서 같은 예산을 사용합니다. 항목 이름에 계좌번호 등 민감한 정보를 입력하지 마세요.</p>
        <div className="action-bar space-y-2">
          {error && <p role="alert" className="text-sm font-bold text-red-600">{error}</p>}
          <button className="cta" onClick={save}>
            {saving ? '저장 중…' : `${year}년 예산 저장`}
          </button>
        </div>
      </fieldset>
    </div>
  );
}
