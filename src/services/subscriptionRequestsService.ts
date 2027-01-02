import {
  MOCK_DEMO_RESTAURANT_ID,
  mockSubscriptionRepository,
} from '../repositories/mockSubscriptionRepository';
import type { SubscriptionRepository } from '../repositories/subscriptionRepository';
import type {
  AdminApprovalScenarioInput,
  AdminApprovalScenarioOutput,
  BillingDurationMonths,
  PlanCode,
  SelectedPlanIntent,
  ServiceResult,
  SubscriptionRequestRecord,
  SubscriptionRequestType,
} from '../types/subscription';
import {
  buildSelectedPlanIntent,
  getFreePlan,
  getPlanByCode,
  getPlanPrice,
} from './plansService';
import {
  applyCardLimitChange,
  createSubscriptionRecord,
} from './subscriptionService';

/**
 * خدمة طلبات الاشتراك (Subscription Requests Service):
 * - تحفظ الخطة المختارة للزائر أثناء انتقاله إلى صفحة التسجيل.
 * - تربط طلب الخطة بطلب تسجيل المطعم دون تفعيل أي خطة مدفوعة قبل موافقة الإدارة.
 * - تفصل بشكل صريح بين قرار اعتماد الحساب وقرار اعتماد الخطة (الحالات الثلاث).
 */

export function selectPlanIntent(
  planCode: PlanCode,
  durationMonths: BillingDurationMonths,
  source: SelectedPlanIntent['source'] = 'public_pricing',
  repo: SubscriptionRepository = mockSubscriptionRepository,
): ServiceResult<SelectedPlanIntent> {
  const built = buildSelectedPlanIntent(planCode, durationMonths, source);
  if (!built.ok || !built.data) return built;
  repo.saveSelectedPlanIntent(built.data);
  return built;
}

export function getSelectedPlanIntent(
  repo: SubscriptionRepository = mockSubscriptionRepository,
): SelectedPlanIntent | null {
  return repo.getSelectedPlanIntent();
}

export function clearSelectedPlanIntent(
  repo: SubscriptionRepository = mockSubscriptionRepository,
): void {
  repo.saveSelectedPlanIntent(null);
}

export function getSubscriptionRequests(
  restaurantId: string = MOCK_DEMO_RESTAURANT_ID,
  repo: SubscriptionRepository = mockSubscriptionRepository,
): SubscriptionRequestRecord[] {
  return repo.getRequests(restaurantId);
}

export function createRegistrationPlanRequest(
  params: {
    restaurantId?: string;
    restaurantName: string;
    ownerEmail: string;
    intent: SelectedPlanIntent;
    createdAtIso?: string;
  },
  repo: SubscriptionRepository = mockSubscriptionRepository,
): ServiceResult<SubscriptionRequestRecord> {
  const plan = getPlanByCode(params.intent.planCode);
  if (!plan) {
    return {
      ok: false,
      errorCode: 'PLAN_NOT_FOUND',
      message: 'الخطة المرتبطة بطلب التسجيل غير موجودة.',
    };
  }

  const effectiveDuration: BillingDurationMonths = plan.isFree
    ? 1
    : params.intent.durationMonths;
  const price = getPlanPrice(plan.code, effectiveDuration);
  if (price === null) {
    return {
      ok: false,
      errorCode: 'INVALID_PLAN_DURATION',
      message: 'المدة المختارة غير صالحة لهذه الخطة.',
    };
  }

  const restaurantId = params.restaurantId?.trim() || MOCK_DEMO_RESTAURANT_ID;
  const record: SubscriptionRequestRecord = {
    id: `mock-req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    restaurantId,
    restaurantName: params.restaurantName.trim() || 'مطعم جديد',
    ownerEmail: params.ownerEmail.trim().toLowerCase(),
    requestType: 'new_registration',
    nominalPlanCode: plan.code,
    nominalPlanNameAr: plan.nameAr,
    durationMonths: effectiveDuration,
    requestedMaxCards: plan.maxCards,
    quotedPriceEgp: price,
    customOfferId: null,
    accountDecision: 'pending',
    planDecision: 'pending',
    status: 'pending',
    adminNote:
      'تم إرسال طلب التسجيل والخطة معًا بانتظار قرار الإدارة (لا تتفعل أي خطة مدفوعة قبل موافقة الإدارة).',
    createdAt: params.createdAtIso ?? new Date().toISOString(),
    decidedAt: null,
    activatedSubscriptionId: null,
    isMockData: true,
  };

  repo.saveRequest(record);
  return { ok: true, data: record };
}

export function submitSubscriptionChangeRequest(
  params: {
    restaurantId?: string;
    restaurantName: string;
    ownerEmail: string;
    requestType: Exclude<SubscriptionRequestType, 'new_registration'>;
    nominalPlanCode: PlanCode;
    durationMonths: BillingDurationMonths;
    customOfferId?: string | null;
    note?: string;
  },
  repo: SubscriptionRepository = mockSubscriptionRepository,
): ServiceResult<SubscriptionRequestRecord> {
  const restaurantId = params.restaurantId?.trim() || MOCK_DEMO_RESTAURANT_ID;
  const plan = getPlanByCode(params.nominalPlanCode);
  if (!plan) {
    return {
      ok: false,
      errorCode: 'PLAN_NOT_FOUND',
      message: 'الخطة المختارة غير موجودة.',
    };
  }

  let requestedMaxCards = plan.maxCards;
  let quotedPriceEgp: number | null = getPlanPrice(plan.code, plan.isFree ? 1 : params.durationMonths);
  let effectiveDuration: BillingDurationMonths = plan.isFree ? 1 : params.durationMonths;
  let customOfferId: string | null = null;

  if (params.customOfferId) {
    const offer = repo
      .getCustomOffers(restaurantId)
      .find((item) => item.id === params.customOfferId);
    if (!offer || offer.status !== 'active') {
      return {
        ok: false,
        errorCode: 'CUSTOM_OFFER_UNAVAILABLE',
        message: 'التخصيص الإداري الخاص غير متاح أو منتهي الصلاحية.',
      };
    }
    requestedMaxCards = offer.customMaxCards;
    quotedPriceEgp = offer.customPriceEgp;
    effectiveDuration = offer.durationMonths;
    customOfferId = offer.id;
  }

  if (quotedPriceEgp === null) {
    return {
      ok: false,
      errorCode: 'INVALID_PLAN_DURATION',
      message: 'المدة المختارة غير متاحة لهذه الخطة.',
    };
  }

  const record: SubscriptionRequestRecord = {
    id: `mock-req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    restaurantId,
    restaurantName: params.restaurantName,
    ownerEmail: params.ownerEmail,
    requestType: params.requestType,
    nominalPlanCode: plan.code,
    nominalPlanNameAr: plan.nameAr,
    durationMonths: effectiveDuration,
    requestedMaxCards,
    quotedPriceEgp,
    customOfferId,
    accountDecision: 'approved',
    planDecision: 'pending',
    status: 'pending',
    adminNote:
      params.note?.trim() ||
      'طلب اشتراك تجريبي قيد مراجعة الإدارة — لن يتم التفعيل إلا بعد الموافقة الإدارية.',
    createdAt: new Date().toISOString(),
    decidedAt: null,
    activatedSubscriptionId: null,
    isMockData: true,
  };

  repo.saveRequest(record);
  return { ok: true, data: record };
}

/**
 * محاكاة قرارات الإدارة المنفصلة (اعتماد الحساب vs اعتماد الخطة):
 * - الحالة 1: قبول الحساب + قبول الخطة => تفعيل الخطة المختارة من تاريخ التفعيل الإداري.
 * - الحالة 2: قبول الحساب + رفض الخطة => تفعيل الخطة المجانية تلقائيًا (4 بطاقات، شهر واحد) من تاريخ تفعيل الحساب.
 * - الحالة 3: رفض الحساب => رفض الحساب وعدم تفعيل أي خطة إطلاقًا.
 */
export function applyAdminApprovalScenario(
  input: AdminApprovalScenarioInput,
  repo: SubscriptionRepository = mockSubscriptionRepository,
): ServiceResult<AdminApprovalScenarioOutput> {
  const existing = repo.getRequestById(input.requestId);
  if (!existing) {
    return {
      ok: false,
      errorCode: 'REQUEST_NOT_FOUND',
      message: 'لم يتم العثور على طلب الاشتراك المطلوب.',
    };
  }

  const decidedAt = input.decisionDateIso ?? new Date().toISOString();

  // الحالة الثالثة: رفض الحساب يمنع تفعيل الحساب أو أي خطة
  if (input.accountDecision === 'rejected') {
    const updated: SubscriptionRequestRecord = {
      ...existing,
      accountDecision: 'rejected',
      planDecision: input.planDecision,
      status: 'rejected_account',
      adminNote:
        input.adminNote?.trim() ||
        'تم رفض حساب المطعم من الإدارة — لم يتم تفعيل الحساب أو أي خطة اشتراك.',
      decidedAt,
      activatedSubscriptionId: null,
    };
    repo.saveRequest(updated);
    repo.clearSubscription(existing.restaurantId);

    return {
      ok: true,
      data: {
        request: updated,
        accountStatus: 'rejected',
        subscription: null,
        fallbackFreeActivated: false,
        summaryMessageAr:
          'تم رفض حساب المطعم: لم يتم تفعيل الحساب ولم يتم تفعيل أي خطة.',
      },
    };
  }

  // الحالة الثانية: قبول الحساب ورفض الخطة => تفعيل المجانية تلقائيًا (4 بطاقات، شهر واحد)
  if (input.planDecision === 'rejected') {
    const freePlan = getFreePlan();
    const prevSub = repo.getSubscription(existing.restaurantId);
    const freeSub = createSubscriptionRecord({
      restaurantId: existing.restaurantId,
      nominalPlanCode: freePlan.code,
      durationMonths: 1,
      pricePaidEgp: 0,
      maxCards: freePlan.maxCards,
      source: 'fallback_free',
      startedAtIso: decidedAt,
    });

    const cards = repo.getCards(existing.restaurantId);
    if (cards.length > 0) {
      const limitResult = applyCardLimitChange(
        cards,
        prevSub?.maxCards ?? cards.length,
        freeSub.maxCards,
        decidedAt,
      );
      repo.saveCards(existing.restaurantId, limitResult.cards);
    }

    repo.saveSubscription(freeSub);

    const updated: SubscriptionRequestRecord = {
      ...existing,
      accountDecision: 'approved',
      planDecision: 'rejected',
      status: 'rejected_fallback_free',
      adminNote:
        input.adminNote?.trim() ||
        'تم اعتماد الحساب ورفض الخطة المدفوعة — تم تفعيل الخطة المجانية تلقائيًا (4 بطاقات لمدة شهر واحد).',
      decidedAt,
      activatedSubscriptionId: freeSub.id,
    };
    repo.saveRequest(updated);

    return {
      ok: true,
      data: {
        request: updated,
        accountStatus: 'approved',
        subscription: freeSub,
        fallbackFreeActivated: true,
        summaryMessageAr:
          'تم اعتماد الحساب ورفض الخطة: تفعّلت الخطة المجانية تلقائيًا (4 بطاقات لمدة شهر واحد من تاريخ التفعيل).',
      },
    };
  }

  // الحالة الأولى: قبول الحساب + قبول الخطة => تفعيل الخطة المطلوبة أو التخصيص الإداري
  const prevSub = repo.getSubscription(existing.restaurantId);
  const activatedSub = createSubscriptionRecord({
    restaurantId: existing.restaurantId,
    nominalPlanCode: existing.nominalPlanCode,
    durationMonths: existing.durationMonths,
    pricePaidEgp: existing.quotedPriceEgp,
    maxCards: existing.requestedMaxCards,
    source: existing.customOfferId ? 'custom_offer' : 'standard_plan',
    customOfferId: existing.customOfferId,
    startedAtIso: decidedAt,
  });

  const cards = repo.getCards(existing.restaurantId);
  if (cards.length > 0) {
    const limitResult = applyCardLimitChange(
      cards,
      prevSub?.maxCards ?? 0,
      activatedSub.maxCards,
      decidedAt,
    );
    repo.saveCards(existing.restaurantId, limitResult.cards);
  }

  repo.saveSubscription(activatedSub);

  const updated: SubscriptionRequestRecord = {
    ...existing,
    accountDecision: 'approved',
    planDecision: 'approved',
    status: 'approved',
    adminNote:
      input.adminNote?.trim() ||
      `تم اعتماد الحساب وتفعيل الخطة ${activatedSub.nominalPlanNameAr} (${activatedSub.maxCards} بطاقات لمدة ${activatedSub.durationMonths} شهر) من تاريخ التفعيل الإداري.`,
    decidedAt,
    activatedSubscriptionId: activatedSub.id,
  };
  repo.saveRequest(updated);

  return {
    ok: true,
    data: {
      request: updated,
      accountStatus: 'approved',
      subscription: activatedSub,
      fallbackFreeActivated: false,
      summaryMessageAr: `تم اعتماد الحساب وتفعيل الخطة ${activatedSub.nominalPlanNameAr} بنجاح من تاريخ التفعيل الإداري.`,
    },
  };
}

export const subscriptionRequestsService = {
  selectPlanIntent,
  getSelectedPlanIntent,
  clearSelectedPlanIntent,
  getSubscriptionRequests,
  createRegistrationPlanRequest,
  submitSubscriptionChangeRequest,
  applyAdminApprovalScenario,
};
