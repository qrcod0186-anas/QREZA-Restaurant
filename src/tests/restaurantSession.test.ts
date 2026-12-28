import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_SESSION_RPC_NAMES,
  RPC_ADD_CASHIER_ITEM,
  RPC_CALL_WAITER,
  RPC_CLOSE_TABLE_SESSION,
  RPC_GET_SHARED_INVOICE,
  RPC_HANDLE_BILL_REQUEST,
  RPC_JOIN_OR_CREATE_SESSION,
  RPC_REQUEST_TABLE_BILL,
  RPC_RESOLVE_WAITER_CALL,
  RPC_RESTORE_SESSION_CUSTOMER,
  RPC_REVIEW_ORDER_BATCH,
  RPC_SET_TABLE_SERVICE_STATUS,
  _clearInFlightSessionLocksForTests,
  addCashierInvoiceItem,
  closeTableInvoiceSession,
  computeInvoiceTotalsFromItems,
  generateSessionIdempotencyKey,
  getSharedInvoice,
  handleBillRequest,
  parseSharedInvoiceResponse,
  resolveWaiterCall,
  reviewOrderBatch,
} from '../services/restaurantSessionService';
import type { LiveSessionItem, SessionRpcAdapter } from '../services/restaurantSessionService';
import {
  ATOMIC_BIND_ACTIVATE_RPC_NAME,
  SET_TABLE_SERVICE_STATUS_RPC_NAME,
  setRestaurantTableServiceStatus,
} from '../services/tablesService';
import { mapTableRow, normalizeTableServiceStatus } from '../types/database';
import {
  buildMenuChannelName,
  buildSessionChannelName,
} from '../hooks/useRestaurantRealtime';
import {
  canAccessAdminTab,
  getDefaultTabForRole,
  getRolePermissions,
  normalizeRestaurantRole,
} from '../utils/rbac';

async function runRestaurantSessionTests(): Promise<void> {
  const results: string[] = [];

  const tableId = '11111111-1111-4111-8111-111111111111';
  const sessionId = '22222222-2222-4222-8222-222222222222';
  const batchId = '33333333-3333-4333-8333-333333333333';
  const itemA = '44444444-4444-4444-8444-444444444444';
  const itemB = '55555555-5555-4555-8555-555555555555';
  const billReqId = '66666666-6666-4666-8666-666666666666';
  const waiterCallId = '77777777-7777-4777-8777-777777777777';
  const restId = '88888888-8888-4888-8888-888888888888';

  // 0. التحقق من مطابقة أسماء دوال RPC الـ 11 المنشورة حرفيًا
  assert.deepEqual(
    [...ALL_SESSION_RPC_NAMES].sort(),
    [
      'add_cashier_invoice_item_v1',
      'call_waiter_v1',
      'close_table_invoice_session_v1',
      'get_shared_invoice_v1',
      'handle_bill_request_v1',
      'join_or_create_table_session_v1',
      'request_table_bill_v1',
      'resolve_waiter_call_v1',
      'restore_session_customer_v1',
      'review_order_batch_v1',
      'set_restaurant_table_service_status_v1',
    ].sort(),
  );
  assert.equal(RPC_JOIN_OR_CREATE_SESSION, 'join_or_create_table_session_v1');
  assert.equal(RPC_RESTORE_SESSION_CUSTOMER, 'restore_session_customer_v1');
  assert.equal(RPC_GET_SHARED_INVOICE, 'get_shared_invoice_v1');
  assert.equal(RPC_REVIEW_ORDER_BATCH, 'review_order_batch_v1');
  assert.equal(RPC_ADD_CASHIER_ITEM, 'add_cashier_invoice_item_v1');
  assert.equal(RPC_CLOSE_TABLE_SESSION, 'close_table_invoice_session_v1');
  assert.equal(RPC_REQUEST_TABLE_BILL, 'request_table_bill_v1');
  assert.equal(RPC_HANDLE_BILL_REQUEST, 'handle_bill_request_v1');
  assert.equal(RPC_CALL_WAITER, 'call_waiter_v1');
  assert.equal(RPC_RESOLVE_WAITER_CALL, 'resolve_waiter_call_v1');
  assert.equal(RPC_SET_TABLE_SERVICE_STATUS, SET_TABLE_SERVICE_STATUS_RPC_NAME);
  results.push('PASS #0: مطابقة أسماء دوال RPC الـ 11 المنشورة حرفيًا');

  // 1. تحميل الطاولات وفصل حالة السجل (is_active) عن حالة الخدمة (service_status) + RPC فتح/إغلاق
  assert.equal(normalizeTableServiceStatus('open'), 'open');
  assert.equal(normalizeTableServiceStatus('OPEN'), 'open');
  assert.equal(normalizeTableServiceStatus('closed'), 'closed');
  assert.equal(normalizeTableServiceStatus('other'), null);
  assert.equal(normalizeTableServiceStatus(null), null);

  const openTable = mapTableRow({
    id: tableId,
    restaurant_id: restId,
    table_number: '1',
    table_name: 'طاولة 1',
    seats: 4,
    qr_card_id: null,
    sort_order: 1,
    is_active: true,
    service_status: 'open',
    archived_at: null,
  });
  const closedTable = mapTableRow({
    id: tableId,
    restaurant_id: restId,
    table_number: '2',
    table_name: 'طاولة 2',
    seats: 4,
    qr_card_id: null,
    sort_order: 2,
    is_active: true,
    service_status: 'closed',
    archived_at: null,
  });
  const unsetTable = mapTableRow({
    id: tableId,
    restaurant_id: restId,
    table_number: '3',
    table_name: 'طاولة 3',
    seats: 4,
    qr_card_id: null,
    sort_order: 3,
    is_active: false,
    archived_at: null,
  });
  assert.equal(openTable.isActive, true);
  assert.equal(openTable.serviceStatus, 'open');
  assert.equal(closedTable.isActive, true);
  assert.equal(closedTable.serviceStatus, 'closed');
  assert.equal(unsetTable.isActive, false);
  assert.equal(unsetTable.serviceStatus, null);

  let svcCallFn = '';
  let svcCallArgs: Record<string, unknown> = {};
  const svcAdapter: SessionRpcAdapter = {
    async callRpc(fn, args) {
      svcCallFn = fn;
      svcCallArgs = args;
      return { data: { success: true, status: args.p_status }, error: null };
    },
  };
  const openRes = await setRestaurantTableServiceStatus(tableId, 'open', {
    adapter: svcAdapter,
    skipConfigCheck: true,
  });
  assert.equal(openRes.ok, true);
  assert.equal(openRes.data?.serviceStatus, 'open');
  assert.equal(svcCallFn, 'set_restaurant_table_service_status_v1');
  assert.deepEqual(svcCallArgs, { p_table_id: tableId, p_status: 'open' });
  assert.equal('p_service_status' in svcCallArgs, false, 'must not send legacy p_service_status');

  const closeRes = await setRestaurantTableServiceStatus(tableId, 'closed', {
    adapter: svcAdapter,
    skipConfigCheck: true,
  });
  assert.equal(closeRes.ok, true);
  assert.equal(closeRes.data?.serviceStatus, 'closed');
  assert.deepEqual(svcCallArgs, { p_table_id: tableId, p_status: 'closed' });
  assert.equal('p_service_status' in svcCallArgs, false, 'must not send legacy p_service_status');

  const stringReturnRes = await setRestaurantTableServiceStatus(tableId, 'open', {
    skipConfigCheck: true,
    adapter: {
      async callRpc(fn, args) {
        assert.equal(fn, 'set_restaurant_table_service_status_v1');
        assert.deepEqual(args, { p_table_id: tableId, p_status: 'open' });
        return { data: 'open', error: null };
      },
    },
  });
  assert.equal(stringReturnRes.ok, true);
  assert.equal(stringReturnRes.data?.serviceStatus, 'open');

  const rpcErrRes = await setRestaurantTableServiceStatus(tableId, 'open', {
    skipConfigCheck: true,
    adapter: {
      async callRpc() {
        return {
          data: null,
          error: {
            code: 'PGRST202',
            message:
              'Could not find the function public.set_restaurant_table_service_status_v1(p_service_status, p_table_id) in the schema cache',
          },
        };
      },
    },
  });
  assert.equal(rpcErrRes.ok, false, 'DB error must never be treated as success');

  const rejectedPayloadRes = await setRestaurantTableServiceStatus(tableId, 'closed', {
    skipConfigCheck: true,
    adapter: {
      async callRpc() {
        return { data: { success: false, message: 'غير مسموح' }, error: null };
      },
    },
  });
  assert.equal(rejectedPayloadRes.ok, false, 'success:false payload must never be treated as success');

  const badStatusRes = await setRestaurantTableServiceStatus(
    tableId,
    'paused' as 'open',
    { adapter: svcAdapter, skipConfigCheck: true },
  );
  assert.equal(badStatusRes.ok, false);
  assert.equal(badStatusRes.errorCode, 'VALIDATION_ERROR');

  const badTableIdRes = await setRestaurantTableServiceStatus('not-a-uuid', 'open', {
    adapter: svcAdapter,
    skipConfigCheck: true,
  });
  assert.equal(badTableIdRes.ok, false);
  assert.equal(badTableIdRes.errorCode, 'INVALID_UUID');

  const tablesServiceCheck = fs.readFileSync(path.resolve('src/services/tablesService.ts'), 'utf8');
  assert.equal(
    tablesServiceCheck.includes('p_service_status'),
    false,
    'tablesService.ts must not contain legacy p_service_status parameter',
  );
  results.push('PASS #1: فصل is_active عن service_status والتحقق من المعاملين (p_table_id, p_status) ومعالجة الأخطاء');

  // 2 & 3. مراجعة دفعة: قبول صنف ورفض آخر في نفس الدفعة بشكل مستقل + بدون تمرير أسعار
  let batchFn = '';
  let batchArgs: Record<string, unknown> = {};
  const batchAdapter: SessionRpcAdapter = {
    async callRpc(fn, args) {
      batchFn = fn;
      batchArgs = args;
      return { data: { success: true }, error: null };
    },
  };
  const revOk = await reviewOrderBatch(
    batchId,
    [
      { item_id: itemA, decision: 'accepted' },
      { item_id: itemB, decision: 'unavailable', reason: 'نفدت الكمية' },
    ],
    { adapter: batchAdapter, skipConfigCheck: true },
  );
  assert.equal(revOk.ok, true);
  assert.equal(batchFn, 'review_order_batch_v1');
  assert.deepEqual(batchArgs, {
    p_batch_id: batchId,
    p_decisions: [
      { item_id: itemA, decision: 'accepted', reason: null },
      { item_id: itemB, decision: 'unavailable', reason: 'نفدت الكمية' },
    ],
  });
  assert.equal(JSON.stringify(batchArgs).includes('price'), false, 'must never send client prices');
  results.push('PASS #2: قبول صنف ورفض آخر بشكل مستقل في نفس الدفعة عبر review_order_batch_v1 دون تمرير أسعار');

  // 3. منع تكرار اعتماد صنف (قرار مكرر / مراجع مسبقًا / نقر مزدوج متزامن)
  const dupDecision = await reviewOrderBatch(
    batchId,
    [
      { item_id: itemA, decision: 'accepted' },
      { item_id: itemA, decision: 'unavailable' },
    ],
    { adapter: batchAdapter, skipConfigCheck: true },
  );
  assert.equal(dupDecision.ok, false);
  assert.equal(dupDecision.errorCode, 'DUPLICATE_ITEM_DECISION');

  const alreadyReviewed = await reviewOrderBatch(
    batchId,
    [{ item_id: itemA, decision: 'accepted' }],
    {
      adapter: batchAdapter,
      skipConfigCheck: true,
      alreadyReviewedItemIds: new Set([itemA]),
    },
  );
  assert.equal(alreadyReviewed.ok, false);
  assert.equal(alreadyReviewed.errorCode, 'ITEM_ALREADY_REVIEWED');

  _clearInFlightSessionLocksForTests();
  let releaseBatch!: () => void;
  const slowBatchAdapter: SessionRpcAdapter = {
    callRpc() {
      return new Promise((resolve) => {
        releaseBatch = () => resolve({ data: { success: true }, error: null });
      });
    },
  };
  const bFirst = reviewOrderBatch(batchId, [{ item_id: itemA, decision: 'accepted' }], {
    adapter: slowBatchAdapter,
    skipConfigCheck: true,
  });
  const bSecond = await reviewOrderBatch(batchId, [{ item_id: itemA, decision: 'accepted' }], {
    adapter: slowBatchAdapter,
    skipConfigCheck: true,
  });
  assert.equal(bSecond.ok, false);
  assert.equal(bSecond.errorCode, 'DUPLICATE_IN_FLIGHT');
  releaseBatch();
  assert.equal((await bFirst).ok, true);
  results.push('PASS #3: منع تكرار اعتماد الصنف ومنع النقر المزدوج المتزامن (DUPLICATE_IN_FLIGHT)');

  // 4. إضافة صنف يدوي مع مفتاح idempotency_key ثابت ومنع التكرار
  const stableKey = generateSessionIdempotencyKey();
  const capturedAddKeys: string[] = [];
  let addArgs: Record<string, unknown> = {};
  let addAttempt = 0;
  const addAdapter: SessionRpcAdapter = {
    async callRpc(fn, args) {
      assert.equal(fn, 'add_cashier_invoice_item_v1');
      addAttempt += 1;
      capturedAddKeys.push(String(args.p_idempotency_key));
      addArgs = args;
      if (addAttempt === 1) {
        return { data: null, error: { message: 'Failed to fetch' } };
      }
      return { data: { success: true }, error: null };
    },
  };
  const addInput = {
    sessionId,
    itemName: 'مياه معدنية',
    quantity: 2,
    unitPrice: 15,
    idempotencyKey: stableKey,
    sizeSnapshot: 'كبير',
    modifiersSnapshot: [{ name: 'ثلج', price: 0 }],
  };
  const addFail = await addCashierInvoiceItem(addInput, { adapter: addAdapter, skipConfigCheck: true });
  assert.equal(addFail.ok, false);
  assert.equal(addFail.isAmbiguousNetworkError, true);

  const addRetry = await addCashierInvoiceItem(addInput, { adapter: addAdapter, skipConfigCheck: true });
  assert.equal(addRetry.ok, true);
  assert.deepEqual(capturedAddKeys, [stableKey, stableKey], 'reused exact idempotency_key on retry');
  assert.deepEqual(
    Object.keys(addArgs).sort(),
    [
      'p_idempotency_key',
      'p_item_name',
      'p_modifiers_snapshot',
      'p_quantity',
      'p_session_id',
      'p_size_snapshot',
      'p_unit_price',
    ].sort(),
  );

  const missingKeyRes = await addCashierInvoiceItem(
    { ...addInput, idempotencyKey: '   ' },
    { adapter: addAdapter, skipConfigCheck: true },
  );
  assert.equal(missingKeyRes.ok, false);
  assert.equal(missingKeyRes.errorCode, 'MISSING_IDEMPOTENCY_KEY');
  results.push('PASS #4: إضافة صنف يدوي بمفتاح idempotency_key ثابت ومطابقة المعاملات السبعة');

  // 5. تحديث الفاتورة المشتركة: الإجمالي الشامل = المعتمد + المعلق، واستبعاد غير المتوفر
  const sampleItems: LiveSessionItem[] = [
    {
      id: itemA,
      batchId,
      sessionId,
      itemName: 'برجر',
      quantity: 2,
      unitPrice: 100,
      lineTotal: 200,
      sizeSnapshot: null,
      modifiersSnapshot: [],
      customerNote: '',
      status: 'accepted',
      unavailableReason: null,
      isManualItem: false,
      reviewedAt: null,
    },
    {
      id: itemB,
      batchId,
      sessionId,
      itemName: 'عصير',
      quantity: 1,
      unitPrice: 50,
      lineTotal: 50,
      sizeSnapshot: null,
      modifiersSnapshot: [],
      customerNote: '',
      status: 'pending',
      unavailableReason: null,
      isManualItem: false,
      reviewedAt: null,
    },
    {
      id: '99999999-9999-4999-8999-999999999999',
      batchId,
      sessionId,
      itemName: 'شوربة',
      quantity: 1,
      unitPrice: 40,
      lineTotal: 40,
      sizeSnapshot: null,
      modifiersSnapshot: [],
      customerNote: '',
      status: 'unavailable',
      unavailableReason: 'نفدت',
      isManualItem: false,
      reviewedAt: null,
    },
  ];
  const localTotals = computeInvoiceTotalsFromItems(sampleItems);
  assert.equal(localTotals.approvedTotal, 200);
  assert.equal(localTotals.pendingTotal, 50);
  assert.equal(localTotals.grandTotal, 250);
  assert.equal(localTotals.unavailableTotal, 40);

  const serverTotals = parseSharedInvoiceResponse(
    { approved_total: 320, pending_total: 80, unavailable_total: 40, grand_total: 9999, currency: 'ج.م' },
    sampleItems,
  );
  assert.equal(serverTotals.approvedTotal, 320);
  assert.equal(serverTotals.pendingTotal, 80);
  assert.equal(serverTotals.grandTotal, 400, 'grandTotal must strictly equal approvedTotal + pendingTotal');

  const invRes = await getSharedInvoice(sessionId, {
    skipConfigCheck: true,
    fallbackItems: sampleItems,
    adapter: {
      async callRpc(fn, args) {
        assert.equal(fn, 'get_shared_invoice_v1');
        assert.deepEqual(args, { p_session_id: sessionId });
        return { data: { approved_total: 200, pending_total: 50, unavailable_total: 40 }, error: null };
      },
    },
  });
  assert.equal(invRes.ok, true);
  assert.equal(invRes.data?.grandTotal, 250);
  results.push('PASS #5: حساب الفاتورة المشتركة (المعتمد + المعلق = الإجمالي الشامل واستبعاد غير المتوفر)');

  // 6. معالجة طلبات الفاتورة (acknowledged / fulfilled / cancelled)
  const billStatuses: Array<'acknowledged' | 'fulfilled' | 'cancelled'> = [
    'acknowledged',
    'fulfilled',
    'cancelled',
  ];
  const sentBillStatuses: string[] = [];
  const billAdapter: SessionRpcAdapter = {
    async callRpc(fn, args) {
      assert.equal(fn, 'handle_bill_request_v1');
      assert.equal(args.p_bill_request_id, billReqId);
      sentBillStatuses.push(String(args.p_status));
      return { data: { success: true }, error: null };
    },
  };
  for (const st of billStatuses) {
    const r = await handleBillRequest(billReqId, st, { adapter: billAdapter, skipConfigCheck: true });
    assert.equal(r.ok, true);
  }
  assert.deepEqual(sentBillStatuses, billStatuses);
  const badBillStatus = await handleBillRequest(
    billReqId,
    'pending' as 'acknowledged',
    { adapter: billAdapter, skipConfigCheck: true },
  );
  assert.equal(badBillStatus.ok, false);
  results.push('PASS #6: استقبال ومعالجة طلبات الفاتورة بالحالات acknowledged وfulfilled وcancelled');

  // 7. حل استدعاءات الويتر
  let wcFn = '';
  let wcArgs: Record<string, unknown> = {};
  const wcRes = await resolveWaiterCall(waiterCallId, 'تمت خدمة الطاولة', {
    skipConfigCheck: true,
    adapter: {
      async callRpc(fn, args) {
        wcFn = fn;
        wcArgs = args;
        return { data: { success: true }, error: null };
      },
    },
  });
  assert.equal(wcRes.ok, true);
  assert.equal(wcFn, 'resolve_waiter_call_v1');
  assert.deepEqual(wcArgs, {
    p_waiter_call_id: waiterCallId,
    p_resolution_note: 'تمت خدمة الطاولة',
  });
  results.push('PASS #7: إنهاء استدعاءات الويتر عبر resolve_waiter_call_v1');

  // 8. إغلاق الجلسة: منع الإغلاق عند بقاء أصناف معلقة + نجاحه عند الصفر + منع الإغلاق المتزامن
  let closeCalled = false;
  const closeBlocked = await closeTableInvoiceSession(sessionId, {
    pendingItemsCount: 2,
    skipConfigCheck: true,
    adapter: {
      async callRpc() {
        closeCalled = true;
        return { data: { success: true }, error: null };
      },
    },
  });
  assert.equal(closeBlocked.ok, false);
  assert.equal(closeBlocked.errorCode, 'PENDING_ITEMS_REMAIN');
  assert.equal(closeCalled, false, 'must block closing while pending items remain');

  const closeOk = await closeTableInvoiceSession(sessionId, {
    pendingItemsCount: 0,
    skipConfigCheck: true,
    adapter: {
      async callRpc(fn, args) {
        assert.equal(fn, 'close_table_invoice_session_v1');
        assert.deepEqual(args, { p_session_id: sessionId });
        return { data: { success: true }, error: null };
      },
    },
  });
  assert.equal(closeOk.ok, true);

  const serverClosedErr = await closeTableInvoiceSession(sessionId, {
    pendingItemsCount: 0,
    skipConfigCheck: true,
    adapter: {
      async callRpc() {
        return { data: null, error: { message: 'session already closed' } };
      },
    },
  });
  assert.equal(serverClosedErr.ok, false);
  assert.ok(serverClosedErr.message?.includes('مغلقة'));
  results.push('PASS #8: منع إغلاق الجلسة مع وجود أصناف معلقة ورفض إعادة فتح جلسة مغلقة');

  // 9. صلاحيات RBAC للأدوار الثلاثة (owner / cashier / waiter)
  assert.equal(normalizeRestaurantRole('owner'), 'owner');
  assert.equal(normalizeRestaurantRole('cashier'), 'cashier');
  assert.equal(normalizeRestaurantRole('waiter'), 'waiter');
  assert.equal(normalizeRestaurantRole('admin'), null);

  const ownerPerms = getRolePermissions('owner');
  assert.equal(ownerPerms.canManageMenu, true);
  assert.equal(ownerPerms.canManageSettings, true);
  assert.equal(ownerPerms.canBindTableQr, true);
  assert.equal(ownerPerms.canManageTablesCatalog, true);
  assert.equal(canAccessAdminTab(ownerPerms, 'settings'), true);
  assert.equal(getDefaultTabForRole(ownerPerms), 'summary');

  const cashierPerms = getRolePermissions('cashier');
  assert.equal(cashierPerms.canReviewBatches, true);
  assert.equal(cashierPerms.canAddManualItems, true);
  assert.equal(cashierPerms.canManageBillRequests, true);
  assert.equal(cashierPerms.canCloseSessions, true);
  assert.equal(cashierPerms.canManageTableServiceStatus, true);
  assert.equal(cashierPerms.canResolveWaiterCalls, true);
  assert.equal(cashierPerms.canManageMenu, false);
  assert.equal(cashierPerms.canManageModifiers, false);
  assert.equal(cashierPerms.canManageSettings, false);
  assert.equal(cashierPerms.canManageTablesCatalog, false);
  assert.equal(cashierPerms.canBindTableQr, false);
  assert.equal(canAccessAdminTab(cashierPerms, 'orders'), true);
  assert.equal(canAccessAdminTab(cashierPerms, 'tables'), true);
  assert.equal(canAccessAdminTab(cashierPerms, 'menu'), false);
  assert.equal(canAccessAdminTab(cashierPerms, 'settings'), false);

  const waiterPerms = getRolePermissions('waiter');
  assert.equal(waiterPerms.canViewWaiterCalls, true);
  assert.equal(waiterPerms.canResolveWaiterCalls, true);
  assert.equal(waiterPerms.canReviewBatches, false);
  assert.equal(waiterPerms.canAddManualItems, false);
  assert.equal(waiterPerms.canManageBillRequests, false);
  assert.equal(waiterPerms.canCloseSessions, false);
  assert.equal(waiterPerms.canManageTableServiceStatus, false);
  assert.equal(waiterPerms.canViewTables, false);
  assert.equal(waiterPerms.canManageMenu, false);
  assert.equal(waiterPerms.canManageSettings, false);
  assert.equal(canAccessAdminTab(waiterPerms, 'orders'), true);
  assert.equal(canAccessAdminTab(waiterPerms, 'tables'), false);
  assert.equal(canAccessAdminTab(waiterPerms, 'menu'), false);
  assert.equal(getDefaultTabForRole(waiterPerms), 'orders');
  results.push('PASS #9: صلاحيات RBAC للأدوار owner وcashier وwaiter وإخفاء المسارات غير المصرح بها');

  // 10. أسماء قنوات Realtime الخاصة ومنع الاعتماد على localStorage أو service_role
  assert.equal(buildMenuChannelName(restId), `restaurant-menu:${restId}`);
  assert.equal(buildSessionChannelName(sessionId), `restaurant-session:${sessionId}`);

  const sessionSvcSrc = fs.readFileSync(path.resolve('src/services/restaurantSessionService.ts'), 'utf8');
  const ordersTabSrc = fs.readFileSync(path.resolve('src/components/tabs/OrdersTab.tsx'), 'utf8');
  const realtimeHookSrc = fs.readFileSync(path.resolve('src/hooks/useRestaurantRealtime.ts'), 'utf8');
  const tablesSvcSrc = fs.readFileSync(path.resolve('src/services/tablesService.ts'), 'utf8');

  assert.equal(sessionSvcSrc.includes('localStorage'), false, 'no localStorage in session service');
  assert.equal(ordersTabSrc.includes('localStorage'), false, 'no localStorage in OrdersTab');
  assert.equal(sessionSvcSrc.includes('service_role'), false, 'no service_role in session service');
  assert.equal(realtimeHookSrc.includes('private: true'), true, 'Realtime channels must be private');
  assert.equal(
    ATOMIC_BIND_ACTIVATE_RPC_NAME,
    'bind_and_activate_restaurant_table_qr_v1',
    'QR binding RPC must remain unchanged',
  );
  assert.equal(
    tablesSvcSrc.includes("export const ATOMIC_BIND_ACTIVATE_RPC_NAME = 'bind_and_activate_restaurant_table_qr_v1'"),
    true,
    'tablesService QR bind RPC untouched',
  );
  results.push('PASS #10: قنوات Realtime الخاصة + غياب localStorage/service_role + ثبات مسار ربط QR');

  for (const line of results) console.log(line);
  console.log(`SUMMARY: ${results.length}/${results.length} passed`);
}

runRestaurantSessionTests().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
