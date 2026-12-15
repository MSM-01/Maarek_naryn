import { useSettings, type Lang } from '../store/settings';
import { useI18n } from '../i18n/useI18n';

const LANGS: Lang[] = ['ru', 'ky', 'en', 'zh'];

export default function LanguageSwitcher() {
  const lang = useSettings((s) => s.lang);
  const setLang = useSettings((s) => s.setLang);
  const { t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('lang.switch')}
      className="flex h-10 items-center rounded-full border border-copper/40 bg-surface p-0.5"
    >
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={`h-8 whitespace-nowrap rounded-full px-1.5 text-[11px] font-extrabold uppercase transition ${
            lang === l ? 'bg-brand text-white shadow' : 'text-mute hover:text-ink'
          }`}
        >
          {l === 'zh' ? '中文' : l}
        </button>
      ))}
    </div>
  );
}
