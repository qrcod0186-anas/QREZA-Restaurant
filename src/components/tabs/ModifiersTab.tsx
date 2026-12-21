import type { AppState } from '../../types/admin';

interface ModifiersTabProps {
  state: AppState;
  onToggleModifierGroup: (id: string) => void;
}

export function ModifiersTab({ state, onToggleModifierGroup }: ModifiersTabProps) {
  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold text-gold-light">
          مجموعات الاختيارات والإضافات القابلة لإعادة الاستخدام
        </h3>
        <span className="text-[11px] text-neutral-400">
          يمكن تفعيل أو تعطيل أي مجموعة فوراً
        </span>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {state.modifierGroups.map((g) => (
          <div
            key={g.id}
            className="p-4 rounded-2xl bg-obsidian/85 border border-gold/25 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-bold text-white text-sm">{g.name}</h4>
                <span className="text-[10px] text-neutral-400">
                  {g.required ? 'إجباري' : 'اختياري'} • الحد: {g.min} - {g.max}
                </span>
              </div>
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
            </div>
            <div className="space-y-1 text-xs border-t border-white/10 pt-2">
              {g.options.map((o) => (
                <div key={o.id} className="flex justify-between text-neutral-300">
                  <span>{o.name}</span>
                  <span className="text-gold-light">
                    {o.price > 0 ? `+${o.price} ج.م` : 'مجاني'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
