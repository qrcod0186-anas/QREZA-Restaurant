import { useState } from 'react';
import type { FormEvent, SyntheticEvent } from 'react';
import type { AppState, Category, MenuItem } from '../../types/admin';
import type { CategoryFormInput, MenuItemFormInput } from '../../services/menuService';

export type DbSyncStatus = 'idle' | 'loading' | 'ready' | 'error' | 'unconfigured';

interface MenuTabProps {
  state: AppState;
  dbSyncStatus?: DbSyncStatus;
  dbError?: string | null;
  onRetrySync?: () => void;
  onAddCategory: () => void;
  onSaveCategory?: (input: CategoryFormInput, editingId?: string) => Promise<boolean>;
  onDeleteCategory: (id: string) => void;
  onAddItem: () => void;
  onSaveItem?: (
    input: MenuItemFormInput,
    modifierGroupIds: string[],
    editingId?: string,
  ) => Promise<boolean>;
  onDeleteItem: (id: string) => void;
  onToggleItemFlag: (itemId: string, flag: 'available' | 'outOfStock') => void;
  onAddItemSize?: (itemId: string, name: string, price: number) => Promise<boolean>;
  onArchiveItemSize?: (itemId: string, sizeId: string) => Promise<boolean>;
}

const FALLBACK_IMG = 'https://placehold.co/80x80/121212/D4AF37?text=Q';

export function MenuTab({
  state,
  dbSyncStatus = 'unconfigured',
  dbError = null,
  onRetrySync,
  onAddCategory,
  onSaveCategory,
  onDeleteCategory,
  onAddItem,
  onSaveItem,
  onDeleteItem,
  onToggleItemFlag,
  onAddItemSize,
  onArchiveItemSize,
}: MenuTabProps) {
  const sortedCategories = [...state.categories].sort((a, b) => a.order - b.order);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catTitleAr, setCatTitleAr] = useState('');
  const [catTitleEn, setCatTitleEn] = useState('');
  const [catIcon, setCatIcon] = useState('fa-utensils');
  const [catOrder, setCatOrder] = useState(1);
  const [catActive, setCatActive] = useState(true);
  const [catSaving, setCatSaving] = useState(false);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [itemCategoryId, setItemCategoryId] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemPrice, setItemPrice] = useState('0');
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [itemPrepMinutes, setItemPrepMinutes] = useState('15');
  const [itemAvailableHours, setItemAvailableHours] = useState('طوال اليوم');
  const [itemAvailable, setItemAvailable] = useState(true);
  const [itemOutOfStock, setItemOutOfStock] = useState(false);
  const [itemOrder, setItemOrder] = useState(0);
  const [itemModifierIds, setItemModifierIds] = useState<string[]>([]);
  const [itemSaving, setItemSaving] = useState(false);

  const [newSizeName, setNewSizeName] = useState('');
  const [newSizePrice, setNewSizePrice] = useState('');
  const [sizeBusy, setSizeBusy] = useState(false);

  const handleImgError = (e: SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.src !== FALLBACK_IMG) {
      img.src = FALLBACK_IMG;
    }
  };

  const openNewCategoryModal = () => {
    if (!onSaveCategory) {
      onAddCategory();
      return;
    }
    setEditingCat(null);
    setCatTitleAr('');
    setCatTitleEn('');
    setCatIcon('fa-utensils');
    setCatOrder(state.categories.length + 1);
    setCatActive(true);
    setCatModalOpen(true);
  };

  const openEditCategoryModal = (cat: Category) => {
    if (!onSaveCategory) return;
    setEditingCat(cat);
    setCatTitleAr(cat.titleAr);
    setCatTitleEn(cat.titleEn);
    setCatIcon(cat.icon || 'fa-utensils');
    setCatOrder(cat.order);
    setCatActive(cat.isActive ?? true);
    setCatModalOpen(true);
  };

  const handleSubmitCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveCategory || !catTitleAr.trim() || catSaving) return;
    setCatSaving(true);
    try {
      const ok = await onSaveCategory(
        {
          titleAr: catTitleAr.trim(),
          titleEn: catTitleEn.trim() || catTitleAr.trim(),
          icon: catIcon.trim() || 'fa-utensils',
          order: Number(catOrder) || 0,
          isActive: catActive,
        },
        editingCat?.id,
      );
      if (ok) {
        setCatModalOpen(false);
      }
    } finally {
      setCatSaving(false);
    }
  };

  const openNewItemModal = () => {
    if (!onSaveItem) {
      onAddItem();
      return;
    }
    setEditingItem(null);
    setItemCategoryId(sortedCategories[0]?.id || '');
    setItemName('');
    setItemDesc('');
    setItemPrice('0');
    setItemImageUrl('');
    setItemPrepMinutes('15');
    setItemAvailableHours('طوال اليوم');
    setItemAvailable(true);
    setItemOutOfStock(false);
    setItemOrder(state.items.length + 1);
    setItemModifierIds([]);
    setNewSizeName('');
    setNewSizePrice('');
    setItemModalOpen(true);
  };

  const openEditItemModal = (it: MenuItem) => {
    if (!onSaveItem) return;
    setEditingItem(it);
    setItemCategoryId(it.categoryId);
    setItemName(it.name);
    setItemDesc(it.desc);
    setItemPrice(String(it.price));
    setItemImageUrl(it.img || '');
    setItemPrepMinutes(
      it.prepTimeMinutes !== undefined && it.prepTimeMinutes !== null
        ? String(it.prepTimeMinutes)
        : it.prepTime.match(/\d+/)?.[0] || '',
    );
    setItemAvailableHours(it.availableHours || 'طوال اليوم');
    setItemAvailable(it.available);
    setItemOutOfStock(it.outOfStock);
    setItemOrder(it.order);
    setItemModifierIds(it.modifierGroupIds || []);
    setNewSizeName('');
    setNewSizePrice('');
    setItemModalOpen(true);
  };

  const handleSubmitItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveItem || !itemName.trim() || !itemCategoryId || itemSaving) return;
    setItemSaving(true);
    try {
      const ok = await onSaveItem(
        {
          categoryId: itemCategoryId,
          name: itemName.trim(),
          desc: itemDesc.trim(),
          price: Number(itemPrice) || 0,
          imageUrl: itemImageUrl.trim(),
          prepTimeInput: itemPrepMinutes.trim(),
          available: itemAvailable,
          outOfStock: itemOutOfStock,
          availableHours: itemAvailableHours.trim() || 'طوال اليوم',
          order: Number(itemOrder) || 0,
        },
        itemModifierIds,
        editingItem?.id,
      );
      if (ok) {
        setItemModalOpen(false);
      }
    } finally {
      setItemSaving(false);
    }
  };

  const handleToggleItemMod = (groupId: string) => {
    setItemModifierIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId],
    );
  };

  const handleAddSizeClick = async () => {
    if (!editingItem || !onAddItemSize || !newSizeName.trim() || sizeBusy) return;
    setSizeBusy(true);
    try {
      const ok = await onAddItemSize(
        editingItem.id,
        newSizeName.trim(),
        Number(newSizePrice) || 0,
      );
      if (ok) {
        setNewSizeName('');
        setNewSizePrice('');
      }
    } finally {
      setSizeBusy(false);
    }
  };

  const liveEditingItem = editingItem
    ? state.items.find((x) => x.id === editingItem.id) || editingItem
    : null;

  const inputClass =
    'w-full bg-charcoal border border-gold/30 focus:border-gold rounded-xl px-3 py-2 text-xs text-white outline-none';

  return (
    <div className="space-y-4">
      {/* شريط حالة المزامنة مع Supabase */}
      {dbSyncStatus !== 'unconfigured' && dbSyncStatus !== 'idle' && (
        <div
          className={`p-3 rounded-2xl border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
            dbSyncStatus === 'loading'
              ? 'bg-blue-500/10 border-blue-500/35 text-blue-200'
              : dbSyncStatus === 'error'
                ? 'bg-red-500/10 border-red-500/40 text-red-200'
                : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
          }`}
        >
          <span>
            <i
              className={`fa-solid ml-1.5 ${
                dbSyncStatus === 'loading'
                  ? 'fa-spinner fa-spin'
                  : dbSyncStatus === 'error'
                    ? 'fa-triangle-exclamation'
                    : 'fa-database'
              }`}
            />
            {dbSyncStatus === 'loading'
              ? 'جاري تحميل الأقسام والأصناف من Supabase...'
              : dbSyncStatus === 'error'
                ? dbError || 'تعذر مزامنة المنيو مع قاعدة البيانات (الفواتير المحلية محفوظة ولم تتأثر).'
                : 'بيانات المنيو متصلة بقاعدة بيانات Supabase (الصور تُحفظ كروابط URL).'}
          </span>
          {onRetrySync && (
            <button
              type="button"
              onClick={onRetrySync}
              className="px-2.5 py-1 rounded-lg bg-charcoal border border-gold/35 text-gold-light text-[10px] font-bold hover:border-gold"
            >
              إعادة التحميل
            </button>
          )}
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* إدارة الأقسام */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-gold-light">
              الأقسام ({state.categories.length})
            </h3>
            <button
              type="button"
              onClick={openNewCategoryModal}
              className="px-3 py-1.5 rounded-xl bg-gold text-obsidian text-xs font-bold"
            >
              + إضافة قسم
            </button>
          </div>
          <div className="space-y-2">
            {sortedCategories.length === 0 ? (
              <div className="p-4 rounded-2xl bg-obsidian/60 border border-gold/15 text-xs text-neutral-400 text-center">
                لا توجد أقسام مضافة بعد.
              </div>
            ) : (
              sortedCategories.map((cat) => (
                <div
                  key={cat.id}
                  className="p-3 rounded-2xl bg-obsidian/80 border border-gold/25 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <i className={`fa-solid ${cat.icon} text-gold ml-2`} />
                    <strong className="text-white">{cat.titleAr}</strong>
                    <span className="text-neutral-400 mr-1">({cat.titleEn})</span>
                    {cat.isActive === false && (
                      <span className="mr-2 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">
                        معطل
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onSaveCategory && (
                      <button
                        type="button"
                        onClick={() => openEditCategoryModal(cat)}
                        className="px-2 py-1 rounded-lg bg-gold/15 text-gold-light hover:bg-gold/25"
                      >
                        تعديل
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteCategory(cat.id)}
                      className="px-2 py-1 rounded-lg bg-red-500/15 text-red-300 hover:bg-red-500/30"
                    >
                      {onSaveCategory ? 'أرشفة' : 'حذف'}
                    </button>
                  </div>
                </div>
              ))
            )}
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
              disabled={sortedCategories.length === 0}
              onClick={openNewItemModal}
              className="px-3 py-1.5 rounded-xl bg-gold text-obsidian text-xs font-bold disabled:opacity-50"
            >
              + إضافة صنف
            </button>
          </div>
          <div className="space-y-2 max-h-[540px] overflow-y-auto pl-1">
            {state.items.length === 0 ? (
              <div className="p-4 rounded-2xl bg-obsidian/60 border border-gold/15 text-xs text-neutral-400 text-center">
                لا توجد أصناف مضافة بعد.
              </div>
            ) : (
              state.items.map((it) => (
                <div
                  key={it.id}
                  className="p-3 rounded-2xl bg-obsidian/80 border border-gold/25 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={it.img || FALLBACK_IMG}
                      alt={it.name}
                      onError={handleImgError}
                      className="w-11 h-11 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{it.name}</div>
                      <div className="text-[11px] text-gold-light">
                        {it.price} ج.م
                        {it.sizes.length > 0 ? ` • ${it.sizes.length} أحجام` : ''}
                        {it.modifierGroupIds.length > 0
                          ? ` • ${it.modifierGroupIds.length} إضافات`
                          : ''}
                      </div>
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
                    {onSaveItem && (
                      <button
                        type="button"
                        onClick={() => openEditItemModal(it)}
                        className="px-2 py-1 rounded-lg bg-gold/15 text-gold-light"
                        title="تعديل الصنف"
                      >
                        <i className="fa-solid fa-pen" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteItem(it.id)}
                      className="px-2 py-1 rounded-lg bg-red-500/15 text-red-300"
                      title={onSaveItem ? 'أرشفة الصنف' : 'حذف الصنف'}
                    >
                      <i className="fa-solid fa-trash-can" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* نافذة إضافة / تعديل قسم */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitCategory}
            className="w-full max-w-md bg-slatePanel border border-gold/40 rounded-3xl p-5 shadow-2xl space-y-3"
          >
            <h3 className="text-base font-bold text-gold-light">
              {editingCat ? 'تعديل القسم' : 'إضافة قسم جديد'}
            </h3>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral-300">الاسم بالعربية *</label>
              <input
                type="text"
                required
                value={catTitleAr}
                onChange={(e) => setCatTitleAr(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral-300">الاسم بالإنجليزية</label>
              <input
                type="text"
                value={catTitleEn}
                onChange={(e) => setCatTitleEn(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">أيقونة Font Awesome</label>
                <input
                  type="text"
                  dir="ltr"
                  value={catIcon}
                  onChange={(e) => setCatIcon(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">الترتيب</label>
                <input
                  type="number"
                  value={catOrder}
                  onChange={(e) => setCatOrder(Number(e.target.value))}
                  className={inputClass}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-neutral-200">
              <input
                type="checkbox"
                checked={catActive}
                onChange={(e) => setCatActive(e.target.checked)}
                className="accent-amber-400"
              />
              القسم نشط (is_active)
            </label>
            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={catSaving}
                className="flex-1 py-2 rounded-xl bg-gold text-obsidian text-xs font-bold disabled:opacity-50"
              >
                {catSaving ? 'جاري الحفظ...' : 'حفظ القسم'}
              </button>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-charcoal border border-gold/30 text-neutral-300 text-xs font-bold"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* نافذة إضافة / تعديل صنف */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitItem}
            className="w-full max-w-xl bg-slatePanel border border-gold/40 rounded-3xl p-5 shadow-2xl space-y-3 my-8"
          >
            <h3 className="text-base font-bold text-gold-light">
              {editingItem ? 'تعديل الصنف' : 'إضافة صنف جديد'}
            </h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">اسم الصنف *</label>
                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">القسم *</label>
                <select
                  value={itemCategoryId}
                  onChange={(e) => setItemCategoryId(e.target.value)}
                  className={inputClass}
                >
                  {sortedCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.titleAr}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">السعر *</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={itemPrice}
                  onChange={(e) => setItemPrice(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">
                  مدة التحضير بالدقائق (prep_time_minutes)
                </label>
                <input
                  type="number"
                  min={0}
                  value={itemPrepMinutes}
                  onChange={(e) => setItemPrepMinutes(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">ساعات التوفر</label>
                <input
                  type="text"
                  value={itemAvailableHours}
                  onChange={(e) => setItemAvailableHours(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">الترتيب</label>
                <input
                  type="number"
                  value={itemOrder}
                  onChange={(e) => setItemOrder(Number(e.target.value))}
                  className={inputClass}
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral-300">رابط الصورة (URL)</label>
              <input
                type="url"
                dir="ltr"
                placeholder="https://..."
                value={itemImageUrl}
                onChange={(e) => setItemImageUrl(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral-300">الوصف</label>
              <textarea
                rows={2}
                value={itemDesc}
                onChange={(e) => setItemDesc(e.target.value)}
                className={`${inputClass} resize-none`}
              />
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-neutral-200">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={itemAvailable}
                  onChange={(e) => setItemAvailable(e.target.checked)}
                  className="accent-amber-400"
                />
                متاح للطلب
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={itemOutOfStock}
                  onChange={(e) => setItemOutOfStock(e.target.checked)}
                  className="accent-amber-400"
                />
                نافد حاليًا
              </label>
            </div>

            {state.modifierGroups.length > 0 && (
              <div className="border-t border-gold/15 pt-3 space-y-2">
                <div className="text-[11px] font-bold text-gold-light">
                  ربط مجموعات الإضافات
                </div>
                <div className="flex flex-wrap gap-2">
                  {state.modifierGroups.map((g) => (
                    <label
                      key={g.id}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-charcoal border border-gold/25 text-[11px] text-neutral-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={itemModifierIds.includes(g.id)}
                        onChange={() => handleToggleItemMod(g.id)}
                        className="accent-amber-400"
                      />
                      {g.name}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {liveEditingItem && onAddItemSize && onArchiveItemSize && (
              <div className="border-t border-gold/15 pt-3 space-y-2">
                <div className="text-[11px] font-bold text-gold-light">
                  أحجام الصنف ({liveEditingItem.sizes.length})
                </div>
                <div className="space-y-1.5">
                  {liveEditingItem.sizes.map((sz) => (
                    <div
                      key={sz.id}
                      className="flex items-center justify-between text-xs px-3 py-1.5 rounded-xl bg-obsidian/70 border border-gold/20"
                    >
                      <span className="text-white">{sz.name}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-gold-light">{sz.price} ج.م</span>
                        <button
                          type="button"
                          onClick={() => onArchiveItemSize(liveEditingItem.id, sz.id)}
                          className="text-red-300 hover:text-red-200 text-[10px]"
                        >
                          أرشفة
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="اسم الحجم (مثال: كبير)"
                    value={newSizeName}
                    onChange={(e) => setNewSizeName(e.target.value)}
                    className={inputClass}
                  />
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="السعر"
                    value={newSizePrice}
                    onChange={(e) => setNewSizePrice(e.target.value)}
                    className={`${inputClass} w-28`}
                  />
                  <button
                    type="button"
                    disabled={sizeBusy || !newSizeName.trim()}
                    onClick={handleAddSizeClick}
                    className="px-3 py-2 rounded-xl bg-gold/20 border border-gold/40 text-gold-light text-[11px] font-bold shrink-0 disabled:opacity-50"
                  >
                    + حجم
                  </button>
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={itemSaving}
                className="flex-1 py-2 rounded-xl bg-gold text-obsidian text-xs font-bold disabled:opacity-50"
              >
                {itemSaving ? 'جاري الحفظ...' : 'حفظ الصنف'}
              </button>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-charcoal border border-gold/30 text-neutral-300 text-xs font-bold"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
