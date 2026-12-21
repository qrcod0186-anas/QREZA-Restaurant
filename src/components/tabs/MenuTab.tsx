import type { SyntheticEvent } from 'react';
import type { AppState } from '../../types/admin';

interface MenuTabProps {
  state: AppState;
  onAddCategory: () => void;
  onDeleteCategory: (id: string) => void;
  onAddItem: () => void;
  onDeleteItem: (id: string) => void;
  onToggleItemFlag: (itemId: string, flag: 'available' | 'outOfStock') => void;
}

const FALLBACK_IMG = 'https://placehold.co/80x80/121212/D4AF37?text=Q';

export function MenuTab({
  state,
  onAddCategory,
  onDeleteCategory,
  onAddItem,
  onDeleteItem,
  onToggleItemFlag,
}: MenuTabProps) {
  const sortedCategories = [...state.categories].sort((a, b) => a.order - b.order);

  const handleImgError = (e: SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.src !== FALLBACK_IMG) {
      img.src = FALLBACK_IMG;
    }
  };

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      {/* إدارة الأقسام */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-gold-light">
            الأقسام ({state.categories.length})
          </h3>
          <button
            type="button"
            onClick={onAddCategory}
            className="px-3 py-1.5 rounded-xl bg-gold text-obsidian text-xs font-bold"
          >
            + إضافة قسم
          </button>
        </div>
        <div className="space-y-2">
          {sortedCategories.map((cat) => (
            <div
              key={cat.id}
              className="p-3 rounded-2xl bg-obsidian/80 border border-gold/25 flex items-center justify-between gap-2 text-xs"
            >
              <div>
                <i className={`fa-solid ${cat.icon} text-gold ml-2`} />
                <strong className="text-white">{cat.titleAr}</strong>
                <span className="text-neutral-400 mr-1">({cat.titleEn})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onDeleteCategory(cat.id)}
                  className="px-2 py-1 rounded-lg bg-red-500/15 text-red-300 hover:bg-red-500/30"
                >
                  حذف
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* إدارة الأصناف */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-gold-light">
            الأصناف ({state.items.length})
          </h3>
          <button
            type="button"
            onClick={onAddItem}
            className="px-3 py-1.5 rounded-xl bg-gold text-obsidian text-xs font-bold"
          >
            + إضافة صنف
          </button>
        </div>
        <div className="space-y-2 max-h-[540px] overflow-y-auto pl-1">
          {state.items.map((it) => (
            <div
              key={it.id}
              className="p-3 rounded-2xl bg-obsidian/80 border border-gold/25 flex items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={it.img}
                  alt={it.name}
                  onError={handleImgError}
                  className="w-11 h-11 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">{it.name}</div>
                  <div className="text-[11px] text-gold-light">{it.price} ج.م</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                <button
                  type="button"
                  onClick={() => onToggleItemFlag(it.id, 'available')}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold ${
                    it.available
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {it.available ? 'متاح' : 'موقوف'}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleItemFlag(it.id, 'outOfStock')}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold ${
                    it.outOfStock
                      ? 'bg-red-500/20 text-red-300'
                      : 'bg-white/10 text-neutral-300'
                  }`}
                >
                  {it.outOfStock ? 'نافد' : 'متوفر'}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteItem(it.id)}
                  className="px-2 py-1 rounded-lg bg-red-500/15 text-red-300"
                >
                  <i className="fa-solid fa-trash-can" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
