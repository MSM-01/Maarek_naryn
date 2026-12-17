import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const DISMISS_KEY = 'install-dismissed';
const TEXT = {
  ru: { title: 'Установить меню на телефон', btn: 'Установить', ios: 'Нажмите «Поделиться» и выберите «На экран Домой»' },
  ky: { title: 'Менюну телефонго орнотуу', btn: 'Орнотуу', ios: '«Бөлүшүү» баскычын басып, «Башкы экранга кошуу» тандаңыз' },
  en: { title: 'Install the menu on your phone', btn: 'Install', ios: 'Tap Share, then “Add to Home Screen”' },
  zh: { title: '将菜单安装到手机', btn: '安装', ios: '点击“分享”，然后选择“添加到主屏幕”' },
} as const;

/** Баннер «Установить как приложение»: Android/Chrome — одной кнопкой, iPhone — подсказка. */
export default function InstallPrompt() {
  const { lang } = useI18n();
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  const standalone =
    window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as BIPEvent);
    };
    const onInstalled = () => setEvt(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (standalone || hidden || (!evt && !isIos)) return null;
  const s = TEXT[lang] ?? TEXT.ru;

  const close = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-surface p-3 shadow-xl ring-1 ring-black/10 print:hidden">
      <img src="/icon-192.png" alt="" className="h-11 w-11 rounded-xl" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">{s.title}</p>
        {!evt && isIos && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-mute">
            <Share size={12} /> {s.ios}
          </p>
        )}
      </div>
      {evt && (
        <button
          type="button"
          onClick={async () => {
            await evt.prompt();
            await evt.userChoice;
            setEvt(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-sm font-semibold text-white"
        >
          <Download size={16} /> {s.btn}
        </button>
      )}
      <button type="button" onClick={close} aria-label="Close" className="p-1 text-mute">
        <X size={18} />
      </button>
    </div>
  );
}
