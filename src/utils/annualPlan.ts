import type { Budget } from '../types';
import { normalizeCategoryLabel } from './categoryLabels.ts';
import { FIRST_YEAR } from './budgetYear.ts';

export const planCategories = ['교통비', '공과금', '생활비', '곳간', '남편 용돈', '아내 용돈', '예비비', '주거비'];
export const planKey = (year: number) => `dobam:plan:${year}`;

export interface BudgetPlan {
  items: Budget[];
  revision: number;
}

// Only transfer the budget itself. Never include bank details, IDs or transactions.
export function serializePlan(year: number, plan: BudgetPlan) {
  return JSON.stringify({
    year, revision: plan.revision,
    items: plan.items.map(({ category, subCategory, amount }) => ({ category, subCategory, amount }))
  });
}

export function parsePlan(year: number, raw: string): BudgetPlan {
  const plan = JSON.parse(raw);
  if (year <= FIRST_YEAR || plan?.year !== year || !Number.isSafeInteger(plan.revision)
    || plan.revision < 1 || !Array.isArray(plan.items) || !plan.items.length || plan.items.length > 200) {
    throw new Error('INVALID_PLAN');
  }
  const keys = new Set<string>();
  const items = plan.items.map((row: Budget) => {
    if (!planCategories.includes(row?.category) || typeof row.subCategory !== 'string'
      || !Number.isInteger(row.amount) || row.amount < 0 || row.amount > 2147483647) throw new Error('INVALID_PLAN');
    const subCategory = normalizeCategoryLabel(row.subCategory);
    const key = JSON.stringify([row.category, subCategory]);
    if (!subCategory || subCategory.length > 80 || keys.has(key)) throw new Error('INVALID_PLAN');
    keys.add(key);
    return { category: row.category, subCategory, amount: row.amount, bank: '', account: '' };
  });
  return { items, revision: plan.revision };
}

export function readPlan(year: number): BudgetPlan {
  const raw = localStorage.getItem(planKey(year));
  return raw === null ? { items: [], revision: 0 } : parsePlan(year, raw);
}

export function savePlan(year: number, plan: BudgetPlan) {
  if (plan.revision !== readPlan(year).revision) throw new Error('PLAN_CONFLICT');
  const revision = plan.revision + 1;
  const raw = serializePlan(year, { ...plan, revision });
  parsePlan(year, raw);
  localStorage.setItem(planKey(year), raw);
  return revision;
}
