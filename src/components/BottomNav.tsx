import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChartPie, LayoutDashboard, ArrowDownLeft, ArrowUpRight, ListFilter } from 'lucide-react';
import { useEntryDrafts } from '../store/entryDrafts';
import { useYear } from '../store/useStore';
import { hasEntry } from '../utils/ledger';

const links = [
  { name: '홈', path: '/history', icon: LayoutDashboard },
  { name: '예산', path: '/budget', icon: ChartPie },
  { name: '거래 내역', path: '/transactions', icon: ListFilter },
  { name: '수입 입력', path: '/input-income', icon: ArrowDownLeft, type:'수입' },
  { name: '지출 입력', path: '/input-expense', icon: ArrowUpRight, type:'지출' },
];

export default function BottomNav() {
  const { pathname } = useLocation();
  const drafts = useEntryDrafts(s => s.drafts);
  const year = useYear(s => s.year);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (document.querySelector('[data-dirty="true"]') || Object.values(drafts).some(d => d?.rows.some(hasEntry))) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [drafts]);
  useEffect(() => { window.scrollTo(0,0); },[pathname,year]);
  return <nav className="bottom-nav" aria-label="가계부 메뉴">
    <div className="flex h-16">
      {links.map(({ name, path, icon: Icon, type }) => {
        const active = pathname===path;
        const count = type && drafts[year + type]?.rows.filter(hasEntry).length;
        return <Link key={path} to={path} aria-current={active?'page':undefined}
          onClick={event => {
            if (active) { event.preventDefault(); window.scrollTo(0,0); }
            else if (document.querySelector('[data-dirty="true"]') && !window.confirm('편집한 내용을 저장하지 않고 이동하시겠습니까?')) event.preventDefault();
          }}
          className={`flex flex-1 flex-col items-center justify-center gap-1 text-xs ${active ? 'font-bold text-teal-800' : 'font-medium text-slate-500'}`}>
          <span className={`relative rounded-xl px-3 py-1 ${active?'bg-teal-50':''}`}>
            <Icon size={21} strokeWidth={active?2.5:1.8} />
            {!!count && <span aria-label={`작성 중 ${count}건`} className="absolute -right-1 -top-1 rounded-full bg-rose-600 px-1.5 text-[10px] text-white">{count}</span>}
          </span>{name}
        </Link>;
      })}
    </div>
  </nav>;
}
