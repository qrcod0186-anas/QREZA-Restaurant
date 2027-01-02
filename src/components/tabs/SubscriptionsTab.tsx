import { useCallback, useMemo, useState } from 'react';
import { PAID_DURATIONS } from '../../constants/plansCatalog';
import { plansService } from '../../services/plansService';
import { subscriptionRenewalService } from '../../services/subscriptionRenewalService';
import { subscriptionRequestsService } from '../../services/subscriptionRequestsService';
import { subscriptionService } from '../../services/subscriptionService';
import type {
  BillingDurationMonths,
  CustomSubscriptionOffer,
  SubscriptionDashboardSnapshot,
  SubscriptionPlan,
  SubscriptionRequestRecord,
  SubscriptionRequestStatus,
} from '../../types/subscription';

interface SubscriptionsTabProps {
  restaurantName?: string;
  ownerEmail?: string;
  isOwner: boolean;
  onNotify: (message: string, icon?: string) => void;
  onSnapshotChange?: (snapshot: SubscriptionDashboardSnapshot) => void;
}

const REQUEST_TYPE_LABELS: Readonly<Record<SubscriptionRequestRecord['requestType'], string>> = {
  new_registration: 'تسجيل جديد',
  upgrade: 'ترقية',
  downgrade: 'تخفيض',
  renewal: 'تجديد',
  custom_offer: 'تخصيص إداري',
};

const REQUEST_STATUS_LABELS: Readonly<Record<SubscriptionRequestStatus, string>> = {
  pending: 'قيد مراجعة الإدارة',
  approved: 'مقبول ومفعّل',
  rejected_fallback_free: 'مرفوضة الخطة — فُعّلت المجانية',
  rejected_account: 'مرفوض الحساب — لا تفعيل',
  rejected: 'مرفوض',
  cancelled: 'ملغي',
};

const DECISION_LABELS = {
  pending: 'قيد الانتظار',
  approved: 'موافق',
  rejected: 'مرفوض',
} as const;

function formatDateAr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function SubscriptionsTab({
  restaurantName = 'مطعم النخيل التجريبي',
  ownerEmail = 'demo-owner@qreza.example',
  isOwner,
  onNotify,
  onSnapshotChange,
}: SubscriptionsTabProps) {
  const demoRestaurantId = subscriptionService.getDemoRestaurantId();

  const [snapshot, setSnapshot] = useState<SubscriptionDashboardSnapshot>(() =>
    subscriptionService.getSubscriptionDashboardSnapshot(demoRestaurantId),
  );
  const [duration, setDuration] = useState<BillingDurationMonths>(3);
  const [actionFeedback, setActionFeedback] = useState<{
    tone: 'success' | 'warning' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [scenarioRequestId, setScenarioRequestId] = useState<string | null>(null);

  const reloadSnapshot = useCallback(() => {
    const next = subscriptionService.getSubscriptionDashboardSnapshot(demoRestaurantId);
    setSnapshot(next);
    onSnapshotChange?.(next);
  }, [demoRestaurantId, onSnapshotChange]);

  const paidPlans = useMemo(() => plansService.getPaidPlans(), []);

  if (!isOwner) {
    return (
      <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/35 text-sm text-red-200 space-y-2">
        <h3 className="font-bold text-base">صلاحية مقصورة على مالك المطعم</h3>
        <p>
          قسم «الخطط والاشتراكات» متاح لمالك المطعم فقط ولا يمكن لحسابات الكاشير أو الويتر
          الوصول إليه أو إرسال طلبات ترقية أو تجديد.
        </p>
      </div>
    );
  }

  const { subscription, evaluation, cards, customOffers, requests } = snapshot;

  const handleRequestPlan = (plan: SubscriptionPlan) => {
    const currentLimit = subscription?.maxCards ?? 0;
    const isRenewal = subscription?.nominalPlanCode === plan.code && !subscription?.customOfferId;
    const requestType = isRenewal
      ? 'renewal'
      : plan.maxCards >= currentLimit
        ? 'upgrade'
        : 'downgrade';

    const res = isRenewal
      ? subscriptionRenewalService.requestSubscriptionRenewal({
          restaurantId: demoRestaurantId,
          restaurantName,
          ownerEmail,
          planCode: plan.code,
          durationMonths: duration,
        })
      : subscriptionRequestsService.submitSubscriptionChangeRequest({
          restaurantId: demoRestaurantId,
          restaurantName,
          ownerEmail,
          requestType,
          nominalPlanCode: plan.code,
          durationMonths: duration,
        });

    if (!res.ok) {
      const msg = res.message || 'تعذر إنشاء طلب الاشتراك التجريبي.';
      setActionFeedback({ tone: 'error', text: msg });
      onNotify(msg, 'fa-triangle-exclamation');
      return;
    }

    reloadSnapshot();
    const msg = `تم تسجيل طلب ${REQUEST_TYPE_LABELS[requestType]} للخطة ${plan.nameAr} (${plansService.getDurationLabelAr(duration)}) بحالة «قيد مراجعة الإدارة». لن تتفعّل أي خطة مدفوعة قبل موافقة الإدارة.`;
    setActionFeedback({ tone: 'info', text: msg });
    setScenarioRequestId(res.data?.id ?? null);
    onNotify('تم إرسال طلب الاشتراك التجريبي للمراجعة', 'fa-paper-plane');
  };

  const handleRequestCustomOffer = (offer: CustomSubscriptionOffer) => {
    const res = subscriptionRenewalService.requestSubscriptionRenewal({
      restaurantId: demoRestaurantId,
      restaurantName,
      ownerEmail,
      planCode: offer.nominalPlanCode,
      durationMonths: offer.durationMonths,
      customOfferId: offer.id,
      note: `طلب تفعيل التخصيص الإداري الخاص (${offer.nominalPlanNameAr} / ${offer.customMaxCards} بطاقات / ${offer.customPriceEgp} ج.م).`,
    });

    if (!res.ok) {
      const msg = res.message || 'تعذر إرسال طلب التخصيص الإداري.';
      setActionFeedback({ tone: 'error', text: msg });
      onNotify(msg, 'fa-triangle-exclamation');
      return;
    }

    reloadSnapshot();
    setScenarioRequestId(res.data?.id ?? null);
    const msg =
      'تم إرسال طلب تفعيل التخصيص الإداري الخاص بحالة قيد المراجعة. تظل الأسعار العامة للخطط دون أي تغيير.';
    setActionFeedback({ tone: 'info', text: msg });
    onNotify('تم إرسال طلب التخصيص الخاص', 'fa-star');
  };

  const handleSimulateLimit = (targetPlanCode: 'tier_1' | 'tier_2') => {
    const res = subscriptionService.simulatePlanLimitChange(
      demoRestaurantId,
      targetPlanCode,
      1,
    );
    if (!res.ok || !res.data) {
      setActionFeedback({
        tone: 'error',
        text: res.message || 'تعذر تنفيذ محاكاة تغيير حد البطاقات.',
      });
      return;
    }

    const { limitResult, subscription: nextSub } = res.data;
    reloadSnapshot();
    const msg =
      targetPlanCode === 'tier_1'
        ? `تمت محاكاة تخفيض الحد إلى ${nextSub.maxCards} بطاقات: بقيت الطاولات 1–4 مفعّلة، وتم إيقاف ${limitResult.suspendedForLimit.length} بطاقة بسبب الحد مع الحفاظ على ربط QR.`
        : `تمت محاكاة الترقية إلى ${nextSub.maxCards} بطاقات: أُعيد تفعيل ${limitResult.reactivatedFromLimit.length} بطاقة موقوفة بالحد تلقائيًا، وبقيت ${limitResult.untouchedAdminSuspended.length} بطاقة موقوفة إداريًا دون تغيير.`;
    setActionFeedback({ tone: 'success', text: msg });
    onNotify(msg, 'fa-arrows-left-right');
  };

  const handleTryActivateCard = (cardId: string) => {
    const res = subscriptionService.tryActivateTableCard(demoRestaurantId, cardId);
    if (!res.ok) {
      const msg = res.message || 'تعذر إعادة تفعيل البطاقة.';
      setActionFeedback({ tone: 'error', text: msg });
      onNotify(msg, 'fa-ban');
      return;
    }
    reloadSnapshot();
    const msg = `تمت إعادة تفعيل ${res.data?.tableLabel || 'الطاولة'} ضمن الحد المسموح.`;
    setActionFeedback({ tone: 'success', text: msg });
    onNotify(msg, 'fa-circle-check');
  };

  const handleToggleAdminSuspendCard = (cardId: string) => {
    const res = subscriptionService.simulateAdminSuspendCard(
      demoRestaurantId,
      cardId,
      'إيقاف إداري تجريبي — لا يُعاد تفعيله عند ترقية الاشتراك.',
    );
    if (!res.ok) {
      setActionFeedback({ tone: 'error', text: res.message || 'تعذر تنفيذ الإيقاف الإداري.' });
      return;
    }
    reloadSnapshot();
    const msg = `تم وسم ${res.data?.tableLabel || 'الطاولة'} كـ «موقوفة إداريًا». جرّب الترقية إلى 8 بطاقات للتأكد أنها لا تُفعّل تلقائيًا.`;
    setActionFeedback({ tone: 'warning', text: msg });
  };

  const handleSimulateExpiration = (daysOffset: number, label: string) => {
    const res = subscriptionService.simulateSubscriptionEndDateOffset(
      demoRestaurantId,
      daysOffset,
    );
    if (!res.ok) {
      setActionFeedback({
        tone: 'error',
        text: res.message || 'لا يوجد اشتراك مفعّل لمحاكاة حالته الزمنية.',
      });
      return;
    }
    reloadSnapshot();
    setActionFeedback({
      tone: daysOffset < -3 ? 'error' : daysOffset <= 5 ? 'warning' : 'success',
      text: `تم تحديث المعاينة الزمنية إلى حالة «${label}» دون حذف أي بيانات أو روابط QR.`,
    });
  };

  const handleRunAdminScenario = (
    accountDecision: 'approved' | 'rejected',
    planDecision: 'approved' | 'rejected',
  ) => {
    const targetReqId =
      scenarioRequestId || requests.find((r) => r.status === 'pending')?.id || requests[0]?.id;
    if (!targetReqId) {
      setActionFeedback({
        tone: 'warning',
        text: 'أنشئ طلب خطة أولًا من قسم الخطط المتاحة لتجربة قرار الإدارة.',
      });
      return;
    }

    const res = subscriptionRequestsService.applyAdminApprovalScenario({
      requestId: targetReqId,
      accountDecision,
      planDecision,
    });
    if (!res.ok || !res.data) {
      setActionFeedback({
        tone: 'error',
        text: res.message || 'تعذر تطبيق سيناريو قرار الإدارة.',
      });
      return;
    }
    reloadSnapshot();
    setActionFeedback({
      tone:
        accountDecision === 'rejected'
          ? 'error'
          : planDecision === 'rejected'
            ? 'warning'
            : 'success',
      text: res.data.summaryMessageAr,
    });
    onNotify(res.data.summaryMessageAr, 'fa-shield-halved');
  };

  return (
    <div className="space-y-8">
      {/* تنويه صريح بأن هذه المرحلة تجريبية ومنفصلة عن Supabase */}
      <div className="p-4 rounded-2xl bg-gold/10 border border-gold/30 text-sm text-neutral-200 leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <strong className="text-gold-light">بيئة تجريبية معزولة (المرحلة الأولى): </strong>
          جميع بيانات الاشتراك والبطاقات والطلبات أدناه هي بيانات محاكاة (Mock Services)
          ولا تعدّل قاعدة بيانات Supabase أو ربط QR الحقيقي.
        </div>
        <button
          type="button"
          onClick={reloadSnapshot}
          className="px-4 py-2 rounded-xl bg-charcoal border border-gold/35 text-gold-light text-xs font-bold hover:bg-gold/10 whitespace-nowrap self-start sm:self-auto"
        >
          تحديث البيانات
        </button>
      </div>

      {/* إشعارات انتهاء الاشتراك / مهلة السماح / إيقاف الخدمة */}
      {evaluation.alertLevel !== 'none' && evaluation.headlineAr && (
        <div
          role="alert"
          className={`p-4 sm:p-5 rounded-2xl border space-y-1.5 ${
            evaluation.alertLevel === 'danger'
              ? 'bg-red-500/10 border-red-500/40 text-red-100'
              : 'bg-amber-500/10 border-amber-500/40 text-amber-100'
          }`}
        >
          <div className="text-base font-extrabold">{evaluation.headlineAr}</div>
          {evaluation.messageAr && (
            <p className="text-sm leading-relaxed opacity-95">{evaluation.messageAr}</p>
          )}
          <p className="text-xs opacity-85 pt-1">{evaluation.dataPreservedNoticeAr}</p>
        </div>
      )}

      {/* رسائل نتيجة الإجراءات */}
      {actionFeedback && (
        <div
          role="status"
          className={`p-4 rounded-2xl border text-sm leading-relaxed ${
            actionFeedback.tone === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-100'
              : actionFeedback.tone === 'error'
                ? 'bg-red-500/10 border-red-500/40 text-red-100'
                : actionFeedback.tone === 'warning'
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-100'
                  : 'bg-blue-500/10 border-blue-500/40 text-blue-100'
          }`}
        >
          {actionFeedback.text}
        </div>
      )}

      {/* 1. الاشتراك الحالي */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-extrabold text-white">الاشتراك الحالي</h3>
            <p className="text-xs text-neutral-400">
              ملخص الخطة المفعّلة وحد البطاقات وصلاحية الخدمة
            </p>
          </div>
          <div className="text-sm font-bold text-gold-light">
            الحالة: {evaluation.statusLabelAr}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 rounded-2xl bg-obsidian/80 border border-gold/25">
            <div className="text-xs text-neutral-400">اسم الخطة</div>
            <div className="text-xl font-extrabold text-gold-light mt-1">
              {subscription ? subscription.nominalPlanNameAr : 'لا يوجد'}
            </div>
            <div className="text-[11px] text-neutral-400 mt-1">
              {subscription?.source === 'custom_offer'
                ? 'تخصيص إداري خاص'
                : subscription?.source === 'fallback_free'
                  ? 'مجانية تلقائية'
                  : 'خطة قياسية'}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-obsidian/80 border border-gold/25">
            <div className="text-xs text-neutral-400">البطاقات المفعّلة / الحد الأقصى</div>
            <div className="text-xl font-extrabold text-white mt-1 tabular-nums">
              {snapshot.activeCardsCount} / {subscription?.maxCards ?? 0}
            </div>
            <div className="text-[11px] text-neutral-400 mt-1 tabular-nums">
              موقوفة بالحد: {snapshot.suspendedByLimitCount} · إداريًا:{' '}
              {snapshot.suspendedByAdminCount}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-obsidian/80 border border-gold/25">
            <div className="text-xs text-neutral-400">البداية والانتهاء</div>
            <div className="text-sm font-bold text-white mt-1 tabular-nums">
              {formatDateAr(subscription?.startedAt)}
            </div>
            <div className="text-xs text-neutral-400 mt-0.5 tabular-nums">
              حتى {formatDateAr(subscription?.endsAt)}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-obsidian/80 border border-gold/25">
            <div className="text-xs text-neutral-400">الأيام المتبقية</div>
            <div className="text-xl font-extrabold text-white mt-1 tabular-nums">
              {evaluation.inGracePeriod
                ? `${evaluation.graceDaysRemaining} أيام سماح`
                : `${evaluation.daysRemaining} يوم`}
            </div>
            <div className="text-[11px] text-neutral-400 mt-1">
              الخدمة: {evaluation.serviceOperational ? 'تعمل' : 'متوقفة'}
            </div>
          </div>
        </div>
      </section>

      {/* 2. العروض الخاصة المخصصة إداريًا */}
      <section className="space-y-4 border-t border-gold/15 pt-6">
        <div className="space-y-1">
          <h3 className="text-lg font-extrabold text-white">
            العروض الخاصة والتخصيصات الإدارية
          </h3>
          <p className="text-xs text-neutral-400">
            تخصيص خاص بهذا المطعم فقط — للعرض فقط ولا يغيّر أسعار الخطط العامة.
          </p>
        </div>

        {customOffers.length === 0 ? (
          <div className="p-5 rounded-2xl bg-charcoal border border-white/10 text-sm text-neutral-400">
            لا توجد عروض إدارية مخصصة لهذا المطعم حاليًا.
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {customOffers.map((offer) => (
              <div
                key={offer.id}
                className="p-5 rounded-2xl bg-obsidian/90 border border-gold/45 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-gold-light">
                      تخصيص إداري خاص — للقراءة فقط
                    </div>
                    <h4 className="text-base font-extrabold text-white mt-0.5">
                      {offer.titleAr}
                    </h4>
                  </div>
                  <div className="text-left">
                    <div className="text-2xl font-extrabold text-gold-light tabular-nums">
                      {offer.customPriceEgp} ج.م
                    </div>
                    <div className="text-xs text-neutral-400">
                      {plansService.getDurationLabelAr(offer.durationMonths)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs py-3 border-y border-white/10">
                  <div>
                    <span className="text-neutral-400 block">الخطة الاسمية</span>
                    <strong className="text-white">{offer.nominalPlanNameAr}</strong>
                  </div>
                  <div>
                    <span className="text-neutral-400 block">الحد المخصص</span>
                    <strong className="text-white tabular-nums">
                      {offer.customMaxCards} بطاقات
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-400 block">المدة</span>
                    <strong className="text-white">
                      {plansService.getDurationLabelAr(offer.durationMonths)}
                    </strong>
                  </div>
                </div>

                {offer.adminNotes && (
                  <p className="text-xs text-neutral-300 leading-relaxed">{offer.adminNotes}</p>
                )}

                <button
                  type="button"
                  onClick={() => handleRequestCustomOffer(offer)}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-gold text-obsidian text-sm font-extrabold hover:bg-gold-light transition-colors"
                >
                  طلب تفعيل التخصيص الخاص
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. الخطط المتاحة للترقية والتجديد */}
      <section className="space-y-4 border-t border-gold/15 pt-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-lg font-extrabold text-white">الخطط المتاحة للترقية والتجديد</h3>
            <p className="text-xs text-neutral-400">
              اختر المدة لتحديث الأسعار تلقائيًا (لا يمكن للمالك تعديل الأسعار العامة).
            </p>
          </div>
          <div
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-obsidian border border-gold/25 overflow-x-auto max-w-full"
            role="group"
            aria-label="اختيار مدة التجديد أو الترقية"
          >
            {PAID_DURATIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDuration(d)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                  duration === d
                    ? 'bg-gold text-obsidian'
                    : 'text-neutral-300 hover:text-gold-light'
                }`}
              >
                {plansService.getDurationShortLabelAr(d)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {paidPlans.map((plan) => {
            const price = plansService.getPlanPrice(plan.code, duration) ?? 0;
            const isCurrent =
              subscription?.nominalPlanCode === plan.code && !subscription.customOfferId;
            return (
              <div
                key={plan.code}
                className={`p-5 rounded-2xl border flex flex-col justify-between gap-4 ${
                  isCurrent
                    ? 'bg-slatePanel border-gold/60'
                    : 'bg-charcoal border-white/10'
                }`}
              >
                <div className="space-y-2">
                  <div className="text-xs text-neutral-400">
                    {isCurrent ? 'خطتك الحالية' : `حتى ${plan.maxCards} بطاقات`}
                  </div>
                  <h4 className="text-lg font-extrabold text-white">{plan.nameAr}</h4>
                  <div className="text-2xl font-extrabold text-gold-light tabular-nums">
                    {price} <span className="text-sm">ج.م</span>
                  </div>
                  <div className="text-xs text-neutral-400">
                    {plansService.getDurationLabelAr(duration)} ·{' '}
                    <span className="tabular-nums">{plan.maxCards}</span> بطاقات
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRequestPlan(plan)}
                  className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-slatePanel border border-gold/40 text-gold-light text-xs font-extrabold hover:bg-gold hover:text-obsidian transition-colors"
                >
                  {isCurrent ? 'طلب تجديد' : 'طلب ترقية / تغيير'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. محاكاة قواعد البطاقات والمهلة وقرارات الإدارة (تجريبي فقط) */}
      <section className="space-y-5 border-t border-gold/15 pt-6">
        <div className="space-y-1">
          <h3 className="text-lg font-extrabold text-white">
            أدوات المحاكاة التجريبية لمنطق الاشتراكات
          </h3>
          <p className="text-xs text-neutral-400">
            تعمل بالكامل داخل الذاكرة (Mock Repository) للتحقق من جميع قواعد المرحلة الأولى
            دون التأثير على الطاولات أو بطاقات QR الحقيقية.
          </p>
        </div>

        {/* محاكاة تخفيض/ترقية حد البطاقات */}
        <div className="p-5 rounded-2xl bg-obsidian/70 border border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-gold-light">
                محاكاة تخفيض وترقية حد البطاقات (8 ⇄ 4)
              </h4>
              <p className="text-xs text-neutral-400 mt-0.5">
                التخفيض يبقي 1–4 مفعّلة ويوقف 5–8 بسبب الحد دون حذف QR. الترقية تعيد تفعيل
                الموقوف بالحد فقط ولا تعيد الموقوف إداريًا.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSimulateLimit('tier_1')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-bold hover:bg-amber-500/25"
              >
                تخفيض الحد إلى 4
              </button>
              <button
                type="button"
                onClick={() => handleSimulateLimit('tier_2')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs font-bold hover:bg-emerald-500/25"
              >
                ترقية الحد إلى 8
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {cards.map((card) => {
              const reasonText = card.isActive
                ? 'مفعّلة'
                : card.deactivationReason === 'subscription_limit'
                  ? 'موقوفة بسبب حد الاشتراك'
                  : 'موقوفة إداريًا';
              return (
                <div
                  key={card.id}
                  className="p-3.5 rounded-xl bg-charcoal border border-white/10 space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-white tabular-nums">{card.tableLabel}</strong>
                    <span className="text-neutral-400 tabular-nums">{card.qrCodeLabel}</span>
                  </div>
                  <div
                    className={`font-semibold ${
                      card.isActive
                        ? 'text-emerald-300'
                        : card.deactivationReason === 'subscription_limit'
                          ? 'text-amber-300'
                          : 'text-red-300'
                    }`}
                  >
                    {reasonText} · QR مرتبط
                  </div>
                  <div className="flex gap-1.5">
                    {!card.isActive ? (
                      <button
                        type="button"
                        onClick={() => handleTryActivateCard(card.id)}
                        className="flex-1 py-1.5 px-2 rounded-lg bg-gold/15 border border-gold/35 text-gold-light font-bold hover:bg-gold/25"
                      >
                        تفعيل
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleToggleAdminSuspendCard(card.id)}
                        className="flex-1 py-1.5 px-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-200 font-bold hover:bg-red-500/20"
                      >
                        إيقاف إداري
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* محاكاة مهلة السماح + قرار الإدارة */}
        <div className="grid md:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-obsidian/70 border border-white/10 space-y-3">
            <h4 className="text-sm font-bold text-gold-light">
              محاكاة انتهاء الاشتراك ومهلة السماح (3 أيام)
            </h4>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSimulateExpiration(15, 'نشط')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-charcoal border border-white/15 text-neutral-200 text-xs font-bold hover:border-gold/40"
              >
                نشط (15 يوم)
              </button>
              <button
                type="button"
                onClick={() => handleSimulateExpiration(2, 'ينتهي قريبًا')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-200 text-xs font-bold"
              >
                ينتهي قريبًا
              </button>
              <button
                type="button"
                onClick={() => handleSimulateExpiration(-1, 'مهلة سماح')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/50 text-amber-100 text-xs font-bold"
              >
                داخل مهلة السماح
              </button>
              <button
                type="button"
                onClick={() => handleSimulateExpiration(-5, 'منتهي — متوقف')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 text-xs font-bold"
              >
                بعد المهلة (إيقاف الخدمة)
              </button>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-obsidian/70 border border-white/10 space-y-3">
            <h4 className="text-sm font-bold text-gold-light">
              محاكاة فصل قرار اعتماد الحساب عن قرار الخطة
            </h4>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleRunAdminScenario('approved', 'approved')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs font-bold"
              >
                قبول الحساب + قبول الخطة
              </button>
              <button
                type="button"
                onClick={() => handleRunAdminScenario('approved', 'rejected')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-bold"
              >
                قبول الحساب + رفض الخطة (مجانية)
              </button>
              <button
                type="button"
                onClick={() => handleRunAdminScenario('rejected', 'approved')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 text-xs font-bold"
              >
                رفض الحساب (لا تفعيل)
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 5. سجل طلبات الاشتراك والترقية والتجديد */}
      <section className="space-y-4 border-t border-gold/15 pt-6">
        <div className="space-y-1">
          <h3 className="text-lg font-extrabold text-white">
            سجل طلبات الاشتراك والترقية والتجديد
          </h3>
          <p className="text-xs text-neutral-400">
            يوضح قرار اعتماد الحساب بشكل مستقل عن قرار اعتماد الخطة لكل طلب.
          </p>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-gold/20 bg-obsidian/70">
          <table className="w-full text-right text-xs sm:text-sm min-w-[700px]">
            <thead className="bg-obsidian text-gold-light border-b border-gold/20">
              <tr>
                <th className="px-4 py-3 font-bold">النوع</th>
                <th className="px-4 py-3 font-bold">الخطة والحد</th>
                <th className="px-4 py-3 font-bold">المدة</th>
                <th className="px-4 py-3 font-bold">السعر</th>
                <th className="px-4 py-3 font-bold">قرار الحساب</th>
                <th className="px-4 py-3 font-bold">قرار الخطة</th>
                <th className="px-4 py-3 font-bold">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-neutral-200">
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-neutral-400">
                    لا توجد طلبات مسجلة بعد.
                  </td>
                </tr>
              ) : (
                requests.map((req) => (
                  <tr key={req.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-bold text-white">
                      {REQUEST_TYPE_LABELS[req.requestType]}
                    </td>
                    <td className="px-4 py-3">
                      {req.nominalPlanNameAr} ·{' '}
                      <span className="tabular-nums">{req.requestedMaxCards}</span> بطاقات
                    </td>
                    <td className="px-4 py-3">
                      {plansService.getDurationLabelAr(req.durationMonths)}
                    </td>
                    <td className="px-4 py-3 tabular-nums font-bold text-gold-light">
                      {req.quotedPriceEgp} ج.م
                    </td>
                    <td className="px-4 py-3">{DECISION_LABELS[req.accountDecision]}</td>
                    <td className="px-4 py-3">{DECISION_LABELS[req.planDecision]}</td>
                    <td className="px-4 py-3 font-semibold text-neutral-100">
                      {REQUEST_STATUS_LABELS[req.status]}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
