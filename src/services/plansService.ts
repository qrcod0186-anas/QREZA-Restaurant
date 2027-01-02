import {
  DURATION_LABELS_AR,
  DURATION_SHORT_LABELS_AR,
  PLANS_CATALOG,
} from '../constants/plansCatalog';
import type {
  BillingDurationMonths,
  PlanCode,
  SelectedPlanIntent,
  ServiceResult,
  SubscriptionPlan,
} from '../types/subscription';

/**
 * خدمة الخطط العامة (Plans Service):
 * مصدر القراءة الوحيد لكتالوج الخطط وأسعارها ومددها.
 * القيم ثابتة ومجمدة (Immutable) ولا يُسمح للمالك بتعديلها.
 */

export function getAllPlans(): readonly SubscriptionPlan[] {
  return PLANS_CATALOG;
}

export function getPaidPlans(): readonly SubscriptionPlan[] {
  return PLANS_CATALOG.filter((plan) => !plan.isFree);
}

export function getPlanByCode(code: PlanCode): SubscriptionPlan | null {
  return PLANS_CATALOG.find((plan) => plan.code === code) ?? null;
}

export function getFreePlan(): SubscriptionPlan {
  const free = getPlanByCode('free');
  if (!free) {
    throw new Error('FREE_PLAN_MISSING_IN_CATALOG');
  }
  return free;
}

export function isDurationAllowedForPlan(
  planCode: PlanCode,
  durationMonths: BillingDurationMonths,
): boolean {
  const plan = getPlanByCode(planCode);
  if (!plan) return false;
  return plan.availableDurations.includes(durationMonths);
}

export function getPlanPrice(
  planCode: PlanCode,
  durationMonths: BillingDurationMonths,
): number | null {
  const plan = getPlanByCode(planCode);
  if (!plan) return null;
  if (!plan.availableDurations.includes(durationMonths)) return null;
  const price = plan.pricesByDuration[durationMonths];
  return typeof price === 'number' ? price : null;
}

export function formatEgpPrice(amount: number): string {
  if (amount === 0) return 'مجاني';
  return `${amount.toLocaleString('en-US')} ج.م`;
}

export function getDurationLabelAr(durationMonths: BillingDurationMonths): string {
  return DURATION_LABELS_AR[durationMonths];
}

export function getDurationShortLabelAr(durationMonths: BillingDurationMonths): string {
  return DURATION_SHORT_LABELS_AR[durationMonths];
}

export function buildSelectedPlanIntent(
  planCode: PlanCode,
  durationMonths: BillingDurationMonths,
  source: SelectedPlanIntent['source'] = 'public_pricing',
): ServiceResult<SelectedPlanIntent> {
  const plan = getPlanByCode(planCode);
  if (!plan) {
    return {
      ok: false,
      errorCode: 'PLAN_NOT_FOUND',
      message: 'الخطة المختارة غير موجودة في كتالوج الخطط.',
    };
  }

  const effectiveDuration: BillingDurationMonths = plan.isFree ? 1 : durationMonths;
  const price = getPlanPrice(plan.code, effectiveDuration);
  if (price === null) {
    return {
      ok: false,
      errorCode: 'INVALID_PLAN_DURATION',
      message: plan.isFree
        ? 'الخطة المجانية متاحة لمدة شهر واحد فقط.'
        : 'المدة المختارة غير متاحة لهذه الخطة.',
    };
  }

  return {
    ok: true,
    data: {
      planCode: plan.code,
      durationMonths: effectiveDuration,
      maxCards: plan.maxCards,
      priceEgp: price,
      planNameAr: plan.nameAr,
      selectedAt: new Date().toISOString(),
      source,
      customOfferId: null,
    },
  };
}

/**
 * تمنع الخدمة صراحةً تعديل أسعار الخطط العامة من جهة المالك.
 */
export function attemptOwnerModifyGlobalPlanPrice(): ServiceResult<never> {
  return {
    ok: false,
    errorCode: 'FORBIDDEN_GLOBAL_PLAN_PRICE_EDIT',
    message:
      'غير مسموح لمالك المطعم بتعديل أسعار الخطط العامة. التخصيصات الاستثنائية تتم من الإدارة فقط.',
  };
}

export const plansService = {
  getAllPlans,
  getPaidPlans,
  getPlanByCode,
  getFreePlan,
  isDurationAllowedForPlan,
  getPlanPrice,
  formatEgpPrice,
  getDurationLabelAr,
  getDurationShortLabelAr,
  buildSelectedPlanIntent,
  attemptOwnerModifyGlobalPlanPrice,
};
