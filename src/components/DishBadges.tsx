import { Flame, Leaf } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';

export interface BadgeFlags {
  vegetarian?: boolean;
  spicy?: boolean;
  popular?: boolean;
}

export type BadgeKind = 'popular' | 'spicy' | 'vegetarian';

/** Иконка красного перца (в lucide-react её нет). */
function Chili({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M15.5 2.2c.4-.5 1.2-.5 1.6 0 .3.4.3.9 0 1.3-.4.5-.7 1.1-.6 1.7 2.7 1.1 4.4 3.9 3.9 7.2-.9 5.8-6.1 9.6-12.1 9.6-1.9 0-3.3-.6-4.2-1.5-.4-.4-.2-1.1.4-1.2 4.2-.8 5.8-2.5 7.2-6.2.8-2.2 1.2-3.8 1.9-5.7-.7-.3-1.1-1-.9-1.7.2-.7.9-1.1 1.6-1 .3 0 .6.1.8.3.1-.4.2-.8.4-1.1Z" />
    </svg>
  );
}

const TONES: Record<BadgeKind, string> = {
  popular: 'bg-orange-500/15 text-orange-600 dark:text-orange-400',
  spicy: 'bg-red-600/15 text-red-600 dark:text-red-400',
  vegetarian: 'bg-green-600/15 text-green-700 dark:text-green-400',
};

function icon(kind: BadgeKind) {
  if (kind === 'popular') return <Flame size={15} fill="currentColor" />;
  if (kind === 'spicy') return <Chili size={15} />;
  return <Leaf size={15} fill="currentColor" />;
}

/** Круглый значок без подписи — одинаковый на сайте и в админке. */
export function BadgeIcon({ kind, className = '' }: { kind: BadgeKind; className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${TONES[kind]} ${className}`}>
      {icon(kind)}
    </span>
  );
}

interface Props extends BadgeFlags {
  /** Показывать подписи рядом с иконками (в окне блюда). */
  showLabels?: boolean;
  className?: string;
}

/** Значки блюда: листик — вегетарианское, перчик — острое, огонь — хит продаж. */
export default function DishBadges({ vegetarian, spicy, popular, showLabels = false, className = '' }: Props) {
  const { t } = useI18n();
  const items = (
    [
      popular && { kind: 'popular', label: t('badge.popular') },
      spicy && { kind: 'spicy', label: t('badge.spicy') },
      vegetarian && { kind: 'vegetarian', label: t('badge.vegetarian') },
    ] as const
  ).filter(Boolean) as { kind: BadgeKind; label: string }[];

  if (items.length === 0) return null;

  return (
    <ul className={`flex shrink-0 flex-wrap items-center gap-1.5 ${className}`}>
      {items.map((item) => (
        <li
          key={item.kind}
          title={item.label}
          aria-label={item.label}
          className={`inline-flex h-7 items-center justify-center gap-1 rounded-full text-xs font-extrabold ${TONES[item.kind]} ${showLabels ? 'px-2.5' : 'w-7'}`}
        >
          {icon(item.kind)}
          {showLabels && <span>{item.label}</span>}
        </li>
      ))}
    </ul>
  );
}
