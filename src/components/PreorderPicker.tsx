import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, Search, X } from 'lucide-react';
import { resolveDish } from '../lib/dishKey';
import ProductImage from './ProductImage';
import { useMenuStore } from '../store/menu';
import { useI18n } from '../i18n/useI18n';

interface Props {
  qty: Record<string, number>;
  onChange: (qty: Record<string, number>) => void;
  onClose: () => void;
}

/** Окно выбора блюд для предзаказа к брони. */
export default function PreorderPicker({ qty, onChange, onClose }: Props) {
  const { t, tr, money } = useI18n();
  const categories = useMenuStore((s) => s.categories);
  const products = useMenuStore((s) => s.products);
  const visible = categories.filter((c) => products.some((p) => p.category === c.id));
  const [active, setActive] = useState(visible[0]?.id ?? '');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const shown = q
    ? products.filter((p) => [p.name.ru, p.name.ky, p.name.en, p.name.zh].some((s) => (s ?? '').toLowerCase().includes(q)))
    : products.filter((p) => p.category === (active || visible[0]?.id));

  const total = useMemo(
    () => Object.entries(qty).reduce((sum, [id, n]) => sum + n * resolveDish(products, id).price, 0),
    [qty, products],
  );
  const count = Object.values(qty).reduce((a, b) => a + b, 0);

  const change = (id: string, delta: number) => {
    const next = Math.max(0, Math.min(99, (qty[id] ?? 0) + delta));
    const copy = { ...qty };
    if (next === 0) delete copy[id];
    else copy[id] = next;
    onChange(copy);
  };

  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col bg-bg" role="dialog" aria-modal="true">
      <header className="flex items-center gap-3 border-b border-copper/40 px-4 py-3">
        <h2 className="min-w-0 flex-1 truncate font-display text-lg font-bold">{t('booking.pickerTitle')}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('booking.pickerClose')}>
          <X size={20} />
        </button>
      </header>

      <div className="px-4 pt-3">
        <label className="relative block">
          <span className="sr-only">{t('booking.pickerSearch')}</span>
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('booking.pickerSearch')}
            className="h-11 w-full rounded-xl border border-copper/50 bg-surface pl-10 pr-3 outline-none focus:border-brand [&::-webkit-search-cancel-button]:hidden"
          />
        </label>
      </div>

      {!q && (
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto border-b border-copper/30 px-4 pb-2" role="tablist">
          {visible.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={(active || visible[0]?.id) === c.id}
              onClick={() => setActive(c.id)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-bold ${(active || visible[0]?.id) === c.id ? 'border-brand bg-brand text-white' : 'border-copper/50 bg-surface text-mute'}`}
            >
              {tr(c.name)}
            </button>
          ))}
        </div>
      )}

      <ul className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {shown.length === 0 && <li className="py-8 text-center text-mute">{t('search.empty')}</li>}
        {shown.map((p) => {
          const off = p.available === false;
          const rows = p.variants?.length
            ? p.variants.map((v) => ({ key: `${p.id}~${v.id}`, title: `${tr(p.name)} · ${tr(v.name)}`, price: v.price }))
            : [{ key: p.id, title: tr(p.name), price: p.price }];
          return rows.map((row) => {
            const n = qty[row.key] ?? 0;
            return (
              <li key={row.key} className="menu-card flex items-center gap-3 p-2.5">
                <ProductImage src={p.image} alt="" className="h-16 w-16 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 font-bold leading-snug">{row.title}</p>
                  <p className="text-sm font-extrabold text-copper-dark dark:text-copper">{money(row.price)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {n > 0 && (
                    <>
                      <button type="button" aria-label="−" onClick={() => change(row.key, -1)} className="flex h-9 w-9 items-center justify-center rounded-full border border-copper/50 bg-bg">
                        <Minus size={16} />
                      </button>
                      <span className="w-6 text-center font-extrabold tabular-nums">{n}</span>
                    </>
                  )}
                  <button
                    type="button"
                    aria-label="+"
                    disabled={off || n >= 99}
                    onClick={() => change(row.key, 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-brand text-white disabled:opacity-40"
                  >
                    <Plus size={16} />
                  </button>
                </div>
              </li>
            );
          });
        })}
      </ul>

      <footer className="flex items-center gap-3 border-t border-copper/40 bg-surface px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        <p className="min-w-0 flex-1 text-sm">
          <span className="text-mute">{count}</span>
          <span className="block text-lg font-extrabold">{money(total)}</span>
        </p>
        <button type="button" onClick={onClose} className="btn-primary !min-h-12 !px-8">
          {t('booking.pickerDone')}
        </button>
      </footer>
    </div>,
    document.body,
  );
}
