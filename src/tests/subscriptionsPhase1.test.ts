import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARD_LIMIT_EXCEEDED_MESSAGE_AR } from '../constants/plansCatalog';
import {
  MOCK_DEMO_OWNER_USER_ID,
  MOCK_DEMO_RESTAURANT_ID,
  createMockSubscriptionRepository,
} from '../repositories/mockSubscriptionRepository';
import { plansService } from '../services/plansService';
import { restaurantProfileService } from '../services/restaurantProfileService';
import { subscriptionExpirationService } from '../services/subscriptionExpirationService';
import { subscriptionRenewalService } from '../services/subscriptionRenewalService';
import { subscriptionRequestsService } from '../services/subscriptionRequestsService';
import { subscriptionService } from '../services/subscriptionService';
import { canAccessAdminTab, getRolePermissions } from '../utils/rbac';

async function runTests() {
  const results: string[] = [];

  // 1. زائر يفتح صفحة الأسعار دون تسجيل
  {
    const allPlans = plansService.getAllPlans();
    assert.equal(allPlans.length, 5, 'Catalog must contain exactly 5 plans');
    assert.deepEqual(
      allPlans.map((p) => p.nameAr),
      ['المجانية', 'الأولى', 'الثانية', 'الثالثة', 'الرابعة'],
    );
    const pricingViewCode = readFileSync('src/components/public/PricingView.tsx', 'utf8');
    const appCode = readFileSync('src/App.tsx', 'utf8');
    assert.equal(
      appCode.includes("if (!canEnterDashboard && authView === 'pricing')"),
      true,
      'Pricing view must be accessible without dashboard auth',
    );
    assert.equal(pricingViewCode.includes('خطط وأسعار'), true);
    results.push('PASS #1: زائر يفتح صفحة الخطط والأسعار دون تسجيل دخول');
  }

  // 2. زائر يختار الخطة الثانية وينتقل للتسجيل مع الاحتفاظ بالاختيار
  {
    const repo = createMockSubscriptionRepository();
    const pick = subscriptionRequestsService.selectPlanIntent(
      'tier_2',
      3,
      'public_pricing',
      repo,
    );
    assert.equal(pick.ok, true);
    const persisted = subscriptionRequestsService.getSelectedPlanIntent(repo);
    assert.ok(persisted);
    assert.equal(persisted.planCode, 'tier_2');
    assert.equal(persisted.durationMonths, 3);
    assert.equal(persisted.priceEgp, 150);
    assert.equal(persisted.maxCards, 8);

    const regReq = subscriptionRequestsService.createRegistrationPlanRequest(
      {
        restaurantId: 'rest-new-001',
        restaurantName: 'مطعم السعادة',
        ownerEmail: 'owner@saada.example',
        intent: persisted,
      },
      repo,
    );
    assert.equal(regReq.ok, true);
    assert.equal(regReq.data?.nominalPlanCode, 'tier_2');
    assert.equal(regReq.data?.status, 'pending');
    assert.equal(
      repo.getSubscription('rest-new-001'),
      null,
      'Paid plan MUST NOT activate before admin approval',
    );
    results.push('PASS #2: اختيار الخطة الثانية والاحتفاظ بها مرتبطة بطلب التسجيل دون تفعيل مسبق');
  }

  // 3. اعتماد الحساب والخطة المدفوعة (الحالة الأولى)
  {
    const repo = createMockSubscriptionRepository();
    const intent = subscriptionRequestsService.selectPlanIntent(
      'tier_3',
      6,
      'public_pricing',
      repo,
    );
    assert.ok(intent.ok && intent.data);
    const req = subscriptionRequestsService.createRegistrationPlanRequest(
      {
        restaurantId: 'rest-case-1',
        restaurantName: 'مطعم الشرق',
        ownerEmail: 'east@example.com',
        intent: intent.data,
      },
      repo,
    );
    assert.ok(req.ok && req.data);

    const activationDate = '2027-02-10T10:00:00.000Z';
    const decision = subscriptionRequestsService.applyAdminApprovalScenario(
      {
        requestId: req.data.id,
        accountDecision: 'approved',
        planDecision: 'approved',
        decisionDateIso: activationDate,
      },
      repo,
    );
    assert.equal(decision.ok, true);
    assert.equal(decision.data?.accountStatus, 'approved');
    assert.equal(decision.data?.fallbackFreeActivated, false);
    assert.equal(decision.data?.subscription?.nominalPlanCode, 'tier_3');
    assert.equal(decision.data?.subscription?.maxCards, 16);
    assert.equal(decision.data?.subscription?.pricePaidEgp, 450);
    assert.equal(decision.data?.subscription?.startedAt, activationDate);
    results.push('PASS #3: اعتماد الحساب والخطة المدفوعة وتفعيلها من تاريخ الاعتماد الإداري');
  }

  // 4. اعتماد الحساب ورفض الخطة وتفعيل المجانية تلقائيًا (الحالة الثانية)
  {
    const repo = createMockSubscriptionRepository();
    const intent = subscriptionRequestsService.selectPlanIntent(
      'tier_4',
      12,
      'public_pricing',
      repo,
    );
    assert.ok(intent.ok && intent.data);
    const req = subscriptionRequestsService.createRegistrationPlanRequest(
      {
        restaurantId: 'rest-case-2',
        restaurantName: 'مطعم النيل',
        ownerEmail: 'nile@example.com',
        intent: intent.data,
      },
      repo,
    );
    assert.ok(req.ok && req.data);

    const activationDate = '2027-03-01T00:00:00.000Z';
    const decision = subscriptionRequestsService.applyAdminApprovalScenario(
      {
        requestId: req.data.id,
        accountDecision: 'approved',
        planDecision: 'rejected',
        decisionDateIso: activationDate,
      },
      repo,
    );
    assert.equal(decision.ok, true);
    assert.equal(decision.data?.accountStatus, 'approved');
    assert.equal(decision.data?.fallbackFreeActivated, true);
    assert.equal(decision.data?.subscription?.nominalPlanCode, 'free');
    assert.equal(decision.data?.subscription?.source, 'fallback_free');
    assert.equal(decision.data?.subscription?.maxCards, 4);
    assert.equal(decision.data?.subscription?.durationMonths, 1);
    assert.equal(decision.data?.subscription?.pricePaidEgp, 0);
    assert.equal(decision.data?.subscription?.startedAt, activationDate);
    results.push('PASS #4: اعتماد الحساب ورفض الخطة وتفعيل المجانية تلقائيًا (4 بطاقات / شهر)');
  }

  // 5. رفض الحساب وعدم تفعيل أي خطة (الحالة الثالثة)
  {
    const repo = createMockSubscriptionRepository();
    const intent = subscriptionRequestsService.selectPlanIntent(
      'tier_2',
      3,
      'public_pricing',
      repo,
    );
    assert.ok(intent.ok && intent.data);
    const req = subscriptionRequestsService.createRegistrationPlanRequest(
      {
        restaurantId: 'rest-case-3',
        restaurantName: 'مطعم مرفوض',
        ownerEmail: 'rejected@example.com',
        intent: intent.data,
      },
      repo,
    );
    assert.ok(req.ok && req.data);

    const decision = subscriptionRequestsService.applyAdminApprovalScenario(
      {
        requestId: req.data.id,
        accountDecision: 'rejected',
        planDecision: 'approved',
      },
      repo,
    );
    assert.equal(decision.ok, true);
    assert.equal(decision.data?.accountStatus, 'rejected');
    assert.equal(decision.data?.subscription, null);
    assert.equal(repo.getSubscription('rest-case-3'), null);
    results.push('PASS #5: رفض الحساب يمنع تفعيل الحساب أو أي خطة حتى مع قبول الخطة');
  }

  // 6. حساب المجانية لمدة شهر فقط
  {
    const free = plansService.getFreePlan();
    assert.equal(free.maxCards, 4);
    assert.equal(plansService.getPlanPrice('free', 1), 0);
    assert.equal(plansService.getPlanPrice('free', 3), null);
    assert.equal(plansService.getPlanPrice('free', 6), null);
    assert.equal(plansService.getPlanPrice('free', 12), null);
    assert.equal(plansService.isDurationAllowedForPlan('free', 1), true);
    assert.equal(plansService.isDurationAllowedForPlan('free', 3), false);
    const freeRenew = subscriptionRenewalService.calculateRenewalQuote({
      planCode: 'free',
      durationMonths: 1,
    });
    assert.equal(freeRenew.ok, false);
    results.push('PASS #6: الخطة المجانية محددة بـ 4 بطاقات وشهر واحد فقط وبسعر 0 ج.م');
  }

  // 7. حساب الأسعار لكل خطة ومدة + منع المالك من تعديل الأسعار العامة
  {
    const matrix: Array<[Parameters<typeof plansService.getPlanPrice>[0], Record<number, number | null>]> = [
      ['free', { 1: 0, 3: null, 6: null, 12: null }],
      ['tier_1', { 1: 40, 3: 110, 6: 200, 12: 350 }],
      ['tier_2', { 1: 60, 3: 150, 6: 250, 12: 450 }],
      ['tier_3', { 1: 100, 3: 250, 6: 450, 12: 850 }],
      ['tier_4', { 1: 150, 3: 400, 6: 750, 12: 1400 }],
    ];
    for (const [code, prices] of matrix) {
      for (const dur of [1, 3, 6, 12] as const) {
        assert.equal(
          plansService.getPlanPrice(code, dur),
          prices[dur],
          `Price mismatch for ${code} / ${dur}mo`,
        );
      }
    }
    const forbidden = plansService.attemptOwnerModifyGlobalPlanPrice();
    assert.equal(forbidden.ok, false);
    assert.equal(forbidden.errorCode, 'FORBIDDEN_GLOBAL_PLAN_PRICE_EDIT');
    results.push('PASS #7: مطابقة مصفوفة الأسعار كاملة لجميع الخطط والمدد ومنع المالك من تعديلها');
  }

  // 8. عرض التخصيص الإداري الخاص دون تغيير أسعار الخطط العامة
  {
    const repo = createMockSubscriptionRepository();
    const offers = subscriptionService.getCustomOffersForRestaurant(
      MOCK_DEMO_RESTAURANT_ID,
      repo,
    );
    assert.equal(offers.length, 1);
    const offer = offers[0];
    assert.equal(offer.nominalPlanCode, 'tier_1');
    assert.equal(offer.nominalPlanNameAr, 'الأولى');
    assert.equal(offer.customMaxCards, 8);
    assert.equal(offer.durationMonths, 3);
    assert.equal(offer.customPriceEgp, 120);
    assert.equal(offer.isReadOnlyForOwner, true);
    // التحقق من بقاء سعر الخطة الأولى العام كما هو (110 ج.م / 4 بطاقات لـ 3 شهور)
    assert.equal(plansService.getPlanPrice('tier_1', 3), 110);
    assert.equal(plansService.getPlanByCode('tier_1')?.maxCards, 4);
    const editAttempt = subscriptionService.attemptModifyCustomOfferByOwner();
    assert.equal(editAttempt.ok, false);
    results.push('PASS #8: فصل التخصيص الإداري الخاص (الأولى/8/3 شهور/120 ج.م) دون تغيير الأسعار العامة');
  }

  // 9. تخفيض الحد من 8 إلى 4 وإيقاف الطاولات 5 إلى 8 مع الحفاظ على QR
  {
    const repo = createMockSubscriptionRepository();
    const res = subscriptionService.simulatePlanLimitChange(
      MOCK_DEMO_RESTAURANT_ID,
      'tier_1',
      1,
      repo,
    );
    assert.equal(res.ok, true);
    const cards = repo.getCards(MOCK_DEMO_RESTAURANT_ID);
    assert.equal(cards.length, 8, 'Must keep all 8 tables');
    for (const card of cards) {
      assert.equal(card.qrBound, true, `QR must stay bound for table ${card.tableNumber}`);
      if (card.tableNumber <= 4) {
        assert.equal(card.isActive, true);
        assert.equal(card.deactivationReason, null);
      } else {
        assert.equal(card.isActive, false);
        assert.equal(card.deactivationReason, 'subscription_limit');
      }
    }
    const reactivateAttempt = subscriptionService.tryActivateTableCard(
      MOCK_DEMO_RESTAURANT_ID,
      'mock-table-5',
      repo,
    );
    assert.equal(reactivateAttempt.ok, false);
    assert.equal(reactivateAttempt.errorCode, 'CARD_LIMIT_EXCEEDED');
    assert.equal(reactivateAttempt.message, CARD_LIMIT_EXCEEDED_MESSAGE_AR);
    results.push('PASS #9: تخفيض الحد 8→4 يوقف 5–8 بسبب الحد ويحفظ QR ويمنع تجاوز الحد بالرسالة المطلوبة');
  }

  // 10. الترقية إلى 8 وإعادة تفعيل البطاقات المستحقة تلقائيًا وفق الترتيب
  {
    const repo = createMockSubscriptionRepository();
    subscriptionService.simulatePlanLimitChange(MOCK_DEMO_RESTAURANT_ID, 'tier_1', 1, repo);
    const up = subscriptionService.simulatePlanLimitChange(
      MOCK_DEMO_RESTAURANT_ID,
      'tier_2',
      1,
      repo,
    );
    assert.equal(up.ok, true);
    assert.equal(up.data?.limitResult.reactivatedFromLimit.length, 4);
    assert.deepEqual(
      up.data?.limitResult.reactivatedFromLimit.map((c) => c.tableNumber),
      [5, 6, 7, 8],
    );
    const cards = repo.getCards(MOCK_DEMO_RESTAURANT_ID);
    assert.equal(cards.filter((c) => c.isActive).length, 8);
    assert.equal(cards.every((c) => c.qrBound), true);
    results.push('PASS #10: الترقية 4→8 تعيد تفعيل البطاقات الموقوفة بالحد تلقائيًا وفق ترتيب الطاولات');
  }

  // 11. عدم إعادة تفعيل بطاقة موقوفة إداريًا عند ترقية الاشتراك
  {
    const repo = createMockSubscriptionRepository();
    // إيقاف طاولة 6 إداريًا قبل التخفيض
    const adminStop = subscriptionService.simulateAdminSuspendCard(
      MOCK_DEMO_RESTAURANT_ID,
      'mock-table-6',
      'صيانة إدارية',
      repo,
    );
    assert.equal(adminStop.ok, true);
    // تخفيض إلى 4 ثم ترقية إلى 8
    subscriptionService.simulatePlanLimitChange(MOCK_DEMO_RESTAURANT_ID, 'tier_1', 1, repo);
    const up = subscriptionService.simulatePlanLimitChange(
      MOCK_DEMO_RESTAURANT_ID,
      'tier_2',
      1,
      repo,
    );
    assert.equal(up.ok, true);
    const table6 = repo.getCards(MOCK_DEMO_RESTAURANT_ID).find((c) => c.tableNumber === 6);
    assert.ok(table6);
    assert.equal(table6.isActive, false, 'Admin-suspended card MUST stay inactive on upgrade');
    assert.equal(table6.deactivationReason, 'admin_or_operational');
    const tryReactivate = subscriptionService.tryActivateTableCard(
      MOCK_DEMO_RESTAURANT_ID,
      'mock-table-6',
      repo,
    );
    assert.equal(tryReactivate.ok, false);
    assert.equal(tryReactivate.errorCode, 'CARD_ADMIN_SUSPENDED');
    results.push('PASS #11: عدم إعادة تفعيل بطاقة موقوفة إداريًا عند ترقية الاشتراك');
  }

  // 12. مهلة السماح 3 أيام (الخدمة مستمرة خلالها)
  {
    const repo = createMockSubscriptionRepository();
    const baseSub = repo.getSubscription(MOCK_DEMO_RESTAURANT_ID)!;
    const endedSub = {
      ...baseSub,
      endsAt: '2027-04-01T00:00:00.000Z',
      graceEndsAt: '2027-04-04T00:00:00.000Z',
    };
    const evalDay1Grace = subscriptionExpirationService.evaluateSubscriptionExpiration(
      endedSub,
      '2027-04-02T12:00:00.000Z',
    );
    assert.equal(evalDay1Grace.status, 'grace_period');
    assert.equal(evalDay1Grace.inGracePeriod, true);
    assert.equal(evalDay1Grace.serviceOperational, true);
    assert.equal(evalDay1Grace.gracePeriodDaysTotal, 3);
    assert.ok(evalDay1Grace.graceDaysRemaining >= 1);
    results.push('PASS #12: مهلة السماح 3 أيام بعد انتهاء الاشتراك مع استمرار الخدمة');
  }

  // 13. إيقاف الخدمة بعد انتهاء مهلة السماح دون حذف البيانات
  {
    const repo = createMockSubscriptionRepository();
    const baseSub = repo.getSubscription(MOCK_DEMO_RESTAURANT_ID)!;
    const endedSub = {
      ...baseSub,
      endsAt: '2027-04-01T00:00:00.000Z',
      graceEndsAt: '2027-04-04T00:00:00.000Z',
    };
    const evalAfterGrace = subscriptionExpirationService.evaluateSubscriptionExpiration(
      endedSub,
      '2027-04-05T01:00:00.000Z',
    );
    assert.equal(evalAfterGrace.status, 'expired_service_stopped');
    assert.equal(evalAfterGrace.serviceOperational, false);
    assert.equal(evalAfterGrace.inGracePeriod, false);
    // التحقق من عدم حذف الطاولات أو روابط QR
    const cards = repo.getCards(MOCK_DEMO_RESTAURANT_ID);
    assert.equal(cards.length, 8);
    assert.equal(cards.every((c) => c.qrBound), true);
    results.push('PASS #13: إيقاف خدمة المنيو بعد انتهاء المهلة مع الاحتفاظ بكل البيانات وروابط QR');
  }

  // 14. عرض الملف الشخصي والتحقق من صلاحيات التعديل والبريد للقراءة فقط
  {
    const repo = createMockSubscriptionRepository();
    const ownerActor = {
      role: 'owner' as const,
      restaurantId: MOCK_DEMO_RESTAURANT_ID,
      userId: MOCK_DEMO_OWNER_USER_ID,
    };
    const cashierActor = {
      role: 'cashier' as const,
      restaurantId: MOCK_DEMO_RESTAURANT_ID,
      userId: 'staff-cashier-1',
    };
    const waiterActor = {
      role: 'waiter' as const,
      restaurantId: MOCK_DEMO_RESTAURANT_ID,
      userId: 'staff-waiter-1',
    };
    const otherOwnerActor = {
      role: 'owner' as const,
      restaurantId: 'other-restaurant-999',
      userId: 'other-owner-999',
    };

    // التحقق من فصل الأدوار في RBAC
    assert.equal(canAccessAdminTab(getRolePermissions('owner'), 'profile'), true);
    assert.equal(canAccessAdminTab(getRolePermissions('owner'), 'subscriptions'), true);
    assert.equal(canAccessAdminTab(getRolePermissions('cashier'), 'profile'), false);
    assert.equal(canAccessAdminTab(getRolePermissions('waiter'), 'profile'), false);
    assert.equal(canAccessAdminTab(getRolePermissions('cashier'), 'subscriptions'), false);
    assert.equal(canAccessAdminTab(getRolePermissions('waiter'), 'subscriptions'), false);

    // منع الكاشير والويتر ومالك مطعم آخر
    assert.equal(
      restaurantProfileService.getOwnerProfile(cashierActor, MOCK_DEMO_RESTAURANT_ID, repo).ok,
      false,
    );
    assert.equal(
      restaurantProfileService.getOwnerProfile(waiterActor, MOCK_DEMO_RESTAURANT_ID, repo).ok,
      false,
    );
    assert.equal(
      restaurantProfileService.updateOwnerProfile(
        otherOwnerActor,
        MOCK_DEMO_RESTAURANT_ID,
        {
          ownerName: 'محاولة غير مصرحة',
          phone: '+201001112223',
          restaurantName: 'مطعم آخر',
          address: 'عنوان آخر مختلف',
        },
        repo,
      ).ok,
      false,
    );

    // المالك يعدّل بياناته فقط، والبريد الإلكتروني يبقى للقراءة فقط
    const origEmail = restaurantProfileService.getOwnerProfile(
      ownerActor,
      MOCK_DEMO_RESTAURANT_ID,
      repo,
    ).data!.email;
    const upd = restaurantProfileService.updateOwnerProfile(
      ownerActor,
      MOCK_DEMO_RESTAURANT_ID,
      {
        ownerName: 'محمد علي',
        phone: '+201223334445',
        restaurantName: 'مطعم النخيل الذهبي',
        address: 'القاهرة الجديدة — مدينتي',
        email: 'hacked@evil.example',
      },
      repo,
    );
    assert.equal(upd.ok, true);
    assert.equal(upd.data?.ownerName, 'محمد علي');
    assert.equal(upd.data?.email, origEmail, 'Email MUST remain read-only');

    // تغيير كلمة المرور لا ينفذ تعديلًا تجريبيًا لكلمة المرور الحقيقية
    const pwRes = await restaurantProfileService.requestOwnerPasswordChange(
      ownerActor,
      MOCK_DEMO_RESTAURANT_ID,
      {
        currentPassword: 'OldPassword1',
        newPassword: 'NewPassword2',
        confirmNewPassword: 'NewPassword2',
      },
    );
    assert.equal(pwRes.ok, false);
    assert.equal(pwRes.errorCode, 'AUTH_PASSWORD_CHANGE_DEFERRED');

    results.push('PASS #14: الملف الشخصي للمالك فقط + حظر الكاشير والويتر والمطاعم الأخرى + البريد للقراءة فقط');
  }

  for (const line of results) {
    console.log(line);
  }
  console.log(`SUMMARY: ${results.length}/${results.length} passed`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
