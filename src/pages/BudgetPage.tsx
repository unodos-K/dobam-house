import { planCategories, readLegacyPlan, serializePlan } from '../utils/annualPlan';
import PlanEditor from '../components/PlanEditor';
import YearSelect from '../components/YearSelect';
import { useYear } from '../store/useStore';
import { FIRST_YEAR } from '../utils/budgetYear';
import { useCallback, useEffect, useState } from 'react';
import { type PieLabelRenderProps, type PieSectorDataItem, PieChart, Pie, Cell, ResponsiveContainer, Sector } from 'recharts';
import { Copy, ChevronDown, ChevronUp, Check } from 'lucide-react';
import { getPlan } from '../services/api';
import { Budget } from '../types';
import LoadingSpinner from '../components/LoadingSpinner';
import DataLoadError from '../components/DataLoadError';

// 기본 색상 팔레트
const COLORS = ['#f43f5e', '#fcd34d', '#3b82f6', '#10b981', '#8b5cf6', '#f97316', '#ec4899', '#14b8a6'];

interface GroupedBudget {
  category: string;
  bank: string;
  account: string;
  totalAmount: number;
  items: Budget[];
  color: string;
}

export default function BudgetPage() {
  const year = useYear(state => state.year);
  const [editing, setEditing] = useState(false);
  const [legacy] = useState(() => {
    if (year === FIRST_YEAR) return [];
    try { return readLegacyPlan(year).items; } catch { return null; }
  });
  const [revision, setRevision] = useState(0);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<string[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [lockedIndex, setLockedIndex] = useState(-1); // 클릭으로 고정된 인덱스

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const plan = await getPlan(year);
      setBudgets(plan.items);
      setRevision(plan.revision);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    if (editing) return;
    void loadData();
    if (year === FIRST_YEAR) return;
    const refresh = () => { if (!document.hidden) void loadData(); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [loadData, editing, year]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2500);
  };

  const handleCopy = async (e: React.MouseEvent, text: string) => {
    e.stopPropagation(); // 아코디언 토글 방지
    try {
      await navigator.clipboard.writeText(text.replace(/\D/g, ''));
      showToast('계좌번호가 복사되었습니다!');
    } catch (err) {
      console.error('Failed to copy text', err);
      showToast('복사에 실패했습니다.');
    }
  };

  const toggleCategory = (category: string) => {
    setExpandedCategories(prev => 
      prev.includes(category) 
        ? prev.filter(c => c !== category)
        : [...prev, category]
    );
  };

  const onPieEnter = (_: PieSectorDataItem, index: number) => {
    if (lockedIndex === -1) {
      setActiveIndex(index);
    }
  };

  const onPieLeave = () => {
    if (lockedIndex === -1) {
      setActiveIndex(-1);
    }
  };

  const onPieClick = (_: PieSectorDataItem, index: number, e: React.MouseEvent<SVGGraphicsElement>) => {
    if (e && e.stopPropagation) e.stopPropagation();
    setLockedIndex(index);
    setActiveIndex(index);
    
    // 클릭 시 해당 섹션의 토글(아코디언) 자동 열림
    const categoryName = chartData[index]?.name;
    if (categoryName) {
      setExpandedCategories(prev => {
        if (!prev.includes(categoryName)) return [...prev, categoryName];
        return prev;
      });
    }
  };

  const handleBackgroundClick = () => {
    setLockedIndex(-1);
    setActiveIndex(-1);
  };

  // 차트용 데이터 및 아코디언용 그룹화 가공
  // 1. 고정된 8개 카테고리 초기화

  
  const groupedData: GroupedBudget[] = planCategories.map(cat => ({
    category: cat,
    bank: '',
    account: '',
    totalAmount: 0,
    items: [],
    color: ''
  }));
  
  budgets.forEach(curr => {
    // 기존 헌금 데이터도 변경된 분류명으로 함께 집계합니다.
    const category = curr.category === '헌금' ? '곳간' : curr.category;
    const existing = groupedData.find(item => item.category === category);
    if (existing) {
      existing.totalAmount += curr.amount;
      existing.items.push(curr);
      if (curr.bank && !existing.bank) existing.bank = curr.bank;
      if (curr.account && !existing.account) existing.account = curr.account;
    } else {
      // 8개 항목에 속하지 않는 예외 카테고리가 있을 경우 추가 (안전 장치)
      groupedData.push({
        category,
        bank: curr.bank,
        account: curr.account,
        totalAmount: curr.amount,
        items: [curr],
        color: '' 
      });
    }
  });

  // 그룹 데이터에 색상 동기화 할당
  groupedData.forEach((group, idx) => {
    group.color = COLORS[idx % COLORS.length];
  });

  // 차트 데이터 구성
  const chartData = groupedData.map(group => ({
    name: group.category,
    value: group.totalAmount,
    color: group.color
  }));

  // 현재 락된 카테고리 이름
  const lockedCategoryName = lockedIndex !== -1 ? chartData[lockedIndex]?.name : null;

  // 탭 클릭 핸들러
  const onCategorySelect = (categoryName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const index = chartData.findIndex(c => c.name === categoryName);
    
    // 차트 인덱스 고정 (Pie 폭발 효과)
    if (index !== -1) {
      setLockedIndex(index);
      setActiveIndex(index);
    }
    
    // 카드 리스트 자동 열림
    setExpandedCategories(prev => {
      if (!prev.includes(categoryName)) return [...prev, categoryName];
      return prev;
    });
  };

  // 락된 항목이 가장 위로 오도록 정렬 (나머지는 원래 8개 배열 순서 유지)
  const sortedGroupedData = [...groupedData].sort((a, b) => {
    if (a.category === lockedCategoryName) return -1;
    if (b.category === lockedCategoryName) return 1;
    return 0;
  });

  // Recharts 사용자 정의 외곽 라벨 (지시선 포함)
  const renderCustomizedLabel = ({ cx, cy, midAngle = 0, outerRadius, name, percent = 0, value }: PieLabelRenderProps) => {
    // 값이 0인 항목은 지시선과 라벨을 렌더링하지 않음
    if (value === 0) return null;
    
    const RADIAN = Math.PI / 180;
    const radius = outerRadius + 20;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);

    return (
      <text 
        x={x} 
        y={y} 
        fill="#4b5563" 
        textAnchor={x > cx ? 'start' : 'end'} 
        dominantBaseline="central" 
        fontSize={11}
        fontWeight="600"
      >
        {`${name} (${(percent * 100).toFixed(0)}%)`}
      </text>
    );
  };

  // Hover 시 살짝 튀어나오는 커스텀 Active Shape
  const renderActiveShape = (props: PieSectorDataItem) => {
    const { cx, cy, innerRadius, outerRadius, startAngle, endAngle, fill, payload, value } = props;
    if (value === 0) return null;
    
    const isLocked = payload.name === chartData[lockedIndex]?.name;
    
    return (
      <Sector
        cx={cx}
        cy={cy}
        innerRadius={innerRadius}
        outerRadius={outerRadius + (isLocked ? 12 : 8)}
        startAngle={startAngle}
        endAngle={endAngle}
        fill={fill}
        style={isLocked ? { filter: 'drop-shadow(0px 2px 4px rgba(0,0,0,0.3))', transition: 'all 0.3s' } : { transition: 'all 0.3s' }}
      />
    );
  };

  if (loading) {
    return <LoadingSpinner text="예산 데이터를 불러오는 중..." />;
  }

  if (loadError) {
    return <DataLoadError onRetry={loadData} isRetrying={loading} />;
  }

  if (editing) {
    return <PlanEditor year={year} plan={{ items: budgets, revision }} legacy={legacy ?? []}
      onCancel={() => setEditing(false)}
      onSaved={() => {
        setEditing(false);
        showToast(`${year}년 예산을 저장했습니다.`);
      }} />;
  }

  const totalBudgetSum = groupedData.reduce((acc, curr) => acc + curr.totalAmount, 0);

  return (
    <div className="pb-20 bg-gray-50/30" onClick={handleBackgroundClick}>
      <header className="screen-head mb-4">
        <div className="flex justify-between items-end">
          <div>
            <h1 className="text-2xl font-bold text-gray-800">예산 관리</h1>
            <YearSelect />
          </div>
          <div className="text-right pb-0.5">
            <p className="text-[11px] font-bold text-gray-400 mb-0.5">월 예산 합계</p>
            <p className="text-[17px] font-extrabold text-[#748E63] leading-none tracking-tight">
              {totalBudgetSum.toLocaleString()}원
            </p>
            <p className="mt-1 text-xs text-gray-500">연간 {(totalBudgetSum * 12).toLocaleString()}원</p>
          </div>
        </div>
      </header>

      <div className="px-4">

      {year > FIRST_YEAR && (
        <div className="mb-4 space-y-2">
        <div className="flex items-center justify-between text-xs text-gray-600">
          <span>두 기기에서 함께 쓰는 공유 예산</span>
          <button onClick={() => void loadData()} className="p-2 font-bold text-primary">새로고침</button>
        </div>
        {legacy === null && <p role="alert" className="text-sm text-red-600">이 기기의 이전 예산을 읽지 못했습니다. 공유 예산은 정상적으로 조회했습니다.</p>}
        <button className="cta"
          onClick={() => setEditing(true)}>{year}년 예산 {revision ? '수정' : legacy?.length ? '확인 후 공유' : '편성'}</button>
        {revision > 0 && (
          <a className="block rounded-xl border bg-white p-2 text-center text-sm font-bold text-primary"
            href={`data:application/json;charset=utf-8,${encodeURIComponent(serializePlan(year, { items: budgets, revision }))}`}
            download={`dobam-budget-${year}.json`}>예산 파일 내보내기</a>
        )}
        </div>
      )}
      {!budgets.length ? (
        <p className="rounded-xl bg-white p-5 text-sm text-gray-600">{legacy?.length ? '이 기기에 이전 예산이 있습니다. 내용을 확인한 뒤 저장하면 공유됩니다.' : '아직 저장한 공유 예산이 없습니다. 전년도 항목을 불러오거나 직접 추가하세요.'}</p>
      ) : <>
      {/* 차트 영역 (플랫 스타일 Pie Chart) */}
      <div className="bg-white pt-4 pb-2 rounded-2xl shadow-sm border border-gray-50 mb-4 h-64 relative overflow-hidden">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              cx="50%"
              cy="50%"
              outerRadius={70}
              dataKey="value"
              paddingAngle={1}
              label={renderCustomizedLabel}
              labelLine={{ stroke: '#9ca3af', strokeWidth: 1 }}
              isAnimationActive={true}
              stroke="none"
              onClick={onPieClick}
              {...({
                activeIndex,
                activeShape: renderActiveShape,
                onMouseEnter: onPieEnter,
                onMouseLeave: onPieLeave
              })}
            >
              {chartData.map((entry, index) => (
                <Cell 
                  key={`cell-${index}`} 
                  fill={entry.color} 
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>

      {/* 8개 항 탭 (그리드 레이아웃 - 한 화면에 꽉 차게) */}
      <div className="grid grid-cols-4 gap-1.5 pb-2 mb-4">
        {planCategories.map(cat => {
          const isSelected = lockedCategoryName === cat;
          const groupItem = groupedData.find(g => g.category === cat);
          const color = groupItem?.color || '#cbd5e1'; 
          return (
            <button
              key={cat}
              onClick={(e) => onCategorySelect(cat, e)}
              className={`px-1 py-1.5 rounded-lg text-[10.5px] font-bold transition-all shadow-sm border whitespace-nowrap overflow-hidden text-ellipsis
                ${isSelected 
                  ? 'text-white shadow-md' 
                  : 'bg-white text-gray-600 border-gray-100 hover:bg-gray-50'
                }`}
              style={isSelected ? { backgroundColor: color, borderColor: color } : undefined}
            >
              {cat}
            </button>
          )
        })}
      </div>

      {/* 예산 테이블 리스트 (높이를 대폭 줄인 초슬림 아코디언 형태) */}
      <div className="space-y-2.5">
        {sortedGroupedData.map((group) => {
          const isExpanded = expandedCategories.includes(group.category);
          
          return (
            <div key={group.category} className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden transition-all">
              {/* 아코디언 헤더 (대분류 '항') - 1줄 배치로 공간 절약 */}
              <div
                role="button" tabIndex={0} aria-expanded={isExpanded}
                onKeyDown={e => {
                  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault(); toggleCategory(group.category);
                  }
                }}
                className="px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors"
                onClick={() => toggleCategory(group.category)}
              >
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-2 overflow-hidden">
                    {/* 색상 태그 */}
                    <span 
                      className="inline-flex items-center justify-center px-2 py-0.5 text-white text-[11px] font-bold rounded-md shrink-0"
                      style={{ backgroundColor: group.color }}
                    >
                      {group.category}
                    </span>
                    
                    {/* 은행/계좌 및 복사 버튼 (텍스트 줄임 적용) */}
                    <div className="flex items-center text-[11px] text-text-light whitespace-nowrap overflow-hidden">
                      <span className="truncate max-w-[80px] sm:max-w-[120px]">{group.bank} {group.account}</span>
                      {group.account && <button
                        onClick={(e) => handleCopy(e, group.account)}
                        className="ml-1 p-2 hover:text-primary transition-colors bg-gray-100 rounded-md flex items-center justify-center shrink-0"
                        aria-label="계좌 복사"
                      >
                        <Copy size={15} />
                      </button>}
                    </div>
                  </div>
                  
                  {/* 월 예산 합계 및 토글 화살표 */}
                  <div className="flex items-center gap-1.5 text-right shrink-0">
                    <span className="font-bold text-sm text-text">
                      {group.totalAmount.toLocaleString()}원
                    </span>
                    {isExpanded ? (
                      <ChevronUp size={16} className="text-text-light" />
                    ) : (
                      <ChevronDown size={16} className="text-text-light" />
                    )}
                  </div>
                </div>
              </div>

              {/* 아코디언 컨텐츠 (소분류 '목' 리스트) */}
              {isExpanded && (
                <div className="border-t border-gray-50 bg-gray-50/70 px-4 py-3 space-y-2">
                  {group.items.map((item, i) => (
                    <div key={i} className="flex justify-between items-center text-xs">
                      <div className="text-text font-medium flex items-center gap-2">
                        <div 
                          className="w-1.5 h-1.5 rounded-full" 
                          style={{ backgroundColor: group.color, opacity: 0.7 }}
                        ></div>
                        {item.subCategory}
                      </div>
                      <div className="text-text-light font-medium">
                        {item.amount.toLocaleString()}원
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      </>}

      {/* 토스트 알림 */}
      {toastMessage && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 bg-gray-800 text-white px-5 py-2.5 rounded-full text-sm shadow-xl z-50 flex items-center gap-2 transition-opacity duration-300">
          <Check size={16} className="text-green-400" />
          {toastMessage}
        </div>
      )}
      </div>
    </div>
  );
}
