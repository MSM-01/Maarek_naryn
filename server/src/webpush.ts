/**
 * Веб-пуш без сторонних библиотек: подпись VAPID (RFC 8292) и шифрование aes128gcm (RFC 8291 / RFC 8188).
 * Только встроенный node:crypto. Отправка — обычный fetch на адрес подписки браузера.
 */
import { createCipheriv, createECDH, createHmac, createPrivateKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

export type VapidKeys = { publicKey: string; privateKey: string };
export type PushTarget = { endpoint: string; p256dh: string; auth: string };

const b64u = (buf: Buffer) => buf.toString('base64url');
const fromB64u = (s: string) => Buffer.from(s, 'base64url');
const hmac = (key: Buffer, data: Buffer) => createHmac('sha256', key).update(data).digest();

/** Новая пара ключей VAPID: publicKey — 65 байт (0x04‖x‖y), privateKey — 32 байта, оба в base64url. */
export function generateVapidKeys(): VapidKeys {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const publicKey = Buffer.concat([Buffer.from([4]), fromB64u(jwk.x!), fromB64u(jwk.y!)]);
  return { publicKey: b64u(publicKey), privateKey: jwk.d! };
}

/** Заголовок Authorization для VAPID: подписанный ES256 JWT на 12 часов для сервера рассылки. */
export function vapidAuthorization(endpoint: string, keys: VapidKeys, subject: string, now = Date.now()): string {
  const pub = fromB64u(keys.publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID public key is invalid');
  const key = createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', d: keys.privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
    format: 'jwk',
  });
  const header = b64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(
    Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })),
  );
  const signature = sign('sha256', Buffer.from(`${header}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${header}.${claims}.${b64u(signature)}, k=${keys.publicKey}`;
}

/**
 * Шифрует сообщение для одной подписки (одна запись aes128gcm).
 * asPrivateKey и salt передаются только в тестах; в работе они случайные.
 */
export function encryptPayload(
  payload: Buffer,
  p256dh: string,
  auth: string,
  test?: { asPrivateKey: string; salt: string },
): Buffer {
  const uaPublic = fromB64u(p256dh);
  const authSecret = fromB64u(auth);
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new Error('Push subscription keys are invalid');

  const ecdh = createECDH('prime256v1');
  if (test) ecdh.setPrivateKey(fromB64u(test.asPrivateKey));
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(uaPublic);
  const salt = test ? fromB64u(test.salt) : randomBytes(16);

  const prkKey = hmac(authSecret, ecdhSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]);
  const ikm = hmac(prkKey, keyInfo);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'latin1')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'latin1')).subarray(0, 12);

  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  // 0x02 — разделитель последней (единственной) записи, без дополнения.
  const body = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);

  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, body]);
}

/** Отправляет одно уведомление. Возвращает HTTP-код сервера рассылки (201 — принято; 404/410 — подписки больше нет). */
export async function sendPush(
  target: PushTarget,
  data: unknown,
  keys: VapidKeys,
  subject: string,
  options: { ttlSeconds?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string } = {},
): Promise<number> {
  const body = encryptPayload(Buffer.from(JSON.stringify(data)), target.p256dh, target.auth);
  const headers: Record<string, string> = {
    Authorization: vapidAuthorization(target.endpoint, keys, subject),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(options.ttlSeconds ?? 24 * 3600),
    Urgency: options.urgency ?? 'high',
  };
  if (options.topic) headers.Topic = options.topic;
  // fetch в новых типах Node не принимает Buffer, поэтому передаём ArrayBuffer с теми же байтами.
  const bytes = body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer;
  const response = await fetch(target.endpoint, { method: 'POST', headers, body: bytes, signal: AbortSignal.timeout(10_000) });
  return response.status;
}
