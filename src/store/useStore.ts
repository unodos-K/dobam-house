import { create } from 'zustand';
import { currentYear } from '../utils/budgetYear';

interface AppState {
  balance: number;
  setBalance: (amount: number) => void;
}

export const useStore = create<AppState>((set) => ({
  balance: 0,
  setBalance: (amount) => set({ balance: amount }),
}));

export const useYear = create<{ year: number; setYear: (year: number) => void }>(set => ({
  year: currentYear(),
  setYear: year => set({ year })
}));
