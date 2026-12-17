import { Plus, Trash2 } from 'lucide-react';

/** Размер блюда в форме админки: у каждого размера своя цена. */
export interface VariantForm {
  id: string;
  nameRu: string;
  nameKy: string;
  nameEn: string;
  nameZh: string;
  priceKgs: number;
}

const PRESETS: { label: string; items: Omit<VariantForm, 'priceKgs'>[] }[] = [
  {
    label: '1 / 0,5 порции',
    items: [
      { id: 'full', nameRu: '1 порция', nameKy: '1 порция', nameEn: '1 portion', nameZh: '1份' },
      { id: 'half', nameRu: '0,5 порции', nameKy: '0,5 порция', nameEn: '0.5 portion', nameZh: '半份' },
    ],
  },
  {
    label: 'Малый / большой казан',
    items: [
      { id: 'small', nameRu: 'Малый казан', nameKy: 'Кичине казан', nameEn: 'Small kazan', nameZh: '小锅' },
      { id: 'large', nameRu: 'Большой казан', nameKy: 'Чоң казан', nameEn: 'Large kazan', nameZh: '大锅' },
    ],
  },
];

const newId = () => `v${Date.now().toString(36)}${Math.floor(Math.random() * 36).toString(36)}`;

interface Props {
  value: VariantForm[];
  onChange: (next: VariantForm[]) => void;
  /** Цена блюда из поля «Цена» — подставляется в новые размеры. */
  basePrice: number;
}

export default function AdminVariants({ value, onChange, basePrice }: Props) {
  const update = (index: number, patch: Partial<VariantForm>) => onChange(value.map((v, i) => (i === index ? { ...v, ...patch } : v)));

  return (
    <fieldset className="space-y-3 rounded-2xl border border-line bg-bg p-3 sm:col-span-2">
      <legend className="px-2 text-sm font-bold">Размеры и цены (необязательно)</legend>
      <p className="text-xs text-mute">
        Если у блюда несколько размеров (30 / 40 см, 0,5 / 1 п.), добавьте их здесь: на сайте будет одна карточка с выбором размера. Название блюда пишите без размера, он добавится сам. Общая цена тогда не нужна.
      </p>
      {value.map((variant, index) => (
        <div key={variant.id} className="grid grid-cols-[1fr_7rem_auto] items-end gap-2">
          <label className="admin-label !gap-1 text-xs">
            Название (по-русски)
            <input
              required
              value={variant.nameRu}
              onChange={(e) => update(index, { nameRu: e.target.value, nameKy: '', nameEn: '', nameZh: '' })}
              placeholder="Например: 0,5 порции"
              className="admin-input !min-h-11"
            />
          </label>
          <label className="admin-label !gap-1 text-xs">
            Цена, сом
            <input
              required
              type="number"
              min="1"
              step="1"
              value={variant.priceKgs || ''}
              onChange={(e) => update(index, { priceKgs: Number(e.target.value) })}
              className="admin-input !min-h-11"
            />
          </label>
          <button type="button" onClick={() => onChange(value.filter((_, i) => i !== index))} className="icon-btn !h-11 !w-11 text-brand" aria-label={`Убрать размер ${variant.nameRu}`}>
            <Trash2 size={17} />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={value.length >= 6}
          onClick={() => onChange([...value, { id: newId(), nameRu: '', nameKy: '', nameEn: '', nameZh: '', priceKgs: basePrice || 0 }])}
          className="btn-secondary !min-h-10 !px-3 text-sm"
        >
          <Plus size={16} />
          Добавить размер
        </button>
        {PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => onChange(preset.items.map((item, i) => ({ ...item, priceKgs: Math.round((basePrice || 0) * (i === 0 ? 1 : 0.6)) || basePrice || 0 })))}
            className="btn-secondary !min-h-10 !px-3 text-sm"
          >
            {preset.label}
          </button>
        ))}
        {value.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="btn-secondary !min-h-10 !px-3 text-sm">
            Без размеров
          </button>
        )}
      </div>
    </fieldset>
  );
}
