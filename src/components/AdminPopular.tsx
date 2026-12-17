import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Flame, Plus, Save, X } from 'lucide-react';
import { apiRequest } from '../lib/api';

export interface PopularProduct {
  id: string;
  externalId?: string | null;
  nameRu: string;
  category: { nameRu: string };
  active: boolean;
}

interface PopularData {
  mode: 'auto' | 'manual';
  ids: string[];
  auto: string[];
}

const LIMIT = 5;
const menuId = (p: PopularProduct) => p.externalId ?? p.id;

/** Раздел «Популярное»: топ-5 блюд на сайте. Автоматически (по заказам) или вручную — администратор выбирает сам. */
export default function AdminPopular({ products }: { products: PopularProduct[] }) {
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');
  const [ids, setIds] = useState<string[]>([]);
  const [auto, setAuto] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await apiRequest<PopularData>('/admin/popular');
      setMode(d.mode);
      setIds(d.ids);
      setAuto(d.auto);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить популярное.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const byId = new Map(products.map((p) => [menuId(p), p]));
  const name = (id: string) => byId.get(id)?.nameRu ?? id;

  const save = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const d = await apiRequest<PopularData>('/admin/popular', { method: 'PUT', body: JSON.stringify({ mode, ids }) });
      setIds(d.ids);
      setAuto(d.auto);
      setNotice('Сохранено. На сайте раздел «Популярное» обновится в течение минуты.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить.');
    } finally {
      setBusy(false);
    }
  };

  const move = (index: number, delta: -1 | 1) => {
    const next = [...ids];
    const other = index + delta;
    if (other < 0 || other >= next.length) return;
    [next[index], next[other]] = [next[other], next[index]];
    setIds(next);
  };

  const q = query.trim().toLowerCase();
  const found = q
    ? products.filter((p) => p.active && !ids.includes(menuId(p)) && `${p.nameRu} ${p.category.nameRu}`.toLowerCase().includes(q)).slice(0, 8)
    : [];

  return (
    <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
      <h2 className="flex items-center gap-2 font-display text-xl">
        <Flame size={20} className="text-brand" /> Популярное (топ-5)
      </h2>
      <p className="mt-1 text-sm text-mute">Раздел в начале меню. Можно доверить выбор сайту или выбрать пять блюд самому.</p>
      {error && <p role="alert" className="mt-3 rounded-2xl bg-brand/10 px-4 py-3 text-sm font-semibold text-brand">{error}</p>}
      {notice && <p role="status" className="mt-3 rounded-2xl bg-green-500/10 px-4 py-3 text-sm font-semibold text-green-700">{notice}</p>}

      <div className="mt-4 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Как выбирать популярное">
        {(
          [
            ['auto', 'Автоматически', 'Пять самых заказываемых блюд за 30 дней (пока заказов мало — блюда со значком «Хит»).'],
            ['manual', 'Выбрать вручную', 'Вы сами выбираете до пяти блюд и их порядок.'],
          ] as const
        ).map(([id, title, hint]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={mode === id}
            onClick={() => setMode(id)}
            className={`rounded-2xl border-2 p-3 text-left transition ${mode === id ? 'border-brand bg-brand/10' : 'border-line bg-bg hover:border-brand'}`}
          >
            <span className="block font-extrabold">{title}</span>
            <span className="text-xs text-mute">{hint}</span>
          </button>
        ))}
      </div>

      {mode === 'auto' ? (
        <div className="mt-4">
          <p className="mb-2 text-sm font-bold">Сейчас в топе</p>
          {auto.length === 0 ? (
            <p className="text-sm text-mute">Пока нечего показать: нет заказов и блюд со значком «Хит». Отметьте «Хит» у блюд или выберите вручную.</p>
          ) : (
            <ol className="space-y-1.5">
              {auto.map((id, i) => (
                <li key={id} className="rounded-xl bg-bg px-3 py-2 text-sm font-semibold">
                  <span className="mr-2 text-mute">{i + 1}.</span>
                  {name(id)}
                </li>
              ))}
            </ol>
          )}
        </div>
      ) : (
        <div className="mt-4">
          <p className="mb-2 text-sm font-bold">
            Выбрано: {ids.length} из {LIMIT}
          </p>
          <ol className="space-y-1.5">
            {ids.map((id, i) => (
              <li key={id} className="flex items-center gap-2 rounded-xl bg-bg px-3 py-2 text-sm font-semibold">
                <span className="text-mute">{i + 1}.</span>
                <span className="min-w-0 flex-1 truncate">{name(id)}</span>
                <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="icon-btn !h-9 !w-9 disabled:opacity-30" aria-label="Выше">
                  <ArrowUp size={16} />
                </button>
                <button type="button" disabled={i === ids.length - 1} onClick={() => move(i, 1)} className="icon-btn !h-9 !w-9 disabled:opacity-30" aria-label="Ниже">
                  <ArrowDown size={16} />
                </button>
                <button type="button" onClick={() => setIds(ids.filter((x) => x !== id))} className="icon-btn !h-9 !w-9 text-brand" aria-label={`Убрать ${name(id)}`}>
                  <X size={16} />
                </button>
              </li>
            ))}
          </ol>
          {ids.length < LIMIT && (
            <div className="mt-3">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Найти блюдо, чтобы добавить…"
                className="admin-input"
              />
              {found.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {found.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setIds([...ids, menuId(p)]);
                          setQuery('');
                        }}
                        className="flex w-full items-center gap-2 rounded-xl bg-bg px-3 py-2 text-left text-sm hover:bg-line"
                      >
                        <Plus size={16} className="text-brand" />
                        <span className="font-semibold">{p.nameRu}</span>
                        <span className="text-mute">· {p.category.nameRu}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      <button type="button" disabled={busy || (mode === 'manual' && ids.length === 0)} onClick={() => void save()} className="btn-primary mt-5 w-full sm:w-auto">
        <Save size={18} />
        Сохранить
      </button>
    </section>
  );
}
