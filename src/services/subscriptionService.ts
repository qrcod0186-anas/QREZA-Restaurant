import { CARD_LIMIT_EXCEEDED_MESSAGE_AR } from '../constants/plansCatalog';
import {
  MOCK_DEMO_RESTAURANT_ID,
  mockSubscriptionRepository,
} from '../repositories/mockSubscriptionRepository';
import type { SubscriptionRepository } from '../repositories/subscriptionRepository';
import type {
  BillingDurationMonths,
  CardLimitChangeResult,
  CustomSubscriptionOffer,
  PlanCode,
  RestaurantSubscription,
  ServiceResult,
  SubscriptionDashboardSnapshot,
  SubscriptionTableCard,
} from '../types/subscription';
import { getFreePlan, getPlanByCode } from './plansService';
import {
  addMonthsToIso,
  computeGraceEndsAt,
  evaluateSubscriptionExpiration,
} from './subscriptionExpirationService';

/**
 * خدمة الاشتراكات التجريبية (Subscription Service):
 * - تدير الاشتراك الفعلي والعروض الخاصة المخصصة إداريًا.
 * - تنفّذ قواعد البطاقات عند التخفيض والترقية دون حذف QR أو فصل الارتباط.
 * - تفصل تمامًا بين الإيقاف بسبب حد الاشتراك والإيقاف الإداري/التشغيلي.
 * - لا تلمس قاعدة بيانات Supabase أو مسار ربط QR الحقيقي.
 */

export function applyCardLimitChange(
  existingCards: readonly SubscriptionTableCard[],
  previousMaxCards: number,
  newMaxCards: number,
  timestampIso: string = new Date().toISOString(),
): CardLimitChangeResult {
  const sorted = [...existingCards]
    .map((c) => ({ ...c }))
    .sort((a, b) => a.tableNumber - b.tableNumber);

  const activeCountBefore = sorted.filter((c) => c.isActive).length;
  const suspendedForLimit: SubscriptionTableCard[] = [];
  const reactivatedFromLimit: SubscriptionTableCard[] = [];
  const untouchedAdminSuspended: SubscriptionTableCard[] = [];

  if (newMaxCards < activeCountBefore || newMaxCards < previousMaxCards) {
    // تخفيض الحد: إبقاء أول newMaxCards طاولة غير موقوفة إداريًا مفعّلة، وإيقاف الباقي بسبب الحد فقط
    let keptActive = 0;
    for (const card of sorted) {
      if (card.deactivationReason === 'admin_or_operational') {
        // الإيقاف الإداري يبقى كما هو دون تغيير السبب
        untouchedAdminSuspended.push({ ...card });
        continue;
      }

      if (card.isActive) {
        if (keptActive < newMaxCards) {
          keptActive += 1;
        } else {
          card.isActive = false;
          card.deactivationReason = 'subscription_limit';
          card.deactivatedAt = timestampIso;
          card.deactivationNote =
            'تم إيقاف هذه الطاولة بسبب تجاوز حد البطاقات في الاشتراك الحالي مع الحفاظ الكامل على ربط QR.';
          suspendedForLimit.push({ ...card });
        }
      }
    }
  } else if (newMaxCards > previousMaxCards || activeCountBefore < newMaxCards) {
    // ترقية الحد: إعادة تفعيل البطاقات الموقوفة بسبب حد الاشتراك فقط وفق ترتيب رقم الطاولة
    let currentActive = sorted.filter((c) => c.isActive).length;

    for (const card of sorted) {
      if (card.deactivationReason === 'admin_or_operational') {
        // ممنوع إعادة تفعيل بطاقة أوقفتها الإدارة لسبب آخر بمجرد ترقية الاشتراك
        untouchedAdminSuspended.push({ ...card });
        continue;
      }

      if (
        !card.isActive &&
        card.deactivationReason === 'subscription_limit' &&
        currentActive < newMaxCards
      ) {
        card.isActive = true;
        card.deactivationReason = null;
        card.deactivatedAt = null;
        card.deactivationNote = null;
        currentActive += 1;
        reactivatedFromLimit.push({ ...card });
      }
    }
  }

  return {
    previousMaxCards,
    newMaxCards,
    activeCountBefore,
    activeCountAfter: sorted.filter((c) => c.isActive).length,
    suspendedForLimit,
    reactivatedFromLimit,
    untouchedAdminSuspended,
    cards: sorted,
  };
}

export function createSubscriptionRecord(params: {
  restaurantId: string;
  nominalPlanCode: PlanCode;
  durationMonths: BillingDurationMonths;
  pricePaidEgp: number;
  maxCards: number;
  source: RestaurantSubscription['source'];
  customOfferId?: string | null;
  startedAtIso?: string;
}): RestaurantSubscription {
  const plan = getPlanByCode(params.nominalPlanCode) ?? getFreePlan();
  const startedAt = params.startedAtIso ?? new Date().toISOString();
  const endsAt = addMonthsToIso(startedAt, params.durationMonths);
  const graceEndsAt = computeGraceEndsAt(endsAt);

  return {
    id: `mock-sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    restaurantId: params.restaurantId,
    nominalPlanCode: plan.code,
    nominalPlanNameAr: plan.nameAr,
    source: params.source,
    customOfferId: params.customOfferId ?? null,
    maxCards: params.maxCards,
    durationMonths: params.durationMonths,
    pricePaidEgp: params.pricePaidEgp,
    currency: 'EGP',
    currencyLabelAr: 'ج.م',
    startedAt,
    endsAt,
    graceEndsAt,
    activatedByAdminAt: startedAt,
    isSuspendedByAdmin: false,
    adminSuspensionReason: null,
    isMockData: true,
  };
}

export function getDemoRestaurantId(): string {
  return MOCK_DEMO_RESTAURANT_ID;
}

export function getCurrentSubscription(
  restaurantId: string = MOCK_DEMO_RESTAURANT_ID,
  repo: SubscriptionRepository = mockSubscriptionRepository,
): RestaurantSubscription | null {
  return repo.getSubscription(restaurantId);
}

export function getCustomOffersForRestaurant(
  restaurantId: string = MOCK_DEMO_RESTAURANT_ID,
  repo: SubscriptionRepository = mockSubscriptionRepository,
): CustomSubscriptionOffer[] {
  return repo.getCustomOffers(restaurantId);
}

export function attemptModifyCustomOfferByOwner(): ServiceResult<never> {
  return {
    ok: false,
    errorCode: 'FORBIDDEN_CUSTOM_OFFER_EDIT',
    message:
      'هذا التخصيص الإداري خاص بمطعمك وللقراءة فقط. لا يمكن تعديل حدوده أو مدته أو سعره إلا من قِبل الإدارة.',
  };
}

export function getSubscriptionCards(
  restaurantId: string = MOCK_DEMO_RESTAURANT_ID,
  repo: SubscriptionRepository = mockSubscriptionRepository,
): SubscriptionTableCard[] {
  return repo.getCards(restaurantId);
}

export function tryActivateTableCard(
  restaurantId: string,
  tableCardId: string,
  repo: SubscriptionRepository = mockSubscriptionRepository,
): ServiceResult<SubscriptionTableCard> {
  const subscription = repo.getSubscription(restaurantId);
  if (!subscription) {
    return {
      ok: false,
      errorCode: 'NO_ACTIVE_SUBSCRIPTION',
      message: 'لا يوجد اشتراك مفعّل لهذا المطعم حاليًا.',
    };
  }

  const cards = repo.getCards(restaurantId);
  const target = cards.find((c) => c.id === tableCardId);
  if (!target) {
    return {
      ok: false,
      errorCode: 'CARD_NOT_FOUND',
      message: 'لم يتم العثور على الطاولة/البطاقة المطلوبة.',
    };
  }

  if (target.isActive) {
    return { ok: true, data: target };
  }

  if (target.deactivationReason === 'admin_or_operational') {
    return {
      ok: false,
      errorCode: 'CARD_ADMIN_SUSPENDED',
      message:
        'هذه البطاقة موقوفة إداريًا أو تشغيليًا ولا يمكن إعادة تفعيلها تلقائيًا أو من خلال ترقية الاشتراك.',
    };
  }

  const activeCount = cards.filter((c) => c.isActive).length;
  if (activeCount >= subscription.maxCards) {
    return {
      ok: false,
      errorCode: 'CARD_LIMIT_EXCEEDED',
      message: CARD_LIMIT_EXCEEDED_MESSAGE_AR,
    };
  }

  target.isActive = true;
  target.deactivationReason = null;
  target.deactivatedAt = null;
  target.deactivationNote = null;
  repo.saveCards(restaurantId, cards);

  return { ok: true, data: target };
}

export function simulateAdminSuspendCard(
  restaurantId: string,
  tableCardId: string,
  note = 'إيقاف إداري تجريبي لا يرتبط بحد الاشتراك.',
  repo: SubscriptionRepository = mockSubscriptionRepository,
): ServiceResult<SubscriptionTableCard> {
  const cards = repo.getCards(restaurantId);
  const target = cards.find((c) => c.id === tableCardId);
  if (!target) {
    return {
      ok: false,
      errorCode: 'CARD_NOT_FOUND',
      message: 'لم يتم العثور على البطاقة المطلوبة.',
    };
  }

  target.isActive = false;
  target.deactivationReason = 'admin_or_operational';
  target.deactivatedAt = new Date().toISOString();
  target.deactivationNote = note;
  repo.saveCards(restaurantId, cards);

  return { ok: true, data: target };
}

export function simulatePlanLimitChange(
  restaurantId: string,
  targetPlanCode: PlanCode,
  durationMonths: BillingDurationMonths = 1,
  repo: SubscriptionRepository = mockSubscriptionRepository,
  nowIso: string = new Date().toISOString(),
): ServiceResult<{
  subscription: RestaurantSubscription;
  limitResult: CardLimitChangeResult;
}> {
  const plan = getPlanByCode(targetPlanCode);
  if (!plan) {
    return {
      ok: false,
      errorCode: 'PLAN_NOT_FOUND',
      message: 'الخطة المطلوبة غير موجودة.',
    };
  }

  const effectiveDuration: BillingDurationMonths = plan.isFree ? 1 : durationMonths;
  const price = plan.pricesByDuration[effectiveDuration];
  if (typeof price !== 'number') {
    return {
      ok: false,
      errorCode: 'INVALID_PLAN_DURATION',
      message: 'المدة المختارة غير متاحة لهذه الخطة.',
    };
  }

  const currentSub = repo.getSubscription(restaurantId);
  const prevLimit = currentSub?.maxCards ?? 0;

  const nextSub = createSubscriptionRecord({
    restaurantId,
    nominalPlanCode: plan.code,
    durationMonths: effectiveDuration,
    pricePaidEgp: price,
    maxCards: plan.maxCards,
    source: 'standard_plan',
    startedAtIso: nowIso,
  });

  const existingCards = repo.getCards(restaurantId);
  const limitResult = applyCardLimitChange(
    existingCards,
    prevLimit,
    nextSub.maxCards,
    nowIso,
  );

  repo.saveSubscription(nextSub);
  repo.saveCards(restaurantId, limitResult.cards);

  return {
    ok: true,
    data: {
      subscription: nextSub,
      limitResult,
    },
  };
}

export function simulateSubscriptionEndDateOffset(
  restaurantId: string,
  daysOffsetFromNow: number,
  repo: SubscriptionRepository = mockSubscriptionRepository,
  nowIso: string = new Date().toISOString(),
): ServiceResult<RestaurantSubscription> {
  const current = repo.getSubscription(restaurantId);
  if (!current) {
    return {
      ok: false,
      errorCode: 'NO_ACTIVE_SUBSCRIPTION',
      message: 'لا يوجد اشتراك مفعّل لتجربة حالته الزمنية.',
    };
  }

  const endsDate = new Date(nowIso);
  endsDate.setUTCDate(endsDate.getUTCDate() + daysOffsetFromNow);
  const endsAt = endsDate.toISOString();
  const updated: RestaurantSubscription = {
    ...current,
    endsAt,
    graceEndsAt: computeGraceEndsAt(endsAt),
    isSuspendedByAdmin: false,
    adminSuspensionReason: null,
  };
  repo.saveSubscription(updated);
  return { ok: true, data: updated };
}

export function getSubscriptionDashboardSnapshot(
  restaurantId: string = MOCK_DEMO_RESTAURANT_ID,
  repo: SubscriptionRepository = mockSubscriptionRepository,
  nowIso: string = new Date().toISOString(),
): SubscriptionDashboardSnapshot {
  const subscription = repo.getSubscription(restaurantId);
  const evaluation = evaluateSubscriptionExpiration(subscription, nowIso);
  const cards = repo.getCards(restaurantId);
  const customOffers = repo.getCustomOffers(restaurantId);
  const requests = repo.getRequests(restaurantId);
  const selectedIntent = repo.getSelectedPlanIntent();

  return {
    restaurantId,
    subscription,
    evaluation,
    cards,
    activeCardsCount: cards.filter((c) => c.isActive).length,
    suspendedByLimitCount: cards.filter(
      (c) => !c.isActive && c.deactivationReason === 'subscription_limit',
    ).length,
    suspendedByAdminCount: cards.filter(
      (c) => !c.isActive && c.deactivationReason === 'admin_or_operational',
    ).length,
    customOffers,
    requests,
    selectedIntent,
    isMockData: true,
  };
}

export const subscriptionService = {
  getDemoRestaurantId,
  getCurrentSubscription,
  getCustomOffersForRestaurant,
  attemptModifyCustomOfferByOwner,
  getSubscriptionCards,
  applyCardLimitChange,
  tryActivateTableCard,
  simulateAdminSuspendCard,
  simulatePlanLimitChange,
  simulateSubscriptionEndDateOffset,
  createSubscriptionRecord,
  getSubscriptionDashboardSnapshot,
};
