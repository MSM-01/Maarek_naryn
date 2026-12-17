import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Maximize, MessageCircle, ShoppingBag, Trash2, Truck, UtensilsCrossed } from 'lucide-react';
import MapPicker from '../components/MapPicker';
import { useToast } from '../store/toast';
import CartItem from '../components/CartItem';
import { useCart, useCartSummary, type OrderMode } from '../store/cart';
import { useI18n } from '../i18n/useI18n';
import { buildWhatsAppMessage, whatsappNumber as getWhatsappNumber } from '../lib/whatsapp';

export default function CartPage() {
  const { t, money, tr } = useI18n();
  const navigate = useNavigate();
  const { items, count, total } = useCartSummary();
  const clear = useCart((s) => s.clear);
  const createOrder = useCart((s) => s.createOrder);
  const orderComment = useCart((s) => s.comment);
  const setOrderComment = useCart((s) => s.setComment);
  const mode = useCart((s) => s.mode);
  const setMode = useCart((s) => s.setMode);
  const delivery = useCart((s) => s.delivery);
  const setDelivery = useCart((s) => s.setDelivery);
  const showToast = useToast((s) => s.show);
  const [triedSend, setTriedSend] = useState(false);
  const whatsappNumber = getWhatsappNumber();

  useEffect(() => {
    if (!whatsappNumber) console.warn('WhatsApp is not configured in src/restaurant.ts.');
  }, [whatsappNumber]);

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 px-6 py-24 text-center">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-surface text-brand">
          <ShoppingBag size={44} />
        </div>
        <h1 className="font-display text-2xl">{t('cart.empty.title')}</h1>
        <p className="max-w-xs text-mute">{t('cart.empty.text')}</p>
        <Link to="/" className="btn-primary mt-2">
          {t('cart.toMenu')}
        </Link>
      </div>
    );
  }

  const handleClear = () => {
    if (window.confirm(t('cart.confirmClear'))) clear();
  };

  /** Для доставки нужны адрес (или точка на карте) и телефон. */
  const deliveryError = (): string => {
    if (mode !== 'delivery') return '';
    if (!delivery.address.trim() && delivery.lat == null) return t('delivery.needAddress');
    if (delivery.phone.replace(/\D/g, '').length < 7) return t('delivery.needPhone');
    return '';
  };

  const handleCheckout = () => {
    const order = createOrder();
    if (order) navigate('/receipt');
  };

  const handleWhatsAppSend = () => {
    const error = deliveryError();
    if (error) {
      setTriedSend(true);
      showToast(error, 'warning');
      return;
    }
    const order = createOrder();
    if (!order) return;
    // Текст заказа всегда на русском (для персонала).
    const message = buildWhatsAppMessage(order);

    window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
  };

  return (
    <div className="px-4 py-5 sm:px-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl">{t('cart.title')}</h1>
        <button
          type="button"
          onClick={handleClear}
          className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-bold text-mute transition hover:bg-surface hover:text-brand"
        >
          <Trash2 size={17} />
          {t('cart.clear')}
        </button>
      </div>

      <div className="md:grid md:grid-cols-[1fr_24rem] md:items-start md:gap-6">
        
        {/* ЛЕВАЯ КОЛОНКА: Список товаров с кнопками изменения количества */}
        <div className="space-y-3">
          {items.map((item) => (
            <CartItem key={item.key} item={item} />
          ))}
        </div>

        {/* ПРАВАЯ КОЛОНКА: Блок "Проверьте заказ" и кнопки отправки */}
        <section className="sticky top-24 z-20 mt-5 space-y-4 md:mt-0">
          
          <div className="rounded-3xl border border-line bg-bg p-5 shadow-sm">
            <h2 className="font-display text-lg font-bold">{t('mode.title')}</h2>
            <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('mode.title')}>
              {(
                [
                  ['hall', 'mode.hall', UtensilsCrossed],
                  ['delivery', 'mode.delivery', Truck],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={mode === id}
                  onClick={() => setMode(id as OrderMode)}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border-[1.5px] px-1 text-xs font-extrabold transition ${
                    mode === id ? 'border-brand bg-brand text-white' : 'border-copper/50 bg-surface text-ink hover:border-brand'
                  }`}
                >
                  <Icon size={20} />
                  {t(label)}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-mute">
              {t(mode === 'hall' ? 'mode.hallHint' : 'mode.deliveryHint')}
            </p>
            {mode === 'delivery' && (
              <div className="mt-4 space-y-3">
                <label className="block text-xs font-bold text-mute">
                  {t('delivery.address')}
                  <input
                    value={delivery.address}
                    onChange={(e) => setDelivery({ address: e.target.value.slice(0, 200) })}
                    placeholder={t('delivery.addressPh')}
                    autoComplete="street-address"
                    className="admin-input mt-1.5 !min-h-11 text-sm"
                  />
                </label>
                <label className="block text-xs font-bold text-mute">
                  {t('delivery.phone')}
                  <input
                    value={delivery.phone}
                    onChange={(e) => setDelivery({ phone: e.target.value.replace(/[^0-9+()\-\s]/g, '').slice(0, 30) })}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+996 ..."
                    className="admin-input mt-1.5 !min-h-11 text-sm"
                  />
                </label>
                <div>
                  <p className="mb-1.5 text-xs font-bold text-mute">{t('delivery.map')}</p>
                  <MapPicker lat={delivery.lat} lng={delivery.lng} onChange={(p) => setDelivery({ lat: p?.lat ?? null, lng: p?.lng ?? null })} />
                </div>
                {triedSend && deliveryError() && <p className="text-sm font-bold text-red-600">{deliveryError()}</p>}
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-line bg-bg p-6 shadow-sm">
            <h2 className="font-display text-xl font-bold">{t('cart.whatsappTitle')}</h2>
            
            <div className="mt-4 max-h-60 overflow-y-auto divide-y divide-line pr-1">
              {items.map((item) => (
                <div key={item.key} className="flex items-start justify-between gap-3 py-2.5 first:pt-0">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-sm leading-snug">
                      {tr(item.product.name)}
                      {item.variant && <span className="text-copper-dark dark:text-copper"> · {tr(item.variant.name)}</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-mute">
                      {item.qty} × {money(item.price)}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-extrabold tabular-nums">{money(item.sum)}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-line pt-4 text-mute text-sm">
              <span>{t('cart.positions')}</span>
              <span className="font-bold tabular-nums">{count} {t('cart.pcs')}</span>
            </div>
            
            <div className="mt-2 flex items-end justify-between">
              <span className="text-base font-bold">{t('cart.total')}</span>
              <span className="text-2xl font-extrabold text-brand tabular-nums">{money(total)}</span>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-bold text-mute">
                {t('cart.orderComment')}
                <textarea
                  value={orderComment}
                  onChange={(event) => setOrderComment(event.target.value.slice(0, 500))}
                  placeholder={t('cart.commentPlaceholder')}
                  maxLength={500}
                  rows={2}
                  className="admin-input mt-1.5 w-full resize-y rounded-2xl border border-line bg-surface p-2.5 text-xs outline-none focus:border-brand"
                />
              </label>
            </div>
          </div>

          {/* Кнопки действий */}
          <div className="rounded-3xl border border-line bg-bg p-5 shadow-2xl">
            {whatsappNumber && (
              <button
                type="button"
                onClick={handleWhatsAppSend}
                className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[#25D366] px-5 text-lg font-extrabold text-white shadow-lg transition hover:bg-[#1fb85a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25D366]"
              >
                <MessageCircle size={22} />
                {t('cart.sendWhatsApp')}
              </button>
            )}
            {mode === 'hall' && (
              <>
                <button type="button" onClick={handleCheckout} className="btn-primary mt-3 min-h-14 w-full text-lg">
                  <Maximize size={22} />
                  {t('cart.checkout')}
                </button>
                <p className="mt-3 text-center text-xs leading-relaxed text-mute">{t('cart.checkoutHint')}</p>
              </>
            )}
            <Link to="/" className="btn-secondary mt-3 w-full">
              <ArrowLeft size={18} />
              {t('cart.continue')}
            </Link>
          </div>

        </section>
      </div>
    </div>
  );
}
