import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Maximize, RotateCcw, ShoppingBag, Trash2, Truck, UtensilsCrossed } from 'lucide-react';
import { useCart, type Order, type OrderMode } from '../store/cart';
import { useToast } from '../store/toast';
import { useI18n } from '../i18n/useI18n';
import { mapLink } from '../lib/whatsapp';

const MODE_ICON = { hall: UtensilsCrossed, delivery: Truck } as const;
const MODE_LABEL = { hall: 'mode.hall', delivery: 'mode.delivery' } as const;

/** «/orders»: заказы, сохранённые в памяти телефона. */
export default function OrdersPage() {
  const { t, tr, lang, money } = useI18n();
  const navigate = useNavigate();
  const history = useCart((s) => s.history);
  const repeatOrder = useCart((s) => s.repeatOrder);
  const removeFromHistory = useCart((s) => s.removeFromHistory);
  const clearHistory = useCart((s) => s.clearHistory);
  const showToast = useToast((s) => s.show);

  const show = (order: Order) => {
    useCart.setState({ order });
    navigate('/receipt');
  };
  const repeat = (id: string) => {
    if (repeatOrder(id)) {
      showToast(t('orders.repeated'));
      navigate('/cart');
    }
  };
  const when = (iso: string) =>
    new Date(iso).toLocaleString(lang === 'en' ? 'en-GB' : lang === 'zh' ? 'zh-CN' : 'ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 px-6 py-24 text-center">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-surface text-brand">
          <ShoppingBag size={44} />
        </div>
        <h1 className="font-display text-2xl">{t('orders.empty')}</h1>
        <p className="max-w-xs text-mute">{t('orders.emptyText')}</p>
        <Link to="/" className="btn-primary mt-2">
          {t('cart.toMenu')}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-5 sm:px-5">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl">{t('orders.title')}</h1>
        <button
          type="button"
          onClick={() => window.confirm(t('orders.confirmClear')) && clearHistory()}
          className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-bold text-mute hover:bg-surface hover:text-brand"
        >
          <Trash2 size={17} />
          {t('orders.clear')}
        </button>
      </div>
      <p className="mb-4 text-sm text-mute">{t('orders.hint')}</p>

      <ul className="space-y-3">
        {history.map((order) => {
          const mode: OrderMode = order.mode ?? 'hall';
          const Icon = MODE_ICON[mode];
          return (
            <li key={order.id} className="rounded-2xl border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-extrabold tracking-wide">{order.id}</p>
                  <p className="text-sm text-mute">
                    {when(order.createdAt)} · {t('orders.items', { n: order.lines.length })}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-extrabold tabular-nums text-brand">{money(order.total)}</p>
                  <p className="inline-flex items-center gap-1 text-xs font-bold text-mute">
                    <Icon size={13} />
                    {t(MODE_LABEL[mode])}
                  </p>
                </div>
              </div>
              <ul className="mt-2 space-y-0.5 text-sm text-mute">
                {order.lines.map((line) => (
                  <li key={line.id}>
                    {line.qty} × {line.name ? tr(line.name) : line.id}
                  </li>
                ))}
              </ul>
              {mode === 'delivery' && (order.address || order.lat != null) && (
                <p className="mt-2 text-sm">
                  {order.address}{' '}
                  {order.lat != null && order.lng != null && (
                    <a href={mapLink(order.lat, order.lng)} target="_blank" rel="noopener noreferrer" className="font-bold text-brand underline">
                      {t('delivery.openMap')}
                    </a>
                  )}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => repeat(order.id)} className="btn-primary !min-h-10 !rounded-xl !px-3 text-sm">
                  <RotateCcw size={16} />
                  {t('orders.repeat')}
                </button>
                {mode === 'hall' && (
                  <button type="button" onClick={() => show(order)} className="btn-secondary !min-h-10 !rounded-xl !px-3 text-sm">
                    <Maximize size={16} />
                    {t('orders.show')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeFromHistory(order.id)}
                  className="btn-secondary !min-h-10 !rounded-xl !px-3 text-sm"
                  aria-label={`${t('orders.delete')}: ${order.id}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <Link to="/" className="btn-secondary mt-5 w-full">
        <ArrowLeft size={18} />
        {t('cart.toMenu')}
      </Link>
    </div>
  );
}
