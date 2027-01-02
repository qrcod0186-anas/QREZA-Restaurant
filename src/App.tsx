import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SplashScreen } from './components/SplashScreen';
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
import { PricingView } from './components/public/PricingView';
import { PublicLandingView } from './components/public/PublicLandingView';
import { MenuTab } from './components/tabs/MenuTab';
import type { DbSyncStatus } from './components/tabs/MenuTab';
import { ModifiersTab } from './components/tabs/ModifiersTab';
import { OrdersTab } from './components/tabs/OrdersTab';
import { OwnerProfileTab } from './components/tabs/OwnerProfileTab';
import { RestaurantSubscriptionTab } from './components/tabs/RestaurantSubscriptionTab';
import { SettingsTab } from './components/tabs/SettingsTab';
import { SummaryTab } from './components/tabs/SummaryTab';
import { TablesTab } from './components/tabs/TablesTab';
import { isSupabaseConfigured } from './lib/supabaseClient';
import { authService } from './services/authService';
import {
  createEmptyOverview,
  loadRestaurantSubscriptionOverview,
} from './services/realSubscriptionService';
import { subscriptionRequestsService } from './services/subscriptionRequestsService';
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
  bindAndActivateRestaurantTableCard,
  fetchRestaurantTables,
  setRestaurantTableServiceStatus,
  setTableArchivedState,
  updateRestaurantTable,
} from './services/tablesService';
import type { SaveTableResult, TableFormInput } from './services/tablesService';
import {
  addCashierInvoiceItem,
  closeTableInvoiceSession,
  handleBillRequest,
  loadOpenRestaurantSessions,
  resolveWaiterCall,
  reviewOrderBatch,
} from './services/restaurantSessionService';
import type {
  AddCashierItemInput,
  BatchItemDecisionInput,
  BillRequestActionStatus,
  LiveTableSession,
  LiveWaiterCall,
  SessionActionResult,
  WaiterCallStatus,
} from './services/restaurantSessionService';
import { useRestaurantRealtime } from './hooks/useRestaurantRealtime';
import { createDefaultState } from './constants/adminData';
import type {
  AdminTabKey,
  AfterBillPolicy,
  AppState,
  FeatureFlags,
  PricingSettings,
} from './types/admin';
import type {
  AuthView,
  RestaurantAccountSummary,
} from './types/auth';
import type { SelectedPlanIntent } from './types/subscription';
import type { RestaurantSubscriptionOverview } from './types/realSubscription';
import {
  ROLE_LABELS_AR,
  canAccessAdminTab,
  getDefaultTabForRole,
  getRolePermissions,
} from './utils/rbac';
import {
  APP_LOGO_URL,
  runSplashSessionBootstrap,
} from './utils/sessionBootstrap';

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
  { key: 'subscriptions', label: 'اشتراك المطعم', icon: 'fa-crown' },
  { key: 'profile', label: 'الملف الشخصي', icon: 'fa-id-card' },
  { key: 'settings', label: 'الخدمات والإعدادات', icon: 'fa-sliders' },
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
  const [appState, setAppState] = useState<AppState>(() => createDefaultState());
  const stateRef = useRef<AppState>(appState);
  stateRef.current = appState;

  const [currentAdminTab, setCurrentAdminTab] = useState<AdminTabKey>('summary');
  const [authView, setAuthView] = useState<AuthView>('landing');
  const [selectedPlan, setSelectedPlan] = useState<SelectedPlanIntent | null>(() =>
    subscriptionRequestsService.getSelectedPlanIntent(),
  );
  const [subscriptionOverview, setSubscriptionOverview] =
    useState<RestaurantSubscriptionOverview>(() =>
      createEmptyOverview(isSupabaseConfigured ? 'idle' : 'unconfigured'),
    );
  const [activeAccount, setActiveAccount] = useState<RestaurantAccountSummary | null>(null);
  const [splashVisible, setSplashVisible] = useState<boolean>(true);
  const [splashExtended, setSplashExtended] = useState<boolean>(false);
  const [splashError, setSplashError] = useState<{
    code: 'OFFLINE' | 'TIMEOUT' | 'NETWORK_ERROR' | 'AUTH_CHECK_FAILED';
    reason: string;
  } | null>(null);
  const [bootstrapAttempt, setBootstrapAttempt] = useState<number>(0);
  const [dbSyncStatus, setDbSyncStatus] = useState<DbSyncStatus>(
    isSupabaseConfigured ? 'idle' : 'unconfigured',
  );
  const [dbError, setDbError] = useState<string | null>(null);
  const [confirmedCardStatuses, setConfirmedCardStatuses] = useState<Record<string, string>>({});
  const [openSessions, setOpenSessions] = useState<LiveTableSession[]>([]);
  const [closedSessions, setClosedSessions] = useState<LiveTableSession[]>([]);
  const [liveWaiterCalls, setLiveWaiterCalls] = useState<LiveWaiterCall[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState<boolean>(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [realtimeNotice, setRealtimeNotice] = useState<string | null>(null);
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

  // شاشة البداية (Splash): 3 ثوانٍ كحد أدنى، مرتبطة بفحص الجلسة، مع حد أقصى للمهلة واكتشاف انقطاع الشبكة
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    setSplashVisible(true);
    setSplashExtended(false);
    setSplashError(null);

    (async () => {
      const outcome = await runSplashSessionBootstrap({
        isConfigured: isSupabaseConfigured,
        getCurrentAccount: () => authService.getCurrentAccount(),
        canAccessDashboard: (account) => authService.canAccessDashboard(account),
        onMinDurationElapsed: () => {
          if (!cancelled) {
            setSplashExtended(true);
          }
        },
        signal: controller.signal,
      });

      if (cancelled) return;

      if (outcome.status === 'authenticated_approved') {
        setActiveAccount(outcome.account);
        setAuthView('dashboard');
        setSplashVisible(false);
        return;
      }

      if (outcome.status === 'authenticated_status') {
        setActiveAccount(outcome.account);
        setAuthView('status');
        setSplashVisible(false);
        return;
      }

      if (outcome.status === 'profile_missing') {
        setActiveAccount(null);
        setAuthView('complete_profile');
        setSplashVisible(false);
        return;
      }

      if (outcome.status === 'unauthenticated') {
        setActiveAccount(null);
        setAuthView('landing');
        setSplashVisible(false);
        return;
      }

      // في حال انقطاع الشبكة أو انتهاء المهلة أو خطأ فحص الجلسة ننهي حالة التحميل ونعرض السبب بوضوح
      setSplashError({
        code: outcome.errorCode,
        reason: outcome.reason,
      });
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [bootstrapAttempt]);

  const isDbConnected = Boolean(
    isSupabaseConfigured &&
      activeAccount &&
      !activeAccount.isPreviewOnly &&
      typeof activeAccount.id === 'string' &&
      activeAccount.id.trim().length > 0 &&
      activeAccount.status === 'approved',
  );

  const resetAppData = useCallback(() => {
    const empty = createDefaultState();
    stateRef.current = empty;
    setAppState(empty);
    setDbError(null);
    setConfirmedCardStatuses({});
    setOpenSessions([]);
    setClosedSessions([]);
    setLiveWaiterCalls([]);
    setSessionsError(null);
    setSessionsLoading(false);
    setSubscriptionOverview(
      createEmptyOverview(isSupabaseConfigured ? 'idle' : 'unconfigured'),
    );
    setDbSyncStatus(isSupabaseConfigured ? 'idle' : 'unconfigured');
  }, []);

  const permissions = getRolePermissions(activeAccount?.role);

  useEffect(() => {
    if (authView === 'dashboard' && activeAccount && !canAccessAdminTab(permissions, currentAdminTab)) {
      setCurrentAdminTab(getDefaultTabForRole(permissions));
    }
  }, [authView, activeAccount, permissions, currentAdminTab]);

  const refreshSessionsFromSupabase = useCallback(
    async (restaurantId: string, tablesOverride?: AppState['tables']) => {
      if (!isSupabaseConfigured || !restaurantId || !restaurantId.trim()) return;
      setSessionsLoading(true);
      setSessionsError(null);
      try {
        const tables = tablesOverride ?? stateRef.current.tables;
        const res = await loadOpenRestaurantSessions(restaurantId, tables);
        if (!res.ok || !res.data) {
          setSessionsError(res.message || 'تعذر تحميل الجلسات والطلبات من قاعدة البيانات.');
          return;
        }
        setOpenSessions(res.data.openSessions);
        setClosedSessions(res.data.closedSessions);
        setLiveWaiterCalls(res.data.waiterCalls);
        setSessionsError(null);
      } finally {
        setSessionsLoading(false);
      }
    },
    [],
  );

  const refreshMenuOnlyFromSupabase = useCallback(async (restaurantId: string) => {
    if (!isSupabaseConfigured || !restaurantId || !restaurantId.trim()) return;
    const [menuRes, modRes] = await Promise.all([
      fetchRestaurantMenu(restaurantId, false),
      fetchModifierGroups(restaurantId, false),
    ]);
    if (!menuRes.ok || !modRes.ok) return;
    setAppState((prev) => {
      const next: AppState = {
        ...prev,
        categories: menuRes.data?.categories || [],
        items: menuRes.data?.items || [],
        modifierGroups: modRes.data || [],
      };
      stateRef.current = next;
      return next;
    });
  }, []);

  const syncCatalogFromSupabase = useCallback(
    async (account: RestaurantAccountSummary) => {
      const restaurantId = account.id;
      if (!isSupabaseConfigured || !restaurantId || !restaurantId.trim()) return;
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
          'تعذر تحميل بيانات المطعم من Supabase.';
        const empty = createDefaultState();
        empty.settings.restaurantName = account.restaurantName || '';
        empty.settings.restaurantDesc = account.description || '';
        empty.settings.bannerUrl = account.bannerUrl || '';
        stateRef.current = empty;
        setAppState(empty);
        setDbSyncStatus('error');
        setDbError(msg);
        showToast(msg, 'fa-triangle-exclamation');
        return;
      }

      const loadedTables = tablesRes.data || [];
      // تحديث البيانات المعروضة من قاعدة البيانات فقط
      setAppState((prev) => {
        const next: AppState = {
          ...prev,
          settings: {
            ...prev.settings,
            restaurantName: account.restaurantName || '',
            restaurantDesc: account.description || '',
            bannerUrl: account.bannerUrl || '',
          },
          categories: menuRes.data?.categories || [],
          items: menuRes.data?.items || [],
          modifierGroups: modRes.data || [],
          tables: loadedTables,
        };
        stateRef.current = next;
        return next;
      });
      setDbSyncStatus('ready');
      setDbError(null);
      void refreshSessionsFromSupabase(restaurantId, loadedTables);
    },
    [refreshSessionsFromSupabase, showToast],
  );

  const refreshSubscriptionFromSupabase = useCallback(
    async (account: RestaurantAccountSummary | null) => {
      if (!account || account.isPreviewOnly || !account.id) {
        setSubscriptionOverview(
          createEmptyOverview(isSupabaseConfigured ? 'unknown_error' : 'unconfigured'),
        );
        return;
      }
      setSubscriptionOverview((prev) => ({ ...prev, state: 'loading' }));
      const overview = await loadRestaurantSubscriptionOverview({
        account,
        role: permissions.role,
      });
      setSubscriptionOverview(overview);
    },
    [permissions.role],
  );

  useEffect(() => {
    if (authView === 'dashboard' && isDbConnected && activeAccount?.id) {
      void syncCatalogFromSupabase(activeAccount);
      // قراءة اشتراك المطعم معزولة بالكامل: أي خطأ لا يعطل المنيو أو الطاولات أو الجلسات
      void refreshSubscriptionFromSupabase(activeAccount);
    }
  }, [authView, isDbConnected, activeAccount, syncCatalogFromSupabase, refreshSubscriptionFromSupabase]);

  // قنوات Realtime الخاصة بالمنيو والجلسات المفتوحة — تعيد جلب البيانات من قاعدة البيانات دائمًا
  useRestaurantRealtime({
    enabled: Boolean(authView === 'dashboard' && isDbConnected && activeAccount?.id),
    restaurantId: activeAccount?.id ?? null,
    openSessionIds: openSessions.map((s) => s.id),
    onMenuUpdated: () => {
      if (activeAccount?.id) {
        void refreshMenuOnlyFromSupabase(activeAccount.id);
      }
    },
    onSessionUpdated: () => {
      if (activeAccount?.id) {
        void refreshSessionsFromSupabase(activeAccount.id);
      }
    },
    onStatusChange: (health) => {
      if (health.state === 'connected') {
        setRealtimeNotice(null);
      } else if (health.message) {
        setRealtimeNotice(health.message);
      }
    },
  });

  const notifyDbTablePending = useCallback(
    (featureLabel: string) => {
      showToast(
        `${featureLabel} غير مرتبطة بجدول في قاعدة البيانات بعد. تم إلغاء التخزين المحلي.`,
        'fa-circle-info',
      );
    },
    [showToast],
  );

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

  // حساب عدد التنبيهات الحية من قاعدة البيانات
  const newBatchesAlertCount = openSessions.reduce((sum, s) => sum + s.newBatchesCount, 0);
  const billRequestedAlertCount = openSessions.reduce(
    (sum, s) =>
      sum + s.billRequests.filter((b) => b.status === 'pending' || b.status === 'acknowledged').length,
    0,
  );
  const waiterAlertCount = liveWaiterCalls.filter((c) => c.status === 'pending').length;
  const totalAlerts = newBatchesAlertCount + billRequestedAlertCount + waiterAlertCount;

  // إجراءات الجلسات والطلبات والفواتير الحقيقية عبر RPC
  const handleResolveWaiterCall = useCallback(
    async (
      waiterCallId: string,
      currentStatus?: WaiterCallStatus,
    ): Promise<SessionActionResult<unknown>> => {
      if (!isDbConnected || !activeAccount?.id || !permissions.canResolveWaiterCalls) {
        const msg = 'ليس لديك صلاحية لحل استدعاءات الويتر.';
        showToast(msg, 'fa-triangle-exclamation');
        return { ok: false, errorCode: 'PERMISSION_DENIED', message: msg };
      }
      const res = await resolveWaiterCall(waiterCallId, { currentStatus });
      if (!res.ok) {
        showToast(res.message || 'تعذر حل استدعاء الويتر.', 'fa-triangle-exclamation');
        return res;
      }
      showToast('تم حل استدعاء الويتر وتحديث الحالة');
      await refreshSessionsFromSupabase(activeAccount.id);
      return res;
    },
    [activeAccount?.id, isDbConnected, permissions.canResolveWaiterCalls, refreshSessionsFromSupabase, showToast],
  );

  const handleReviewBatch = useCallback(
    async (
      batchId: string,
      decisions: BatchItemDecisionInput[],
      alreadyReviewedItemIds: Set<string>,
    ): Promise<SessionActionResult<unknown>> => {
      if (!isDbConnected || !activeAccount?.id || !permissions.canReviewBatches) {
        const msg = 'ليس لديك صلاحية لمراجعة دفعات الطلبات.';
        showToast(msg, 'fa-triangle-exclamation');
        return { ok: false, errorCode: 'PERMISSION_DENIED', message: msg };
      }
      const res = await reviewOrderBatch(batchId, decisions, { alreadyReviewedItemIds });
      if (!res.ok) {
        showToast(res.message || 'تعذر اعتماد مراجعة الدفعة.', 'fa-triangle-exclamation');
        return res;
      }
      showToast('تم اعتماد مراجعة الدفعة وتحديث الفاتورة المشتركة');
      await refreshSessionsFromSupabase(activeAccount.id);
      return res;
    },
    [activeAccount?.id, isDbConnected, permissions.canReviewBatches, refreshSessionsFromSupabase, showToast],
  );

  const handleAddManualItem = useCallback(
    async (input: AddCashierItemInput): Promise<SessionActionResult<unknown>> => {
      if (!isDbConnected || !activeAccount?.id || !permissions.canAddManualItems) {
        const msg = 'ليس لديك صلاحية لإضافة أصناف يدوية.';
        showToast(msg, 'fa-triangle-exclamation');
        return { ok: false, errorCode: 'PERMISSION_DENIED', message: msg };
      }
      const res = await addCashierInvoiceItem(input);
      if (!res.ok) {
        showToast(res.message || 'تعذر إضافة الصنف اليدوي.', 'fa-triangle-exclamation');
        return res;
      }
      showToast('تمت إضافة الصنف اليدوي إلى الفاتورة');
      await refreshSessionsFromSupabase(activeAccount.id);
      return res;
    },
    [activeAccount?.id, isDbConnected, permissions.canAddManualItems, refreshSessionsFromSupabase, showToast],
  );

  const handleBillRequestStatus = useCallback(
    async (
      billRequestId: string,
      status: BillRequestActionStatus,
    ): Promise<SessionActionResult<unknown>> => {
      if (!isDbConnected || !activeAccount?.id || !permissions.canManageBillRequests) {
        const msg = 'ليس لديك صلاحية لإدارة طلبات الفاتورة.';
        showToast(msg, 'fa-triangle-exclamation');
        return { ok: false, errorCode: 'PERMISSION_DENIED', message: msg };
      }
      const res = await handleBillRequest(billRequestId, status);
      if (!res.ok) {
        showToast(res.message || 'تعذر تحديث طلب الفاتورة.', 'fa-triangle-exclamation');
        return res;
      }
      showToast('تم تحديث حالة طلب الفاتورة');
      await refreshSessionsFromSupabase(activeAccount.id);
      return res;
    },
    [activeAccount?.id, isDbConnected, permissions.canManageBillRequests, refreshSessionsFromSupabase, showToast],
  );

  const handleCloseSession = useCallback(
    async (
      sessionId: string,
      pendingItemsCount: number,
    ): Promise<SessionActionResult<unknown>> => {
      if (!isDbConnected || !activeAccount?.id || !permissions.canCloseSessions) {
        const msg = 'ليس لديك صلاحية لإغلاق الفواتير والجلسات.';
        showToast(msg, 'fa-triangle-exclamation');
        return { ok: false, errorCode: 'PERMISSION_DENIED', message: msg };
      }
      const res = await closeTableInvoiceSession(sessionId, { pendingItemsCount });
      if (!res.ok) {
        showToast(res.message || 'تعذر إغلاق جلسة الفاتورة.', 'fa-triangle-exclamation');
        return res;
      }
      showToast('تم إغلاق الفاتورة وإنهاء الجلسة — مسح QR لاحقًا يبدأ جلسة جديدة');
      await refreshSessionsFromSupabase(activeAccount.id);
      return res;
    },
    [activeAccount?.id, isDbConnected, permissions.canCloseSessions, refreshSessionsFromSupabase, showToast],
  );

  const handleSetTableServiceStatus = useCallback(
    async (tableId: string, status: 'open' | 'closed'): Promise<boolean> => {
      if (!isDbConnected || !activeAccount?.id || !permissions.canManageTableServiceStatus) {
        showToast('ليس لديك صلاحية لفتح أو إغلاق الطاولات.', 'fa-triangle-exclamation');
        return false;
      }
      const res = await setRestaurantTableServiceStatus(tableId, status);
      if (!res.ok) {
        showToast(res.message || 'تعذر تحديث حالة فتح/إغلاق الطاولة.', 'fa-triangle-exclamation');
        return false;
      }
      const confirmedStatus = res.data?.serviceStatus ?? status;
      const refreshRes = await fetchRestaurantTables(activeAccount.id, true);
      if (refreshRes.ok && refreshRes.data) {
        setAppState((prev) => {
          const next = { ...prev, tables: refreshRes.data! };
          stateRef.current = next;
          return next;
        });
        showToast(
          confirmedStatus === 'open'
            ? 'تم فتح الطاولة لاستقبال العملاء'
            : 'تم إغلاق الطاولة لاستقبال العملاء',
        );
      } else {
        setAppState((prev) => {
          const next = {
            ...prev,
            tables: prev.tables.map((tbl) =>
              tbl.id === tableId ? { ...tbl, serviceStatus: confirmedStatus } : tbl,
            ),
          };
          stateRef.current = next;
          return next;
        });
        showToast(
          confirmedStatus === 'open'
            ? 'تم فتح خدمة الطاولة لكن تعذر تحديث القائمة بالكامل. اضغط تحديث للتحقق.'
            : 'تم إغلاق خدمة الطاولة لكن تعذر تحديث القائمة بالكامل. اضغط تحديث للتحقق.',
          'fa-circle-info',
        );
      }
      return true;
    },
    [activeAccount?.id, isDbConnected, permissions.canManageTableServiceStatus, showToast],
  );

  // إجراءات إدارة المنيو (قاعدة بيانات Supabase فقط)
  const handleAddCategory = useCallback(() => {
    showToast(
      'يتطلب إضافة قسم جديد الاتصال الفعلي بقاعدة بيانات Supabase بحساب مطعم معتمد.',
      'fa-circle-info',
    );
  }, [showToast]);

  const handleDeleteCategory = useCallback(
    (id: string) => {
      if (!isDbConnected || !activeAccount?.id) {
        showToast(
          'يتطلب أرشفة القسم الاتصال الفعلي بقاعدة بيانات Supabase.',
          'fa-circle-info',
        );
        return;
      }
      askConfirm('أرشفة القسم', 'هل أنت متأكد من أرشفة هذا القسم؟', () => {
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
      });
    },
    [activeAccount?.id, askConfirm, isDbConnected, showToast],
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
    showToast(
      'يتطلب إضافة صنف جديد الاتصال الفعلي بقاعدة بيانات Supabase بحساب مطعم معتمد.',
      'fa-circle-info',
    );
  }, [showToast]);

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
      if (!isDbConnected || !activeAccount?.id) {
        showToast(
          'يتطلب أرشفة الصنف الاتصال الفعلي بقاعدة بيانات Supabase.',
          'fa-circle-info',
        );
        return;
      }
      askConfirm('أرشفة الصنف', 'هل أنت متأكد من أرشفة هذا الصنف؟', () => {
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
      });
    },
    [activeAccount?.id, askConfirm, isDbConnected, showToast],
  );

  const handleToggleItemFlag = useCallback(
    (itemId: string, flag: 'available' | 'outOfStock') => {
      if (!isDbConnected || !activeAccount?.id) {
        showToast(
          'يتطلب تحديث حالة الصنف الاتصال الفعلي بقاعدة بيانات Supabase.',
          'fa-circle-info',
        );
        return;
      }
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
    },
    [activeAccount?.id, isDbConnected, showToast],
  );

  // إجراءات مجموعات الإضافات (قاعدة بيانات Supabase فقط)
  const handleToggleModifierGroup = useCallback(
    (id: string) => {
      if (!isDbConnected || !activeAccount?.id) {
        showToast(
          'يتطلب تحديث حالة المجموعة الاتصال الفعلي بقاعدة بيانات Supabase.',
          'fa-circle-info',
        );
        return;
      }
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
    },
    [activeAccount?.id, isDbConnected, showToast],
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
    showToast(
      'يتطلب إضافة طاولة جديدة وربط كارت QR الاتصال الفعلي بقاعدة بيانات Supabase.',
      'fa-circle-info',
    );
  }, [showToast]);

  const handleSaveTable = useCallback(
    async (input: TableFormInput, editingId?: string): Promise<SaveTableResult> => {
      if (!isDbConnected || !activeAccount?.id) {
        return {
          ok: false,
          errorCode: 'authentication_required',
          message: 'يجب تسجيل الدخول بحساب مطعم معتمد لإتمام العملية.',
        };
      }

      const existing = editingId
        ? stateRef.current.tables.find((t) => t.id === editingId)
        : undefined;

      // تعديل البيانات الوصفية فقط لطاولة قائمة (دون المساس بـ qr_card_id)
      if (editingId && !input.qrPayload) {
        const res = await updateRestaurantTable(
          activeAccount.id,
          editingId,
          {
            tableNumber: input.tableNumber,
            tableName: input.tableName,
            seats: input.seats,
            sortOrder: input.sortOrder,
            isActive: input.isActive,
          },
          existing?.status || 'available',
        );
        if (!res.ok || !res.data) {
          const msg = res.message || 'تعذر تحديث بيانات الطاولة';
          showToast(msg, 'fa-triangle-exclamation');
          return { ok: false, errorCode: res.errorCode, message: msg };
        }
        const saved = res.data;
        setAppState((prev) => {
          const next = {
            ...prev,
            tables: prev.tables.map((t) => (t.id === editingId ? saved : t)),
          };
          stateRef.current = next;
          return next;
        });
        showToast('تم تحديث بيانات الطاولة دون تغيير بطاقة QR');
        return { ok: true };
      }

      // إضافة طاولة جديدة أو ربط بطاقة QR بطاولة موجودة غير مربوطة عبر RPC الذرية فقط
      if (!input.qrPayload || !input.idempotencyKey) {
        const msg = 'يجب مسح بطاقة QR بالكاميرا وتجهيز مفتاح منع التكرار قبل الحفظ.';
        showToast(msg, 'fa-triangle-exclamation');
        return { ok: false, errorCode: 'invalid_qr_payload', message: msg };
      }

      const bindRes = await bindAndActivateRestaurantTableCard(activeAccount.id, {
        editingTableId: editingId || null,
        tableNumber: editingId ? null : input.tableNumber,
        tableName: editingId ? existing?.name ?? null : input.tableName || null,
        seats: editingId ? existing?.seats ?? input.seats : input.seats,
        sortOrder: editingId ? existing?.sortOrder ?? 0 : input.sortOrder,
        isActive: editingId ? existing?.isActive ?? true : input.isActive,
        qrPayload: input.qrPayload,
        idempotencyKey: input.idempotencyKey,
        existingTables: stateRef.current.tables,
      });

      if (!bindRes.ok || !bindRes.data || bindRes.data.success !== true) {
        const msg =
          bindRes.message ||
          'فشلت عملية الربط والتفعيل الذرية — لم يتم اعتبار الحفظ ناجحًا.';
        showToast(msg, 'fa-triangle-exclamation');
        return {
          ok: false,
          errorCode: bindRes.errorCode,
          message: msg,
          isAmbiguousNetworkError: bindRes.isAmbiguousNetworkError,
        };
      }

      // تحديث بيانات الطاولات من قاعدة البيانات مباشرة كمصدر الحقيقة الوحيد
      const confirmedCardId = bindRes.data.qrCardId.toLowerCase();
      setConfirmedCardStatuses((prev) => ({
        ...prev,
        [confirmedCardId]: bindRes.data!.cardStatus,
      }));

      const refreshRes = await fetchRestaurantTables(activeAccount.id, true);
      if (refreshRes.ok && refreshRes.data) {
        setAppState((prev) => {
          const next = { ...prev, tables: refreshRes.data! };
          stateRef.current = next;
          return next;
        });
      } else {
        setDbSyncStatus('error');
        setDbError(
          refreshRes.message ||
            'نجح الربط وتفعيل البطاقة (active) لكن تعذر تحديث قائمة الطاولات من قاعدة البيانات.',
        );
      }

      showToast(
        editingId
          ? 'تم ربط بطاقة QR بالطاولة وتفعيلها (active) بنجاح'
          : 'تم إنشاء الطاولة وربط بطاقة QR وتفعيلها (active) بنجاح',
      );
      return { ok: true };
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

  // إجراءات الإعدادات (تتطلب جدول إعدادات المطعم في Supabase — بدون تخزين محلي)
  const handleToggleFeature = useCallback(
    (_key: keyof FeatureFlags, _value: boolean) => {
      notifyDbTablePending('إعدادات الخدمات');
    },
    [notifyDbTablePending],
  );

  const handleUpdatePricing = useCallback(
    <K extends keyof PricingSettings>(_key: K, _value: PricingSettings[K]) => {
      notifyDbTablePending('إعدادات الأسعار والضرائب');
    },
    [notifyDbTablePending],
  );

  const handleToggleIsOpen = useCallback(
    (_isOpen: boolean) => {
      notifyDbTablePending('حالة فتح المطعم');
    },
    [notifyDbTablePending],
  );

  const handleUpdateAfterBillPolicy = useCallback(
    (_afterBillPolicy: AfterBillPolicy) => {
      notifyDbTablePending('سياسة ما بعد الفاتورة');
    },
    [notifyDbTablePending],
  );

  const getTabButtonClass = (tabKey: AdminTabKey): string => {
    const isAct = currentAdminTab === tabKey;
    if (isAct) {
      return 'admin-tab-btn shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-all bg-gold text-obsidian shadow';
    }
    return 'admin-tab-btn shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-all bg-charcoal border border-gold/25 text-neutral-300 hover:border-gold/60';
  };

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
    resetAppData();
    setAuthView('login');
    showToast('تم تسجيل الخروج والعودة إلى شاشة الدخول', 'fa-right-from-bracket');
  }, [resetAppData, showToast]);

  if (splashVisible) {
    return (
      <>
        <SplashScreen
          isExtendedWait={splashExtended}
          errorReason={splashError?.reason ?? null}
          errorCode={splashError?.code ?? null}
          onRetry={() => {
            setSplashError(null);
            setSplashExtended(false);
            setBootstrapAttempt((prev) => prev + 1);
          }}
          onContinueToLogin={() => {
            setSplashError(null);
            setSplashVisible(false);
            setAuthView('login');
          }}
        />
        <Toast visible={toast.visible} message={toast.message} icon={toast.icon} />
      </>
    );
  }

  const canEnterDashboard =
    authView === 'dashboard' && authService.canAccessDashboard(activeAccount);

  if (!canEnterDashboard && authView === 'landing') {
    return (
      <>
        <PublicLandingView
          onNavigatePricing={() => setAuthView('pricing')}
          onNavigateRegister={() => setAuthView('register')}
          onNavigateLogin={() => setAuthView('login')}
        />
        <Toast visible={toast.visible} message={toast.message} icon={toast.icon} />
      </>
    );
  }

  if (!canEnterDashboard && authView === 'pricing') {
    return (
      <>
        <PricingView
          selectedPlan={selectedPlan}
          onSelectPlan={(intent) => {
            subscriptionRequestsService.selectPlanIntent(
              intent.planCode,
              intent.durationMonths,
              'public_pricing',
            );
            setSelectedPlan(intent);
            showToast(
              `تم حفظ اختيار الخطة ${intent.planNameAr} — أكمل بيانات تسجيل المطعم`,
              'fa-circle-check',
            );
            setAuthView('register');
          }}
          onNavigateLanding={() => setAuthView('landing')}
          onNavigateLogin={() => setAuthView('login')}
          onNavigateRegister={() => setAuthView('register')}
        />
        <Toast visible={toast.visible} message={toast.message} icon={toast.icon} />
      </>
    );
  }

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
        >
          {authView === 'login' && (
            <LoginView
              onNavigateRegister={() => setAuthView('register')}
              onNavigateForgotPassword={() => setAuthView('forgot_password')}
              onNavigatePricing={() => setAuthView('pricing')}
              onNavigateLanding={() => setAuthView('landing')}
              onAuthenticated={handleAuthenticated}
              onNeedsProfileCompletion={() => setAuthView('complete_profile')}
              onNotify={showToast}
            />
          )}
          {authView === 'register' && (
            <RegisterView
              selectedPlan={selectedPlan}
              onNavigateLogin={() => setAuthView('login')}
              onNavigatePricing={() => setAuthView('pricing')}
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
                resetAppData();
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
                resetAppData();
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
                resetAppData();
                setAuthView('login');
              }}
            />
          )}
          {authView === 'status' && activeAccount?.status === 'suspended' && (
            <AccountStatusSuspended
              account={activeAccount}
              onBackToLogin={() => {
                setActiveAccount(null);
                resetAppData();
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
              <h2 className="text-xl font-bold text-gold-gradient flex items-center gap-2.5">
                <img
                  src={APP_LOGO_URL}
                  alt="QREZA Restaurant"
                  className="w-10 h-10 rounded-xl object-cover border border-gold/40 shrink-0 shadow"
                />
                <span>
                  لوحة إدارة المطعم —{' '}
                  {activeAccount?.restaurantName ||
                    appState.settings.restaurantName ||
                    'QREZA Restaurant'}
                </span>
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                إدارة الطلبات، المنيو، الطاولات، الإضافات، والإعدادات المالية.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <PWAInstallButton />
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
                  ? 'متصل بقاعدة البيانات (Supabase)'
                  : dbSyncStatus === 'loading'
                    ? 'جاري التحميل من قاعدة البيانات...'
                    : dbSyncStatus === 'error'
                      ? 'تعذر الاتصال بقاعدة البيانات'
                      : dbSyncStatus === 'unconfigured'
                        ? 'قاعدة البيانات غير مهيّأة'
                        : 'قاعدة البيانات فقط'}
              </span>
              <span className="px-3 py-1 rounded-full bg-gold/15 border border-gold/40 text-gold-light text-[11px] font-bold">
                <i className="fa-solid fa-user-shield ml-1" />
                {ROLE_LABELS_AR[permissions.role]}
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
            {ADMIN_TABS.filter((tab) => canAccessAdminTab(permissions, tab.key)).map((tab) => (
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
            {currentAdminTab === 'summary' && permissions.canViewSummary && (
              <SummaryTab
                state={appState}
                subscriptionOverview={
                  permissions.canViewSubscriptions ? subscriptionOverview : null
                }
                onOpenSubscriptions={
                  permissions.canViewSubscriptions
                    ? () => setCurrentAdminTab('subscriptions')
                    : undefined
                }
              />
            )}
            {currentAdminTab === 'orders' && (
              <OrdersTab
                openSessions={openSessions}
                closedSessions={closedSessions}
                waiterCalls={liveWaiterCalls}
                permissions={permissions}
                loading={sessionsLoading}
                error={sessionsError}
                realtimeNotice={realtimeNotice}
                onRefresh={
                  isDbConnected && activeAccount?.id
                    ? () => {
                        const rid = activeAccount.id;
                        if (rid) void refreshSessionsFromSupabase(rid);
                      }
                    : undefined
                }
                onReviewBatch={handleReviewBatch}
                onAddManualItem={handleAddManualItem}
                onCloseSession={handleCloseSession}
                onHandleBillRequest={handleBillRequestStatus}
                onResolveWaiterCall={handleResolveWaiterCall}
              />
            )}
            {currentAdminTab === 'menu' && (
              <MenuTab
                state={appState}
                dbSyncStatus={dbSyncStatus}
                dbError={dbError}
                onRetrySync={
                  isDbConnected && activeAccount?.id
                    ? () => void syncCatalogFromSupabase(activeAccount)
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
            {currentAdminTab === 'tables' && permissions.canViewTables && (
              <TablesTab
                state={appState}
                restaurantId={activeAccount?.id ?? null}
                dbSyncStatus={dbSyncStatus}
                dbError={dbError}
                confirmedCardStatuses={confirmedCardStatuses}
                openSessionTableIds={openSessions.map((s) => s.tableId)}
                canManageCatalog={permissions.canManageTablesCatalog}
                canManageServiceStatus={permissions.canManageTableServiceStatus}
                onAddTable={handleAddTable}
                onSaveTable={
                  isDbConnected && permissions.canManageTablesCatalog
                    ? handleSaveTable
                    : undefined
                }
                onToggleArchiveTable={
                  isDbConnected && permissions.canManageTablesCatalog
                    ? handleToggleArchiveTable
                    : undefined
                }
                onSetServiceStatus={
                  isDbConnected && permissions.canManageTableServiceStatus
                    ? handleSetTableServiceStatus
                    : undefined
                }
                onNotifyCustomerLinkUnavailable={handleNotifyCustomerLinkUnavailable}
                onOpenOrdersTab={() => setCurrentAdminTab('orders')}
              />
            )}
            {currentAdminTab === 'subscriptions' && permissions.canViewSubscriptions && (
              <RestaurantSubscriptionTab
                overview={subscriptionOverview}
                role={permissions.role}
                onRefresh={
                  isDbConnected && activeAccount
                    ? () => void refreshSubscriptionFromSupabase(activeAccount)
                    : undefined
                }
              />
            )}
            {currentAdminTab === 'profile' && permissions.canViewOwnerProfile && (
              <OwnerProfileTab
                role={permissions.role}
                accountEmail={activeAccount?.email}
                accountRestaurantName={activeAccount?.restaurantName}
                accountOwnerName={activeAccount?.ownerName}
                onNotify={showToast}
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
