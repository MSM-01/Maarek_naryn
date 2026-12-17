import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, X } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';

interface Props {
  lat: number | null;
  lng: number | null;
  onChange: (point: { lat: number; lng: number } | null) => void;
}

/** Нарын — центр карты по умолчанию. */
const CENTER: [number, number] = [41.4287, 75.9911];

const pin = L.divIcon({
  className: '',
  html: '<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;background:rgb(var(--brand));border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4);transform:rotate(-45deg)"></div>',
  iconSize: [26, 26],
  iconAnchor: [13, 26],
});

/** Карта OpenStreetMap: нажмите, чтобы отметить, куда привезти заказ. */
export default function MapPicker({ lat, lng, onChange }: Props) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, { center: lat != null && lng != null ? [lat, lng] : CENTER, zoom: lat != null ? 16 : 13, attributionControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => onChangeRef.current({ lat: Number(e.latlng.lat.toFixed(6)), lng: Number(e.latlng.lng.toFixed(6)) }));
    map.current = m;
    // Карта может появиться в скрытом блоке — пересчитываем размер.
    window.setTimeout(() => m.invalidateSize(), 150);
    return () => {
      m.remove();
      map.current = null;
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (lat == null || lng == null) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (marker.current) marker.current.setLatLng([lat, lng]);
    else marker.current = L.marker([lat, lng], { icon: pin, keyboard: false }).addTo(m);
  }, [lat, lng]);

  const locate = () => {
    if (!navigator.geolocation) {
      setError(t('delivery.locateFail'));
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const point = { lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) };
        onChange(point);
        map.current?.setView([point.lat, point.lng], 17);
        setLocating(false);
      },
      () => {
        setError(t('delivery.locateFail'));
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <div>
      <div ref={box} className="relative z-0 h-60 w-full overflow-hidden rounded-2xl border-[1.5px] border-copper/60" />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={locate} disabled={locating} className="btn-secondary !min-h-10 !rounded-xl !px-3 text-sm">
          <LocateFixed size={16} />
          {locating ? t('delivery.locating') : t('delivery.locate')}
        </button>
        {lat != null && lng != null && (
          <>
            <span className="text-sm font-bold text-brand">{t('delivery.pointSet')}</span>
            <button type="button" onClick={() => onChange(null)} className="inline-flex items-center gap-1 text-sm font-bold text-mute hover:text-brand">
              <X size={15} />
              {t('delivery.pointClear')}
            </button>
          </>
        )}
      </div>
      <p className="mt-1 text-xs text-mute">{error || t('delivery.mapHint')}</p>
    </div>
  );
}
