import { useState } from 'react';
import type { FormEvent } from 'react';
import type { AppState, ModifierGroup } from '../../types/admin';
import type { ModifierGroupFormInput } from '../../services/modifierService';
import type { DbSyncStatus } from './MenuTab';

interface ModifiersTabProps {
  state: AppState;
  dbSyncStatus?: DbSyncStatus;
  dbError?: string | null;
  onToggleModifierGroup: (id: string) => void;
  onSaveModifierGroup?: (
    input: ModifierGroupFormInput,
    editingId?: string,
  ) => Promise<boolean>;
  onArchiveModifierGroup?: (id: string) => void;
  onAddModifierOption?: (groupId: string, name: string, price: number) => Promise<boolean>;
  onArchiveModifierOption?: (groupId: string, optionId: string) => Promise<boolean>;
}

export function ModifiersTab({
  state,
  dbSyncStatus = 'unconfigured',
  dbError = null,
  onToggleModifierGroup,
  onSaveModifierGroup,
  onArchiveModifierGroup,
  onAddModifierOption,
  onArchiveModifierOption,
}: ModifiersTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<ModifierGroup | null>(null);
  const [name, setName] = useState('');
  const [required, setRequired] = useState(false);
  const [minSel, setMinSel] = useState(0);
  const [maxSel, setMaxSel] = useState(1);
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const [optionDrafts, setOptionDrafts] = useState<Record<string, { name: string; price: string }>>({});
  const [optionBusyGroup, setOptionBusyGroup] = useState<string | null>(null);

  const openNewModal = () => {
    setEditingGroup(null);
    setName('');
    setRequired(false);
    setMinSel(0);
    setMaxSel(1);
    setActive(true);
    setModalOpen(true);
  };

  const openEditModal = (g: ModifierGroup) => {
    setEditingGroup(g);
    setName(g.name);
    setRequired(g.required);
    setMinSel(g.min);
    setMaxSel(g.max);
    setActive(g.active);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveModifierGroup || !name.trim() || saving) return;
    setSaving(true);
    try {
      const ok = await onSaveModifierGroup(
        {
          name: name.trim(),
          required,
          min: Math.max(0, Number(minSel) || 0),
          max: Math.max(1, Number(maxSel) || 1),
          active,
          sortOrder: editingGroup?.sortOrder ?? state.modifierGroups.length,
        },
        editingGroup?.id,
      );
      if (ok) setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleAddOption = async (groupId: string) => {
    if (!onAddModifierOption || optionBusyGroup) return;
    const draft = optionDrafts[groupId];
    if (!draft?.name.trim()) return;
    setOptionBusyGroup(groupId);
    try {
      const ok = await onAddModifierOption(
        groupId,
        draft.name.trim(),
        Number(draft.price) || 0,
      );
      if (ok) {
        setOptionDrafts((prev) => ({ ...prev, [groupId]: { name: '', price: '' } }));
      }
    } finally {
      setOptionBusyGroup(null);
    }
  };

  const inputClass =
    'w-full bg-charcoal border border-gold/30 focus:border-gold rounded-xl px-3 py-2 text-xs text-white outline-none';

  return (
    <div className="space-y-4">
      {dbSyncStatus === 'error' && dbError && (
        <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/40 text-[11px] text-red-200">
          <i className="fa-solid fa-triangle-exclamation ml-1.5" />
          {dbError}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-gold-light">
            مجموعات الاختيارات والإضافات القابلة لإعادة الاستخدام
          </h3>
          <span className="text-[11px] text-neutral-400">
            يمكن تفعيل أو تعطيل أي مجموعة فوراً
          </span>
        </div>
        {onSaveModifierGroup && (
          <button
            type="button"
            onClick={openNewModal}
            className="px-3 py-1.5 rounded-xl bg-gold text-obsidian text-xs font-bold"
          >
            + إضافة مجموعة
          </button>
        )}
      </div>

      {state.modifierGroups.length === 0 ? (
        <div className="p-6 rounded-2xl bg-obsidian/60 border border-gold/15 text-xs text-neutral-400 text-center">
          لا توجد مجموعات إضافات مضافة بعد.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {state.modifierGroups.map((g) => {
            const draft = optionDrafts[g.id] || { name: '', price: '' };
            return (
              <div
                key={g.id}
                className="p-4 rounded-2xl bg-obsidian/85 border border-gold/25 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-white text-sm">{g.name}</h4>
                    <span className="text-[10px] text-neutral-400">
                      {g.required ? 'إجباري' : 'اختياري'} • الحد: {g.min} - {g.max}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleModifierGroup(g.id)}
                      className={`px-3 py-1 rounded-xl text-[11px] font-bold ${
                        g.active
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-red-500/20 text-red-300'
                      }`}
                    >
                      {g.active ? 'مفعّلة' : 'معطّلة'}
                    </button>
                    {onSaveModifierGroup && (
                      <button
                        type="button"
                        onClick={() => openEditModal(g)}
                        className="px-2 py-1 rounded-lg bg-gold/15 text-gold-light text-[11px]"
                        title="تعديل"
                      >
                        <i className="fa-solid fa-pen" />
                      </button>
                    )}
                    {onArchiveModifierGroup && (
                      <button
                        type="button"
                        onClick={() => onArchiveModifierGroup(g.id)}
                        className="px-2 py-1 rounded-lg bg-red-500/15 text-red-300 text-[11px]"
                        title="أرشفة"
                      >
                        <i className="fa-solid fa-trash-can" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-1 text-xs border-t border-white/10 pt-2">
                  {g.options.map((o) => (
                    <div key={o.id} className="flex items-center justify-between text-neutral-300">
                      <span>{o.name}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-gold-light">
                          {o.price > 0 ? `+${o.price} ج.م` : 'مجاني'}
                        </span>
                        {onArchiveModifierOption && (
                          <button
                            type="button"
                            onClick={() => onArchiveModifierOption(g.id, o.id)}
                            className="text-red-300/80 hover:text-red-200 text-[10px]"
                          >
                            أرشفة
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                {onAddModifierOption && (
                  <div className="flex gap-1.5 pt-2 border-t border-white/5">
                    <input
                      type="text"
                      placeholder="خيار جديد"
                      value={draft.name}
                      onChange={(e) =>
                        setOptionDrafts((prev) => ({
                          ...prev,
                          [g.id]: { ...draft, name: e.target.value },
                        }))
                      }
                      className="flex-1 bg-charcoal border border-gold/25 rounded-lg px-2.5 py-1 text-[11px] text-white outline-none"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="سعر"
                      value={draft.price}
                      onChange={(e) =>
                        setOptionDrafts((prev) => ({
                          ...prev,
                          [g.id]: { ...draft, price: e.target.value },
                        }))
                      }
                      className="w-20 bg-charcoal border border-gold/25 rounded-lg px-2 py-1 text-[11px] text-white outline-none"
                    />
                    <button
                      type="button"
                      disabled={optionBusyGroup === g.id || !draft.name.trim()}
                      onClick={() => handleAddOption(g.id)}
                      className="px-2.5 py-1 rounded-lg bg-gold/20 text-gold-light text-[10px] font-bold disabled:opacity-50"
                    >
                      + إضافة
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md bg-slatePanel border border-gold/40 rounded-3xl p-5 shadow-2xl space-y-3"
          >
            <h3 className="text-base font-bold text-gold-light">
              {editingGroup ? 'تعديل مجموعة الإضافات' : 'إضافة مجموعة إضافات'}
            </h3>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral-300">اسم المجموعة *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">الحد الأدنى</label>
                <input
                  type="number"
                  min={0}
                  value={minSel}
                  onChange={(e) => setMinSel(Number(e.target.value))}
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">الحد الأقصى</label>
                <input
                  type="number"
                  min={1}
                  value={maxSel}
                  onChange={(e) => setMaxSel(Number(e.target.value))}
                  className={inputClass}
                />
              </div>
            </div>
            <div className="flex gap-4 text-xs text-neutral-200">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={required}
                  onChange={(e) => setRequired(e.target.checked)}
                  className="accent-amber-400"
                />
                اختيار إجباري
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="accent-amber-400"
                />
                مفعّلة
              </label>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2 rounded-xl bg-gold text-obsidian text-xs font-bold disabled:opacity-50"
              >
                {saving ? 'جاري الحفظ...' : 'حفظ المجموعة'}
              </button>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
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
