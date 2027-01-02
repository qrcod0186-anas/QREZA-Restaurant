import {
  getSupabaseConfigError,
  isSupabaseConfigured,
  supabase as defaultSupabaseClient,
} from '../lib/supabaseClient';
import type { RestaurantAccountSummary, RestaurantRole } from '../types/auth';
import type {
  EnrichedSubscriptionRecord,
  NormalizedSubscriptionStatus,
  RemainingDurationInfo,
  RestaurantSubscriptionGrantRow,
  RestaurantSubscriptionOverview,
  RestaurantSubscriptionRow,
  RestaurantSubscriptionStatus,
  SubscriptionEventRow,
  SubscriptionLoadErrorCode,
  SubscriptionPaymentRow,
  SubscriptionPaymentStatus,
  SubscriptionPlanRow,
  SupplementalReadState,
} from '../types/realSubscription';

/**
 * أسماء الجداول وقوائم الأعمدة المؤكدة حرفيًا في Supabase (upelseojppxdafoahudi)
 * خدمة قراءة فقط (Read-Only): ممنوع الإضافة أو التعديل أو الحذف من واجهة المطعم.
 */
export const TABLE_SUBSCRIPTION_PLANS = 'subscription_plans';
export const TABLE_SUBSCRIPTION_GRANTS = 'restaurant_subscription_grants';
export const TABLE_RESTAURANT_SUBSCRIPTIONS = 'restaurant_subscriptions';
export const TABLE_SUBSCRIPTION_PAYMENTS = 'subscription_payments';
export const TABLE_SUBSCRIPTION_EVENTS = 'subscription_events';

export const SELECT_SUBSCRIPTION_PLAN_COLUMNS =
  'id, plan_code, name_ar, name_en, description, price_amount, currency_code, billing_interval_unit, billing_interval_count, features, limits, is_active, is_public, created_by, created_at, updated_at';

export const SELECT_SUBSCRIPTION_GRANT_COLUMNS =
  'id, restaurant_id, grant_type, starts_at, ends_at, granted_by, reason, created_at';

export const SELECT_RESTAURANT_SUBSCRIPTION_COLUMNS =
  'id, restaurant_id, plan_id, grant_id, status, source_type, starts_at, ends_at, created_by, admin_note, created_at, updated_at';

export const SELECT_SUBSCRIPTION_PAYMENT_COLUMNS =
  'id, subscription_id, restaurant_id, amount, currency_code, status, provider_code, provider_reference, paid_at, metadata, created_at, updated_at';

export const SELECT_SUBSCRIPTION_EVENT_COLUMNS =
  'id, restaurant_id, subscription_id, event_type, actor_user_id, old_data, new_data, created_at';

const KNOWN_SUBSCRIPTION_STATUSES = new Set<RestaurantSubscriptionStatus>([
  'pending_payment',
  'active',
  'expired',
  'suspended',
  'cancelled',
]);

const KNOWN_PAYMENT_STATUSES = new Set<SubscriptionPaymentStatus>([
  'pending',
  'paid',
  'failed',
  'refunded',
  'cancelled',
]);

export const SUBSCRIPTION_STATUS_LABELS_AR: Readonly<Record<NormalizedSubscriptionStatus, string>> = {
  active: 'فعال',
  pending_payment: 'في انتظار الدفع',
  expired: 'منتهي',
  suspended: 'موقوف',
  cancelled: 'ملغي',
  unknown: 'غير معروف',
};

export const PAYMENT_STATUS_LABELS_AR: Readonly<Record<SubscriptionPaymentStatus | 'unknown', string>> = {
  pending: 'قيد الانتظار',
  paid: 'مدفوع',
  failed: 'فشل الدفع',
  refunded: 'مسترد',
  cancelled: 'ملغي',
  unknown: 'غير معروف',
};

export const SOURCE_TYPE_LABELS_AR: Readonly<Record<string, string>> = {
  paid: 'اشتراك مدفوع',
  transition_grant: 'منحة انتقالية',
  one_time_free_grant: 'منحة مجانية لمرة واحدة',
  manual_grant: 'منحة يدوية من الإدارة',
  admin_comp: 'تخصيص إداري',
};

export const GRANT_TYPE_LABELS_AR: Readonly<Record<string, string>> = {
  transition: 'منحة انتقالية',
  one_time_free: 'منحة مجانية لمرة واحدة',
  manual: 'منحة يدوية',
};

const BILLING_UNIT_LABELS_AR: Readonly<Record<string, string>> = {
  day: 'يوم',
  days: 'أيام',
  week: 'أسبوع',
  weeks: 'أسابيع',
  month: 'شهر',
  months: 'شهور',
  year: 'سنة',
  years: 'سنوات',
};

const CURRENCY_LABELS_AR: Readonly<Record<string, string>> = {
  EGP: 'ج.م',
  USD: 'دولار',
  SAR: 'ر.س',
  AED: 'د.إ',
  EUR: 'يورو',
};

export const SUBSCRIPTION_OPERATIONAL_NOTE_AR =
  'انتهاء الاشتراك أو تعذّر تحميل حالته لا يوقف دخول الكاشير أو الويتر، ولا يمنع إدارة المنيو والطاولات وQR أو إكمال الجلسات القائمة وإغلاق الفواتير. قرار منع الطلبات الجديدة يتم حصريًا داخل قاعدة البيانات (Supabase).';

export interface MinimalSupabaseQueryResult<T> {
  data: T[] | null;
  error: { code?: string; message?: string; details?: string | null; hint?: string | null } | null;
}

export interface MinimalSupabaseQueryBuilder<T = Record<string, unknown>>
  extends PromiseLike<MinimalSupabaseQueryResult<T>> {
  select(columns: string): MinimalSupabaseQueryBuilder<T>;
  eq(column: string, value: string): MinimalSupabaseQueryBuilder<T>;
  in(column: string, values: string[]): MinimalSupabaseQueryBuilder<T>;
  order(
    column: string,
    options?: { ascending?: boolean },
  ): MinimalSupabaseQueryBuilder<T>;
}

export interface MinimalSupabaseClient {
  from(table: string): MinimalSupabaseQueryBuilder;
}

export interface LoadSubscriptionDeps {
  isConfigured?: boolean;
  client?: MinimalSupabaseClient | null;
  nowIso?: string;
}

export interface VerifiedSubscriptionContext {
  account: RestaurantAccountSummary | null;
  role: RestaurantRole;
}

export function normalizeSubscriptionStatus(
  raw: string | null | undefined,
): NormalizedSubscriptionStatus {
  if (typeof raw !== 'string') return 'unknown';
  const normalized = raw.trim().toLowerCase();
  if (KNOWN_SUBSCRIPTION_STATUSES.has(normalized as RestaurantSubscriptionStatus)) {
    return normalized as RestaurantSubscriptionStatus;
  }
  return 'unknown';
}

export function getSubscriptionStatusLabelAr(
  raw: string | null | undefined,
): string {
  return SUBSCRIPTION_STATUS_LABELS_AR[normalizeSubscriptionStatus(raw)];
}

export function getPaymentStatusLabelAr(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return PAYMENT_STATUS_LABELS_AR.unknown;
  const normalized = raw.trim().toLowerCase();
  if (KNOWN_PAYMENT_STATUSES.has(normalized as SubscriptionPaymentStatus)) {
    return PAYMENT_STATUS_LABELS_AR[normalized as SubscriptionPaymentStatus];
  }
  return PAYMENT_STATUS_LABELS_AR.unknown;
}

export function getSourceTypeLabelAr(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return 'غير محدد';
  const key = raw.trim().toLowerCase();
  return SOURCE_TYPE_LABELS_AR[key] || raw;
}

export function getGrantTypeLabelAr(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return 'غير محدد';
  const key = raw.trim().toLowerCase();
  return GRANT_TYPE_LABELS_AR[key] || raw;
}

export function formatPlanCurrency(currencyCode: string | null | undefined): string {
  if (!currencyCode) return '';
  const code = currencyCode.trim().toUpperCase();
  return CURRENCY_LABELS_AR[code] || code;
}

export function formatPlanPrice(
  amount: number | string | null | undefined,
  currencyCode: string | null | undefined,
): string | null {
  if (amount === null || amount === undefined || amount === '') return null;
  const num = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(num)) return null;
  const cur = formatPlanCurrency(currencyCode);
  return cur ? `${num.toLocaleString('en-US')} ${cur}` : `${num.toLocaleString('en-US')}`;
}

export function formatBillingInterval(
  unit: string | null | undefined,
  count: number | null | undefined,
): string | null {
  if (!unit && !count) return null;
  const cleanUnit = unit ? BILLING_UNIT_LABELS_AR[unit.trim().toLowerCase()] || unit : '';
  if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
    return `${count} ${cleanUnit}`.trim();
  }
  return cleanUnit || null;
}

export function classifySubscriptionError(
  error: unknown,
  fallbackMessage: string,
): { code: SubscriptionLoadErrorCode; message: string } {
  const err = (error || {}) as {
    code?: string;
    message?: string;
    details?: string | null;
  };
  const code = (err.code || '').trim().toUpperCase();
  const raw = `${err.message || ''} ${err.details || ''}`.toLowerCase();

  if (
    code === '42501' ||
    raw.includes('row-level security') ||
    raw.includes('permission denied')
  ) {
    return {
      code: 'rls_denied',
      message:
        'لا تملك صلاحية قراءة هذه البيانات وفق سياسات الأمان (RLS) في قاعدة البيانات.',
    };
  }

  if (
    code === '42703' ||
    code === '42P01' ||
    code === 'PGRST204' ||
    code === 'PGRST200' ||
    code === 'PGRST205' ||
    raw.includes('does not exist') ||
    raw.includes('schema cache') ||
    raw.includes('could not find the')
  ) {
    return {
      code: 'schema_error',
      message: err.message?.trim()
        ? `تعارض في أسماء الأعمدة أو العلاقات بقاعدة البيانات: ${err.message.trim()}`
        : 'تعذر قراءة بيانات الاشتراك بسبب عدم تطابق أسماء الأعمدة أو العلاقات في قاعدة البيانات.',
    };
  }

  if (
    raw.includes('failed to fetch') ||
    raw.includes('networkerror') ||
    raw.includes('network request failed') ||
    raw.includes('fetch') ||
    raw.includes('timeout')
  ) {
    return {
      code: 'network_error',
      message:
        'تعذر الاتصال بقاعدة البيانات (خطأ في الشبكة). حالة الاشتراك غير معروفة حاليًا ولا يُفترض أنه فعال أو منتهٍ.',
    };
  }

  return {
    code: 'unknown_error',
    message: err.message?.trim()
      ? `${fallbackMessage} (${err.message.trim()})`
      : fallbackMessage,
  };
}

function toOverviewState(
  code: SubscriptionLoadErrorCode,
): RestaurantSubscriptionOverview['state'] {
  return code === 'invalid_context' ? 'unknown_error' : code;
}

/**
 * حساب المدة المتبقية للعرض فقط من التواريخ الفعلية الواردة من Supabase.
 * لا يُستخدم إطلاقًا لاتخاذ قرار أمني بمنع الطلبات الجديدة.
 */
export function computeRemainingDuration(
  endsAtIso: string | null | undefined,
  nowIso: string = new Date().toISOString(),
): RemainingDurationInfo {
  if (!endsAtIso) {
    return {
      status: 'unknown',
      daysRemaining: null,
      hoursRemaining: null,
      labelAr: 'غير محدد',
    };
  }

  const endMs = new Date(endsAtIso).getTime();
  const nowMs = new Date(nowIso).getTime();
  if (!Number.isFinite(endMs) || !Number.isFinite(nowMs)) {
    return {
      status: 'unknown',
      daysRemaining: null,
      hoursRemaining: null,
      labelAr: 'غير محدد',
    };
  }

  const diffMs = endMs - nowMs;
  if (diffMs <= 0) {
    return {
      status: 'ended',
      daysRemaining: 0,
      hoursRemaining: 0,
      labelAr: 'انتهت المدة',
    };
  }

  const msPerHour = 60 * 60 * 1000;
  const msPerDay = 24 * msPerHour;
  const days = Math.floor(diffMs / msPerDay);
  const hours = Math.ceil((diffMs % msPerDay) / msPerHour);

  if (days >= 1) {
    return {
      status: 'has_time',
      daysRemaining: days,
      hoursRemaining: hours,
      labelAr: `${days} ${days === 1 ? 'يوم' : days === 2 ? 'يومان' : days <= 10 ? 'أيام' : 'يومًا'}`,
    };
  }

  return {
    status: 'has_time',
    daysRemaining: 0,
    hoursRemaining: Math.max(1, hours),
    labelAr: `أقل من يوم (${Math.max(1, hours)} ساعة تقريبًا)`,
  };
}

function emptySupplemental<T>(): SupplementalReadState<T> {
  return { rows: [], errorCode: null, errorMessage: null };
}

export function createEmptyOverview(
  state: RestaurantSubscriptionOverview['state'],
  errorCode: SubscriptionLoadErrorCode | null = null,
  errorMessage: string | null = null,
  restaurantId: string | null = null,
): RestaurantSubscriptionOverview {
  return {
    state,
    errorCode,
    errorMessage,
    restaurantId,
    fetchedAt: null,
    currentSubscription: null,
    serverStatus: 'unknown',
    history: [],
    plansError: null,
    grants: emptySupplemental<RestaurantSubscriptionGrantRow>(),
    payments: emptySupplemental<SubscriptionPaymentRow>(),
    events: emptySupplemental<SubscriptionEventRow>(),
    latestPaymentForCurrent: null,
    renewalStatusLabelAr: 'غير معروف',
  };
}

function pickCurrentSubscriptionRow(
  rows: RestaurantSubscriptionRow[],
): RestaurantSubscriptionRow | null {
  if (rows.length === 0) return null;
  const active = rows.find((r) => normalizeSubscriptionStatus(r.status) === 'active');
  if (active) return active;
  return rows[0];
}

function deriveRenewalStatusLabel(
  current: EnrichedSubscriptionRecord | null,
  allRows: RestaurantSubscriptionRow[],
  latestPayment: SubscriptionPaymentRow | null,
): string {
  if (!current) return 'لا يوجد اشتراك مسجل';
  const hasPendingSubscription = allRows.some(
    (r) => normalizeSubscriptionStatus(r.status) === 'pending_payment',
  );
  if (current.normalizedStatus === 'pending_payment' || hasPendingSubscription) {
    return 'يوجد اشتراك في انتظار الدفع';
  }
  if (latestPayment) {
    const payStatus = getPaymentStatusLabelAr(latestPayment.status);
    return `آخر دفعة: ${payStatus}`;
  }
  if (
    current.row.source_type === 'transition_grant' ||
    current.row.source_type === 'one_time_free_grant' ||
    current.row.source_type === 'manual_grant' ||
    current.row.source_type === 'admin_comp'
  ) {
    return `${getSourceTypeLabelAr(current.row.source_type)} — لا توجد دفعة مطلوبة`;
  }
  return 'لا توجد بيانات تجديد أو دفع متاحة';
}

function enrichRecord(
  row: RestaurantSubscriptionRow,
  plansById: Map<string, SubscriptionPlanRow>,
  plansQueryFailed: boolean,
  nowIso: string,
): EnrichedSubscriptionRecord {
  const plan = row.plan_id ? plansById.get(row.plan_id) ?? null : null;
  const missingPlan = Boolean(row.plan_id) && !plan && !plansQueryFailed;
  const normalizedStatus = normalizeSubscriptionStatus(row.status);

  return {
    row,
    plan,
    missingPlan,
    normalizedStatus,
    statusLabelAr: SUBSCRIPTION_STATUS_LABELS_AR[normalizedStatus],
    sourceLabelAr: getSourceTypeLabelAr(row.source_type),
    remaining: computeRemainingDuration(row.ends_at, nowIso),
  };
}

/**
 * يستخرج restaurant_id الحقيقي المرتبط بالحساب المصادق فقط.
 * يرفض أي حساب معاينة أو معرّف فارغ، ولا يقبل restaurant_id من مدخلات المستخدم أو التخزين المحلي.
 */
export function resolveVerifiedRestaurantId(
  account: RestaurantAccountSummary | null,
): string | null {
  if (!account) return null;
  if (account.isPreviewOnly === true) return null;
  if (typeof account.id !== 'string') return null;
  const trimmed = account.id.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * يجلب بيانات اشتراك المطعم الفعلية (قراءة فقط) من جداول Supabase الخمسة المؤكدة.
 * - لا يُستخدم أي بيانات تجريبية أو تخزين محلي كبديل.
 * - أي خطأ شبكة أو RLS أو schema يُعاد بصراحة مع إبقاء serverStatus = 'unknown'.
 * - أي صف لا يطابق restaurant_id الموثق يُستبعد كطبقة حماية إضافية.
 */
export async function loadRestaurantSubscriptionOverview(
  context: VerifiedSubscriptionContext,
  deps: LoadSubscriptionDeps = {},
): Promise<RestaurantSubscriptionOverview> {
  const configured = deps.isConfigured ?? isSupabaseConfigured;
  const client =
    deps.client !== undefined
      ? deps.client
      : (defaultSupabaseClient as unknown as MinimalSupabaseClient | null);
  const nowIso = deps.nowIso ?? new Date().toISOString();

  if (!configured || !client) {
    return createEmptyOverview(
      'unconfigured',
      'unconfigured',
      getSupabaseConfigError() ||
        'لم يتم ضبط اتصال Supabase (VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY). حالة الاشتراك غير معروفة.',
      null,
    );
  }

  const verifiedRestaurantId = resolveVerifiedRestaurantId(context.account);
  if (!verifiedRestaurantId) {
    return createEmptyOverview(
      'unknown_error',
      'invalid_context',
      'لا يوجد معرّف مطعم موثّق مرتبط بالحساب الحالي.',
      null,
    );
  }

  try {
    // 1) جلب اشتراكات المطعم الحالي فقط من restaurant_subscriptions
    const subsRes = (await client
      .from(TABLE_RESTAURANT_SUBSCRIPTIONS)
      .select(SELECT_RESTAURANT_SUBSCRIPTION_COLUMNS)
      .eq('restaurant_id', verifiedRestaurantId)
      .order('created_at', {
        ascending: false,
      })) as unknown as MinimalSupabaseQueryResult<RestaurantSubscriptionRow>;

    if (subsRes.error) {
      const classified = classifySubscriptionError(
        subsRes.error,
        'تعذر قراءة بيانات الاشتراك من قاعدة البيانات.',
      );
      return createEmptyOverview(
        toOverviewState(classified.code),
        classified.code,
        classified.message,
        verifiedRestaurantId,
      );
    }

    // حماية إضافية: استبعاد أي صف لا يطابق restaurant_id الموثّق
    const ownSubscriptions = (subsRes.data ?? []).filter(
      (row) => row.restaurant_id === verifiedRestaurantId,
    );

    if (ownSubscriptions.length === 0) {
      // جلب المنح والمدفوعات والأحداث الاختيارية فقط إذا سمحت RLS
      const [grantsRes, paymentsRes, eventsRes] = await Promise.all([
        readSupplementalRows<RestaurantSubscriptionGrantRow>(
          client,
          TABLE_SUBSCRIPTION_GRANTS,
          SELECT_SUBSCRIPTION_GRANT_COLUMNS,
          verifiedRestaurantId,
          'تعذر قراءة سجل المنح.',
        ),
        readSupplementalRows<SubscriptionPaymentRow>(
          client,
          TABLE_SUBSCRIPTION_PAYMENTS,
          SELECT_SUBSCRIPTION_PAYMENT_COLUMNS,
          verifiedRestaurantId,
          'تعذر قراءة سجل المدفوعات.',
        ),
        readSupplementalRows<SubscriptionEventRow>(
          client,
          TABLE_SUBSCRIPTION_EVENTS,
          SELECT_SUBSCRIPTION_EVENT_COLUMNS,
          verifiedRestaurantId,
          'تعذر قراءة سجل أحداث الاشتراك.',
        ),
      ]);

      return {
        state: 'no_subscription',
        errorCode: null,
        errorMessage: null,
        restaurantId: verifiedRestaurantId,
        fetchedAt: nowIso,
        currentSubscription: null,
        serverStatus: 'unknown',
        history: [],
        plansError: null,
        grants: grantsRes,
        payments: paymentsRes,
        events: eventsRes,
        latestPaymentForCurrent: paymentsRes.rows[0] ?? null,
        renewalStatusLabelAr: 'لا يوجد اشتراك مسجل حاليًا',
      };
    }

    // 2) جلب تفاصيل الخطط المرتبطة بـ plan_id من subscription_plans + القراءات التكميلية بالتوازي
    const planIds = Array.from(
      new Set(
        ownSubscriptions
          .map((row) => row.plan_id)
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0),
      ),
    );

    const [plansOutcome, grantsRes, paymentsRes, eventsRes] = await Promise.all([
      readSubscriptionPlansByIds(client, planIds),
      readSupplementalRows<RestaurantSubscriptionGrantRow>(
        client,
        TABLE_SUBSCRIPTION_GRANTS,
        SELECT_SUBSCRIPTION_GRANT_COLUMNS,
        verifiedRestaurantId,
        'تعذر قراءة سجل المنح.',
      ),
      readSupplementalRows<SubscriptionPaymentRow>(
        client,
        TABLE_SUBSCRIPTION_PAYMENTS,
        SELECT_SUBSCRIPTION_PAYMENT_COLUMNS,
        verifiedRestaurantId,
        'تعذر قراءة سجل المدفوعات.',
      ),
      readSupplementalRows<SubscriptionEventRow>(
        client,
        TABLE_SUBSCRIPTION_EVENTS,
        SELECT_SUBSCRIPTION_EVENT_COLUMNS,
        verifiedRestaurantId,
        'تعذر قراءة سجل أحداث الاشتراك.',
      ),
    ]);

    const plansById = new Map<string, SubscriptionPlanRow>();
    for (const plan of plansOutcome.rows) {
      plansById.set(plan.id, plan);
    }

    const plansQueryFailed = plansOutcome.error !== null;
    const enrichedAll = ownSubscriptions.map((row) =>
      enrichRecord(row, plansById, plansQueryFailed, nowIso),
    );

    const currentRow = pickCurrentSubscriptionRow(ownSubscriptions);
    const currentSubscription = currentRow
      ? enrichedAll.find((item) => item.row.id === currentRow.id) ?? null
      : null;

    const latestPaymentForCurrent = currentSubscription
      ? paymentsRes.rows.find((p) => p.subscription_id === currentSubscription.row.id) ??
        paymentsRes.rows[0] ??
        null
      : paymentsRes.rows[0] ?? null;

    return {
      state: 'ready',
      errorCode: null,
      errorMessage: null,
      restaurantId: verifiedRestaurantId,
      fetchedAt: nowIso,
      currentSubscription,
      serverStatus: currentSubscription ? currentSubscription.normalizedStatus : 'unknown',
      history: enrichedAll,
      plansError: plansOutcome.error,
      grants: grantsRes,
      payments: paymentsRes,
      events: eventsRes,
      latestPaymentForCurrent,
      renewalStatusLabelAr: deriveRenewalStatusLabel(
        currentSubscription,
        ownSubscriptions,
        latestPaymentForCurrent,
      ),
    };
  } catch (err) {
    const classified = classifySubscriptionError(
      err,
      'حدث خطأ غير متوقع أثناء تحميل بيانات الاشتراك.',
    );
    return createEmptyOverview(
      toOverviewState(classified.code),
      classified.code,
      classified.message,
      verifiedRestaurantId,
    );
  }
}

async function readSubscriptionPlansByIds(
  client: MinimalSupabaseClient,
  planIds: string[],
): Promise<{
  rows: SubscriptionPlanRow[];
  error: { code: SubscriptionLoadErrorCode; message: string } | null;
}> {
  if (planIds.length === 0) {
    return { rows: [], error: null };
  }
  try {
    const res = (await client
      .from(TABLE_SUBSCRIPTION_PLANS)
      .select(SELECT_SUBSCRIPTION_PLAN_COLUMNS)
      .in('id', planIds)) as unknown as MinimalSupabaseQueryResult<SubscriptionPlanRow>;

    if (res.error) {
      return {
        rows: [],
        error: classifySubscriptionError(
          res.error,
          'تعذر قراءة بيانات الخطة المرتبطة بالاشتراك.',
        ),
      };
    }

    return { rows: res.data ?? [], error: null };
  } catch (err) {
    return {
      rows: [],
      error: classifySubscriptionError(
        err,
        'تعذر قراءة بيانات الخطة المرتبطة بالاشتراك.',
      ),
    };
  }
}

async function readSupplementalRows<T extends { restaurant_id: string }>(
  client: MinimalSupabaseClient,
  table: string,
  columns: string,
  verifiedRestaurantId: string,
  fallbackMessage: string,
): Promise<SupplementalReadState<T>> {
  try {
    const res = (await client
      .from(table)
      .select(columns)
      .eq('restaurant_id', verifiedRestaurantId)
      .order('created_at', { ascending: false })) as MinimalSupabaseQueryResult<T>;

    if (res.error) {
      const classified = classifySubscriptionError(res.error, fallbackMessage);
      return {
        rows: [],
        errorCode: classified.code,
        errorMessage: classified.message,
      };
    }

    // حماية إضافية: التحقق من عزل المطعم لكل صف
    const safeRows = (res.data ?? []).filter(
      (row) => row.restaurant_id === verifiedRestaurantId,
    );

    return {
      rows: safeRows,
      errorCode: null,
      errorMessage: null,
    };
  } catch (err) {
    const classified = classifySubscriptionError(err, fallbackMessage);
    return {
      rows: [],
      errorCode: classified.code,
      errorMessage: classified.message,
    };
  }
}

/**
 * تنسيق آمن لقراءة features و limits (قد تكون array أو JSON object أو null في قاعدة البيانات).
 */
export function formatJsonFeatureList(value: unknown): string[] {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (typeof item === 'number' || typeof item === 'boolean') return String(item);
        return '';
      })
      .filter((s) => s.length > 0);
  }
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, val]) => {
        if (val === null || val === undefined) return '';
        if (typeof val === 'boolean') return `${key}: ${val ? 'مفعّل' : 'غير مفعّل'}`;
        if (typeof val === 'string' || typeof val === 'number') return `${key}: ${val}`;
        return '';
      })
      .filter((s) => s.length > 0);
  }
  return [];
}

/**
 * تتحقق من أن موظفي المطعم (كاشير / ويتر / مالك) لا يمكنهم تنفيذ أي تعديل إداري
 * على الخطط أو الاشتراكات أو المنح أو المدفوعات أو أحداث التدقيق من واجهة المطعم.
 */
export function canMutateSubscriptionsFromRestaurantApp(): false {
  return false;
}
