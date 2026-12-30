import { getSharedPlan } from './sharedPlans';
import { type BudgetPlan } from '../utils/annualPlan';
import { FIRST_YEAR } from '../utils/budgetYear';
import { supabase } from '../lib/supabase';
import { normalizeCategoryFields, normalizeCategoryLabel } from '../utils/categoryLabels';
import { Transaction, Budget, DashboardData, BudgetOneClickStatus, IncomeInsert, ExpenseInsert, TransactionType } from '../types';

// 환경 변수로 Mock 사용 여부 강제 제어 가능
const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

const MOCK_STORAGE_KEY = 'dobam_transactions_mock';

// LocalStorage를 활용한 Mock 데이터 초기화
const getMockData = (): Transaction[] => {
  const data = localStorage.getItem(MOCK_STORAGE_KEY);
  if (data) return JSON.parse(data);
  return [];
};

const saveMockData = (data: Transaction[]) => {
  localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(data));
};

const mockBudgets: Budget[] = [
  { category: '고정지출', bank: '신한은행', account: '110-123-456789', subCategory: '관리비', amount: 150000 },
  { category: '고정지출', bank: '신한은행', account: '110-123-456789', subCategory: '통신비', amount: 100000 },
  { category: '변동지출', bank: '국민은행', account: '942302-01-123456', subCategory: '식비', amount: 600000 },
  { category: '변동지출', bank: '국민은행', account: '942302-01-123456', subCategory: '교통비', amount: 120000 },
  { category: '도밤이', bank: '카카오뱅크', account: '3333-01-1234567', subCategory: '사료/간식', amount: 80000 },
  { category: '도밤이', bank: '카카오뱅크', account: '3333-01-1234567', subCategory: '병원비', amount: 50000 },
];

const legacyBudgets = async (): Promise<Budget[]> => {
  if (USE_MOCK) return mockBudgets;

  try {
    const { data, error } = await supabase.from('budgets').select('*');
    if (error) throw error;
    
    // 마이그레이션 중복 방지를 위한 데이터 덮어쓰기(Deduplication) 로직
    const uniqueBudgetsMap = new Map();
    data.map(normalizeCategoryFields).forEach(item => {
      const key = `${item.category}-${item.subCategory}`;
      if (!uniqueBudgetsMap.has(key)) {
        uniqueBudgetsMap.set(key, item);
      }
    });
    
    return Array.from(uniqueBudgetsMap.values()) as Budget[];
  } catch (error) {
    console.error('API Error (getBudgets):', error);
    throw error;
  }
};

export async function getPlan(year: number): Promise<BudgetPlan> {
  if (year === FIRST_YEAR) return { items: await legacyBudgets(), revision: 0 };
  const data = await getSharedPlan(year);
  if (!data.items.length) return data;

  // Keep bank details in the original table, never in the editable plan.
  const accounts = await legacyBudgets();
  const items = data.items.map(row => {
    const account = accounts.find(a => (a.category === '헌금' ? '곳간' : a.category) === row.category);
    return { ...normalizeCategoryFields(row), bank: account?.bank || '', account: account?.account || '' };
  });
  return { items, revision: data.revision };
}

export const getBudgets = async (year: number) => (await getPlan(year)).items;

// All legacy records belong to the 2026 ledger, including one malformed historical date.
const startOfYear = (year: number) => year === FIRST_YEAR ? '0001-01-01' : `${year}-01-01`;
const endOfYear = (year: number) => `${year + 1}-01-01`;

async function readYear(table: 'incomes' | 'expenses', year: number) {
  const rows = [];
  const pageSize = 500;
  for (;;) {
    const { data, error, count } = await supabase.from(table).select('*', { count: 'exact' })
      .gte('date', startOfYear(year)).lt('date', endOfYear(year)).order('id').range(rows.length, rows.length + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (!data.length || rows.length >= (count ?? Infinity)) return rows;
  }
}

export const getTransactions = async (year: number): Promise<Transaction[]> => {
  if (USE_MOCK) return getMockData().filter(t => Number(t.date.slice(0, 4)) === year);

  try {
    const [expenses, incomes] = await Promise.all([readYear('expenses', year), readYear('incomes', year)]);

    const formattedExpenses = (expenses || []).map(e => ({
      ...normalizeCategoryFields(e),
      type: '지출' as const,
      subCategory: normalizeCategoryLabel(e.subCategory),
      content: e.memo || '' // Ensure content exists
    }));

    const formattedIncomes = (incomes || []).map(i => ({
      ...normalizeCategoryFields(i),
      type: '수입' as const,
      subCategory: normalizeCategoryLabel(i.subCategory),
      content: i.memo || '' // Ensure content exists
    }));

    const allTransactions = [...formattedExpenses, ...formattedIncomes];
    allTransactions.sort((a, b) => {
      const dateDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
      if (dateDiff !== 0) return dateDiff;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });

    return allTransactions as unknown as Transaction[];
  } catch (error) {
    console.error('API Error (getTransactions):', error);
    throw error;
  }
};

export const appendIncome = async (dataArray: IncomeInsert[]) => {
  if (USE_MOCK) return;

  try {
    const { error } = await supabase.from('incomes').insert(dataArray.map(normalizeCategoryFields));
    if (error) throw error;
  } catch (error) {
    console.error('API Error (appendIncome):', error);
    throw error;
  }
};

const createBatchId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  throw new Error('이 환경에서는 안전한 원클릭 batch ID를 생성할 수 없습니다.');
};

export const getBudgetOneClickStatus = async (year: number, month: string, category: string): Promise<BudgetOneClickStatus> => {
  if (USE_MOCK) {
    const rows = (await getTransactions(year)).filter(t => t.type === '수입' && (t.month || String(Number(t.date.slice(5, 7)))) === month && t.category === category);
    const active = rows.find(t => t.source === 'budget_one_click' && t.batch_id);
    return { activeBatchId: active?.batch_id || null, legacyUnmanaged: false };
  }

  try {
    const { data, error } = await supabase
      .from('incomes')
      .select('batch_id, amount, memo, source')
      .gte('date', startOfYear(year)).lt('date', endOfYear(year))
      .eq('month', month)
      .eq('category', normalizeCategoryLabel(category))
      .eq('source', 'budget_one_click');
    if (error) throw error;

    const activeBatch = (data || []).find(row => row.batch_id);
    const hasLegacyPositive = (data || []).some(row => !row.batch_id && Number(row.amount) > 0 && row.memo === '정기 예산 원클릭');
    const hasLegacyCancel = (data || []).some(row => !row.batch_id && Number(row.amount) < 0 && row.memo === '정기 예산 원클릭 (취소)');
    return {
      activeBatchId: activeBatch?.batch_id || null,
      legacyUnmanaged: !activeBatch && hasLegacyPositive && !hasLegacyCancel
    };
  } catch (error) {
    console.error('API Error (getBudgetOneClickStatus):', error);
    throw error;
  }
};

export const createBudgetOneClick = async (input: Omit<IncomeInsert, 'source' | 'batch_id' | 'subCategory' | 'amount'>, confirmed?: Budget[]) => {
  const year = Number(input.date.slice(0, 4));
  const category = normalizeCategoryLabel(input.category);
  const slot = ['교통비', '생활비', '예비비'].indexOf(category);
  if (slot < 0 || !/^(?:[1-9]|1[0-2])$/.test(input.month) || !Number.isInteger(year) || year < FIRST_YEAR) {
    throw new Error('잘못된 연도 또는 입금 항목입니다.');
  }
  const status = await getBudgetOneClickStatus(year, input.month, category);
  if (status.activeBatchId || status.legacyUnmanaged) throw new Error('활성 원클릭 입금이 이미 존재합니다.');
  const batchId = createBatchId();
  const budgets = (await getBudgets(year)).filter(b => b.category === category && b.amount > 0);
  if (confirmed) {
    const amounts = (items: Budget[]) => JSON.stringify(items.filter(b => b.amount > 0).map(b => [b.subCategory, b.amount]));
    if (amounts(confirmed) !== amounts(budgets)) throw new Error('PLAN_CHANGED');
  }
  if (!budgets.length) throw new Error('저장된 입금 예산이 없습니다.');

  // The legacy RPC checks month only. Reserve one unique primary key per ledger slot
  // so simultaneous requests for the same year/month/category cannot both commit.
  const slotId = `dbab0000-0000-8000-8000-${year}${input.month.padStart(2, '0')}00000${slot}`;
  const rows = budgets.map((b, index) => ({
    ...input, category, subCategory: b.subCategory, amount: b.amount,
    id: index === 0 ? slotId : createBatchId(), source: 'budget_one_click' as const, batch_id: batchId
  }));
  if (USE_MOCK) {
    saveMockData([...getMockData(), ...rows.map(row => ({ ...row, type: '수입' as const, content: row.memo }))]);
  } else {
    const { error } = await supabase.from('incomes').insert(rows);
    if (error) throw error;
  }
  return batchId;
};

export const cancelBudgetOneClick = async (batchId: string | null) => {
  if (!batchId) throw new Error('기존 원클릭 기록은 batch 식별자가 없어 자동 취소할 수 없습니다.');
  if (USE_MOCK) {
    saveMockData(getMockData().filter(t => t.batch_id !== batchId));
    return;
  }

  try {
    const { error } = await supabase.rpc('cancel_budget_one_click', { p_batch_id: batchId });
    if (error) throw error;
  } catch (error) {
    console.error('API Error (cancelBudgetOneClick):', error);
    throw error;
  }
};

export const appendExpense = async (dataArray: ExpenseInsert[]) => {
  if (USE_MOCK) return;

  try {
    const { error } = await supabase.from('expenses').insert(dataArray.map(normalizeCategoryFields));
    if (error) throw error;
  } catch (error) {
    console.error('API Error (appendExpense):', error);
    throw error;
  }
};

export const deleteTransaction = async (id: string, type: TransactionType) => {
  if (USE_MOCK) {
    const current = getMockData();
    const transaction = current.find(t => t.id === id && t.type === type);
    if (transaction?.source === 'budget_one_click') {
      throw new Error('원클릭 예산은 batch 취소로만 삭제할 수 있습니다.');
    }
    const found = Boolean(transaction);
    if (!found) throw new Error('삭제할 거래를 찾을 수 없습니다.');
    const data = current.filter(t => !(t.id === id && t.type === type));
    saveMockData(data);
    return id;
  }
  
  try {
    const table = type === '지출' ? 'expenses' : 'incomes';
    if (type === '수입') {
      const { data: income, error: lookupError } = await supabase
        .from('incomes')
        .select('source, batch_id')
        .eq('id', id)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (income?.source === 'budget_one_click') {
        throw new Error('원클릭 예산은 batch 취소로만 삭제할 수 있습니다.');
      }
    }
    const { data, error } = await supabase.from(table).delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('삭제할 거래를 찾을 수 없습니다.');
    return id;
  } catch (error) {
    console.error('API Error (deleteTransaction):', error);
    throw error;
  }
};

export const updateTransaction = async (input: Transaction) => {
  const transaction = normalizeCategoryFields(input);
  if (USE_MOCK) {
    const data = getMockData().map(t => t.id === transaction.id ? transaction : t);
    saveMockData(data);
    return transaction;
  }
  
  try {
    const { id, type } = transaction;
    const table = type === '지출' ? 'expenses' : 'incomes';
    const updateData = type === '지출'
      ? { date: transaction.date, category: transaction.category, subCategory: transaction.subCategory, amount: transaction.amount, memo: transaction.memo || '' }
      : { date: transaction.date, category: transaction.category, subCategory: transaction.subCategory, amount: transaction.amount, memo: transaction.memo || '', source: transaction.source || 'manual', batch_id: transaction.batch_id || null };

    const updateQuery = supabase.from(table).update(updateData).eq('id', id);
    const { data: updatedRows, error } = type === '수입'
      ? await updateQuery.neq('source', 'budget_one_click').select('id')
      : await updateQuery.select('id');
    if (error) throw error;
    if (!updatedRows || updatedRows.length === 0) throw new Error('수정할 수 없는 거래입니다.');
    
    return transaction;
  } catch (error) {
    console.error('API Error (updateTransaction):', error);
    throw error;
  }
};

export const getDashboard = async (year: number): Promise<DashboardData> => {
  try {
    const all = await getTransactions(year);
    const dashboard: DashboardData = {};

    all.forEach(t => {
      // Use DB month or fallback to parsed date month
      let month = t.month ? t.month.toString() : '';
      if (!month && t.date) {
        month = parseInt(t.date.split('-')[1]).toString();
      }
      if (!month) return; // skip if no month

      // Helper function to update a specific month key in dashboard
      const updateDashboardForMonth = (mKey: string) => {
        if (!dashboard[mKey]) dashboard[mKey] = {};

        if (!dashboard[mKey][t.category]) {
          dashboard[mKey][t.category] = {
            totalIncome: 0,
            totalExpense: 0,
            balance: 0,
            items: []
          };
        }

        const catData = dashboard[mKey][t.category];
        const subCatName = t.subCategory || '기타';
        let subItem = catData.items.find(item => item.name === subCatName);
        if (!subItem) {
          subItem = { name: subCatName, income: 0, expense: 0, balance: 0 };
          catData.items.push(subItem);
        }

        if (t.type === '수입') {
          catData.totalIncome += t.amount;
          subItem.income += t.amount;
        } else {
          catData.totalExpense += t.amount;
          subItem.expense += t.amount;
        }

        catData.balance = catData.totalIncome - catData.totalExpense;
        subItem.balance = subItem.income - subItem.expense;
      };

      updateDashboardForMonth(month);
      updateDashboardForMonth('all'); // Add cumulative balance
    });

    return dashboard;
  } catch (error) {
    console.error('API Error (getDashboard):', error);
    throw error;
  }
};
