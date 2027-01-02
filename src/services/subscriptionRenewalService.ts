import {
  MOCK_DEMO_RESTAURANT_ID,
  mockSubscriptionRepository,
} from '../repositories/mockSubscriptionRepository';
import type { SubscriptionRepository } from '../repositories/subscriptionRepository';
import type {
  BillingDurationMonths,
  PlanCode,
  RenewalQuote,
  ServiceResult,
  SubscriptionRequestRecord,
} from '../types/subscription';
import { getPlanByCode, getPlanPrice } from './plansService';
import { addMonthsToIso } from './subscriptionExpirationService';
import { submitSubscriptionChangeRequest } from './subscriptionRequestsService';

/**
 * خدمة تجديد الاشتراك (Subscription Renewal Service):
 * تحسب عرض سعر التجديد (خطة قياسية أو تخصيص إداري خاص) وترسل طلب تجديد للمراجعة.
 * لا تفعّل التجديد قبل اعتماد الإدارة.
 */

export function calculateRenewalQuote(
  params: {
    restaurantId?: string;
    planCode: PlanCode;
    durationMonths: BillingDurationMonths;
    customOfferId?: string | null;
    nowIso?: string;
  },
  repo: SubscriptionRepository = mockSubscriptionRepository,
): ServiceResult<RenewalQuote> {
  const restaurantId = params.restaurantId?.trim() || MOCK_DEMO_RESTAURANT_ID;
  const nowIso = params.nowIso ?? new Date().toISOString();
  const currentSub = repo.getSubscription(restaurantId);

  // إذا كان الاشتراك الحالي ما زال ساريًا يبدأ التجديد المتوقع من تاريخ انتهائه؛ وإلا من تاريخ التفعيل الجديد
  const projectedStartAt =
    currentSub && new Date(currentSub.endsAt).getTime() > new Date(nowIso).getTime()
      ? currentSub.endsAt
      : nowIso;

  if (params.customOfferId) {
    const offer = repo
      .getCustomOffers(restaurantId)
      .find((item) => item.id === params.customOfferId && item.status === 'active');
    if (!offer) {
      return {
        ok: false,
        errorCode: 'CUSTOM_OFFER_UNAVAILABLE',
        message: 'العرض الإداري الخاص غير متاح للتجديد حاليًا.',
      };
    }

    return {
      ok: true,
      data: {
        restaurantId,
        source: 'custom_offer',
        nominalPlanCode: offer.nominalPlanCode,
        nominalPlanNameAr: offer.nominalPlanNameAr,
        customOfferId: offer.id,
        maxCards: offer.customMaxCards,
        durationMonths: offer.durationMonths,
        priceEgp: offer.customPriceEgp,
        currencyLabelAr: 'ج.م',
        projectedStartAt,
        projectedEndAt: addMonthsToIso(projectedStartAt, offer.durationMonths),
      },
    };
  }

  const plan = getPlanByCode(params.planCode);
  if (!plan) {
    return {
      ok: false,
      errorCode: 'PLAN_NOT_FOUND',
      message: 'الخطة المختارة غير موجودة.',
    };
  }

  if (plan.isFree) {
    return {
      ok: false,
      errorCode: 'FREE_PLAN_NOT_RENEWABLE',
      message:
        'الخطة المجانية مخصصة للتفعيل التلقائي لمدة شهر واحد فقط عند قبول الحساب ورفض الخطة المدفوعة. اختر خطة مدفوعة للتجديد.',
    };
  }

  const price = getPlanPrice(plan.code, params.durationMonths);
  if (price === null) {
    return {
      ok: false,
      errorCode: 'INVALID_PLAN_DURATION',
      message: 'المدة المختارة غير متاحة لهذه الخطة.',
    };
  }

  return {
    ok: true,
    data: {
      restaurantId,
      source: 'standard_plan',
      nominalPlanCode: plan.code,
      nominalPlanNameAr: plan.nameAr,
      customOfferId: null,
      maxCards: plan.maxCards,
      durationMonths: params.durationMonths,
      priceEgp: price,
      currencyLabelAr: 'ج.م',
      projectedStartAt,
      projectedEndAt: addMonthsToIso(projectedStartAt, params.durationMonths),
    },
  };
}

export function requestSubscriptionRenewal(
  params: {
    restaurantId?: string;
    restaurantName: string;
    ownerEmail: string;
    planCode: PlanCode;
    durationMonths: BillingDurationMonths;
    customOfferId?: string | null;
    note?: string;
  },
  repo: SubscriptionRepository = mockSubscriptionRepository,
): ServiceResult<SubscriptionRequestRecord> {
  const quoteRes = calculateRenewalQuote(
    {
      restaurantId: params.restaurantId,
      planCode: params.planCode,
      durationMonths: params.durationMonths,
      customOfferId: params.customOfferId,
    },
    repo,
  );
  if (!quoteRes.ok || !quoteRes.data) {
    return {
      ok: false,
      errorCode: quoteRes.errorCode,
      message: quoteRes.message,
    };
  }

  return submitSubscriptionChangeRequest(
    {
      restaurantId: params.restaurantId,
      restaurantName: params.restaurantName,
      ownerEmail: params.ownerEmail,
      requestType: params.customOfferId ? 'custom_offer' : 'renewal',
      nominalPlanCode: quoteRes.data.nominalPlanCode,
      durationMonths: quoteRes.data.durationMonths,
      customOfferId: quoteRes.data.customOfferId,
      note:
        params.note ||
        `طلب تجديد (${quoteRes.data.nominalPlanNameAr} — ${quoteRes.data.maxCards} بطاقات — ${quoteRes.data.priceEgp} ج.م) بانتظار موافقة الإدارة.`,
    },
    repo,
  );
}

export const subscriptionRenewalService = {
  calculateRenewalQuote,
  requestSubscriptionRenewal,
};
