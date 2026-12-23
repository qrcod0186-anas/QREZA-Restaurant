import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Toast } from './components/Toast';
import { AccountStatusApproved } from './components/auth/AccountStatusApproved';
import { AccountStatusPending } from './components/auth/AccountStatusPending';
import { AccountStatusRejected } from './components/auth/AccountStatusRejected';
import { AccountStatusSuspended } from './components/auth/AccountStatusSuspended';
import { AuthShell } from './components/auth/AuthShell';
import { CompleteProfileView } from './components/auth/CompleteProfileView';
import { ForgotPasswordView } from './components/auth/ForgotPasswordView';
import { LoginView } from './components/auth/LoginView';
import { RegisterView } from './components/auth/RegisterView';
import { MenuTab } from './components/tabs/MenuTab';
import type { DbSyncStatus } from './components/tabs/MenuTab';
import { ModifiersTab } from './components/tabs/ModifiersTab';
import { OrdersTab } from './components/tabs/OrdersTab';
import { SettingsTab } from './components/tabs/SettingsTab';
import { SummaryTab } from './components/tabs/SummaryTab';
import { TablesTab } from './components/tabs/TablesTab';
import { TestingTab } from './components/tabs/TestingTab';
import { isSupabaseConfigured } from './lib/supabaseClient';
import { authService, buildStatusPreviewAccount } from './services/authService';
import {
  archiveCategory,
  archiveItemSize,
  archiveMenuItem,
  createCategory,
  createItemSize,
  createMenuItem,
  fetchRestaurantMenu,
  updateCategory,
  updateMenuItem,
} from './services/menuService';
import type { CategoryFormInput, MenuItemFormInput } from './services/menuService';
import {
  archiveModifierGroup,
  archiveModifierOption,
  createModifierGroup,
  createModifierOption,
  fetchModifierGroups,
  replaceItemModifierGroups,
  updateModifierGroup,
} from './services/modifierService';
import type { ModifierGroupFormInput } from './services/modifierService';
import {
  createRestaurantTable,
  fetchRestaurantTables,
  setTableArchivedState,
  updateRestaurantTable,
} from './services/tablesService';
import type { TableFormInput } from './services/tablesService';
import {
  INVOICES_STORAGE_KEY,
  LEGACY_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  createDefaultState,
  getStatusMeta,
  loadInvoicesSlice,
  loadSettingsSlice,
  loadState,
  nowTimeStr,
  persistInvoicesSlice,
  persistSettingsSlice,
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
import type {
  AuthView,
  RestaurantAccountStatus,
  RestaurantAccountSummary,
} from './types/auth';
import {
  calculateTotals,
  closeTableInvoice,
  flattenOrderItems,
  getActiveInvoices,
  getUnprocessedBatches,
  processBatch,
  submitBatchToTable,
} from './utils/invoiceEngine';
import type { SubmitBatchPayload } from './utils/invoiceEngine';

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
  details?: ReactNode;
  confirmLabel?: string;
  onConfirm: (() => void) | null;
}

export default function App() {
  const initialLoadRef = useRef<ReturnType<typeof loadState> | null>(null);
  if (initialLoadRef.current === null) {
    initialLoadRef.current = loadState();
  }

  const [appState, setAppState] = useState<AppState>(() => initialLoadRef.current!.state);
  const stateRef = useRef<AppState>(appState);
  stateRef.current = appState;

  const [currentAdminTab, setCurrentAdminTab] = useState<AdminTabKey>('summary');
  const [authView, setAuthView] = useState<AuthView>('login');
  const [activeAccount, setActiveAccount] = useState<RestaurantAccountSummary | null>(null);
  const [dbSyncStatus, setDbSyncStatus] = useState<DbSyncStatus>(
    isSupabaseConfigured ? 'idle' : 'unconfigured',
  );
  const [dbError, setDbError] = useState<string | null>(null);
  const [lastSubmittedPayload, setLastSubmittedPayload] =
    useState<SubmitBatchPayload | null>(null);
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
    }, 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // إظهار تنبيه عند الترقية من الإصدار القديم أو عند تلف أحد أقسام التخزين
  useEffect(() => {
    const boot = initialLoadRef.current;
    if (!boot) return;
    if (boot.warnings.length > 0) {
      showToast(boot.warnings[0], 'fa-triangle-exclamation');
    } else if (boot.migratedFromLegacy) {
      showToast('تمت ترقية البيانات السابقة إلى نظام الفواتير والدفعات (v2)', 'fa-rotate');
    }
  }, [showToast]);

  // استعادة جلسة Supabase Auth الحقيقية إن كانت متغيرات البيئة مضبوطة
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;

    (async () => {
      const res = await authService.getCurrentAccount();
      if (cancelled) return;
      if (res.ok && res.data) {
        setActiveAccount(res.data);
        setAuthView(authService.canAccessDashboard(res.data) ? 'dashboard' : 'status');
      } else if (res.errorCode === 'RESTAURANT_PROFILE_MISSING') {
        setAuthView('complete_profile');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const isDbConnected = Boolean(
    isSupabaseConfigured &&
      activeAccount &&
      !activeAccount.isPreviewOnly &&
      typeof activeAccount.id === 'string' &&
      activeAccount.id.trim().length > 0 &&
      activeAccount.status === 'approved',
  );

  const syncCatalogFromSupabase = useCallback(
    async (restaurantId: string) => {
      if (!isSupabaseConfigured || !restaurantId.trim()) return;
      setDbSyncStatus('loading');
      setDbError(null);

      const [menuRes, modRes, tablesRes] = await Promise.all([
        fetchRestaurantMenu(restaurantId, false),
        fetchModifierGroups(restaurantId, false),
        fetchRestaurantTables(restaurantId, true),
      ]);

      if (!menuRes.ok || !modRes.ok || !tablesRes.ok) {
        const msg =
          menuRes.message ||
          modRes.message ||
          tablesRes.message ||
          'تعذر تحميل بيانات المنيو أو الطاولات من Supabase.';
        setDbSyncStatus('error');
        setDbError(msg);
        showToast(
          'تعذر تحميل بيانات المنيو من Supabase — الفواتير والطلبات المحلية محفوظة دون تغيير',
          'fa-triangle-exclamation',
        );
        return;
      }

      // تحديث المنيو والإضافات وتعريف الطاولات فقط — الطلبات والفواتير والأرشيف لا تُمس إطلاقًا
      setAppState((prev) => {
        const prevStatusById = new Map(prev.tables.map((t) => [t.id, t.status]));
        const mergedTables = (tablesRes.data || []).map((t) => ({
          ...t,
          status: prevStatusById.get(t.id) || t.status,
        }));
        const next: AppState = {
          ...prev,
          categories: menuRes.data?.categories || [],
          items: menuRes.data?.items || [],
          modifierGroups: modRes.data || [],
          tables: mergedTables,
        };
        stateRef.current = next;
        return next;
      });
      setDbSyncStatus('ready');
      setDbError(null);
    },
    [showToast],
  );

  useEffect(() => {
    if (authView === 'dashboard' && isDbConnected && activeAccount?.id) {
      void syncCatalogFromSupabase(activeAccount.id);
    }
  }, [authView, isDbConnected, activeAccount?.id, syncCatalogFromSupabase]);

  const applySettingsUpdate = useCallback(
    (updater: (prev: AppState) => AppState): boolean => {
      const next = updater(stateRef.current);
      stateRef.current = next;
      setAppState(next);
      const saved = persistSettingsSlice(next);
      if (!saved.ok) {
        showToast(
          saved.error || 'تعذر حفظ إعدادات المطعم في LocalStorage',
          'fa-triangle-exclamation',
        );
        return false;
      }
      return true;
    },
    [showToast],
  );

  const applyInvoicesUpdate = useCallback(
    (updater: (prev: AppState) => AppState): boolean => {
      const next = updater(stateRef.current);
      stateRef.current = next;
      setAppState(next);
      const saved = persistInvoicesSlice(next);
      if (!saved.ok) {
        showToast(
          saved.error || 'تعذر حفظ بيانات الفواتير والدفعات في LocalStorage',
          'fa-triangle-exclamation',
        );
        return false;
      }
      return true;
    },
    [showToast],
  );

  const applyFullState = useCallback(
    (next: AppState, mode: 'settings' | 'invoices' | 'both'): boolean => {
      stateRef.current = next;
      setAppState(next);
      const res =
        mode === 'settings'
          ? persistSettingsSlice(next)
          : mode === 'invoices'
            ? persistInvoicesSlice(next)
            : persistState(next);
      if (!res.ok) {
        showToast(
          res.error || 'تعذر حفظ البيانات محلياً في LocalStorage',
          'fa-triangle-exclamation',
        );
        return false;
      }
      return true;
    },
    [showToast],
  );

  // مزامنة تلقائية بين تبويبات المتصفح لكل قسم تخزين باستقلالية
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === SETTINGS_STORAGE_KEY) {
        const res = loadSettingsSlice(stateRef.current);
        if (res.ok) {
          const merged: AppState = { ...stateRef.current, ...res.slice };
          stateRef.current = merged;
          setAppState(merged);
          showToast('تم تحديث إعدادات المطعم والمنيو من جلسة أخرى', 'fa-rotate');
        }
      } else if (e.key === INVOICES_STORAGE_KEY) {
        const res = loadInvoicesSlice(stateRef.current);
        if (res.ok) {
          const merged: AppState = { ...stateRef.current, ...res.slice };
          stateRef.current = merged;
          setAppState(merged);
          showToast('تم تحديث الفواتير والدفعات من جلسة أخرى', 'fa-rotate');
        }
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [showToast]);

  const askConfirm = useCallback(
    (
      title: string,
      message: string,
      onConfirm: () => void,
      options?: { details?: ReactNode; confirmLabel?: string },
    ) => {
      setConfirmState({
        open: true,
        title,
        message,
        details: options?.details,
        confirmLabel: options?.confirmLabel,
        onConfirm,
      });
    },
    [],
  );

  const closeConfirmDialog = useCallback(() => {
    setConfirmState((prev) => ({
      ...prev,
      open: false,
      details: undefined,
      confirmLabel: undefined,
      onConfirm: null,
    }));
  }, []);

  const handleConfirmYes = useCallback(() => {
    if (confirmState.onConfirm) {
      confirmState.onConfirm();
    }
    closeConfirmDialog();
  }, [confirmState, closeConfirmDialog]);

  // حساب عدد التنبيهات (الدفعات الجديدة غير المعالجة + طلبات الفاتورة + استدعاءات النادل المعلقة)
  const activeInvoices = getActiveInvoices(appState);
  const newBatchesAlertCount = activeInvoices.reduce(
    (sum, inv) => sum + getUnprocessedBatches(inv).length,
    0,
  );
  const billRequestedAlertCount = activeInvoices.filter(
    (o) => o.status === 'bill_requested',
  ).length;
  const waiterAlertCount = appState.waiterCalls.filter(
    (c) => c.status === 'pending',
  ).length;
  const totalAlerts = newBatchesAlertCount + billRequestedAlertCount + waiterAlertCount;

  // إجراءات الطلبات والفواتير والدفعات
  const handleResolveWaiterCall = useCallback(
    (id: string) => {
      applyInvoicesUpdate((prev) => ({
        ...prev,
        waiterCalls: prev.waiterCalls.map((c) =>
          c.id === id ? { ...c, status: 'resolved' } : c,
        ),
      }));
      showToast('تم إغلاق استدعاء النادل');
    },
    [applyInvoicesUpdate, showToast],
  );

  const handleUpdateOrderStatus = useCallback(
    (orderId: string, status: OrderStatusKey) => {
      if (status === 'closed') return;
      applyInvoicesUpdate((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status } : o)),
      }));
      showToast(`تم تغيير حالة الفاتورة ${orderId} إلى "${getStatusMeta(status).label}"`);
    },
    [applyInvoicesUpdate, showToast],
  );

  const handleUpdateBatchStatus = useCallback(
    (orderId: string, batchId: string, status: OrderStatusKey) => {
      applyInvoicesUpdate((prev) => ({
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
    [applyInvoicesUpdate, showToast],
  );

  const handleProcessBatch = useCallback(
    (invoiceId: string, batchId: string, unavailableCartItemIds: string[]) => {
      const result = processBatch(
        stateRef.current,
        invoiceId,
        batchId,
        unavailableCartItemIds,
      );

      if (result.error) {
        showToast(result.error, 'fa-triangle-exclamation');
        return;
      }

      if (result.alreadyProcessed) {
        showToast(
          'تمت معالجة هذه الدفعة سابقًا — لا يمكن إعادة المعالجة أو تكرار الخصم',
          'fa-shield-halved',
        );
        return;
      }

      applyFullState(result.state, 'invoices');
      const unavailCount = result.newNotifications.length;
      if (unavailCount > 0) {
        showToast(
          `تم بدء تجهيز الدفعة #${result.batch?.batchNumber} وتسجيل ${unavailCount} صنف غير متوفر مع خصم قيمته وحفظ إشعار محلي`,
          'fa-fire-burner',
        );
      } else {
        showToast(
          `تم بدء تجهيز جميع أصناف الدفعة #${result.batch?.batchNumber}`,
          'fa-fire-burner',
        );
      }
    },
    [applyFullState, showToast],
  );

  const handleReopenOrder = useCallback(
    (orderId: string) => {
      handleUpdateOrderStatus(orderId, 'preparing');
    },
    [handleUpdateOrderStatus],
  );

  const handleCloseInvoice = useCallback(
    (invoiceId: string) => {
      const current = stateRef.current;
      const invoice = current.orders.find((o) => o.id === invoiceId);
      if (!invoice) {
        showToast('الفاتورة غير موجودة', 'fa-triangle-exclamation');
        return;
      }

      const unprocessedCount = getUnprocessedBatches(invoice).length;
      if (unprocessedCount > 0) {
        showToast(
          `لا يمكن إغلاق الحساب: يوجد ${unprocessedCount} دفعات جديدة لم تتم معالجتها بعد`,
          'fa-triangle-exclamation',
        );
        return;
      }

      const allItems = flattenOrderItems(invoice);
      const totals = calculateTotals(current, allItems, invoice.couponCode);

      const summaryDetails = (
        <div className="p-3 rounded-2xl bg-obsidian/90 border border-gold/25 space-y-1.5 text-[11px]">
          <div className="flex justify-between">
            <span className="text-neutral-400">رقم الفاتورة / الطاولة:</span>
            <strong className="text-white">
              {invoice.id} — طاولة {invoice.tableNumber} (دورة #{invoice.cycleNumber || 1})
            </strong>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-400">عدد الدفعات / الأصناف:</span>
            <strong className="text-white">
              {invoice.batches.length} دفعات / {allItems.length} أصناف
            </strong>
          </div>
          {totals.unavailableDiscount > 0 && (
            <div className="flex justify-between">
              <span className="text-neutral-400">
                خصم الأصناف غير المتوفرة ({totals.unavailableItemCount}):
              </span>
              <strong className="text-red-300">-{totals.unavailableDiscount} ج.م</strong>
            </div>
          )}
          <div className="flex justify-between pt-1.5 border-t border-gold/20 text-xs">
            <span className="text-gold-light font-bold">إجمالي المبلغ المستحق:</span>
            <strong className="text-gold-light font-extrabold">
              {totals.grandTotal} ج.م
            </strong>
          </div>
        </div>
      );

      askConfirm(
        'تأكيد إغلاق الحساب',
        `سيتم حفظ نسخة نهائية ثابتة من فاتورة الطاولة ${invoice.tableNumber} في الأرشيف وتحرير الطاولة لبدء دورة جديدة.`,
        () => {
          const result = closeTableInvoice(stateRef.current, invoiceId);
          if (result.blocked) {
            if (result.reason === 'unprocessed_batches') {
              showToast(
                `لا يمكن إغلاق الحساب: يوجد ${result.unprocessedCount} دفعات جديدة غير معالجة`,
                'fa-triangle-exclamation',
              );
            } else {
              showToast('تم إغلاق الفاتورة مسبقًا', 'fa-circle-info');
            }
            return;
          }
          // تحديث الفواتير وحالة الطاولة المحررة معًا
          applyFullState(result.state, 'both');
          showToast(
            `تم إغلاق الفاتورة ${invoiceId} وحفظها في الأرشيف بإجمالي ${result.snapshot?.totals.grandTotal ?? 0} ج.م`,
          );
        },
        { details: summaryDetails, confirmLabel: 'تأكيد إغلاق الحساب' },
      );
    },
    [applyFullState, askConfirm, showToast],
  );

  // إجراءات إدارة المنيو
  const handleAddCategory = useCallback(() => {
    applySettingsUpdate((prev) => {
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
  }, [applySettingsUpdate, showToast]);

  const handleDeleteCategory = useCallback(
    (id: string) => {
      askConfirm(
        isDbConnected ? 'أرشفة القسم' : 'حذف القسم',
        isDbConnected
          ? 'هل أنت متأكد من أرشفة هذا القسم؟'
          : 'هل أنت متأكد من حذف هذا القسم؟',
        () => {
          if (isDbConnected && activeAccount?.id) {
            void (async () => {
              const res = await archiveCategory(activeAccount.id!, id);
              if (!res.ok) {
                showToast(res.message || 'تعذر أرشفة القسم', 'fa-triangle-exclamation');
                return;
              }
              setAppState((prev) => {
                const next = {
                  ...prev,
                  categories: prev.categories.filter((c) => c.id !== id),
                };
                stateRef.current = next;
                return next;
              });
              showToast('تمت أرشفة القسم بنجاح');
            })();
            return;
          }
          applySettingsUpdate((prev) => ({
            ...prev,
            categories: prev.categories.filter((c) => c.id !== id),
          }));
          showToast('تم حذف القسم');
        },
      );
    },
    [activeAccount?.id, applySettingsUpdate, askConfirm, isDbConnected, showToast],
  );

  const handleSaveCategory = useCallback(
    async (input: CategoryFormInput, editingId?: string): Promise<boolean> => {
      if (!isDbConnected || !activeAccount?.id) return false;
      const res = editingId
        ? await updateCategory(activeAccount.id, editingId, input)
        : await createCategory(activeAccount.id, input);
      if (!res.ok || !res.data) {
        showToast(res.message || 'تعذر حفظ القسم', 'fa-triangle-exclamation');
        return false;
      }
      const saved = res.data;
      setAppState((prev) => {
        const categories = editingId
          ? prev.categories.map((c) => (c.id === editingId ? saved : c))
          : [...prev.categories, saved];
        const next = { ...prev, categories };
        stateRef.current = next;
        return next;
      });
      showToast(editingId ? 'تم تحديث القسم بنجاح' : 'تمت إضافة القسم بنجاح');
      return true;
    },
    [activeAccount?.id, isDbConnected, showToast],
  );

  const handleAddItem = useCallback(() => {
    if (!stateRef.current.categories[0]?.id) return;
    applySettingsUpdate((prev) => {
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
  }, [applySettingsUpdate, showToast]);

  const handleSaveItem = useCallback(
    async (
      input: MenuItemFormInput,
      modifierGroupIds: string[],
      editingId?: string,
    ): Promise<boolean> => {
      if (!isDbConnected || !activeAccount?.id) return false;
      const existing = editingId
        ? stateRef.current.items.find((i) => i.id === editingId)
        : undefined;
      const res = editingId
        ? await updateMenuItem(
            activeAccount.id,
            editingId,
            input,
            existing?.sizes || [],
            modifierGroupIds,
          )
        : await createMenuItem(activeAccount.id, input);

      if (!res.ok || !res.data) {
        showToast(res.message || 'تعذر حفظ الصنف', 'fa-triangle-exclamation');
        return false;
      }

      const linkRes = await replaceItemModifierGroups(
        activeAccount.id,
        res.data.id,
        modifierGroupIds,
      );
      if (!linkRes.ok) {
        showToast(
          linkRes.message || 'تم حفظ الصنف لكن تعذر ربط مجموعات الإضافات',
          'fa-triangle-exclamation',
        );
      }

      const saved = { ...res.data, modifierGroupIds };
      setAppState((prev) => {
        const items = editingId
          ? prev.items.map((it) => (it.id === editingId ? saved : it))
          : [...prev.items, saved];
        const next = { ...prev, items };
        stateRef.current = next;
        return next;
      });
      showToast(editingId ? 'تم تحديث الصنف بنجاح' : 'تمت إضافة الصنف بنجاح');
      return true;
    },
    [activeAccount?.id, isDbConnected, showToast],
  );

  const handleAddItemSize = useCallback(
    async (itemId: string, name: string, price: number): Promise<boolean> => {
      if (!isDbConnected || !activeAccount?.id) return false;
      const item = stateRef.current.items.find((i) => i.id === itemId);
      const res = await createItemSize(
        activeAccount.id,
        itemId,
        name,
        price,
        item?.sizes.length || 0,
      );
      if (!res.ok || !res.data) {
        showToast(res.message || 'تعذر إضافة الحجم', 'fa-triangle-exclamation');
        return false;
      }
      const created = res.data;
      setAppState((prev) => {
        const next = {
          ...prev,
          items: prev.items.map((i) =>
            i.id === itemId ? { ...i, sizes: [...i.sizes, created] } : i,
          ),
        };
        stateRef.current = next;
        return next;
      });
      showToast('تمت إضافة الحجم للصنف');
      return true;
    },
    [activeAccount?.id, isDbConnected, showToast],
  );

  const handleArchiveItemSize = useCallback(
    async (itemId: string, sizeId: string): Promise<boolean> => {
      if (!isDbConnected || !activeAccount?.id) return false;
      const res = await archiveItemSize(activeAccount.id, sizeId);
      if (!res.ok) {
        showToast(res.message || 'تعذر أرشفة الحجم', 'fa-triangle-exclamation');
        return false;
      }
      setAppState((prev) => {
        const next = {
          ...prev,
          items: prev.items.map((i) =>
            i.id === itemId
              ? { ...i, sizes: i.sizes.filter((s) => s.id !== sizeId) }
              : i,
          ),
        };
        stateRef.current = next;
        return next;
      });
      showToast('تمت أرشفة الحجم');
      return true;
    },
    [activeAccount?.id, isDbConnected, showToast],
  );

  const handleDeleteItem = useCallback(
    (id: string) => {
      askConfirm(
        isDbConnected ? 'أرشفة الصنف' : 'حذف الصنف',
        isDbConnected
          ? 'هل أنت متأكد من أرشفة هذا الصنف؟'
          : 'هل أنت متأكد من حذف هذا الصنف نهائياً؟',
        () => {
          if (isDbConnected && activeAccount?.id) {
            void (async () => {
              const res = await archiveMenuItem(activeAccount.id!, id);
              if (!res.ok) {
                showToast(res.message || 'تعذر أرشفة الصنف', 'fa-triangle-exclamation');
                return;
              }
              setAppState((prev) => {
                const next = {
                  ...prev,
                  items: prev.items.filter((i) => i.id !== id),
                };
                stateRef.current = next;
                return next;
              });
              showToast('تمت أرشفة الصنف');
            })();
            return;
          }
          applySettingsUpdate((prev) => ({
            ...prev,
            items: prev.items.filter((i) => i.id !== id),
          }));
          showToast('تم حذف الصنف');
        },
      );
    },
    [activeAccount?.id, applySettingsUpdate, askConfirm, isDbConnected, showToast],
  );

  const handleToggleItemFlag = useCallback(
    (itemId: string, flag: 'available' | 'outOfStock') => {
      if (isDbConnected && activeAccount?.id) {
        const target = stateRef.current.items.find((it) => it.id === itemId);
        if (!target) return;
        const nextVal = !target[flag];
        void (async () => {
          const res = await updateMenuItem(
            activeAccount.id!,
            itemId,
            flag === 'available' ? { available: nextVal } : { outOfStock: nextVal },
            target.sizes,
            target.modifierGroupIds,
          );
          if (!res.ok || !res.data) {
            showToast(res.message || 'تعذر تحديث حالة الصنف', 'fa-triangle-exclamation');
            return;
          }
          const updated = res.data;
          setAppState((prev) => {
            const next = {
              ...prev,
              items: prev.items.map((it) => (it.id === itemId ? updated : it)),
            };
            stateRef.current = next;
            return next;
          });
          showToast('تم تحديث حالة الصنف');
        })();
        return;
      }
      applySettingsUpdate((prev) => ({
        ...prev,
        items: prev.items.map((it) =>
          it.id === itemId ? { ...it, [flag]: !it[flag] } : it,
        ),
      }));
      showToast('تم تحديث حالة الصنف');
    },
    [activeAccount?.id, applySettingsUpdate, isDbConnected, showToast],
  );

  // إجراءات مجموعات الإضافات
  const handleToggleModifierGroup = useCallback(
    (id: string) => {
      if (isDbConnected && activeAccount?.id) {
        const target = stateRef.current.modifierGroups.find((g) => g.id === id);
        if (!target) return;
        void (async () => {
          const res = await updateModifierGroup(
            activeAccount.id!,
            id,
            { active: !target.active },
            target.options,
          );
          if (!res.ok || !res.data) {
            showToast(res.message || 'تعذر تحديث حالة المجموعة', 'fa-triangle-exclamation');
            return;
          }
          const updated = res.data;
          setAppState((prev) => {
            const next = {
              ...prev,
              modifierGroups: prev.modifierGroups.map((g) => (g.id === id ? updated : g)),
            };
            stateRef.current = next;
            return next;
          });
          showToast('تم تحديث حالة المجموعة');
        })();
        return;
      }
      applySettingsUpdate((prev) => ({
        ...prev,
        modifierGroups: prev.modifierGroups.map((g) =>
          g.id === id ? { ...g, active: !g.active } : g,
        ),
      }));
      showToast('تم تحديث حالة المجموعة');
    },
    [activeAccount?.id, applySettingsUpdate, isDbConnected, showToast],
  );

  const handleSaveModifierGroup = useCallback(
    async (input: ModifierGroupFormInput, editingId?: string): Promise<boolean> => {
      if (!isDbConnected || !activeAccount?.id) return false;
      const existing = editingId
        ? stateRef.current.modifierGroups.find((g) => g.id === editingId)
        : undefined;
      const res = editingId
        ? await updateModifierGroup(
            activeAccount.id,
            editingId,
            input,
            existing?.options || [],
          )
        : await createModifierGroup(activeAccount.id, input);
      if (!res.ok || !res.data) {
        showToast(res.message || 'تعذر حفظ مجموعة الإضافات', 'fa-triangle-exclamation');
        return false;
      }
      const saved = res.data;
      setAppState((prev) => {
        const modifierGroups = editingId
          ? prev.modifierGroups.map((g) => (g.id === editingId ? saved : g))
          : [...prev.modifierGroups, saved];
        const next = { ...prev, modifierGroups };
        stateRef.current = next;
        return next;
      });
      showToast(editingId ? 'تم تحديث مجموعة الإضافات' : 'تمت إضافة مجموعة إضافات جديدة');
      return true;
    },
    [activeAccount?.id, isDbConnected, showToast],
  );

  const handleArchiveModifierGroup = useCallback(
    (id: string) => {
      if (!isDbConnected || !activeAccount?.id) return;
      askConfirm('أرشفة مجموعة الإضافات', 'هل أنت متأكد من أرشفة هذه المجموعة؟', () => {
        void (async () => {
          const res = await archiveModifierGroup(activeAccount.id!, id);
          if (!res.ok) {
            showToast(res.message || 'تعذر أرشفة المجموعة', 'fa-triangle-exclamation');
            return;
          }
          setAppState((prev) => {
            const next = {
              ...prev,
              modifierGroups: prev.modifierGroups.filter((g) => g.id !== id),
            };
            stateRef.current = next;
            return next;
          });
          showToast('تمت أرشفة مجموعة الإضافات');
        })();
      });
    },
    [activeAccount?.id, askConfirm, isDbConnected, showToast],
  );

  const handleAddModifierOption = useCallback(
    async (groupId: string, name: string, price: number): Promise<boolean> => {
      if (!isDbConnected || !activeAccount?.id) return false;
      const group = stateRef.current.modifierGroups.find((g) => g.id === groupId);
      const res = await createModifierOption(
        activeAccount.id,
        groupId,
        name,
        price,
        group?.options.length || 0,
      );
      if (!res.ok || !res.data) {
        showToast(res.message || 'تعذر إضافة خيار الإضافة', 'fa-triangle-exclamation');
        return false;
      }
      const created = res.data;
      setAppState((prev) => {
        const next = {
          ...prev,
          modifierGroups: prev.modifierGroups.map((g) =>
            g.id === groupId ? { ...g, options: [...g.options, created] } : g,
          ),
        };
        stateRef.current = next;
        return next;
      });
      showToast('تمت إضافة الخيار بنجاح');
      return true;
    },
    [activeAccount?.id, isDbConnected, showToast],
  );

  const handleArchiveModifierOption = useCallback(
    async (groupId: string, optionId: string): Promise<boolean> => {
      if (!isDbConnected || !activeAccount?.id) return false;
      const res = await archiveModifierOption(activeAccount.id, optionId);
      if (!res.ok) {
        showToast(res.message || 'تعذر أرشفة الخيار', 'fa-triangle-exclamation');
        return false;
      }
      setAppState((prev) => {
        const next = {
          ...prev,
          modifierGroups: prev.modifierGroups.map((g) =>
            g.id === groupId
              ? { ...g, options: g.options.filter((o) => o.id !== optionId) }
              : g,
          ),
        };
        stateRef.current = next;
        return next;
      });
      showToast('تمت أرشفة الخيار');
      return true;
    },
    [activeAccount?.id, isDbConnected, showToast],
  );

  // إجراءات الطاولات
  const handleAddTable = useCallback(() => {
    const usedNumbers = new Set(stateRef.current.tables.map((t) => t.number));
    let candidate = Math.floor(15 + Math.random() * 50);
    while (usedNumbers.has(String(candidate))) {
      candidate += 1;
    }
    const num = String(candidate);
    applySettingsUpdate((prev) => ({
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
  }, [applySettingsUpdate, showToast]);

  const handleSaveTable = useCallback(
    async (input: TableFormInput, editingId?: string): Promise<boolean> => {
      if (!isDbConnected || !activeAccount?.id) return false;
      const existing = editingId
        ? stateRef.current.tables.find((t) => t.id === editingId)
        : undefined;
      const res = editingId
        ? await updateRestaurantTable(
            activeAccount.id,
            editingId,
            input,
            existing?.status || 'available',
          )
        : await createRestaurantTable(activeAccount.id, input);

      if (!res.ok || !res.data) {
        showToast(
          res.message || 'تعذر حفظ تعريف الطاولة أو ربط كارت QR',
          'fa-triangle-exclamation',
        );
        return false;
      }

      const saved = res.data;
      setAppState((prev) => {
        const tables = editingId
          ? prev.tables.map((t) => (t.id === editingId ? saved : t))
          : [...prev.tables, saved];
        const next = { ...prev, tables };
        stateRef.current = next;
        return next;
      });
      showToast(editingId ? 'تم تحديث تعريف الطاولة' : 'تمت إضافة الطاولة في قاعدة البيانات');
      return true;
    },
    [activeAccount?.id, isDbConnected, showToast],
  );

  const handleToggleArchiveTable = useCallback(
    async (tableId: string, archived: boolean): Promise<boolean> => {
      if (!isDbConnected || !activeAccount?.id) return false;
      const existing = stateRef.current.tables.find((t) => t.id === tableId);
      const res = await setTableArchivedState(
        activeAccount.id,
        tableId,
        archived,
        existing?.status || 'available',
      );
      if (!res.ok || !res.data) {
        showToast(
          res.message || (archived ? 'تعذر أرشفة الطاولة' : 'تعذر إعادة تفعيل الطاولة'),
          'fa-triangle-exclamation',
        );
        return false;
      }
      const saved = res.data;
      setAppState((prev) => {
        const next = {
          ...prev,
          tables: prev.tables.map((t) => (t.id === tableId ? saved : t)),
        };
        stateRef.current = next;
        return next;
      });
      showToast(archived ? 'تمت أرشفة الطاولة' : 'تمت إعادة تفعيل الطاولة');
      return true;
    },
    [activeAccount?.id, isDbConnected, showToast],
  );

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
      applySettingsUpdate((prev) => ({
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
    [applySettingsUpdate, showToast],
  );

  const handleUpdatePricing = useCallback(
    <K extends keyof PricingSettings>(key: K, value: PricingSettings[K]) => {
      applySettingsUpdate((prev) => ({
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
    [applySettingsUpdate, showToast],
  );

  const handleToggleIsOpen = useCallback(
    (isOpen: boolean) => {
      applySettingsUpdate((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          isOpen,
        },
      }));
      showToast('تم تحديث حالة المطعم');
    },
    [applySettingsUpdate, showToast],
  );

  const handleUpdateAfterBillPolicy = useCallback(
    (afterBillPolicy: AfterBillPolicy) => {
      applySettingsUpdate((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          afterBillPolicy,
        },
      }));
      showToast('تم تحديث سياسة ما بعد الفاتورة');
    },
    [applySettingsUpdate, showToast],
  );

  // إجراءات وضع الاختبار (تستهدف الطاولة المختارة فقط)
  const handleSimSendBatch = useCallback(
    (tableId: string, visitorLabel: string, preset: 'first' | 'second') => {
      const current = stateRef.current;
      const items = current.items;
      if (items.length === 0) return;

      const selectedItems =
        preset === 'first'
          ? [
              {
                itemId: items[0].id,
                name: items[0].name,
                img: items[0].img,
                sizeName: items[0].sizes[0]?.name || null,
                unitPrice: items[0].price,
                qty: 1,
                modifiers: [],
                note: 'طلب محاكاة — الدفعة الأولى',
              },
              ...(items[1]
                ? [
                    {
                      itemId: items[1].id,
                      name: items[1].name,
                      img: items[1].img,
                      sizeName: items[1].sizes[0]?.name || null,
                      unitPrice: items[1].price,
                      qty: 1,
                      modifiers: [],
                      note: '',
                    },
                  ]
                : []),
            ]
          : [
              {
                itemId: (items[4] || items[2] || items[0]).id,
                name: (items[4] || items[2] || items[0]).name,
                img: (items[4] || items[2] || items[0]).img,
                sizeName: null,
                unitPrice: (items[4] || items[2] || items[0]).price,
                qty: 1,
                modifiers: [],
                note: `طلب إضافي من ${visitorLabel}`,
              },
            ];

      const payload: SubmitBatchPayload = {
        tableId,
        idempotencyKey: uid(`idem_t${tableId}_${preset}`),
        sourceLabel: visitorLabel,
        items: selectedItems,
      };

      const res = submitBatchToTable(current, payload);
      if (res.error) {
        showToast(res.error, 'fa-triangle-exclamation');
        return;
      }
      if (res.duplicate) {
        showToast('تم منع تكرار الدفعة بنفس مفتاح Idempotency', 'fa-shield-halved');
        return;
      }

      setLastSubmittedPayload(payload);
      applyFullState(res.state, 'both');
      showToast(
        res.createdNewInvoice
          ? `تم فتح فاتورة جديدة ${res.invoice?.id} للطاولة ${res.invoice?.tableNumber} وإرسال الدفعة #${res.batch?.batchNumber}`
          : `تمت إضافة الدفعة #${res.batch?.batchNumber} إلى الفاتورة النشطة ${res.invoice?.id}`,
      );
    },
    [applyFullState, showToast],
  );

  const handleSimDuplicateLastBatch = useCallback(() => {
    if (!lastSubmittedPayload) {
      showToast('أرسل دفعة أولاً ثم اختبر منع التكرار', 'fa-circle-info');
      return;
    }
    const res = submitBatchToTable(stateRef.current, lastSubmittedPayload);
    if (res.duplicate) {
      showToast(
        `تم منع تكرار الدفعة بنجاح (Idempotency Key: ${lastSubmittedPayload.idempotencyKey.slice(0, 20)})`,
        'fa-shield-halved',
      );
      return;
    }
    applyFullState(res.state, 'both');
    showToast('تم إرسال الدفعة', 'fa-circle-info');
  }, [applyFullState, lastSubmittedPayload, showToast]);

  const handleSimReplacementBatch = useCallback(
    (tableId: string) => {
      const current = stateRef.current;
      const targetNotification = current.notifications.find(
        (n) => n.tableId === tableId && !n.replacementBatchId,
      );
      if (!targetNotification) {
        showToast(
          'لا توجد إشعارات نقص بدون بديل على هذه الطاولة حاليًا',
          'fa-circle-info',
        );
        return;
      }

      const fallbackItem =
        current.items.find((it) => it.id !== targetNotification.itemId && !it.outOfStock) ||
        current.items[0];
      if (!fallbackItem) return;

      const payload: SubmitBatchPayload = {
        tableId,
        idempotencyKey: uid(`idem_repl_${targetNotification.id}`),
        sourceLabel: `بديل (${targetNotification.itemName})`,
        replacesNotificationId: targetNotification.id,
        items: [
          {
            itemId: fallbackItem.id,
            name: fallbackItem.name,
            img: fallbackItem.img,
            sizeName: fallbackItem.sizes[0]?.name || null,
            unitPrice: fallbackItem.price,
            qty: targetNotification.qty,
            modifiers: [],
            note: `بديل للصنف غير المتوفر: ${targetNotification.itemName}`,
          },
        ],
      };

      const res = submitBatchToTable(current, payload);
      if (res.error || res.duplicate) {
        showToast(res.error || 'تم منع تكرار الدفعة البديلة', 'fa-shield-halved');
        return;
      }
      setLastSubmittedPayload(payload);
      applyFullState(res.state, 'both');
      showToast(
        `تم إرسال طلب بديل كدفعة مستقلة #${res.batch?.batchNumber} مع الاحتفاظ بالدفعة الأصلية وإشعار النقص`,
        'fa-arrows-rotate',
      );
    },
    [applyFullState, showToast],
  );

  const handleSimWaiterCall = useCallback(() => {
    applyInvoicesUpdate((prev) => ({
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
  }, [applyInvoicesUpdate, showToast]);

  const handleResetAllDemoData = useCallback(() => {
    askConfirm(
      'إعادة ضبط النموذج',
      'سيتم حذف جميع الفواتير والدفعات والأرشيف والتعديلات الحالية والعودة إلى البيانات الافتراضية لـ QREZA Restaurant. هل أنت متأكد؟',
      () => {
        try {
          localStorage.removeItem(SETTINGS_STORAGE_KEY);
          localStorage.removeItem(INVOICES_STORAGE_KEY);
          localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
          // ignore storage removal errors
        }
        setLastSubmittedPayload(null);
        const defaults = createDefaultState();
        applyFullState(defaults, 'both');
        showToast('تمت إعادة ضبط النموذج إلى البيانات الافتراضية');
      },
    );
  }, [applyFullState, askConfirm, showToast]);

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

  const handlePreviewStatus = useCallback(
    (status: RestaurantAccountStatus) => {
      const previewAccount = buildStatusPreviewAccount(status);
      setActiveAccount(previewAccount);
      setAuthView('status');
    },
    [],
  );

  const getDashboardBlockMessage = useCallback(
    (account: RestaurantAccountSummary | null): string => {
      if (account?.isPreviewOnly) {
        return 'تم منع الدخول: وضع المعاينة ليس مصادقة حقيقية. يتطلب الدخول حسابًا حقيقيًا موثقًا ومعتمدًا.';
      }
      if (!account || typeof account.id !== 'string' || account.id.trim().length === 0) {
        return 'تم منع الدخول: الحساب لا يمتلك معرّف حساب حقيقيًا موثقًا.';
      }
      return 'تم منع الدخول: لوحة المطعم متاحة فقط للحساب المعتمد (Approved).';
    },
    [],
  );

  const handleAuthenticated = useCallback(
    (account: RestaurantAccountSummary) => {
      setActiveAccount(account);
      if (authService.canAccessDashboard(account)) {
        setAuthView('dashboard');
      } else {
        setAuthView('status');
        showToast(getDashboardBlockMessage(account), 'fa-shield-halved');
      }
    },
    [getDashboardBlockMessage, showToast],
  );

  const handleRegistrationPreviewReady = useCallback(
    (account: RestaurantAccountSummary) => {
      setActiveAccount(account);
      setAuthView('status');
    },
    [],
  );

  const handleEnterDashboard = useCallback(() => {
    if (!authService.canAccessDashboard(activeAccount)) {
      setAuthView('status');
      showToast(getDashboardBlockMessage(activeAccount), 'fa-shield-halved');
      return;
    }
    setAuthView('dashboard');
  }, [activeAccount, getDashboardBlockMessage, showToast]);

  const handleSignOut = useCallback(async () => {
    await authService.signOut();
    setActiveAccount(null);
    setAuthView('login');
    showToast('تم تسجيل الخروج والعودة إلى شاشة الدخول', 'fa-right-from-bracket');
  }, [showToast]);

  const canEnterDashboard =
    authView === 'dashboard' && authService.canAccessDashboard(activeAccount);

  if (!canEnterDashboard) {
    const shellMeta = (() => {
      if (authView === 'register') {
        return {
          title: 'إنشاء حساب مطعم جديد',
          subtitle: 'أرسل بيانات مطعمك للمراجعة والاعتماد من إدارة المنصة.',
          icon: 'fa-store',
        };
      }
      if (authView === 'complete_profile') {
        return {
          title: 'استكمال بيانات المطعم',
          subtitle: 'أكمل بيانات مطعمك لإرسال طلب الاعتماد بحالة قيد المراجعة.',
          icon: 'fa-store',
        };
      }
      if (authView === 'forgot_password') {
        return {
          title: 'استعادة كلمة المرور',
          subtitle: 'أدخل بريدك الإلكتروني لإرسال رابط إعادة تعيين كلمة المرور.',
          icon: 'fa-key',
        };
      }
      if (authView === 'status' && activeAccount) {
        if (activeAccount.status === 'pending') {
          return {
            title: 'حالة الحساب: قيد المراجعة',
            subtitle: 'طلبك قيد التدقيق ولا يمكن الدخول إلى لوحة المطعم حاليًا.',
            icon: 'fa-hourglass-half',
          };
        }
        if (activeAccount.status === 'approved') {
          return {
            title: 'حالة الحساب: معتمد',
            subtitle: 'حسابك مفعّل ويمكنك الدخول إلى لوحة إدارة المطعم.',
            icon: 'fa-circle-check',
          };
        }
        if (activeAccount.status === 'rejected') {
          return {
            title: 'حالة الحساب: مرفوض',
            subtitle: 'يرجى مراجعة سبب الرفض الموضح أدناه.',
            icon: 'fa-circle-xmark',
          };
        }
        return {
          title: 'حالة الحساب: معطل',
          subtitle: 'تم إيقاف هذا الحساب مؤقتًا من قِبل الإدارة.',
          icon: 'fa-ban',
        };
      }
      return {
        title: 'تسجيل الدخول إلى لوحة المطعم',
        subtitle: 'الدخول مخصص لحسابات المطاعم المعتمدة فقط.',
        icon: 'fa-right-to-bracket',
      };
    })();

    return (
      <>
        <AuthShell
          title={shellMeta.title}
          subtitle={shellMeta.subtitle}
          icon={shellMeta.icon}
          activePreviewStatus={authView === 'status' ? activeAccount?.status ?? null : null}
          onPreviewStatus={handlePreviewStatus}
        >
          {authView === 'login' && (
            <LoginView
              onNavigateRegister={() => setAuthView('register')}
              onNavigateForgotPassword={() => setAuthView('forgot_password')}
              onAuthenticated={handleAuthenticated}
              onNeedsProfileCompletion={() => setAuthView('complete_profile')}
              onNotify={showToast}
            />
          )}
          {authView === 'register' && (
            <RegisterView
              onNavigateLogin={() => setAuthView('login')}
              onRegistrationPreviewReady={handleRegistrationPreviewReady}
              onNotify={showToast}
            />
          )}
          {authView === 'complete_profile' && (
            <CompleteProfileView
              onCompleted={handleAuthenticated}
              onSignOut={handleSignOut}
              onNotify={showToast}
            />
          )}
          {authView === 'forgot_password' && (
            <ForgotPasswordView
              onNavigateLogin={() => setAuthView('login')}
              onNotify={showToast}
            />
          )}
          {authView === 'status' && activeAccount?.status === 'pending' && (
            <AccountStatusPending
              account={activeAccount}
              onBackToLogin={() => {
                setActiveAccount(null);
                setAuthView('login');
              }}
            />
          )}
          {authView === 'status' && activeAccount?.status === 'approved' && (
            <AccountStatusApproved
              account={activeAccount}
              onEnterDashboard={handleEnterDashboard}
              onBackToLogin={() => {
                setActiveAccount(null);
                setAuthView('login');
              }}
            />
          )}
          {authView === 'status' && activeAccount?.status === 'rejected' && (
            <AccountStatusRejected
              account={activeAccount}
              onNavigateRegister={() => setAuthView('register')}
              onBackToLogin={() => {
                setActiveAccount(null);
                setAuthView('login');
              }}
            />
          )}
          {authView === 'status' && activeAccount?.status === 'suspended' && (
            <AccountStatusSuspended
              account={activeAccount}
              onBackToLogin={() => {
                setActiveAccount(null);
                setAuthView('login');
              }}
            />
          )}
        </AuthShell>

        <Toast visible={toast.visible} message={toast.message} icon={toast.icon} />
      </>
    );
  }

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
                {dbSyncStatus === 'ready'
                  ? 'Supabase + LocalStorage'
                  : 'LocalStorage نشط'}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-3.5 py-1.5 rounded-xl bg-charcoal border border-gold/40 text-gold-light text-xs font-bold hover:bg-gold/15 transition-colors"
              >
                <i className="fa-solid fa-right-from-bracket ml-1" />
                تسجيل الخروج
              </button>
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
                onProcessBatch={handleProcessBatch}
                onReopenOrder={handleReopenOrder}
                onCloseInvoice={handleCloseInvoice}
              />
            )}
            {currentAdminTab === 'menu' && (
              <MenuTab
                state={appState}
                dbSyncStatus={dbSyncStatus}
                dbError={dbError}
                onRetrySync={
                  isDbConnected && activeAccount?.id
                    ? () => void syncCatalogFromSupabase(activeAccount.id!)
                    : undefined
                }
                onAddCategory={handleAddCategory}
                onSaveCategory={isDbConnected ? handleSaveCategory : undefined}
                onDeleteCategory={handleDeleteCategory}
                onAddItem={handleAddItem}
                onSaveItem={isDbConnected ? handleSaveItem : undefined}
                onDeleteItem={handleDeleteItem}
                onToggleItemFlag={handleToggleItemFlag}
                onAddItemSize={isDbConnected ? handleAddItemSize : undefined}
                onArchiveItemSize={isDbConnected ? handleArchiveItemSize : undefined}
              />
            )}
            {currentAdminTab === 'modifiers' && (
              <ModifiersTab
                state={appState}
                dbSyncStatus={dbSyncStatus}
                dbError={dbError}
                onToggleModifierGroup={handleToggleModifierGroup}
                onSaveModifierGroup={isDbConnected ? handleSaveModifierGroup : undefined}
                onArchiveModifierGroup={isDbConnected ? handleArchiveModifierGroup : undefined}
                onAddModifierOption={isDbConnected ? handleAddModifierOption : undefined}
                onArchiveModifierOption={
                  isDbConnected ? handleArchiveModifierOption : undefined
                }
              />
            )}
            {currentAdminTab === 'tables' && (
              <TablesTab
                state={appState}
                dbSyncStatus={dbSyncStatus}
                dbError={dbError}
                onAddTable={handleAddTable}
                onSaveTable={isDbConnected ? handleSaveTable : undefined}
                onToggleArchiveTable={isDbConnected ? handleToggleArchiveTable : undefined}
                onNotifyCustomerLinkUnavailable={handleNotifyCustomerLinkUnavailable}
                onOpenOrdersTab={() => setCurrentAdminTab('orders')}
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
                state={appState}
                lastIdempotencyKey={lastSubmittedPayload?.idempotencyKey ?? null}
                onSimSendBatch={handleSimSendBatch}
                onSimDuplicateLastBatch={handleSimDuplicateLastBatch}
                onSimReplacementBatch={handleSimReplacementBatch}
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
        details={confirmState.details}
        confirmLabel={confirmState.confirmLabel}
        onConfirm={handleConfirmYes}
        onCancel={closeConfirmDialog}
      />

      {/* إشعار منبثق (Toast Notification) */}
      <Toast visible={toast.visible} message={toast.message} icon={toast.icon} />
    </>
  );
}
