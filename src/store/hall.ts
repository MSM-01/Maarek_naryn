import { create } from 'zustand';
import { apiRequest } from '../lib/api';
import { setTableInfo, type TableInfo } from '../lib/bookingRules';

interface HallState {
  tables: number[];
  info: Record<number, TableInfo>;
  loaded: boolean;
  load: () => Promise<void>;
}

/** Список столов зала (25 по умолчанию) и их названия / вместимость. */
export const useHall = create<HallState>((set, get) => ({
  tables: Array.from({ length: 25 }, (_, i) => i + 1),
  info: {},
  loaded: false,
  load: async () => {
    if (get().loaded) return;
    try {
      const data = await apiRequest<{ tables: number[]; info: Record<string, TableInfo> }>('/tables');
      const info: Record<number, TableInfo> = {};
      for (const [key, value] of Object.entries(data.info)) info[Number(key)] = value;
      setTableInfo(info);
      set({ tables: data.tables, info, loaded: true });
    } catch {
      /* без связи с сервером остаются столы по умолчанию */
    }
  },
}));
