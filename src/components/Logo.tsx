import { RESTAURANT } from '../restaurant';
import { useAppearance } from '../store/appearance';

interface Props {
  /** Высота логотипа в пикселях */
  height?: number;
  className?: string;
}

/** Логотип ресторана (public/logo.png, прозрачный фон). */
export default function Logo({ height = 44, className = '' }: Props) {
  const logoUrl = useAppearance((s) => s.appearance.logoUrl);
  return (
    <img
      src={logoUrl || '/logo.png'}
      alt={RESTAURANT.name}
      height={height}
      style={{ height, width: 'auto' }}
      className={`select-none ${className}`}
      draggable={false}
    />
  );
}
