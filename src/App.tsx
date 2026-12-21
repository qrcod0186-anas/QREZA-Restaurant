import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Toast } from './components/Toast';
import { MenuTab } from './components/tabs/MenuTab';
import { ModifiersTab } from './components/tabs/ModifiersTab';
import { OrdersTab } from './components/tabs/OrdersTab';
import { SettingsTab } from './components/tabs/SettingsTab';
import { SummaryTab } from './components/tabs/SummaryTab';
import { TablesTab } from './components/tabs/TablesTab';
import { TestingTab } from './components/tabs/TestingTab';
import {
  STORAGE_KEY,
  createDefaultState,
  getStatusMeta,
  loadState,
  nowTimeStr,
  persistState,
  uid,
} from './constants/adminData';
import type {
  AdminTabKey,
  AfterBillPolicy,
  AppState,
  FeatureFlags,
  OrderStatusKey,
  PricingSettings,
} from './types/admin';

interface TabConfig {
  key: AdminTabKey;
  label: string;
  icon: string;
}

const ADMIN_TABS: TabConfig[] = [
  { key: 'summary', label: 'الملخص', icon: 'fa-chart-pie' },
  { key: 'orders', label: 'الطلبات والاستدعاءات', icon: 'fa-clipboard-list' },
  { key: 'menu', label: 'إدارة المنيو', icon: 'fa-utensils' },
  { key: 'modifiers', label: 'مجموعات الإضافات', icon: 'fa-layer-group' },
  { key: 'tables', label: 'الطاولات وQR', icon: 'fa-chair' },
  { key: 'settings', label: 'الخدمات والإعدادات', icon: 'fa-sliders' },
  { key: 'testing', label: 'وضع الاختبار', icon: 'fa-flask' },
];

interface ToastState {
  visible: boolean;
  message: string;
  icon: string;
}

interface ConfirmState {
  open: boolean;
  title: string;
  message: string;
  onConfirm: (() => void) | null;
}

export default function App() {
  const [appState, setAppState] = useState<AppState>(() => loadState());
  const [currentAdminTab, setCurrentAdminTab] = useState<AdminTabKey>('summary');
  const [toast, setToast] = useState<ToastState>({
    visible: false,
    message: '',
    icon: 'fa-circle-check',
  });
  const [confirmState, setConfirmState] = useState<ConfirmState>({
    open: false,
    title: 'تأكيد الإجراء',
    message: '',
    onConfirm: null,
  });

  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, icon = 'fa-circle-check') => {
    setToast({ visible: true, message, icon });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const commitState = useCallback(
    (updater: (prev: AppState) => AppState) => {
      setAppState((prev) => {
        const next = updater(prev);
        const saved = persistState(next);
        if (!saved) {
          showToast('تعذر حفظ البيانات محلياً', 'fa-triangle-exclamation');
        }
        return next;
      });
    },
    [showToast],
  );

  // مزامنة تلقائية بين التبويبات/النوافذ المفتوحة
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setAppState(loadState());
        showToast('تم تحديث البيانات من جلسة أخرى', 'fa-rotate');
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [showToast]);

  const askConfirm = useCallback(
    (title: string, message: string, onConfirm: () => void) => {
      setConfirmState({ open: true, title, message, onConfirm });
    },
    [],
  );

  const closeConfirmDialog = useCallback(() => {
    setConfirmState((prev) => ({ ...prev, open: false, onConfirm: null }));
  }, []);

  const handleConfirmYes = useCallback(() => {
    if (confirmState.onConfirm) {
      confirmState.onConfirm();
    }
    closeConfirmDialog();
  }, [confirmState, closeConfirmDialog]);

  // حساب عدد التنبيهات (الطلبات الجديدة + طلبات الفاتورة + استدعاءات النادل المعلقة)
  const openAlertCount = appState.orders.filter(
    (o) => o.status === 'new' || o.status === 'bill_requested',
  ).length;
  const waiterAlertCount = appState.waiterCalls.filter(
    (c) => c.status === 'pending',
  ).length;
  const totalAlerts = openAlertCount + waiterAlertCount;

  // إجراءات الطلبات والاستدعاءات
  const handleResolveWaiterCall = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        waiterCalls: prev.waiterCalls.map((c) =>
          c.id === id ? { ...c, status: 'resolved' } : c,
        ),
      }));
      showToast('تم إغلاق استدعاء النادل');
    },
    [commitState, showToast],
  );

  const handleUpdateOrderStatus = useCallback(
    (orderId: string, status: OrderStatusKey) => {
      commitState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status } : o)),
      }));
      showToast(`تم تغيير حالة الطلب ${orderId} إلى "${getStatusMeta(status).label}"`);
    },
    [commitState, showToast],
  );

  const handleUpdateBatchStatus = useCallback(
    (orderId: string, batchId: string, status: OrderStatusKey) => {
      commitState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                batches: o.batches.map((b) =>
                  b.id === batchId ? { ...b, status } : b,
                ),
              }
            : o,
        ),
      }));
      showToast('تم تحديث حالة الدفعة');
    },
    [commitState, showToast],
  );

  const handleReopenOrder = useCallback(
    (orderId: string) => {
      handleUpdateOrderStatus(orderId, 'preparing');
    },
    [handleUpdateOrderStatus],
  );

  const handleCloseOrder = useCallback(
    (orderId: string) => {
      const targetOrder = appState.orders.find((o) => o.id === orderId);
      if (!targetOrder) return;
      askConfirm(
        'إغلاق الطلب',
        `هل تريد إغلاق الطلب ${orderId} وتفريغ الطاولة؟`,
        () => {
          commitState((prev) => ({
            ...prev,
            orders: prev.orders.map((o) =>
              o.id === orderId ? { ...o, status: 'closed' } : o,
            ),
            tables: prev.tables.map((t) =>
              t.id === targetOrder.tableId ? { ...t, status: 'available' } : t,
            ),
          }));
          showToast(`تم إغلاق الطلب ${orderId}`);
        },
      );
    },
    [appState.orders, askConfirm, commitState, showToast],
  );

  // إجراءات إدارة المنيو
  const handleAddCategory = useCallback(() => {
    commitState((prev) => {
      const nextOrder = prev.categories.length + 1;
      return {
        ...prev,
        categories: [
          ...prev.categories,
          {
            id: uid('cat'),
            titleAr: `قسم جديد ${nextOrder}`,
            titleEn: 'New Section',
            icon: 'fa-star',
            order: nextOrder,
          },
        ],
      };
    });
    showToast('تمت إضافة قسم جديد');
  }, [commitState, showToast]);

  const handleDeleteCategory = useCallback(
    (id: string) => {
      askConfirm('حذف القسم', 'هل أنت متأكد من حذف هذا القسم؟', () => {
        commitState((prev) => ({
          ...prev,
          categories: prev.categories.filter((c) => c.id !== id),
        }));
        showToast('تم حذف القسم');
      });
    },
    [askConfirm, commitState, showToast],
  );

  const handleAddItem = useCallback(() => {
    if (!appState.categories[0]?.id) return;
    commitState((prev) => {
      const firstCat = prev.categories[0]?.id;
      if (!firstCat) return prev;
      return {
        ...prev,
        items: [
          {
            id: uid('it'),
            categoryId: firstCat,
            order: 0,
            name: 'صنف تجريبي جديد',
            desc: 'وصف الصنف التجريبي الجديد المضاف من لوحة الإدارة.',
            price: 95,
            prepTime: '10 دقائق',
            available: true,
            outOfStock: false,
            availableHours: 'طوال اليوم',
            img: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=400&q=80',
            sizes: [],
            modifierGroupIds: [],
          },
          ...prev.items,
        ],
      };
    });
    showToast('تمت إضافة صنف جديد للمنيو');
  }, [appState.categories, commitState, showToast]);

  const handleDeleteItem = useCallback(
    (id: string) => {
      askConfirm('حذف الصنف', 'هل أنت متأكد من حذف هذا الصنف نهائياً؟', () => {
        commitState((prev) => ({
          ...prev,
          items: prev.items.filter((i) => i.id !== id),
        }));
        showToast('تم حذف الصنف');
      });
    },
    [askConfirm, commitState, showToast],
  );

  const handleToggleItemFlag = useCallback(
    (itemId: string, flag: 'available' | 'outOfStock') => {
      commitState((prev) => ({
        ...prev,
        items: prev.items.map((it) =>
          it.id === itemId ? { ...it, [flag]: !it[flag] } : it,
        ),
      }));
      showToast('تم تحديث حالة الصنف');
    },
    [commitState, showToast],
  );

  // إجراءات مجموعات الإضافات
  const handleToggleModifierGroup = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        modifierGroups: prev.modifierGroups.map((g) =>
          g.id === id ? { ...g, active: !g.active } : g,
        ),
      }));
      showToast('تم تحديث حالة المجموعة');
    },
    [commitState, showToast],
  );

  // إجراءات الطاولات
  const handleAddTable = useCallback(() => {
    const num = String(Math.floor(15 + Math.random() * 50));
    commitState((prev) => ({
      ...prev,
      tables: [
        ...prev.tables,
        {
          id: uid('t'),
          number: num,
          name: `طاولة ${num} (جديدة)`,
          seats: 4,
          status: 'available',
        },
      ],
    }));
    showToast(`تمت إضافة طاولة ${num}`);
  }, [commitState, showToast]);

  const handleNotifyCustomerLinkUnavailable = useCallback(
    (tableNumber: string) => {
      showToast(
        `رابط العميل للطاولة ${tableNumber} معزول وغير مفعّل في مشروع لوحة الإدارة المستقل`,
        'fa-circle-info',
      );
    },
    [showToast],
  );

  // إجراءات الإعدادات
  const handleToggleFeature = useCallback(
    (key: keyof FeatureFlags, value: boolean) => {
      commitState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          features: {
            ...prev.settings.features,
            [key]: value,
          },
        },
      }));
      showToast('تم تحديث إعداد الخدمة');
    },
    [commitState, showToast],
  );

  const handleUpdatePricing = useCallback(
    <K extends keyof PricingSettings>(key: K, value: PricingSettings[K]) => {
      commitState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          pricing: {
            ...prev.settings.pricing,
            [key]: value,
          },
        },
      }));
      showToast('تم تحديث إعدادات الحسابات');
    },
    [commitState, showToast],
  );

  const handleToggleIsOpen = useCallback(
    (isOpen: boolean) => {
      commitState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          isOpen,
        },
      }));
      showToast('تم تحديث حالة المطعم');
    },
    [commitState, showToast],
  );

  const handleUpdateAfterBillPolicy = useCallback(
    (afterBillPolicy: AfterBillPolicy) => {
      commitState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          afterBillPolicy,
        },
      }));
      showToast('تم تحديث سياسة ما بعد الفاتورة');
    },
    [commitState, showToast],
  );

  // إجراءات وضع الاختبار
  const handleSimCreateOrder = useCallback(
    (tableId: string) => {
      const it = appState.items[0];
      if (!it) return;
      commitState((prev) => ({
        ...prev,
        orders: [
          {
            id: `ORD-${Math.floor(1000 + Math.random() * 9000)}`,
            tableId,
            createdAt: nowTimeStr(),
            status: 'new',
            couponCode: null,
            batches: [
              {
                id: uid('B'),
                batchNumber: 1,
                sentAt: nowTimeStr(),
                status: 'new',
                items: [
                  {
                    cartItemId: uid('ci'),
                    itemId: it.id,
                    name: it.name,
                    img: it.img,
                    sizeName: null,
                    unitPrice: it.price,
                    qty: 2,
                    modifiers: [],
                    note: 'طلب محاكاة',
                  },
                ],
              },
            ],
          },
          ...prev.orders,
        ],
      }));
      showToast('تم إنشاء طلب تجريبي جديد');
    },
    [appState.items, commitState, showToast],
  );

  const handleSimWaiterCall = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      waiterCalls: [
        {
          id: uid('wc'),
          tableId: 't_3',
          tableName: 'طاولة 3 (VIP)',
          reason: 'طلب إضافي',
          note: 'محاكاة من وضع الاختبار',
          createdAt: nowTimeStr(),
          status: 'pending',
        },
        ...prev.waiterCalls,
      ],
    }));
    showToast('تم إنشاء استدعاء نادل تجريبي');
  }, [commitState, showToast]);

  const handleResetAllDemoData = useCallback(() => {
    askConfirm(
      'إعادة ضبط النموذج',
      'سيتم حذف جميع الطلبات والتعديلات الحالية والعودة إلى البيانات الافتراضية لـ QREZA Restaurant. هل أنت متأكد؟',
      () => {
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {
          // ignore storage removal errors
        }
        const defaults = createDefaultState();
        persistState(defaults);
        setAppState(defaults);
        showToast('تمت إعادة ضبط النموذج إلى البيانات الافتراضية');
      },
    );
  }, [askConfirm, showToast]);

  const getTabButtonClass = (tabKey: AdminTabKey): string => {
    const isAct = currentAdminTab === tabKey;
    if (tabKey === 'testing' && isAct) {
      return 'admin-tab-btn shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-all bg-red-600 text-white shadow';
    }
    if (isAct) {
      return 'admin-tab-btn shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-all bg-gold text-obsidian shadow';
    }
    if (tabKey === 'testing') {
      return 'admin-tab-btn shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-all bg-charcoal border border-red-500/35 text-red-300 hover:border-red-400';
    }
    return 'admin-tab-btn shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-all bg-charcoal border border-gold/25 text-neutral-300 hover:border-gold/60';
  };

  return (
    <>
      {/* حاوية لوحة إدارة المطعم */}
      <div className="w-full max-w-6xl px-3 sm:px-6 py-5 flex-grow" id="adminAppWrapper">
        <div className="bg-slatePanel/95 border border-gold/30 rounded-3xl shadow-2xl overflow-hidden flex flex-col min-h-[760px]">
          {/* رأس لوحة المطعم */}
          <div className="bg-obsidian/90 border-b border-gold/25 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-gold-gradient flex items-center gap-2">
                <i className="fa-solid fa-store text-gold" />
                <span>لوحة إدارة المطعم — {appState.settings.restaurantName}</span>
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                إدارة الطلبات، المنيو، الطاولات، الإضافات، والإعدادات المالية.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span
                id="adminAlertBadge"
                className={`${
                  totalAlerts > 0 ? '' : 'hidden '
                }px-3 py-1 rounded-full bg-red-500/20 border border-red-500/40 text-red-300 text-[11px] font-bold`}
              >
                <i className="fa-solid fa-bell ml-1 animate-pulse" />
                <span id="adminAlertCount">{totalAlerts}</span> تنبيهات
              </span>
              <span className="px-3 py-1 rounded-full bg-gold/10 border border-gold/35 text-gold-light text-[11px] font-bold">
                <i className="fa-solid fa-database ml-1" />
                LocalStorage نشط
              </span>
            </div>
          </div>

          {/* تبويبات لوحة التحكم */}
          <div className="bg-obsidian/60 border-b border-gold/20 px-4 py-2 flex gap-2 overflow-x-auto no-scrollbar">
            {ADMIN_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={getTabButtonClass(tab.key)}
                data-tab={tab.key}
                onClick={() => setCurrentAdminTab(tab.key)}
              >
                <i className={`fa-solid ${tab.icon} ml-1.5`} />
                {tab.label}
              </button>
            ))}
          </div>

          {/* محتوى تبويبات الإدارة */}
          <div className="p-4 sm:p-6 flex-grow overflow-y-auto" id="adminTabContent">
            {currentAdminTab === 'summary' && <SummaryTab state={appState} />}
            {currentAdminTab === 'orders' && (
              <OrdersTab
                state={appState}
                onResolveWaiterCall={handleResolveWaiterCall}
                onUpdateOrderStatus={handleUpdateOrderStatus}
                onUpdateBatchStatus={handleUpdateBatchStatus}
                onReopenOrder={handleReopenOrder}
                onCloseOrder={handleCloseOrder}
              />
            )}
            {currentAdminTab === 'menu' && (
              <MenuTab
                state={appState}
                onAddCategory={handleAddCategory}
                onDeleteCategory={handleDeleteCategory}
                onAddItem={handleAddItem}
                onDeleteItem={handleDeleteItem}
                onToggleItemFlag={handleToggleItemFlag}
              />
            )}
            {currentAdminTab === 'modifiers' && (
              <ModifiersTab
                state={appState}
                onToggleModifierGroup={handleToggleModifierGroup}
              />
            )}
            {currentAdminTab === 'tables' && (
              <TablesTab
                state={appState}
                onAddTable={handleAddTable}
                onNotifyCustomerLinkUnavailable={handleNotifyCustomerLinkUnavailable}
              />
            )}
            {currentAdminTab === 'settings' && (
              <SettingsTab
                state={appState}
                onToggleFeature={handleToggleFeature}
                onUpdatePricing={handleUpdatePricing}
                onToggleIsOpen={handleToggleIsOpen}
                onUpdateAfterBillPolicy={handleUpdateAfterBillPolicy}
              />
            )}
            {currentAdminTab === 'testing' && (
              <TestingTab
                onSimCreateOrder={handleSimCreateOrder}
                onSimWaiterCall={handleSimWaiterCall}
                onNotifyCustomerLinkUnavailable={handleNotifyCustomerLinkUnavailable}
                onResetAllDemoData={handleResetAllDemoData}
              />
            )}
          </div>
        </div>
      </div>

      {/* نافذة التأكيد (Confirm Dialog Modal) */}
      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        onConfirm={handleConfirmYes}
        onCancel={closeConfirmDialog}
      />

      {/* إشعار منبثق (Toast Notification) */}
      <Toast visible={toast.visible} message={toast.message} icon={toast.icon} />
    </>
  );
}
