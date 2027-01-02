import {
  EXPIRING_SOON_THRESHOLD_DAYS,
  SUBSCRIPTION_GRACE_PERIOD_DAYS,
} from '../constants/plansCatalog';
import type {
  RestaurantSubscription,
  SubscriptionExpirationEvaluation,
} from '../types/subscription';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const DATA_PRESERVED_NOTICE_AR =
  'لا يتم حذف بيانات المطعم أو الطاولات أو ربط بطاقات QR أو الطلبات أو الفواتير عند انتهاء الاشتراك أو إيقاف الخدمة.';

export function addDaysToIso(baseIso: string, days: number): string {
  const date = new Date(baseIso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}

export function addMonthsToIso(baseIso: string, months: number): string {
  const date = new Date(baseIso);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString();
}

export function computeGraceEndsAt(
  endsAtIso: string,
  graceDays = SUBSCRIPTION_GRACE_PERIOD_DAYS,
): string {
  return addDaysToIso(endsAtIso, graceDays);
}

/**
 * تقييم حالة انتهاء الاشتراك ومهلة السماح (3 أيام بعد تاريخ الانتهاء).
 * - قبل endsAt: الخدمة تعمل (مع تنبيه قرب الانتهاء إذا تبقى <= 5 أيام).
 * - بين endsAt و graceEndsAt: مهلة سماح 3 أيام والخدمة مستمرة مع تحذير عاجل.
 * - بعد graceEndsAt: تتوقف خدمة المنيو مع الاحتفاظ الكامل بكل البيانات.
 */
export function evaluateSubscriptionExpiration(
  subscription: RestaurantSubscription | null,
  referenceNowIso: string = new Date().toISOString(),
): SubscriptionExpirationEvaluation {
  if (!subscription) {
    return {
      status: 'none',
      statusLabelAr: 'لا يوجد اشتراك مفعّل',
      serviceOperational: false,
      inGracePeriod: false,
      daysRemaining: 0,
      graceDaysRemaining: 0,
      gracePeriodDaysTotal: SUBSCRIPTION_GRACE_PERIOD_DAYS,
      alertLevel: 'warning',
      headlineAr: 'لا يوجد اشتراك مفعّل حاليًا',
      messageAr:
        'اختر خطة مناسبة وأرسل طلب التفعيل لمراجعة واعتماد الإدارة. لا تتفعل الخطط المدفوعة قبل موافقة الإدارة.',
      dataPreservedNoticeAr: DATA_PRESERVED_NOTICE_AR,
    };
  }

  if (subscription.isSuspendedByAdmin) {
    return {
      status: 'suspended_by_admin',
      statusLabelAr: 'موقوف إداريًا',
      serviceOperational: false,
      inGracePeriod: false,
      daysRemaining: 0,
      graceDaysRemaining: 0,
      gracePeriodDaysTotal: SUBSCRIPTION_GRACE_PERIOD_DAYS,
      alertLevel: 'danger',
      headlineAr: 'تم إيقاف الاشتراك مؤقتًا من قِبل الإدارة',
      messageAr:
        subscription.adminSuspensionReason?.trim() ||
        'يرجى التواصل مع إدارة منصة QREZA لمعرفة سبب الإيقاف وإعادة التفعيل.',
      dataPreservedNoticeAr: DATA_PRESERVED_NOTICE_AR,
    };
  }

  const nowMs = new Date(referenceNowIso).getTime();
  const endsMs = new Date(subscription.endsAt).getTime();
  const graceEndsMs = new Date(
    subscription.graceEndsAt || computeGraceEndsAt(subscription.endsAt),
  ).getTime();

  // 1) الاشتراك سارٍ قبل تاريخ الانتهاء
  if (nowMs < endsMs) {
    const daysRemaining = Math.max(1, Math.ceil((endsMs - nowMs) / MS_PER_DAY));
    if (daysRemaining <= EXPIRING_SOON_THRESHOLD_DAYS) {
      return {
        status: 'expiring_soon',
        statusLabelAr: 'ينتهي قريبًا',
        serviceOperational: true,
        inGracePeriod: false,
        daysRemaining,
        graceDaysRemaining: SUBSCRIPTION_GRACE_PERIOD_DAYS,
        gracePeriodDaysTotal: SUBSCRIPTION_GRACE_PERIOD_DAYS,
        alertLevel: 'warning',
        headlineAr: `اشتراكك ينتهي خلال ${daysRemaining} ${daysRemaining === 1 ? 'يوم' : 'أيام'}`,
        messageAr:
          'جدّد اشتراكك الآن لضمان استمرار خدمة المنيو دون انقطاع. بعد انتهاء المدة تبدأ مهلة سماح مدتها 3 أيام فقط.',
        dataPreservedNoticeAr: DATA_PRESERVED_NOTICE_AR,
      };
    }

    return {
      status: 'active',
      statusLabelAr: 'نشط',
      serviceOperational: true,
      inGracePeriod: false,
      daysRemaining,
      graceDaysRemaining: SUBSCRIPTION_GRACE_PERIOD_DAYS,
      gracePeriodDaysTotal: SUBSCRIPTION_GRACE_PERIOD_DAYS,
      alertLevel: 'none',
      headlineAr: null,
      messageAr: null,
      dataPreservedNoticeAr: DATA_PRESERVED_NOTICE_AR,
    };
  }

  // 2) مهلة السماح (3 أيام بعد انتهاء الاشتراك — الخدمة مستمرة)
  if (nowMs < graceEndsMs) {
    const graceDaysRemaining = Math.max(1, Math.ceil((graceEndsMs - nowMs) / MS_PER_DAY));
    return {
      status: 'grace_period',
      statusLabelAr: 'مهلة سماح (الخدمة مستمرة)',
      serviceOperational: true,
      inGracePeriod: true,
      daysRemaining: 0,
      graceDaysRemaining,
      gracePeriodDaysTotal: SUBSCRIPTION_GRACE_PERIOD_DAYS,
      alertLevel: 'warning',
      headlineAr: `انتهى الاشتراك — متبقٍ ${graceDaysRemaining} ${graceDaysRemaining === 1 ? 'يوم' : 'أيام'} في مهلة السماح`,
      messageAr:
        'الخدمة مستمرة حاليًا خلال مهلة السماح البالغة 3 أيام. يرجى التجديد أو الترقية قبل انتهاء المهلة لتجنب توقف خدمة المنيو.',
      dataPreservedNoticeAr: DATA_PRESERVED_NOTICE_AR,
    };
  }

  // 3) انتهت مهلة السماح — تتوقف خدمة المنيو مع الاحتفاظ بكل البيانات
  return {
    status: 'expired_service_stopped',
    statusLabelAr: 'منتهي — الخدمة متوقفة',
    serviceOperational: false,
    inGracePeriod: false,
    daysRemaining: 0,
    graceDaysRemaining: 0,
    gracePeriodDaysTotal: SUBSCRIPTION_GRACE_PERIOD_DAYS,
    alertLevel: 'danger',
    headlineAr: 'انتهت مهلة السماح وتم إيقاف خدمة المنيو',
    messageAr:
      'تم إيقاف خدمة المنيو مؤقتًا بعد انتهاء مدة الاشتراك ومهلة السماح (3 أيام). جميع بياناتك محفوظة بالكامل ويمكنك إرسال طلب تجديد أو ترقية لإعادة التفعيل.',
    dataPreservedNoticeAr: DATA_PRESERVED_NOTICE_AR,
  };
}

export const subscriptionExpirationService = {
  GRACE_PERIOD_DAYS: SUBSCRIPTION_GRACE_PERIOD_DAYS,
  EXPIRING_SOON_THRESHOLD_DAYS,
  addDaysToIso,
  addMonthsToIso,
  computeGraceEndsAt,
  evaluateSubscriptionExpiration,
};
