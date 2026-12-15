import { RESTAURANT } from '../restaurant';

/** Правила брони и подписи столов. Время — Asia/Bishkek (UTC+6, без перехода на летнее время). */

const BISHKEK_OFFSET_MS = 6 * 60 * 60_000;
const pad = (n: number) => String(n).padStart(2, '0');

export interface TableInfo {
  name: string;
  seatsMin: number | null;
  seatsMax: number | null;
  /** Фото стола (загружается в админке). */
  image?: string;
}

let tableInfo: Record<number, TableInfo> = {};
/** Хранилище зала (src/store/hall.ts) передаёт сюда названия и вместимость столов. */
export function setTableInfo(info: Record<number, TableInfo>) {
  tableInfo = info;
}

/** «Стол 7» — или название стола, если оно задано («Топчан»). */
export function tableLabel(n: number): string {
  return tableInfo[n]?.name?.trim() || `Стол ${n}`;
}

export function tableSeats(n: number): string {
  const t = tableInfo[n];
  if (!t || (t.seatsMin == null && t.seatsMax == null)) return '';
  const max = t.seatsMax ?? t.seatsMin!;
  const min = t.seatsMin ?? max;
  const places = (count: number) => (count % 10 === 1 && count % 100 !== 11 ? 'место' : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 10 || count % 100 >= 20) ? 'места' : 'мест');
  return min === max ? `${max} ${places(max)}` : `${min}–${max} ${places(max)}`;
}

export const tableImage = (n: number): string => tableInfo[n]?.image ?? '';

/** Номер стола с названием для заголовков: «Стол 7», «Топчан». */
export const tableTitle = tableLabel;

export function tablesTitle(numbers: number[]): string {
  return numbers.map(tableLabel).join(', ');
}

/** Дата и время «сейчас» по Бишкеку в виде полей UTC. */
export function bishkekNow(): Date {
  return new Date(Date.now() + BISHKEK_OFFSET_MS);
}

/** Строка 'YYYY-MM-DD' для даты со смещением в днях от сегодняшнего дня в Бишкеке. */
export function bishkekDay(offsetDays: number): string {
  const d = bishkekNow();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Время начала брони в формате ISO со смещением Бишкека. */
export const bookingStartIso = (day: string, time: string) => `${day}T${time}:00+06:00`;

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Доступные времена начала брони на указанный день (для сегодняшнего дня — только будущие). */
export function bookingSlots(day: string): string[] {
  const [y, mo, d] = day.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  const rule = weekday === 0 || weekday === 6 ? RESTAURANT.booking.weekend : RESTAURANT.booking.weekday;
  const now = bishkekNow();
  const isToday = day === bishkekDay(0);
  const nowMin = now.getUTCHours() * 60 + now.getUTCMinutes();
  const slots: string[] = [];
  for (let m = toMin(rule.first); m <= toMin(rule.last); m += RESTAURANT.booking.slotStepMin) {
    if (RESTAURANT.booking.restrictTime && isToday && m < nowMin + 15) continue;
    slots.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  }
  return slots;
}
