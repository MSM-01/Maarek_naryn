import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw, Save } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { CARD_STYLES, FONTS, HOME_VIEWS, THEMES, contrast, themeById, type CardStyle, type HomeView } from '../lib/themes';
import { DEFAULT_APPEARANCE, applyAppearance, cacheAppearance, useAppearance, type Appearance } from '../store/appearance';

/** Вкладка «Вид»: темы, цвета, шрифт, вид карточек и главной. Предпросмотр — сразу на этой странице. */
export default function AdminAppearance() {
  const saved = useAppearance((s) => s.appearance);
  const preview = useAppearance((s) => s.preview);
  const [draft, setDraft] = useState<Appearance>(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const savedRef = useRef(saved);
  savedRef.current = saved;

  // Загружаем сохранённый вид с сервера, чтобы не опираться на кэш телефона.
  useEffect(() => {
    apiRequest<Appearance>('/appearance')
      .then((a) => setDraft({ ...DEFAULT_APPEARANCE, ...a }))
      .catch(() => undefined);
    // При уходе со вкладки возвращаем сохранённый вид (несохранённый предпросмотр не остаётся).
    return () => applyAppearance(savedRef.current);
  }, []);

  const change = (patch: Partial<Appearance>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    setNotice('');
    preview(next);
  };

  const theme = themeById(draft.theme);
  const primary = draft.primary ?? theme.brand;
  const accent = draft.accent ?? theme.copper;
  const lowPrimary = contrast(primary, '#FFFFFF') < 3;
  const lowAccent = contrast(accent, theme.dark ? theme.bg : theme.surface) < 2.2;

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await apiRequest<Appearance>('/admin/appearance', { method: 'PUT', body: JSON.stringify(draft) });
      cacheAppearance(result);
      preview(result);
      setDraft(result);
      setNotice('Вид сохранён. Гости увидят его при следующем открытии сайта.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить вид.');
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!window.confirm('Сбросить вид на стандартный (светлая тема, исходные цвета и шрифт)?')) return;
    setBusy(true);
    setError('');
    try {
      const result = await apiRequest<Appearance>('/admin/appearance', { method: 'DELETE' });
      cacheAppearance(result);
      preview(result);
      setDraft(result);
      setNotice('Вид сброшен на стандартный.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сбросить вид.');
    } finally {
      setBusy(false);
    }
  };

  const groups = [
    ['Общие', THEMES.filter((x) => x.group === 'general')],
    ['По кухне', THEMES.filter((x) => x.group === 'cuisine')],
  ] as const;

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 font-semibold text-brand">{error}</p>}
      {notice && <p role="status" className="rounded-2xl bg-green-500/10 px-4 py-3 font-semibold text-green-700">{notice}</p>}

      <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="font-display text-xl">Тема</h2>
        <p className="mt-1 text-sm text-mute">Нажмите на тему — сайт сразу перекрасится. Чтобы гости увидели, нажмите «Сохранить» внизу.</p>
        {groups.map(([title, list]) => (
          <div key={title} className="mt-4">
            <p className="mb-2 text-sm font-bold">{title}</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {list.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => change({ theme: x.id })}
                  aria-pressed={draft.theme === x.id}
                  className={`overflow-hidden rounded-2xl border-2 text-left transition ${draft.theme === x.id ? 'border-brand ring-2 ring-brand/40' : 'border-line'}`}
                >
                  <span className="flex h-10" style={{ background: x.bg }}>
                    <span className="h-full w-1/3" style={{ background: x.brand }} />
                    <span className="h-full w-1/3" style={{ background: x.copper }} />
                    <span className="h-full w-1/3" style={{ background: x.surface }} />
                  </span>
                  <span className="block px-2 py-1.5 text-xs font-bold">{x.label}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="font-display text-xl">Цвета и шрифт</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <ColorField label="Главный цвет (кнопки, корзина)" value={draft.primary} fallback={theme.brand} onChange={(v) => change({ primary: v })} />
          <ColorField label="Акцентный цвет (рамки, цены)" value={draft.accent} fallback={theme.copper} onChange={(v) => change({ accent: v })} />
        </div>
        {(lowPrimary || lowAccent) && (
          <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-amber-500/15 px-3 py-2 text-sm font-semibold text-amber-800">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            {lowPrimary
              ? 'Главный цвет слишком светлый: белый текст на кнопках будет плохо читаться. Выберите тёмнее.'
              : 'Акцентный цвет почти сливается с фоном: рамки и цены будут плохо видны. Выберите контрастнее.'}
          </p>
        )}
        <label className="admin-label mt-4 max-w-sm">
          Шрифт
          <select value={draft.font} onChange={(e) => change({ font: e.target.value })} className="admin-input">
            {FONTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="font-display text-xl">Вид меню</h2>
        <p className="mb-2 mt-4 text-sm font-bold">Карточки блюд</p>
        <div className="flex flex-wrap gap-2">
          {CARD_STYLES.map((c) => (
            <Choice key={c.id} active={draft.cardStyle === c.id} onClick={() => change({ cardStyle: c.id as CardStyle })}>
              {c.label}
            </Choice>
          ))}
        </div>
        <p className="mb-2 mt-5 text-sm font-bold">Главная страница</p>
        <div className="flex flex-wrap gap-2">
          {HOME_VIEWS.map((v) => (
            <Choice key={v.id} active={draft.homeView === v.id} onClick={() => change({ homeView: v.id as HomeView })}>
              {v.label}
            </Choice>
          ))}
        </div>
        <p className="mt-2 text-xs text-mute">Гость всё равно может переключить вид кнопками «Карточки / Книжка / Список» на главной.</p>
      </section>

      <div className="sticky bottom-3 z-10 flex gap-2 rounded-2xl border border-line bg-bg/95 p-3 shadow-lg backdrop-blur">
        <button type="button" disabled={busy} onClick={() => void save()} className="btn-primary flex-1">
          <Save size={18} />
          Сохранить
        </button>
        <button type="button" disabled={busy} onClick={() => void reset()} className="btn-secondary">
          <RotateCcw size={18} />
          Сбросить на стандартный
        </button>
      </div>
    </div>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-11 rounded-xl border-2 px-4 text-sm font-bold transition ${active ? 'border-brand bg-brand text-white' : 'border-line bg-bg hover:border-brand'}`}
    >
      {children}
    </button>
  );
}

function ColorField({ label, value, fallback, onChange }: { label: string; value: string | null; fallback: string; onChange: (v: string | null) => void }) {
  return (
    <div className="admin-label">
      {label}
      <div className="flex items-center gap-3">
        <input type="color" value={value ?? fallback} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-12 w-16 cursor-pointer rounded-xl border border-line bg-bg p-1" aria-label={label} />
        <span className="font-mono text-sm font-semibold">{(value ?? fallback).toUpperCase()}</span>
        {value && (
          <button type="button" onClick={() => onChange(null)} className="text-sm font-bold text-mute hover:text-brand">
            Как в теме
          </button>
        )}
      </div>
    </div>
  );
}
