import { supabase } from '../lib/supabase';
import { parsePlan, serializePlan, type BudgetPlan } from '../utils/annualPlan';
import { FIRST_YEAR } from '../utils/budgetYear';

// Public ledger identifier, not a credential. Both devices use the same
// single-household ledger without a login or a pairing step.
const SHARED_LEDGER = '00000000-0000-0000-0000-000000000000';

export async function getSharedPlan(year: number): Promise<BudgetPlan> {
  const { data, error } = await supabase.rpc('read_annual_plan', {
    p_year: year, p_code: SHARED_LEDGER
  });
  if (error || typeof data?.linked !== 'boolean') throw new Error('PLAN_READ_FAILED');
  return data.plan === null ? { items: [], revision: 0 } : parsePlan(year, JSON.stringify(data.plan));
}

export async function saveSharedPlan(year: number, plan: BudgetPlan) {
  if (year <= FIRST_YEAR || !Number.isSafeInteger(plan.revision) || plan.revision < 0) {
    throw new Error('INVALID_PLAN');
  }
  const raw = serializePlan(year, { items: plan.items, revision: plan.revision + 1 });
  parsePlan(year, raw);
  const { data, error } = await supabase.rpc('save_annual_plan', {
    p_code: SHARED_LEDGER, p_year: year, p_revision: plan.revision, p_items: JSON.parse(raw).items
  });
  if (error?.message === 'PLAN_CONFLICT') throw new Error('PLAN_CONFLICT');
  if (error || data !== plan.revision + 1) throw new Error('PLAN_SAVE_FAILED');
}
