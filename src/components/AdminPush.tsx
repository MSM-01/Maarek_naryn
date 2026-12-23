import { useEffect, useState } from 'react';
import { Bell, BellOff, BellRing } from 'lucide-react';
import { disablePush, enablePush, syncPush, testPush, type PushState } from '../lib/push';

const HINT: Record<PushState, string> = {
  'ios-install': 'На iPhone уведомления работают только в приложении: откройте сайт в Safari, нажмите «Поделиться» → «На экран Домой», запустите с экрана и войдите снова.',
  unsupported: 'Этот браузер не умеет получать уведомления. Откройте админку в Chrome (Android) или в приложении с экрана Домой (iPhone).',
  denied: 'Уведомления запрещены в настройках телефона. Разрешите их для этого сайта или приложения и обновите страницу.',
  off: 'Включите, чтобы о каждой новой брони сразу приходило уведомление на этот телефон.',
  on: 'Уведомления о новых бронях приходят на этот телефон. После выхода из админки они прекращаются.',
};

/** Карточка «Уведомления о бронях» в админке: включить, выключить, проверить на этом устройстве. */
export default function AdminPush() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    syncPush()
      .then((s) => !cancelled && setState(s))
      .catch(() => !cancelled && setState('off'));
    return () => {
      cancelled = true;
    };
  }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не получилось. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  };

  if (!state) return null;
  const Icon = state === 'on' ? BellRing : state === 'off' ? Bell : BellOff;

  return (
    <section className="rounded-3xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${state === 'on' ? 'bg-brand text-white' : 'bg-bg text-mute'}`}>
          <Icon size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">Уведомления о бронях</h2>
          <p className="mt-0.5 text-sm text-mute">{HINT[state]}</p>
          {message && <p className="mt-2 text-sm font-semibold text-red-600">{message}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {state === 'off' && (
              <button type="button" disabled={busy} className="btn-primary" onClick={() => run(async () => setState(await enablePush()))}>
                {busy ? 'Включаем…' : 'Включить уведомления'}
              </button>
            )}
            {state === 'on' && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  className="btn-secondary"
                  onClick={() => run(testPush)}
                >
                  Проверить
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="btn-secondary"
                  onClick={() => run(async () => {
                    await disablePush();
                    setState('off');
                  })}
                >
                  Выключить
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
