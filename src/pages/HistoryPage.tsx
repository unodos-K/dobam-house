import YearSelect from '../components/YearSelect';
import { useYear } from '../store/useStore';
import { monthInYear } from '../utils/budgetYear';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDashboard } from '../services/api';
import { DashboardData, DashboardCategory } from '../types';
import LoadingSpinner from '../components/LoadingSpinner';
import DataLoadError from '../components/DataLoadError';

type ViewMode = 'month' | 'cumulative' | 'matrix' | 'annual';

export default function HistoryPage() {
  const year = useYear(state => state.year);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [currentMonth, setMonth] = useState(() => monthInYear(year));
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [expandedMonths, setExpandedMonths] = useState<string[]>([]);
  const [expandedSubCats, setExpandedSubCats] = useState<string[]>([]);
  
  const toggleMonth = (m: string) => {
    setExpandedMonths(prev => prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m]);
  };

  const toggleSubCat = (m: string, cat: string) => {
    const key = `${m}-${cat}`;
    setExpandedSubCats(prev => prev.includes(key) ? prev.filter(x => x !== key) : [...prev, key]);
  };
  
  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      setData(await getDashboard(year));
    } catch {
      setData(null);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => { void loadData(); }, [loadData]);

  if (loading) {
    return <LoadingSpinner text="내역 데이터를 불러오는 중..." />;
  }

  if (loadError) {
    return <DataLoadError onRetry={loadData} isRetrying={loading} />;
  }

  // 1. 누적 데이터 계산 (1월부터 현재 선택된 월까지 합산)
  const getCumulativeData = (): Record<string, DashboardCategory> => {
    const result: Record<string, DashboardCategory> = {};
    const maxMonth = Number(currentMonth);
    
    for (let m = 1; m <= maxMonth; m++) {
      const monthStr = m.toString();
      const monthData = data?.[monthStr];
      if (!monthData) continue;
      
      for (const catName of Object.keys(monthData)) {
        if (!result[catName]) {
          result[catName] = { totalIncome: 0, totalExpense: 0, balance: 0, items: [] };
        }
        
        const cat = monthData[catName];
        result[catName].totalIncome += cat.totalIncome;
        result[catName].totalExpense += cat.totalExpense;
        result[catName].balance += cat.balance;
        
        cat.items.forEach(item => {
          const existingItem = result[catName].items.find(i => i.name === item.name);
          if (existingItem) {
            existingItem.income += item.income;
            existingItem.expense += item.expense;
            existingItem.balance += item.balance;
          } else {
            result[catName].items.push({ ...item });
          }
        });
      }
    }
    return result;
  };

  // 렌더링에 사용할 데이터 (이번 달 vs 누적)
  const displayData = viewMode === 'annual' ? (data?.all || {}) : viewMode === 'cumulative' ? getCumulativeData() : (data?.[currentMonth] || {});
  const categoriesList = Array.from(new Set(['교통비', '생활비', '예비비', ...Object.keys(data?.all || {})]));
  const totals = Object.values(displayData).reduce((sum, cat) => ({
    income: sum.income + cat.totalIncome, expense: sum.expense + cat.totalExpense
  }), { income: 0, expense: 0 });
  const hasDisplayData = categoriesList.some(category => displayData[category]);

  // 카드 렌더러 (이번달 / 누적 뷰용)
  const renderCardsView = () => (
    <div className="space-y-5">
      {!hasDisplayData && (
        <div role="status" className="bg-white rounded-2xl border border-gray-100 p-5 text-center shadow-sm">
          <p className="font-bold text-gray-800">
            {viewMode === 'annual' ? `${year}년 1~12월에` : viewMode === 'month' ? `${currentMonth}월에` : `1월~${currentMonth}월에`} 등록된 수입·지출이 아직 없어요
          </p>
          <p className="mt-2 text-sm text-gray-500 break-keep">
            내역을 입력하면 아래에 표시돼요. ‘—’는 등록된 내역이 없다는 뜻이며, 설정된 예산 금액은 예산 탭에서 확인할 수 있어요.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Link to="/input-income" className="rounded-xl bg-blue-50 px-4 py-2.5 text-sm font-bold text-blue-600 hover:bg-blue-100">
              수입 입력
            </Link>
            <Link to="/input-expense" className="rounded-xl bg-red-50 px-4 py-2.5 text-sm font-bold text-red-600 hover:bg-red-100">
              지출 입력
            </Link>
          </div>
        </div>
      )}
      {categoriesList.map((category) => {
        const catData = displayData[category];

        return (
          <div key={category} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            {/* 요약 헤더 구역 */}
            <div className="p-4 border-b border-gray-100 bg-gray-50/40">
              <h2 className="font-bold text-lg text-gray-800 flex items-center gap-2 mb-3">
                {category === '교통비' && '🚗'}
                {category === '생활비' && '🛒'}
                {category === '예비비' && '💡'}
                {category}
              </h2>
              
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-white p-2.5 rounded-xl border border-gray-100 text-center shadow-[0_2px_4px_rgba(0,0,0,0.02)]">
                  <p className="text-[10px] text-gray-500 font-semibold mb-1">수입/예산</p>
                  <p className={`text-[13px] font-bold truncate ${catData ? 'text-blue-500' : 'text-gray-400'}`}>{catData?.totalIncome.toLocaleString() ?? '—'}</p>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-gray-100 text-center shadow-[0_2px_4px_rgba(0,0,0,0.02)]">
                  <p className="text-[10px] text-gray-500 font-semibold mb-1">지출</p>
                  <p className={`text-[13px] font-bold truncate ${catData ? 'text-red-500' : 'text-gray-400'}`}>{catData?.totalExpense.toLocaleString() ?? '—'}</p>
                </div>
                <div className={`p-2.5 rounded-xl border text-center shadow-[0_2px_4px_rgba(0,0,0,0.02)] ${!catData ? 'bg-gray-50 border-gray-100' : catData.balance >= 0 ? 'bg-green-50/50 border-green-100' : 'bg-red-50/50 border-red-100'}`}>
                  <p className="text-[10px] text-gray-600 font-semibold mb-1">잔액</p>
                  <p className={`text-[13px] font-bold truncate ${!catData ? 'text-gray-400' : catData.balance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {catData?.balance.toLocaleString() ?? '—'}
                  </p>
                </div>
              </div>
            </div>

            {/* 등록된 내역이 없으면 빈 표 대신 안내를 표시 */}
            {!catData || catData.items.length === 0 ? (
              <p className="p-4 text-center text-xs text-gray-500">아직 등록된 내역이 없어요.</p>
            ) : (
              <div className="p-4 space-y-0.5">
                <div className="flex justify-between items-center text-[10px] text-gray-400 font-semibold mb-2 px-1 text-center">
                  <span className="w-[70px]">항목</span>
                  <div className="flex gap-1 flex-1 justify-center">
                    <span className="flex-1">수입</span>
                    <span className="flex-1">지출</span>
                    <span className="flex-1">잔액</span>
                  </div>
                </div>
              
                {catData.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between items-center text-xs py-1.5 px-1 rounded hover:bg-gray-50 transition-colors text-center">
                    <span className="font-medium text-gray-700 w-[70px] whitespace-normal break-keep">{item.name.replace(/☑/g, '').trim()}</span>
                    <div className="flex gap-1 flex-1 justify-center font-medium">
                      <span className="text-blue-500 flex-1 whitespace-nowrap">{item.income === 0 ? '-' : item.income.toLocaleString()}</span>
                      <span className="text-red-500 flex-1 whitespace-nowrap">{item.expense === 0 ? '-' : item.expense.toLocaleString()}</span>
                      <span className={`flex-1 whitespace-nowrap ${item.balance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {item.balance === 0 ? '-' : item.balance.toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  // 월별 요약 뷰 렌더러
  const renderMonthlySummaryView = () => {
    const months = Array.from({length: 12}, (_, i) => (i + 1).toString());
    
    return (
      <div className="space-y-3">
        {months.map(m => {
          let totalIncome = 0;
          let totalExpense = 0;
          const monthData = data?.[m];
          
          if (monthData) {
            Object.values(monthData).forEach(cat => {
              totalIncome += cat.totalIncome;
              totalExpense += cat.totalExpense;
            });
          }
          
          const balance = totalIncome - totalExpense;
          const isSurplus = balance >= 0;
          const hasData = totalIncome > 0 || totalExpense > 0;
          const isMonthExpanded = expandedMonths.includes(m);

          return (
            <div key={m} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
              <div 
                className="p-4 flex items-center justify-between hover:bg-gray-50 transition-colors cursor-pointer"
                onClick={() => hasData && toggleMonth(m)}
              >
                <div className="flex items-center gap-3">
                  {/* 흑자/적자 시각적 마커 */}
                  <div className="relative flex h-3 w-3 shrink-0">
                    {hasData && (
                      <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-40 ${isSurplus ? 'bg-green-400' : 'bg-red-400'}`}></span>
                    )}
                    <span className={`relative inline-flex rounded-full h-3 w-3 ${
                      !hasData ? 'bg-gray-200' : (isSurplus ? 'bg-green-500' : 'bg-red-500')
                    }`}></span>
                  </div>
                  <span className="font-bold text-gray-800 text-[15px]">{m}월</span>
                </div>
                
                <div className="flex flex-col text-right gap-1 min-w-[120px]">
                  <div className="text-[12px] font-medium text-gray-500 flex justify-between gap-4">
                    <span>수입</span>
                    <span className="text-blue-500">{totalIncome === 0 ? '-' : totalIncome.toLocaleString()}</span>
                  </div>
                  <div className="text-[12px] font-medium text-gray-500 flex justify-between gap-4">
                    <span>지출</span>
                    <span className="text-red-500">{totalExpense === 0 ? '-' : totalExpense.toLocaleString()}</span>
                  </div>
                  <div className="border-t border-gray-100 my-0.5"></div>
                  <div className={`text-[13px] font-bold flex justify-between gap-4 ${!hasData ? 'text-gray-400' : (isSurplus ? 'text-green-600' : 'text-red-600')}`}>
                    <span className={!hasData ? 'text-gray-400' : 'text-gray-600'}>합계</span>
                    <span>{hasData && isSurplus ? '+' : ''}{balance === 0 ? '-' : balance.toLocaleString()}</span>
                  </div>
                </div>
              </div>
              
              {/* 1단계 아코디언 (대분류) */}
              {isMonthExpanded && monthData && (
                <div className="border-t border-gray-100 bg-gray-50/40">
                  {categoriesList.map(category => {
                    const catData = monthData[category];
                    if (!catData || (catData.totalIncome === 0 && catData.totalExpense === 0)) return null;
                    
                    const isSubExpanded = expandedSubCats.includes(`${m}-${category}`);
                    const catBalance = catData.balance;
                    
                    return (
                      <div key={category} className="border-b border-gray-100 last:border-0">
                        {/* 대분류 헤더 (클릭 시 세부 항목 토글) */}
                        <div 
                          className="px-4 py-3 flex items-center justify-between cursor-pointer hover:bg-gray-100 transition-colors"
                          onClick={() => toggleSubCat(m, category)}
                        >
                          <div className="flex items-center gap-2 w-[70px]">
                            <span className="text-[13px] font-bold text-gray-700 whitespace-normal break-keep text-center w-full">
                              {category === '교통비' && '🚗 '}
                              {category === '생활비' && '🛒 '}
                              {category === '예비비' && '💡 '}
                              {category}
                            </span>
                          </div>
                          <div className="flex gap-1 flex-1 justify-center text-center text-[12px] font-medium">
                            <span className="flex-1 text-blue-500 whitespace-nowrap">{catData.totalIncome === 0 ? '-' : catData.totalIncome.toLocaleString()}</span>
                            <span className="flex-1 text-red-500 whitespace-nowrap">{catData.totalExpense === 0 ? '-' : catData.totalExpense.toLocaleString()}</span>
                            <span className={`flex-1 font-bold whitespace-nowrap ${catBalance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                              {catBalance === 0 ? '-' : catBalance.toLocaleString()}
                            </span>
                          </div>
                        </div>

                        {/* 2단계 아코디언 (세부 항목 내역) */}
                        {isSubExpanded && (
                          <div className="px-4 pb-3 pt-1 bg-white">
                            <div className="flex justify-between items-center text-[10px] text-gray-400 font-semibold mb-1 px-1 text-center">
                              <span className="w-[70px]">세부 항목</span>
                              <div className="flex gap-1 flex-1 justify-center">
                                <span className="flex-1">수입</span>
                                <span className="flex-1">지출</span>
                                <span className="flex-1">잔액</span>
                              </div>
                            </div>
                            <div className="space-y-0.5">
                              {catData.items.map((item, idx) => (
                                <div key={idx} className="flex justify-between items-center text-[11px] py-1 px-1 rounded hover:bg-gray-50 transition-colors text-center">
                                  <span className="font-medium text-gray-600 w-[70px] whitespace-normal break-keep">
                                    <span className="text-gray-300 mr-1">└</span>
                                    {item.name.replace(/☑/g, '').trim()}
                                  </span>
                                  <div className="flex gap-1 flex-1 justify-center">
                                    <span className="text-blue-500/80 flex-1 whitespace-nowrap">{item.income === 0 ? '-' : item.income.toLocaleString()}</span>
                                    <span className="text-red-500/80 flex-1 whitespace-nowrap">{item.expense === 0 ? '-' : item.expense.toLocaleString()}</span>
                                    <span className={`flex-1 whitespace-nowrap ${item.balance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                      {item.balance === 0 ? '-' : item.balance.toLocaleString()}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="pb-24 bg-gray-50/30">
      <header className="sticky top-0 z-40 bg-[#f8f9fa]/90 backdrop-blur-md px-4 pt-8 pb-4 mb-4 border-b border-gray-100/80 flex flex-col gap-4 shadow-sm">
        <div className="flex justify-between items-end">
          <div>
            <h1 className="text-2xl font-bold text-text">내역 조회</h1>
            <p className="text-text-light text-sm mt-1">
              {viewMode === 'month' ? `${currentMonth}월 전체 요약` : viewMode === 'cumulative' ? `1월~${currentMonth}월 누적 결산` : viewMode === 'annual' ? '1월부터 12월까지의 전체 거래' : '연간 월별 지출 흐름'}
            </p>
          </div>
          <div className="flex gap-1">
            <YearSelect />
            {(viewMode === 'month' || viewMode === 'cumulative') && (
              <select aria-label="조회 월" className="rounded-xl border bg-white p-2 text-sm font-bold"
                value={currentMonth} onChange={e => setMonth(e.target.value)}>
                {Array.from({ length: 12 }, (_, i) => <option key={i} value={i+1}>{i+1}월</option>)}
              </select>
            )}
          </div>
        </div>

        {/* 뷰 모드 전환 탭 */}
        <div className="flex p-1 bg-gray-100 rounded-xl w-full">
          {(['month', 'cumulative', 'matrix', 'annual'] as ViewMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              className={`flex-1 py-2 text-sm font-bold rounded-lg transition-all duration-200 ${
                viewMode === mode 
                  ? 'bg-white text-gray-800 shadow-sm' 
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {mode === 'month' ? '월별' : mode === 'cumulative' ? '누적' : mode === 'annual' ? '연간 결산' : '월별 지출'}
            </button>
          ))}
        </div>
      </header>

      <div className="px-4">
        {viewMode === 'annual' && (
          <section className="mb-5 rounded-2xl bg-[#40583c] p-5 text-white shadow-sm">
            <h2 className="text-sm font-bold">{year}년 결산 · 수입 − 지출</h2>
            <p className="mt-1 text-2xl font-bold tabular-nums">{(totals.income - totals.expense).toLocaleString()}원</p>
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/30 pt-3 text-sm">
              <div><dt>총수입</dt><dd className="font-bold">{totals.income.toLocaleString()}원</dd></div>
              <div><dt>총지출</dt><dd className="font-bold">{totals.expense.toLocaleString()}원</dd></div>
            </dl>
            <p className="mt-3 text-xs text-white/80">정기 예산 입금은 수입에 포함됩니다. 전년도 잔액은 제외합니다.</p>
          </section>
        )}
        {viewMode === 'matrix' ? renderMonthlySummaryView() : renderCardsView()}
      </div>
    </div>
  );
}
