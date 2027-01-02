/**
 * أنواع صفوف نظام الاشتراكات الفعلية المطابقة حرفيًا للمخطط المؤكد في Supabase
 * Project Ref: upelseojppxdafoahudi
 * ممنوع إضافة أعمدة بديلة أو حالات غير موجودة في قاعدة البيانات.
 */

export type SubscriptionGrantType = 'transition' | 'one_time_free' | 'manual';

export type RestaurantSubscriptionStatus =
  | 'pending_payment'
  | 'active'
  | 'expired'
  | 'suspended'
  | 'cancelled';

export type SubscriptionSourceType =
  | 'paid'
  | 'transition_grant'
  | 'one_time_free_grant'
  | 'manual_grant'
  | 'admin_comp';

export type SubscriptionPaymentStatus =
  | 'pending'
  | 'paid'
  | 'failed'
  | 'refunded'
  | 'cancelled';

export interface SubscriptionPlanRow {
  id: string;
  plan_code: string;
  name_ar: string | null;
  name_en: string | null;
  description: string | null;
  price_amount: number | string | null;
  currency_code: string | null;
  billing_interval_unit: string | null;
  billing_interval_count: number | null;
  features: unknown;
  limits: unknown;
  is_active: boolean | null;
  is_public: boolean | null;
  created_by: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface RestaurantSubscriptionGrantRow {
  id: string;
  restaurant_id: string;
  grant_type: SubscriptionGrantType | string;
  starts_at: string | null;
  ends_at: string | null;
  granted_by: string | null;
  reason: string | null;
  created_at: string;
}

export interface RestaurantSubscriptionRow {
  id: string;
  restaurant_id: string;
  plan_id: string | null;
  grant_id: string | null;
  status: RestaurantSubscriptionStatus | string;
  source_type: SubscriptionSourceType | string;
  starts_at: string | null;
  ends_at: string | null;
  created_by: string | null;
  admin_note: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface SubscriptionPaymentRow {
  id: string;
  subscription_id: string | null;
  restaurant_id: string;
  amount: number | string | null;
  currency_code: string | null;
  status: SubscriptionPaymentStatus | string;
  provider_code: string | null;
  provider_reference: string | null;
  paid_at: string | null;
  metadata: unknown;
  created_at: string;
  updated_at: string | null;
}

export interface SubscriptionEventRow {
  id: string;
  restaurant_id: string;
  subscription_id: string | null;
  event_type: string;
  actor_user_id: string | null;
  old_data: unknown;
  new_data: unknown;
  created_at: string;
}

export type SubscriptionLoadErrorCode =
  | 'unconfigured'
  | 'invalid_context'
  | 'rls_denied'
  | 'network_error'
  | 'schema_error'
  | 'unknown_error';

export type SubscriptionOverviewState =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'no_subscription'
  | 'unconfigured'
  | 'rls_denied'
  | 'network_error'
  | 'schema_error'
  | 'unknown_error';

export type NormalizedSubscriptionStatus =
  | RestaurantSubscriptionStatus
  | 'unknown';

export interface SupplementalReadState<T> {
  rows: T[];
  errorCode: SubscriptionLoadErrorCode | null;
  errorMessage: string | null;
}

export interface RemainingDurationInfo {
  status: 'has_time' | 'ended' | 'unknown';
  daysRemaining: number | null;
  hoursRemaining: number | null;
  labelAr: string;
}

export interface EnrichedSubscriptionRecord {
  row: RestaurantSubscriptionRow;
  plan: SubscriptionPlanRow | null;
  missingPlan: boolean;
  normalizedStatus: NormalizedSubscriptionStatus;
  statusLabelAr: string;
  sourceLabelAr: string;
  remaining: RemainingDurationInfo;
}

export interface RestaurantSubscriptionOverview {
  state: SubscriptionOverviewState;
  errorCode: SubscriptionLoadErrorCode | null;
  errorMessage: string | null;
  restaurantId: string | null;
  fetchedAt: string | null;
  currentSubscription: EnrichedSubscriptionRecord | null;
  /** حالة الخادم الفعلية؛ لا تُخمَّن أبدًا عند غياب الاتصال أو الفشل */
  serverStatus: NormalizedSubscriptionStatus;
  history: EnrichedSubscriptionRecord[];
  plansError: { code: SubscriptionLoadErrorCode; message: string } | null;
  grants: SupplementalReadState<RestaurantSubscriptionGrantRow>;
  payments: SupplementalReadState<SubscriptionPaymentRow>;
  events: SupplementalReadState<SubscriptionEventRow>;
  latestPaymentForCurrent: SubscriptionPaymentRow | null;
  renewalStatusLabelAr: string;
}
