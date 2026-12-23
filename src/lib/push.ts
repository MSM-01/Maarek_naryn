import { apiRequest } from './api';

/**
 * Пуш о новых бронях для админки. Подписка создаётся только после входа и только по кнопке,
 * сервер привязывает её к сессии администратора, а выход из админки её удаляет.
 */

export type PushState = 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on';

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as unknown as { standalone?: boolean }).standalone);

function supported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (!existing) await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

function keyToBuffer(base64url: string): ArrayBuffer {
  const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return buffer;
}

function sameKey(a: ArrayBuffer | null | undefined, b: ArrayBuffer): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

async function sendToServer(subscription: PushSubscription): Promise<void> {
  const json = subscription.toJSON();
  await apiRequest<void>('/admin/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
  });
}

/**
 * Текущее состояние на этом устройстве. Если подписка в браузере уже есть (например, сессия истекла
 * и администратор вошёл снова), заново привязывает её к новой сессии.
 */
export async function syncPush(): Promise<PushState> {
  if (!supported()) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  const reg = await registration();
  const subscription = await reg.pushManager.getSubscription();
  if (!subscription) return 'off';
  await sendToServer(subscription);
  return 'on';
}

/** Включить уведомления. Вызывать только из нажатия кнопки: iPhone спрашивает разрешение лишь так. */
export async function enablePush(): Promise<PushState> {
  if (!supported()) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission === 'denied') return 'denied';
  if (permission !== 'granted') return 'off';
  const reg = await registration();
  const { publicKey } = await apiRequest<{ publicKey: string }>('/admin/push/key');
  const key = keyToBuffer(publicKey);
  let subscription = await reg.pushManager.getSubscription();
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await sendToServer(subscription);
  return 'on';
}

/** Выключить уведомления на этом устройстве (кнопка «Выключить» и выход из админки). Ошибки не мешают выходу. */
export async function disablePush(): Promise<void> {
  if (!supported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const subscription = await reg?.pushManager.getSubscription();
    if (!subscription) return;
    await apiRequest<void>('/admin/push/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => undefined);
    await subscription.unsubscribe();
  } catch {
    // Сервер всё равно удалит подписку вместе с сессией.
  }
}

export async function testPush(): Promise<void> {
  await apiRequest('/admin/push/test', { method: 'POST' });
}
