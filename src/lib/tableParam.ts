const KEY = 'qrmenu-table';

/** Стол из QR на столе (/?table=7): запоминаем на время визита, чтобы он попал в QR чека. */
export function rememberTableFromUrl(search: string) {
  const value = Number(new URLSearchParams(search).get('table'));
  if (!Number.isInteger(value) || value <= 0) return;
  try {
    sessionStorage.setItem(KEY, String(value));
  } catch {
    /* ignore */
  }
}

export function getSavedTable(): number | null {
  try {
    const value = Number(sessionStorage.getItem(KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}
