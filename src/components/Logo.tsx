import { RESTAURANT } from '../restaurant';

interface Props {
  /** Высота логотипа в пикселях */
  height?: number;
  className?: string;
}

/** Логотип ресторана (public/logo.png, прозрачный фон). */
export default function Logo({ height = 44, className = '' }: Props) {
  return (
    <img
      src="/logo.png"
      alt={RESTAURANT.name}
      height={height}
      style={{ height, width: 'auto' }}
      className={`select-none ${className}`}
      draggable={false}
    />
  );
}
