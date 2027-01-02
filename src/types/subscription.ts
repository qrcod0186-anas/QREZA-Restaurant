import type { RestaurantRole } from './auth';

export type PlanCode = 'free' | 'tier_1' | 'tier_2' | 'tier_3' | 'tier_4';

export type BillingDurationMonths = 1 | 3 | 6 | 12;

export interface SubscriptionPlan {
  id: string;
  code: PlanCode;
  nameAr: string;
  shortSubtitleAr: string;
  maxCards: number;
  isFree: boolean;
  availableDurations: readonly BillingDurationMonths[];
  pricesByDuration: Readonly<Partial<Record<BillingDurationMonths, number>>>;
  currency: 'EGP';
  currencyLabelAr: 'ج.م';
  featuresAr: readonly string[];
  isPopular?: boolean;
  sortOrder: number;
}

export interface SelectedPlanIntent {
  planCode: PlanCode;
  durationMonths: BillingDurationMonths;
  maxCards: number;
  priceEgp: number;
  planNameAr: string;
  selectedAt: string;
  source: 'public_pricing' | 'dashboard_upgrade' | 'custom_offer';
  customOfferId?: string | null;
}

export type AdminDecisionStatus = 'pending' | 'approved' | 'rejected';

export type SubscriptionRequestType =
  | 'new_registration'
  | 'upgrade'
  | 'downgrade'
  | 'renewal'
  | 'custom_offer';

export type SubscriptionRequestStatus =
  | 'pending'
  | 'approved'
  | 'rejected_fallback_free'
  | 'rejected_account'
  | 'rejected'
  | 'cancelled';

export interface SubscriptionRequestRecord {
  id: string;
  restaurantId: string;
  restaurantName: string;
  ownerEmail: string;
  requestType: SubscriptionRequestType;
  nominalPlanCode: PlanCode;
  nominalPlanNameAr: string;
  durationMonths: BillingDurationMonths;
  requestedMaxCards: number;
  quotedPriceEgp: number;
  customOfferId: string | null;
  accountDecision: AdminDecisionStatus;
  planDecision: AdminDecisionStatus;
  status: SubscriptionRequestStatus;
  adminNote: string | null;
  createdAt: string;
  decidedAt: string | null;
  activatedSubscriptionId: string | null;
  isMockData: true;
}

export interface CustomSubscriptionOffer {
  id: string;
  restaurantId: string;
  titleAr: string;
  /** الخطة الاسمية المرجعية فقط — منفصلة عن الحد والسعر المخصصين */
  nominalPlanCode: PlanCode;
  nominalPlanNameAr: string;
  /** الحد الأقصى المخصص من قِبل الإدارة لهذا المطعم فقط */
  customMaxCards: number;
  durationMonths: BillingDurationMonths;
  /** السعر المخصص بالجنيه المصري لهذا المطعم فقط */
  customPriceEgp: number;
  currency: 'EGP';
  currencyLabelAr: 'ج.م';
  adminNotes: string | null;
  assignedAt: string;
  validUntil: string | null;
  status: 'active' | 'accepted' | 'expired' | 'revoked';
  isReadOnlyForOwner: true;
  isMockData: true;
}

export type EffectiveSubscriptionStatus =
  | 'none'
  | 'active'
  | 'expiring_soon'
  | 'grace_period'
  | 'expired_service_stopped'
  | 'suspended_by_admin';

export type SubscriptionActivationSource =
  | 'standard_plan'
  | 'custom_offer'
  | 'fallback_free';

export interface RestaurantSubscription {
  id: string;
  restaurantId: string;
  /** الخطة الاسمية المرجعية */
  nominalPlanCode: PlanCode;
  nominalPlanNameAr: string;
  /** مصدر التفعيل: خطة قياسية / تخصيص إداري / مجانية تلقائية عند رفض الخطة */
  source: SubscriptionActivationSource;
  /** معرف العرض الخاص إن كان الاشتراك ناتجًا عن تخصيص إداري */
  customOfferId: string | null;
  /** الحد الفعلي المطبّق على البطاقات */
  maxCards: number;
  durationMonths: BillingDurationMonths;
  pricePaidEgp: number;
  currency: 'EGP';
  currencyLabelAr: 'ج.م';
  startedAt: string;
  endsAt: string;
  graceEndsAt: string;
  activatedByAdminAt: string;
  isSuspendedByAdmin: boolean;
  adminSuspensionReason: string | null;
  isMockData: true;
}

export type CardDeactivationReason =
  | null
  | 'subscription_limit'
  | 'admin_or_operational';

export interface SubscriptionTableCard {
  id: string;
  restaurantId: string;
  tableNumber: number;
  tableLabel: string;
  qrCodeLabel: string;
  /** رابط البطاقة لا يُحذف أو يُفصل عند التخفيض أو انتهاء المهلة */
  qrBound: boolean;
  isActive: boolean;
  deactivationReason: CardDeactivationReason;
  deactivatedAt: string | null;
  deactivationNote: string | null;
}

export interface CardLimitChangeResult {
  previousMaxCards: number;
  newMaxCards: number;
  activeCountBefore: number;
  activeCountAfter: number;
  suspendedForLimit: SubscriptionTableCard[];
  reactivatedFromLimit: SubscriptionTableCard[];
  untouchedAdminSuspended: SubscriptionTableCard[];
  cards: SubscriptionTableCard[];
}

export interface SubscriptionExpirationEvaluation {
  status: EffectiveSubscriptionStatus;
  statusLabelAr: string;
  serviceOperational: boolean;
  inGracePeriod: boolean;
  daysRemaining: number;
  graceDaysRemaining: number;
  gracePeriodDaysTotal: number;
  alertLevel: 'none' | 'info' | 'warning' | 'danger';
  headlineAr: string | null;
  messageAr: string | null;
  dataPreservedNoticeAr: string;
}

export interface OwnerProfile {
  restaurantId: string;
  ownerUserId: string;
  ownerName: string;
  phone: string;
  email: string;
  restaurantName: string;
  address: string;
  role: RestaurantRole;
  updatedAt: string;
  isMockData: true;
}

export interface UpdateOwnerProfileInput {
  ownerName: string;
  phone: string;
  restaurantName: string;
  address: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
}

export interface ServiceResult<T = void> {
  ok: boolean;
  data?: T;
  errorCode?: string;
  message?: string;
}

export interface AdminApprovalScenarioInput {
  requestId: string;
  accountDecision: 'approved' | 'rejected';
  planDecision: 'approved' | 'rejected';
  decisionDateIso?: string;
  adminNote?: string;
}

export interface AdminApprovalScenarioOutput {
  request: SubscriptionRequestRecord;
  accountStatus: 'approved' | 'rejected';
  subscription: RestaurantSubscription | null;
  fallbackFreeActivated: boolean;
  summaryMessageAr: string;
}

export interface RenewalQuote {
  restaurantId: string;
  source: 'standard_plan' | 'custom_offer';
  nominalPlanCode: PlanCode;
  nominalPlanNameAr: string;
  customOfferId: string | null;
  maxCards: number;
  durationMonths: BillingDurationMonths;
  priceEgp: number;
  currencyLabelAr: 'ج.م';
  projectedStartAt: string;
  projectedEndAt: string;
}

export interface SubscriptionDashboardSnapshot {
  restaurantId: string;
  subscription: RestaurantSubscription | null;
  evaluation: SubscriptionExpirationEvaluation;
  cards: SubscriptionTableCard[];
  activeCardsCount: number;
  suspendedByLimitCount: number;
  suspendedByAdminCount: number;
  customOffers: CustomSubscriptionOffer[];
  requests: SubscriptionRequestRecord[];
  selectedIntent: SelectedPlanIntent | null;
  isMockData: true;
}
