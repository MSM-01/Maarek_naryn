import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

/** QR-код как встроенная SVG-картинка (без внешних сервисов). */
export default function QrCode({ value, size = 168, label }: { value: string; size?: number; label?: string }) {
  const svg = useMemo(() => {
    const qr = qrcode(0, 'L');
    qr.addData(value);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }, [value]);
  return (
    <div
      role="img"
      aria-label={label ?? 'QR'}
      style={{ width: size, height: size }}
      className="mx-auto bg-white p-2 [&>svg]:h-full [&>svg]:w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
