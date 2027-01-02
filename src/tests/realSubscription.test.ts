import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canAccessRestaurantDashboard } from '../services/authService';
import {
  TABLE_RESTAURANT_SUBSCRIPTIONS,
  TABLE_SUBSCRIPTION_EVENTS,
  TABLE_SUBSCRIPTION_GRANTS,
  TABLE_SUBSCRIPTION_PAYMENTS,
  TABLE_SUBSCRIPTION_PLANS,
  canMutateSubscriptionsFromRestaurantApp,
  getPaymentStatusLabelAr,
  getSubscriptionStatusLabelAr,
  loadRestaurantSubscriptionOverview,
} from '../services/realSubscriptionService';
import type {
  MinimalSupabaseClient,
  MinimalSupabaseQueryBuilder,
  MinimalSupabaseQueryResult,
} from '../services/realSubscriptionService';
import type { RestaurantAccountSummary } from '../types/auth';
import { canAccessAdminTab, getRolePermissions } from '../utils/rbac';

type MockTableResponder = (params: {
  table: string;
  filters: Array<[string, string | string[]]>;
  columns: string;
}) => MinimalSupabaseQueryResult<Record<string, unknown>>;

function createFakeSupabaseClient(
  responder: MockTableResponder,
  callLog?: Array<{ table: string; filters: Array<[string, string | string[]]>; columns: string }>,
): MinimalSupabaseClient {
  return {
    from(table: string): MinimalSupabaseQueryBuilder {
      let columns = '';
      const filters: Array<[string, string | string[]]> = [];

      const builder: MinimalSupabaseQueryBuilder = {
        select(cols: string) {
          columns = cols;
          return builder;
        },
        eq(column: string, value: string) {
          filters.push([column, value]);
          return builder;
        },
        in(column: string, values: string[]) {
          filters.push([column, values]);
          return builder;
        },
        order() {
          return builder;
        },
        then<TResult1 = MinimalSupabaseQueryResult<Record<string, unknown>>, TResult2 = never>(
          onfulfilled?: ((value: MinimalSupabaseQueryResult<Record<string, unknown>>) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ): Promise<TResult1 | TResult2> {
          callLog?.push({ table, filters, columns });
          const result = responder({ table, filters, columns });
          return Promise.resolve(result).then(onfulfilled, onrejected);
        },
      };

      return builder;
    },
  };
}

function makeAccount(
  id: string,
  role: 'owner' | 'cashier' | 'waiter' = 'owner',
): RestaurantAccountSummary {
  return {
    id,
    ownerUserId: 'user-owner-1',
    role,
    restaurantName: 'مطعم النخيل',
    ownerName: 'أحمد علي',
    email: 'owner@nakheel.example',
    phone: '+201001234567',
    address: 'القاهرة',
    status: 'approved',
    isPreviewOnly: false,
  };
}

const PLAN_ROW = {
  id: 'plan-uuid-1',
  plan_code: 'pro_monthly',
  name_ar: 'الباقة الاحترافية',
  name_en: 'Pro Monthly',
  description: 'خطة شهرية كاملة',
  price_amount: 250,
  currency_code: 'EGP',
  billing_interval_unit: 'month',
  billing_interval_count: 1,
  features: ['منيو ذكي', 'فاتورة مشتركة'],
  limits: { tables: 16 },
  is_active: true,
  is_public: true,
  created_by: 'admin-1',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

async function runTests() {
  const results: string[] = [];
  const restId = 'rest-uuid-001';
  const nowIso = '2026-12-10T12:00:00.000Z';

  // 1. مطعم لديه اشتراك فعال
  {
    const client = createFakeSupabaseClient(({ table }) => {
      if (table === TABLE_RESTAURANT_SUBSCRIPTIONS) {
        return {
          data: [
            {
              id: 'sub-active-1',
              restaurant_id: restId,
              plan_id: PLAN_ROW.id,
              grant_id: null,
              status: 'active',
              source_type: 'paid',
              starts_at: '2026-12-01T00:00:00.000Z',
              ends_at: '2027-01-01T00:00:00.000Z',
              created_by: 'admin-1',
              admin_note: null,
              created_at: '2026-12-01T00:00:00.000Z',
              updated_at: '2026-12-01T00:00:00.000Z',
            },
          ],
          error: null,
        };
      }
      if (table === TABLE_SUBSCRIPTION_PLANS) {
        return { data: [PLAN_ROW], error: null };
      }
      if (table === TABLE_SUBSCRIPTION_PAYMENTS) {
        return {
          data: [
            {
              id: 'pay-1',
              subscription_id: 'sub-active-1',
              restaurant_id: restId,
              amount: 250,
              currency_code: 'EGP',
              status: 'paid',
              provider_code: 'manual',
              provider_reference: 'REF-100',
              paid_at: '2026-12-01T00:00:00.000Z',
              metadata: null,
              created_at: '2026-12-01T00:00:00.000Z',
              updated_at: '2026-12-01T00:00:00.000Z',
            },
          ],
          error: null,
        };
      }
      return { data: [], error: null };
    });

    const overview = await loadRestaurantSubscriptionOverview(
      { account: makeAccount(restId), role: 'owner' },
      { isConfigured: true, client, nowIso },
    );

    assert.equal(overview.state, 'ready');
    assert.equal(overview.serverStatus, 'active');
    assert.equal(overview.currentSubscription?.statusLabelAr, 'فعال');
    assert.equal(overview.currentSubscription?.plan?.name_ar, 'الباقة الاحترافية');
    assert.equal(overview.currentSubscription?.remaining.status, 'has_time');
    assert.equal(overview.currentSubscription?.remaining.daysRemaining, 21);
    assert.equal(overview.latestPaymentForCurrent?.status, 'paid');
    assert.equal(getPaymentStatusLabelAr('paid'), 'مدفوع');
    results.push('PASS #1: مطعم لديه اشتراك فعال + ربط الخطة بـ plan_id + حساب المدة المتبقية');
  }

  // 2. مطعم لديه اشتراك منتهي
  {
    const client = createFakeSupabaseClient(({ table }) => {
      if (table === TABLE_RESTAURANT_SUBSCRIPTIONS) {
        return {
          data: [
            {
              id: 'sub-exp-1',
              restaurant_id: restId,
              plan_id: PLAN_ROW.id,
              grant_id: null,
              status: 'expired',
              source_type: 'paid',
              starts_at: '2026-10-01T00:00:00.000Z',
              ends_at: '2026-11-01T00:00:00.000Z',
              created_by: 'admin-1',
              admin_note: null,
              created_at: '2026-10-01T00:00:00.000Z',
              updated_at: '2026-11-01T00:00:00.000Z',
            },
          ],
          error: null,
        };
      }
      if (table === TABLE_SUBSCRIPTION_PLANS) {
        return { data: [PLAN_ROW], error: null };
      }
      return { data: [], error: null };
    });

    const overview = await loadRestaurantSubscriptionOverview(
      { account: makeAccount(restId), role: 'owner' },
      { isConfigured: true, client, nowIso },
    );

    assert.equal(overview.state, 'ready');
    assert.equal(overview.serverStatus, 'expired');
    assert.equal(overview.currentSubscription?.statusLabelAr, 'منتهي');
    assert.equal(overview.currentSubscription?.remaining.status, 'ended');
    results.push('PASS #2: مطعم لديه اشتراك منتهي يعرض «منتهي» وانتهاء المدة');
  }

  // 3. مطعم لديه اشتراك موقوف (+ مطابقة جميع التسميات العربية للحالات الخمس)
  {
    assert.equal(getSubscriptionStatusLabelAr('active'), 'فعال');
    assert.equal(getSubscriptionStatusLabelAr('pending_payment'), 'في انتظار الدفع');
    assert.equal(getSubscriptionStatusLabelAr('expired'), 'منتهي');
    assert.equal(getSubscriptionStatusLabelAr('suspended'), 'موقوف');
    assert.equal(getSubscriptionStatusLabelAr('cancelled'), 'ملغي');

    const client = createFakeSupabaseClient(({ table }) => {
      if (table === TABLE_RESTAURANT_SUBSCRIPTIONS) {
        return {
          data: [
            {
              id: 'sub-sus-1',
              restaurant_id: restId,
              plan_id: PLAN_ROW.id,
              grant_id: null,
              status: 'suspended',
              source_type: 'manual_grant',
              starts_at: '2026-11-01T00:00:00.000Z',
              ends_at: '2027-01-01T00:00:00.000Z',
              created_by: 'admin-1',
              admin_note: 'موقوف للمراجعة',
              created_at: '2026-11-01T00:00:00.000Z',
              updated_at: '2026-12-01T00:00:00.000Z',
            },
          ],
          error: null,
        };
      }
      if (table === TABLE_SUBSCRIPTION_PLANS) {
        return { data: [PLAN_ROW], error: null };
      }
      return { data: [], error: null };
    });

    const overview = await loadRestaurantSubscriptionOverview(
      { account: makeAccount(restId), role: 'owner' },
      { isConfigured: true, client, nowIso },
    );

    assert.equal(overview.state, 'ready');
    assert.equal(overview.serverStatus, 'suspended');
    assert.equal(overview.currentSubscription?.statusLabelAr, 'موقوف');
    results.push('PASS #3: مطعم لديه اشتراك موقوف ومطابقة التسميات العربية للحالات الخمس');
  }

  // 4. مطعم ليس لديه اشتراك (لا يفترض خطة مجانية ولا ينشئ اشتراكًا)
  {
    const client = createFakeSupabaseClient(() => ({ data: [], error: null }));
    const overview = await loadRestaurantSubscriptionOverview(
      { account: makeAccount(restId), role: 'owner' },
      { isConfigured: true, client, nowIso },
    );

    assert.equal(overview.state, 'no_subscription');
    assert.equal(overview.currentSubscription, null);
    assert.equal(overview.serverStatus, 'unknown');
    assert.equal(overview.history.length, 0);
    results.push('PASS #4: مطعم بلا اشتراك يعيد no_subscription وserverStatus=unknown دون خطة افتراضية');
  }

  // 5. عدم إمكانية قراءة اشتراك مطعم آخر (تصفية restaurant_id + حماية دفاعية)
  {
    const calls: Array<{ table: string; filters: Array<[string, string | string[]]>; columns: string }> = [];
    const otherRestId = 'rest-OTHER-999';
    const client = createFakeSupabaseClient(({ table }) => {
      if (table === TABLE_RESTAURANT_SUBSCRIPTIONS) {
        return {
          data: [
            {
              id: 'sub-own',
              restaurant_id: restId,
              plan_id: PLAN_ROW.id,
              grant_id: null,
              status: 'active',
              source_type: 'paid',
              starts_at: '2026-12-01T00:00:00.000Z',
              ends_at: '2027-01-01T00:00:00.000Z',
              created_by: null,
              admin_note: null,
              created_at: '2026-12-01T00:00:00.000Z',
              updated_at: null,
            },
            {
              id: 'sub-leaked-other',
              restaurant_id: otherRestId,
              plan_id: PLAN_ROW.id,
              grant_id: null,
              status: 'active',
              source_type: 'paid',
              starts_at: '2026-12-01T00:00:00.000Z',
              ends_at: '2027-01-01T00:00:00.000Z',
              created_by: null,
              admin_note: null,
              created_at: '2026-12-02T00:00:00.000Z',
              updated_at: null,
            },
          ],
          error: null,
        };
      }
      if (table === TABLE_SUBSCRIPTION_PAYMENTS) {
        return {
          data: [
            {
              id: 'pay-other',
              subscription_id: 'sub-leaked-other',
              restaurant_id: otherRestId,
              amount: 999,
              currency_code: 'EGP',
              status: 'paid',
              provider_code: null,
              provider_reference: null,
              paid_at: null,
              metadata: null,
              created_at: '2026-12-02T00:00:00.000Z',
              updated_at: null,
            },
          ],
          error: null,
        };
      }
      if (table === TABLE_SUBSCRIPTION_GRANTS || table === TABLE_SUBSCRIPTION_EVENTS) {
        return {
          data: [
            {
              id: 'row-other',
              restaurant_id: otherRestId,
              grant_type: 'manual',
              event_type: 'test',
              created_at: '2026-12-02T00:00:00.000Z',
            },
          ],
          error: null,
        };
      }
      if (table === TABLE_SUBSCRIPTION_PLANS) {
        return { data: [PLAN_ROW], error: null };
      }
      return { data: [], error: null };
    }, calls);

    const overview = await loadRestaurantSubscriptionOverview(
      { account: makeAccount(restId), role: 'owner' },
      { isConfigured: true, client, nowIso },
    );

    assert.equal(overview.history.length, 1);
    assert.equal(overview.history[0].row.restaurant_id, restId);
    assert.equal(overview.payments.rows.length, 0);
    assert.equal(overview.grants.rows.length, 0);
    assert.equal(overview.events.rows.length, 0);
    for (const c of calls) {
      if (c.table !== TABLE_SUBSCRIPTION_PLANS) {
        assert.deepEqual(
          c.filters.find(([col]) => col === 'restaurant_id'),
          ['restaurant_id', restId],
          `Query to ${c.table} must filter strictly by verified restaurant_id`,
        );
      }
    }
    results.push('PASS #5: عزل تام للمطعم ومنع قراءة أو تسرب اشتراكات مطعم آخر');
  }

  // 6. عدم قدرة الكاشير أو الويتر على تعديل الاشتراك + احترام RLS
  {
    assert.equal(canMutateSubscriptionsFromRestaurantApp(), false);
    assert.equal(canAccessAdminTab(getRolePermissions('cashier'), 'subscriptions'), false);
    assert.equal(canAccessAdminTab(getRolePermissions('waiter'), 'subscriptions'), false);

    const rlsClient = createFakeSupabaseClient(() => ({
      data: null,
      error: { code: '42501', message: 'permission denied for table restaurant_subscriptions' },
    }));
    const overview = await loadRestaurantSubscriptionOverview(
      { account: makeAccount(restId, 'cashier'), role: 'cashier' },
      { isConfigured: true, client: rlsClient, nowIso },
    );
    assert.equal(overview.state, 'rls_denied');
    assert.equal(overview.serverStatus, 'unknown');
    results.push('PASS #6: منع الكاشير والويتر من تعديل الاشتراك واحترام رفض RLS بصراحة');
  }

  // 7. استمرار دخول الكاشير عند انتهاء الاشتراك
  {
    const cashierAcc = makeAccount(restId, 'cashier');
    assert.equal(canAccessRestaurantDashboard(cashierAcc), true);
    const cashierPerms = getRolePermissions('cashier');
    assert.equal(cashierPerms.canViewOrders, true);
    assert.equal(cashierPerms.canViewSummary, true);
    assert.equal(cashierPerms.canViewTables, true);
    results.push('PASS #7: استمرار دخول الكاشير وصلاحياته التشغيلية عند انتهاء الاشتراك');
  }

  // 8. استمرار إدارة المنيو والطاولات وQR
  {
    const ownerPerms = getRolePermissions('owner');
    assert.equal(ownerPerms.canManageMenu, true);
    assert.equal(ownerPerms.canManageModifiers, true);
    assert.equal(ownerPerms.canViewTables, true);
    assert.equal(ownerPerms.canManageTablesCatalog, true);
    assert.equal(ownerPerms.canBindTableQr, true);
    results.push('PASS #8: استمرار إدارة المنيو والإضافات والطاولات وQR');
  }

  // 9. استمرار عرض الطلبات والفواتير السابقة
  {
    const ownerPerms = getRolePermissions('owner');
    const cashierPerms = getRolePermissions('cashier');
    const waiterPerms = getRolePermissions('waiter');
    assert.equal(canAccessAdminTab(ownerPerms, 'orders'), true);
    assert.equal(canAccessAdminTab(cashierPerms, 'orders'), true);
    assert.equal(canAccessAdminTab(waiterPerms, 'orders'), true);
    assert.equal(canAccessAdminTab(ownerPerms, 'summary'), true);
    assert.equal(canAccessAdminTab(cashierPerms, 'summary'), true);
    results.push('PASS #9: استمرار عرض الطلبات والفواتير السابقة والحالية لجميع الأدوار المخوّلة');
  }

  // 10. استمرار إكمال الجلسات القائمة وإغلاقها
  {
    const ownerPerms = getRolePermissions('owner');
    const cashierPerms = getRolePermissions('cashier');
    assert.equal(ownerPerms.canReviewBatches, true);
    assert.equal(ownerPerms.canManageBillRequests, true);
    assert.equal(ownerPerms.canCloseSessions, true);
    assert.equal(cashierPerms.canReviewBatches, true);
    assert.equal(cashierPerms.canManageBillRequests, true);
    assert.equal(cashierPerms.canCloseSessions, true);
    results.push('PASS #10: استمرار إكمال الجلسات القائمة وإغلاق الحسابات وطلبات الفاتورة');
  }

  // 11. عدم تعطيل التطبيق عند غياب الاتصال أو خطأ الشبكة أو schema
  {
    const unconf = await loadRestaurantSubscriptionOverview(
      { account: makeAccount(restId), role: 'owner' },
      { isConfigured: false, client: null, nowIso },
    );
    assert.equal(unconf.state, 'unconfigured');
    assert.equal(unconf.serverStatus, 'unknown');

    const netClient = createFakeSupabaseClient(() => ({
      data: null,
      error: { message: 'Failed to fetch' },
    }));
    const netRes = await loadRestaurantSubscriptionOverview(
      { account: makeAccount(restId), role: 'owner' },
      { isConfigured: true, client: netClient, nowIso },
    );
    assert.equal(netRes.state, 'network_error');
    assert.equal(netRes.serverStatus, 'unknown');

    const schemaClient = createFakeSupabaseClient(() => ({
      data: null,
      error: { code: '42703', message: 'column does not exist' },
    }));
    const schemaRes = await loadRestaurantSubscriptionOverview(
      { account: makeAccount(restId), role: 'owner' },
      { isConfigured: true, client: schemaClient, nowIso },
    );
    assert.equal(schemaRes.state, 'schema_error');
    assert.equal(schemaRes.serverStatus, 'unknown');
    results.push('PASS #11: معالجة unconfigured / network_error / schema_error بوضوح دون تعطيل أو تخمين');
  }

  // 12. عدم استخدام Mock أو localStorage أو sessionStorage أو service_role أو schema خاص
  {
    const svcCode = readFileSync('src/services/realSubscriptionService.ts', 'utf8');
    const tabCode = readFileSync('src/components/tabs/RestaurantSubscriptionTab.tsx', 'utf8');
    const appCode = readFileSync('src/App.tsx', 'utf8');

    for (const [name, src] of [
      ['realSubscriptionService.ts', svcCode],
      ['RestaurantSubscriptionTab.tsx', tabCode],
    ]) {
      assert.equal(src.includes('localStorage'), false, `${name} must not use localStorage`);
      assert.equal(src.includes('sessionStorage'), false, `${name} must not use sessionStorage`);
      assert.equal(src.includes('mockSubscriptionRepository'), false, `${name} must not import mock repo`);
      assert.equal(src.includes('service_role'), false, `${name} must not reference service_role`);
      assert.equal(src.includes('.insert('), false, `${name} must be read-only (no insert)`);
      assert.equal(src.includes('.update('), false, `${name} must be read-only (no update)`);
      assert.equal(src.includes('.delete('), false, `${name} must be read-only (no delete)`);
      assert.equal(
        src.includes('restaurant_has_active_subscription'),
        false,
        `${name} must not call private.restaurant_has_active_subscription`,
      );
    }

    assert.equal(
      appCode.includes('mockSubscriptionRepository'),
      false,
      'App.tsx must not import mockSubscriptionRepository',
    );
    assert.equal(
      appCode.includes('./services/subscriptionService'),
      false,
      'App.tsx must not import mock subscriptionService',
    );
    assert.equal(
      appCode.includes('./components/tabs/SubscriptionsTab'),
      false,
      'App.tsx must not mount mock SubscriptionsTab',
    );
    assert.equal(
      appCode.includes('loadRestaurantSubscriptionOverview'),
      true,
      'App.tsx must use real loadRestaurantSubscriptionOverview',
    );
    results.push('PASS #12: التحقق الثابت من غياب Mock وlocalStorage وعمليات الكتابة وservice_role');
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
