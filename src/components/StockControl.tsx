import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';

export interface StockState {
  available: boolean;
  stock: number | null;
}

interface Props extends StockState {
  productId: string;
  /** Чей это маршрут: администратора или официанта. */
  scope: 'admin' | 'waiter';
  onChange: (next: StockState) => void;
  onError?: (message: string) => void;
}

/** Текст состояния: «В наличии», «Осталось 5», «Нет в наличии». */
export function stockLabel({ available, stock }: StockState): string {
  if (stock != null) return stock > 0 ? `Осталось ${stock}` : 'Закончилось';
  return available ? 'В наличии' : 'Нет в наличии';
}

/** Три состояния блюда: есть / осталось N / нет. Меняют администратор и официанты. */
export default function StockControl({ productId, scope, available, stock, onChange, onError }: Props) {
  const [count, setCount] = useState(stock != null ? String(stock) : '');
  const [busy, setBusy] = useState(false);
  useEffect(() => setCount(stock != null ? String(stock) : ''), [stock]);

  const mode = stock != null ? 'count' : available ? 'in' : 'out';

  const send = async (body: { mode: 'in' | 'out' } | { mode: 'count'; count: number }) => {
    setBusy(true);
    try {
      const res = await apiRequest<StockState>(`/${scope}/products/${productId}/stock`, { method: 'PATCH', body: JSON.stringify(body) });
      onChange({ available: res.available, stock: res.stock });
    } catch (e) {
      onError?.(e instanceof Error ? e.message : 'Не удалось изменить наличие.');
    } finally {
      setBusy(false);
    }
  };

  const pill = (active: boolean, tone: 'ok' | 'off') =>
    `min-h-10 rounded-xl border px-3 text-sm font-extrabold transition disabled:opacity-50 ${
      active
        ? tone === 'ok'
          ? 'border-green-600 bg-green-600 text-white'
          : 'border-brand bg-brand text-white'
        : 'border-copper/50 bg-surface text-ink'
    }`;
  const parsed = Number(count);
  const valid = count.trim() !== '' && Number.isInteger(parsed) && parsed >= 0 && parsed <= 9999;

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Наличие блюда">
      <button type="button" disabled={busy} onClick={() => void send({ mode: 'in' })} className={pill(mode === 'in', 'ok')}>
        Есть
      </button>
      <span className={`flex items-center gap-1 rounded-xl border p-0.5 ${mode === 'count' ? 'border-amber-500 bg-amber-400/20' : 'border-copper/50 bg-surface'}`}>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={9999}
          value={count}
          onChange={(e) => setCount(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && valid && void send({ mode: 'count', count: parsed })}
          placeholder="Осталось"
          aria-label="Сколько осталось"
          className="h-9 w-24 rounded-lg bg-transparent px-2 text-sm font-bold outline-none"
        />
        <button
          type="button"
          disabled={busy || !valid}
          onClick={() => void send({ mode: 'count', count: parsed })}
          className="min-h-9 rounded-lg bg-ink px-3 text-sm font-extrabold text-bg disabled:opacity-40"
        >
          OK
        </button>
      </span>
      <button type="button" disabled={busy} onClick={() => void send({ mode: 'out' })} className={pill(mode === 'out', 'off')}>
        Нет
      </button>
    </div>
  );
}
