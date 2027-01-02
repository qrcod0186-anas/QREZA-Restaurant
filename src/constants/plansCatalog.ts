import type {
  BillingDurationMonths,
  SubscriptionPlan,
} from '../types/subscription';

export const SUBSCRIPTION_GRACE_PERIOD_DAYS = 3;
export const EXPIRING_SOON_THRESHOLD_DAYS = 5;

export const CARD_LIMIT_EXCEEDED_MESSAGE_AR =
  'لقد تجاوزت الحد الأقصى للبطاقات المسموح بها في اشتراكك الحالي. يرجى ترقية الخطة لإعادة تفعيل هذه الطاولة';

export const DURATION_LABELS_AR: Readonly<Record<BillingDurationMonths, string>> = {
  1: 'شهر واحد',
  3: '3 شهور',
  6: '6 شهور',
  12: '12 شهرًا',
};

export const DURATION_SHORT_LABELS_AR: Readonly<Record<BillingDurationMonths, string>> = {
  1: 'شهر',
  3: '3 شهور',
  6: '6 شهور',
  12: '12 شهر',
};

export const PAID_DURATIONS: readonly BillingDurationMonths[] = [1, 3, 6, 12];

export const PLANS_CATALOG: readonly SubscriptionPlan[] = Object.freeze([
  Object.freeze({
    id: 'plan_free',
    code: 'free',
    nameAr: 'المجانية',
    shortSubtitleAr: 'لبداية تجربة المنيو الذكي داخل المطعم',
    maxCards: 4,
    isFree: true,
    availableDurations: Object.freeze([1] as const),
    pricesByDuration: Object.freeze({
      1: 0,
    }),
    currency: 'EGP',
    currencyLabelAr: 'ج.م',
    featuresAr: Object.freeze([
      'حتى 4 بطاقات QR مفعّلة',
      'صالحة لمدة شهر واحد فقط',
      'منيو إلكتروني وطلبات الطاولات الأساسية',
      'تُفعّل تلقائيًا عند قبول الحساب ورفض الخطة المدفوعة',
    ]),
    sortOrder: 0,
  }),
  Object.freeze({
    id: 'plan_tier_1',
    code: 'tier_1',
    nameAr: 'الأولى',
    shortSubtitleAr: 'مناسبة للكافيهات والمطاعم الصغيرة',
    maxCards: 4,
    isFree: false,
    availableDurations: PAID_DURATIONS,
    pricesByDuration: Object.freeze({
      1: 40,
      3: 110,
      6: 200,
      12: 350,
    }),
    currency: 'EGP',
    currencyLabelAr: 'ج.م',
    featuresAr: Object.freeze([
      'حتى 4 بطاقات QR مفعّلة',
      'مرونة اختيار المدة: شهر أو 3 أو 6 أو 12 شهرًا',
      'إدارة الطاولات والطلبات والفواتير المشتركة',
      'خصم واضح عند الاشتراك في المدد الأطول',
    ]),
    sortOrder: 1,
  }),
  Object.freeze({
    id: 'plan_tier_2',
    code: 'tier_2',
    nameAr: 'الثانية',
    shortSubtitleAr: 'الخيار الأكثر توازنًا للمطاعم المتوسطة',
    maxCards: 8,
    isFree: false,
    availableDurations: PAID_DURATIONS,
    pricesByDuration: Object.freeze({
      1: 60,
      3: 150,
      6: 250,
      12: 450,
    }),
    currency: 'EGP',
    currencyLabelAr: 'ج.م',
    featuresAr: Object.freeze([
      'حتى 8 بطاقات QR مفعّلة',
      'مناسبة لصالة متوسطة أو جلسات داخلية وخارجية',
      'إعادة تفعيل تلقائية للبطاقات الموقوفة بالحد عند الترقية',
      'مهلة سماح 3 أيام بعد انتهاء الاشتراك دون حذف البيانات',
    ]),
    isPopular: true,
    sortOrder: 2,
  }),
  Object.freeze({
    id: 'plan_tier_3',
    code: 'tier_3',
    nameAr: 'الثالثة',
    shortSubtitleAr: 'للمطاعم النشطة ذات الكثافة العالية',
    maxCards: 16,
    isFree: false,
    availableDurations: PAID_DURATIONS,
    pricesByDuration: Object.freeze({
      1: 100,
      3: 250,
      6: 450,
      12: 850,
    }),
    currency: 'EGP',
    currencyLabelAr: 'ج.م',
    featuresAr: Object.freeze([
      'حتى 16 بطاقة QR مفعّلة',
      'إدارة سلسة للطلبات واستدعاءات الويتر عبر الصالة',
      'متابعة الفاتورة المشتركة لحظيًا لكل طاولة',
      'أفضل قيمة للمطاعم ذات التوسع المستمر',
    ]),
    sortOrder: 3,
  }),
  Object.freeze({
    id: 'plan_tier_4',
    code: 'tier_4',
    nameAr: 'الرابعة',
    shortSubtitleAr: 'للمطاعم الكبرى واللاونجات متعددة الصالات',
    maxCards: 32,
    isFree: false,
    availableDurations: PAID_DURATIONS,
    pricesByDuration: Object.freeze({
      1: 150,
      3: 400,
      6: 750,
      12: 1400,
    }),
    currency: 'EGP',
    currencyLabelAr: 'ج.م',
    featuresAr: Object.freeze([
      'حتى 32 بطاقة QR مفعّلة',
      'سعة تشغيلية كاملة للصالات الواسعة والمواسم المزدحمة',
      'الحفاظ الكامل على سجل الطلبات والفواتير وربط QR',
      'خطة جاهزة للعروض الإدارية المخصصة لاحقًا',
    ]),
    sortOrder: 4,
  }),
]);
