import { create } from 'zustand';
import type { DraftRow } from '../utils/ledger';

interface Draft { rows: DraftRow[]; month: string }

// Keep drafts across tab changes in memory only, separate from saved transactions.
export const useEntryDrafts = create<{
  drafts: Record<string, Draft | undefined>;
  put: (key: string, draft: Draft | undefined) => void;
}>(set => ({
  drafts: {},
  put: (key, draft) => set(state => ({ drafts: { ...state.drafts, [key]: draft } }))
}));
