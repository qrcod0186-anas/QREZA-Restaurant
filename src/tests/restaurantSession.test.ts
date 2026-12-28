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
  SELECT_BILL_REQUEST_COLUMNS,
  SELECT_ORDER_BATCH_COLUMNS,
  SELECT_ORDER_ITEM_COLUMNS,
  SELECT_SESSION_COLUMNS,
  SELECT_WAITER_CALL_COLUMNS,
  TABLE_BILL_REQUESTS,
  TABLE_ORDER_BATCHES,
  TABLE_ORDER_ITEMS,
  TABLE_RESTAURANT_SESSIONS,
  TABLE_WAITER_CALLS,
  _clearInFlightSessionLocksForTests,
  addCashierInvoiceItem,
  closeTableInvoiceSession,
  computeInvoiceTotalsFromItems,
  generateSessionIdempotencyKey,
  getSharedInvoice,
  handleBillRequest,
  loadOpenRestaurantSessions,
  parseSharedInvoiceResponse,
  resolveWaiterCall,
  reviewOrderBatch,
} from '../services/restaurantSessionService';
import type {
  LiveSessionItem,
  SessionDbAdapter,
  SessionRpcAdapter,
} from '../services/restaurantSessionService';
import {
  ATOMIC_BIND_ACTIVATE_RPC_NAME,
  SET_TABLE_SERVICE_STATUS_RPC_NAME,
  setRestaurantTableServiceStatus,
} from '../services/tablesService';
import type { TableInfo } from '../types/admin';
import { mapTableRow, normalizeTableServiceStatus } from '../types/database';
import {
  REALTIME_SESSION_TABLES,
  buildMenuChannelName,
  buildRestaurantSessionsChannelName,
  buildSessionChannelName,
  mapSubscribeStatusToHealth,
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
      menuItemId: null,
      itemName: 'برجر',
      quantity: 2,
      unitPrice: 100,
      lineTotal: 200,
      sizeSnapshot: null,
      modifiersSnapshot: [],
      customerNote: '',
      status: 'accepted',
      unavailableReason: null,
      reviewedAt: null,
      createdAt: '2026-12-27T10:00:00Z',
    },
    {
      id: itemB,
      batchId,
      sessionId,
      menuItemId: null,
      itemName: 'عصير',
      quantity: 1,
      unitPrice: 50,
      lineTotal: 50,
      sizeSnapshot: null,
      modifiersSnapshot: [],
      customerNote: '',
      status: 'pending',
      unavailableReason: null,
      reviewedAt: null,
      createdAt: '2026-12-27T10:01:00Z',
    },
    {
      id: '99999999-9999-4999-8999-999999999999',
      batchId,
      sessionId,
      menuItemId: null,
      itemName: 'شوربة',
      quantity: 1,
      unitPrice: 40,
      lineTotal: 40,
      sizeSnapshot: null,
      modifiersSnapshot: [],
      customerNote: '',
      status: 'unavailable',
      unavailableReason: 'نفدت',
      reviewedAt: null,
      createdAt: '2026-12-27T10:02:00Z',
    },
  ];
  const localTotals = computeInvoiceTotalsFromItems(sampleItems);
  assert.equal(localTotals.approvedTotal, 200);
  assert.equal(localTotals.pendingTotal, 50);
  assert.equal(localTotals.grandTotal, 250);
  assert.equal(localTotals.unavailableTotal, 40);

  const serverInvoice = parseSharedInvoiceResponse({
    invoice_id: 'inv-1',
    session_id: sessionId,
    status: 'open',
    currency_code: 'EGP',
    totals: { approved: 10, pending: 0, all: 10 },
    approved_items: [
      {
        id: 'water-1',
        name: 'مياه',
        size: {},
        modifiers: [],
        quantity: 1,
        unit_price: 10,
        line_total: 10,
        note: null,
        created_at: '2026-12-28T05:00:00Z',
      },
    ],
    pending_items: [],
  });
  assert.ok(serverInvoice);
  assert.equal(serverInvoice.approvedTotal, 10);
  assert.equal(serverInvoice.pendingTotal, 0);
  assert.equal(serverInvoice.grandTotal, 10, 'must use DB totals.all without double counting');
  assert.equal(serverInvoice.currency, 'ج.م');
  assert.equal(serverInvoice.approvedItems.length, 1);
  assert.equal(serverInvoice.approvedItems[0].name, 'مياه');
  assert.equal(serverInvoice.approvedItems[0].size, null, 'empty object size must map to null');
  assert.equal(serverInvoice.approvedItems[0].unitPrice, 10);
  assert.equal(serverInvoice.approvedItems[0].lineTotal, 10);
  assert.equal(serverInvoice.pendingItems.length, 0);

  // إضافة طلب عميل معلق: يبقى في pending ولا ينضم إلى المستحق المعتمد
  const mixedInvoice = parseSharedInvoiceResponse({
    invoice_id: 'inv-1',
    session_id: sessionId,
    status: 'open',
    currency_code: 'EGP',
    totals: { approved: 10, pending: 50, all: 60 },
    approved_items: [
      {
        id: 'water-1',
        name: 'مياه',
        size: {},
        modifiers: [],
        quantity: 1,
        unit_price: 10,
        line_total: 10,
        note: null,
        created_at: '2026-12-28T05:00:00Z',
      },
    ],
    pending_items: [
      {
        id: 'juice-1',
        name: 'عصير',
        size: { name: 'كبير' },
        modifiers: [{ name: 'ثلج', price: 0 }],
        quantity: 1,
        unit_price: 50,
        line_total: 50,
        note: 'سكر خفيف',
        created_at: '2026-12-28T05:02:00Z',
      },
    ],
  });
  assert.ok(mixedInvoice);
  assert.equal(mixedInvoice.approvedTotal, 10, 'pending item must NOT enter approvedTotal');
  assert.equal(mixedInvoice.pendingTotal, 50);
  assert.equal(mixedInvoice.grandTotal, 60);
  assert.equal(mixedInvoice.approvedItems.length, 1);
  assert.equal(mixedInvoice.pendingItems.length, 1);
  assert.equal(mixedInvoice.pendingItems[0].size, 'كبير');

  // رفض البنية القديمة غير المطابقة بدل التراجع الصامت لصفر
  assert.equal(
    parseSharedInvoiceResponse({ approved_total: 320, pending_total: 80 }),
    null,
    'must reject non-matching legacy shape instead of defaulting to 0',
  );

  const invRes = await getSharedInvoice(sessionId, {
    skipConfigCheck: true,
    adapter: {
      async callRpc(fn, args) {
        assert.equal(fn, 'get_shared_invoice_v1');
        assert.deepEqual(args, { p_session_id: sessionId });
        return {
          data: {
            invoice_id: 'inv-1',
            session_id: sessionId,
            status: 'open',
            currency_code: 'EGP',
            totals: { approved: 10, pending: 50, all: 60 },
            approved_items: [
              {
                id: 'water-1',
                name: 'مياه',
                size: {},
                modifiers: [],
                quantity: 1,
                unit_price: 10,
                line_total: 10,
                note: null,
                created_at: '2026-12-28T05:00:00Z',
              },
            ],
            pending_items: [],
          },
          error: null,
        };
      },
    },
  });
  assert.equal(invRes.ok, true);
  assert.equal(invRes.data?.approvedTotal, 10);
  assert.equal(invRes.data?.pendingTotal, 50);
  assert.equal(invRes.data?.grandTotal, 60);

  const invFailRes = await getSharedInvoice(sessionId, {
    skipConfigCheck: true,
    adapter: {
      async callRpc() {
        return { data: null, error: { code: '42501', message: 'permission denied' } };
      },
    },
  });
  assert.equal(invFailRes.ok, false, 'RPC failure must never be hidden as zero');
  assert.equal(invFailRes.data, undefined);
  results.push('PASS #5: الفاتورة المشتركة بالبنية الفعلية (مياه 10 + فصل المعلق + رفض التراجع الصامت لصفر)');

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

  // 7. حل استدعاءات الويتر عبر resolve_waiter_call_v1(p_waiter_call_id) فقط ورفض acknowledged ومنع التكرار
  let wcFn = '';
  let wcArgs: Record<string, unknown> = {};
  const wcRes = await resolveWaiterCall(waiterCallId, {
    currentStatus: 'pending',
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
  assert.deepEqual(wcArgs, { p_waiter_call_id: waiterCallId });
  assert.equal('p_resolution_note' in wcArgs, false, 'must NOT send unsupported p_resolution_note');

  let ackCalled = false;
  const ackRes = await resolveWaiterCall(waiterCallId, {
    currentStatus: 'acknowledged',
    skipConfigCheck: true,
    adapter: {
      async callRpc() {
        ackCalled = true;
        return { data: { success: true }, error: null };
      },
    },
  });
  assert.equal(ackRes.ok, false, 'must NOT pretend acknowledged resolution is supported');
  assert.equal(ackRes.errorCode, 'WAITER_CALL_STATUS_UNSUPPORTED');
  assert.equal(ackCalled, false);

  _clearInFlightSessionLocksForTests();
  let releaseWc!: () => void;
  const slowWcAdapter: SessionRpcAdapter = {
    callRpc() {
      return new Promise((resolve) => {
        releaseWc = () => resolve({ data: { success: true }, error: null });
      });
    },
  };
  const wcFirst = resolveWaiterCall(waiterCallId, {
    currentStatus: 'pending',
    skipConfigCheck: true,
    adapter: slowWcAdapter,
  });
  const wcSecond = await resolveWaiterCall(waiterCallId, {
    currentStatus: 'pending',
    skipConfigCheck: true,
    adapter: slowWcAdapter,
  });
  assert.equal(wcSecond.ok, false);
  assert.equal(wcSecond.errorCode, 'DUPLICATE_IN_FLIGHT');
  releaseWc();
  assert.equal((await wcFirst).ok, true);

  const svcCodeForWc = fs.readFileSync(path.resolve('src/services/restaurantSessionService.ts'), 'utf8');
  const ordersCodeForWc = fs.readFileSync(path.resolve('src/components/tabs/OrdersTab.tsx'), 'utf8');
  assert.equal(
    svcCodeForWc.includes('p_resolution_note:'),
    false,
    'must not pass p_resolution_note in RPC payload',
  );
  assert.equal(
    ordersCodeForWc.includes("permissions.canResolveWaiterCalls && c.status === 'pending'"),
    true,
    'OrdersTab must show resolve button only for pending waiter calls',
  );
  results.push('PASS #7: إنهاء استدعاءات الويتر بـ p_waiter_call_id فقط + رفض acknowledged + منع النقر المزدوج');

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

  // 10. أسماء قنوات Realtime الخاصة + أسماء الجداول الصحيحة + حالة الاشتراك + منع localStorage/service_role
  assert.equal(buildMenuChannelName(restId), `restaurant-menu:${restId}`);
  assert.equal(buildRestaurantSessionsChannelName(restId), `restaurant-sessions:${restId}`);
  assert.equal(buildSessionChannelName(sessionId), `restaurant-session:${sessionId}`);
  assert.deepEqual(
    [...REALTIME_SESSION_TABLES].sort(),
    [
      'restaurant_bill_requests',
      'restaurant_order_batches',
      'restaurant_order_items',
      'restaurant_table_sessions',
      'restaurant_waiter_calls',
    ].sort(),
  );
  assert.equal(mapSubscribeStatusToHealth('ch', 'SUBSCRIBED').state, 'connected');
  assert.equal(mapSubscribeStatusToHealth('ch', 'CHANNEL_ERROR').state, 'error');
  assert.equal(mapSubscribeStatusToHealth('ch', 'TIMED_OUT').state, 'timeout');
  assert.equal(mapSubscribeStatusToHealth('ch', 'CLOSED').state, 'disconnected');
  assert.ok(mapSubscribeStatusToHealth('ch', 'CHANNEL_ERROR').message);
  assert.ok(mapSubscribeStatusToHealth('ch', 'TIMED_OUT').message);
  assert.ok(mapSubscribeStatusToHealth('ch', 'CLOSED').message);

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
  results.push('PASS #10: قنوات Realtime الخاصة + الجداول الخمسة الفعلية + معالجة أخطاء الاشتراك + ثبات مسار ربط QR');

  // 11. التحقق الصارم من أسماء الجداول والأعمدة الفعلية لمخطط Supabase DEV
  assert.equal(TABLE_RESTAURANT_SESSIONS, 'restaurant_table_sessions');
  assert.equal(TABLE_WAITER_CALLS, 'restaurant_waiter_calls');
  assert.equal(TABLE_ORDER_BATCHES, 'restaurant_order_batches');
  assert.equal(TABLE_ORDER_ITEMS, 'restaurant_order_items');
  assert.equal(TABLE_BILL_REQUESTS, 'restaurant_bill_requests');

  const splitCols = (s: string) => s.split(',').map((c) => c.trim()).filter(Boolean);
  assert.equal(splitCols(SELECT_SESSION_COLUMNS).includes('created_at'), false, 'no created_at on sessions');
  assert.equal(splitCols(SELECT_WAITER_CALL_COLUMNS).includes('table_id'), false, 'no table_id on waiter calls');
  assert.equal(splitCols(SELECT_ORDER_BATCH_COLUMNS).includes('batch_number'), false, 'no batch_number on batches');
  assert.equal(splitCols(SELECT_ORDER_BATCH_COLUMNS).includes('source_label'), false, 'no source_label on batches');
  assert.equal(splitCols(SELECT_ORDER_BATCH_COLUMNS).includes('created_at'), false, 'no created_at on batches');
  assert.equal(splitCols(SELECT_ORDER_BATCH_COLUMNS).includes('submitted_at'), true, 'must select submitted_at');
  assert.equal(splitCols(SELECT_ORDER_ITEM_COLUMNS).includes('item_name_snapshot'), true);
  assert.equal(splitCols(SELECT_ORDER_ITEM_COLUMNS).includes('unit_price_snapshot'), true);
  assert.equal(splitCols(SELECT_ORDER_ITEM_COLUMNS).includes('line_total_snapshot'), true);
  assert.equal(splitCols(SELECT_ORDER_ITEM_COLUMNS).includes('customer_note'), true);
  assert.equal(splitCols(SELECT_ORDER_ITEM_COLUMNS).includes('item_name'), false);
  assert.equal(splitCols(SELECT_ORDER_ITEM_COLUMNS).includes('unit_price'), false);
  assert.equal(splitCols(SELECT_ORDER_ITEM_COLUMNS).includes('is_manual_item'), false);
  assert.equal(splitCols(SELECT_BILL_REQUEST_COLUMNS).includes('table_id'), false, 'no table_id on bill requests');
  assert.equal(splitCols(SELECT_BILL_REQUEST_COLUMNS).includes('created_at'), false, 'no created_at on bill requests');
  assert.equal(splitCols(SELECT_BILL_REQUEST_COLUMNS).includes('requested_at'), true, 'must select requested_at');

  // فحص ثابت لخلو الخدمات والـ Hooks من أي اسم جدول قديم
  const legacyTableRegex = /\b(table_sessions|waiter_calls|order_batches|order_batch_items|bill_requests|restaurant_invoice_items)\b/;
  assert.equal(legacyTableRegex.test(sessionSvcSrc), false, 'no legacy table names in restaurantSessionService');
  assert.equal(legacyTableRegex.test(realtimeHookSrc), false, 'no legacy table names in useRestaurantRealtime');
  results.push('PASS #11: مطابقة جميع أسماء الجداول الخمسة وقوائم الأعمدة الفعلية وغياب الأسماء القديمة');

  // 12. اختبار تحميل الجلسات الكامل (الربط عبر session_id، الترتيب عبر submitted_at/requested_at، أعمدة snapshot، عزل المطاعم)
  const otherRestId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const tableTwoId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const closedSessionId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const emptyOpenSessionId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const foreignSessionId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const batchLateId = 'f1111111-1111-4111-8111-111111111111';
  const batchEarlyId = 'f2222222-2222-4222-8222-222222222222';
  const invoiceId = 'f3333333-3333-4333-8333-333333333333';

  const testTables: TableInfo[] = [
    {
      id: tableId,
      number: '1',
      name: 'الداخلية 1',
      seats: 4,
      sortOrder: 1,
      isActive: true,
      serviceStatus: 'open',
      status: 'available',
      qrCardId: null,
    },
    {
      id: tableTwoId,
      number: '2',
      name: 'التراس 2',
      seats: 6,
      sortOrder: 2,
      isActive: true,
      serviceStatus: 'open',
      status: 'available',
      qrCardId: null,
    },
  ];

  const rpcInvoicesRequested: string[] = [];
  const fullDbAdapter: SessionDbAdapter = {
    async selectSessions(rid) {
      assert.equal(rid, restId);
      return {
        data: [
          {
            id: sessionId,
            restaurant_id: restId,
            table_id: tableId,
            status: 'open',
            opened_at: '2026-12-27T12:00:00Z',
            closed_at: null,
          },
          {
            id: emptyOpenSessionId,
            restaurant_id: restId,
            table_id: tableTwoId,
            status: 'open',
            opened_at: '2026-12-27T12:15:00Z',
            closed_at: null,
          },
          {
            id: closedSessionId,
            restaurant_id: restId,
            table_id: tableTwoId,
            status: 'closed',
            opened_at: '2026-12-27T10:00:00Z',
            closed_at: '2026-12-27T11:30:00Z',
          },
          // جلسة مطعم آخر يجب تجاهلها بالكامل
          {
            id: foreignSessionId,
            restaurant_id: otherRestId,
            table_id: tableId,
            status: 'open',
            opened_at: '2026-12-27T12:20:00Z',
            closed_at: null,
          },
        ],
        error: null,
      };
    },
    async selectWaiterCalls(rid) {
      assert.equal(rid, restId);
      return {
        data: [
          {
            id: waiterCallId,
            session_id: sessionId,
            restaurant_id: restId,
            reason: 'طلب مناديل',
            note: 'بسرعة',
            status: 'pending',
            created_at: '2026-12-27T12:05:00Z',
            resolved_at: null,
          },
          // استدعاء غير مرتبط بجلسة محمّلة
          {
            id: 'f4444444-4444-4444-8444-444444444444',
            session_id: null,
            restaurant_id: restId,
            reason: 'استدعاء عام',
            note: '',
            status: 'pending',
            created_at: '2026-12-27T12:06:00Z',
            resolved_at: null,
          },
          // استدعاء لمطعم آخر يجب تجاهله
          {
            id: 'f5555555-5555-4555-8555-555555555555',
            session_id: foreignSessionId,
            restaurant_id: otherRestId,
            reason: 'تسريب',
            note: '',
            status: 'pending',
            created_at: '2026-12-27T12:07:00Z',
            resolved_at: null,
          },
        ],
        error: null,
      };
    },
    async selectOrderBatches(rid, sids) {
      assert.equal(rid, restId);
      assert.equal(sids.includes(foreignSessionId), false, 'must not query foreign sessions');
      return {
        data: [
          // نُعيد المتأخرة أولًا للتحقق من إعادة الترتيب الزمني عبر submitted_at
          {
            id: batchLateId,
            session_id: sessionId,
            invoice_id: invoiceId,
            restaurant_id: restId,
            status: 'pending',
            submitted_at: '2026-12-27T12:12:00Z',
            reviewed_at: null,
          },
          {
            id: batchEarlyId,
            session_id: sessionId,
            invoice_id: invoiceId,
            restaurant_id: restId,
            status: 'reviewed',
            submitted_at: '2026-12-27T12:02:00Z',
            reviewed_at: '2026-12-27T12:03:00Z',
          },
        ],
        error: null,
      };
    },
    async selectOrderItems(rid, sids) {
      assert.equal(rid, restId);
      assert.equal(sids.includes(foreignSessionId), false);
      return {
        data: [
          {
            id: itemA,
            batch_id: batchEarlyId,
            session_id: sessionId,
            restaurant_id: restId,
            menu_item_id: 'f6666666-6666-4666-8666-666666666666',
            item_name_snapshot: 'كفتة مشوية',
            size_snapshot: 'كبير',
            modifiers_snapshot: [{ name: 'طحينة', price: 10 }],
            quantity: 2,
            unit_price_snapshot: 120,
            line_total_snapshot: 240,
            status: 'accepted',
            unavailable_reason: null,
            reviewed_at: '2026-12-27T12:03:00Z',
            created_at: '2026-12-27T12:02:00Z',
            customer_note: 'بدون بصل',
          },
          {
            id: itemB,
            batch_id: batchLateId,
            session_id: sessionId,
            restaurant_id: restId,
            menu_item_id: null,
            item_name_snapshot: 'ليمون بالنعناع',
            size_snapshot: null,
            modifiers_snapshot: [],
            quantity: 1,
            unit_price_snapshot: 45,
            line_total_snapshot: 45,
            status: 'pending',
            unavailable_reason: null,
            reviewed_at: null,
            created_at: '2026-12-27T12:12:00Z',
            customer_note: 'سكر خفيف',
          },
        ],
        error: null,
      };
    },
    async selectBillRequests(rid, sids) {
      assert.equal(rid, restId);
      assert.equal(sids.includes(foreignSessionId), false);
      return {
        data: [
          {
            id: billReqId,
            session_id: sessionId,
            restaurant_id: restId,
            status: 'pending',
            requested_at: '2026-12-27T12:20:00Z',
            handled_at: null,
            note: 'دفع بالبطاقة',
          },
          {
            id: 'f7777777-7777-4777-8777-777777777777',
            session_id: sessionId,
            restaurant_id: restId,
            status: 'acknowledged',
            requested_at: '2026-12-27T12:10:00Z',
            handled_at: null,
            note: 'طلب سابق',
          },
        ],
        error: null,
      };
    },
  };

  const snapRes = await loadOpenRestaurantSessions(restId, testTables, {
    skipConfigCheck: true,
    db: fullDbAdapter,
    rpc: {
      async callRpc(fn, args) {
        assert.equal(fn, 'get_shared_invoice_v1');
        rpcInvoicesRequested.push(String(args.p_session_id));
        if (args.p_session_id === sessionId) {
          return {
            data: {
              invoice_id: invoiceId,
              session_id: sessionId,
              status: 'open',
              currency_code: 'EGP',
              totals: { approved: 250, pending: 45, all: 295 },
              approved_items: [
                {
                  id: itemA,
                  name: 'كفتة مشوية',
                  size: { name: 'كبير' },
                  modifiers: [{ name: 'طحينة', price: 10 }],
                  quantity: 2,
                  unit_price: 120,
                  line_total: 240,
                  note: 'بدون بصل',
                  created_at: '2026-12-27T12:02:00Z',
                },
                {
                  id: 'cashier-water-1',
                  name: 'مياه',
                  size: {},
                  modifiers: [],
                  quantity: 1,
                  unit_price: 10,
                  line_total: 10,
                  note: null,
                  created_at: '2026-12-27T12:04:00Z',
                },
              ],
              pending_items: [
                {
                  id: itemB,
                  name: 'ليمون بالنعناع',
                  size: {},
                  modifiers: [],
                  quantity: 1,
                  unit_price: 45,
                  line_total: 45,
                  note: 'سكر خفيف',
                  created_at: '2026-12-27T12:12:00Z',
                },
              ],
            },
            error: null,
          };
        }
        return {
          data: {
            invoice_id: null,
            session_id: args.p_session_id,
            status: 'open',
            currency_code: 'EGP',
            totals: { approved: 0, pending: 0, all: 0 },
            approved_items: [],
            pending_items: [],
          },
          error: null,
        };
      },
    },
  });
  assert.equal(snapRes.ok, true);
  assert.equal(snapRes.data?.openSessions.length, 2, '2 open sessions (foreign excluded)');
  assert.equal(snapRes.data?.closedSessions.length, 1, '1 closed session');
  assert.equal(snapRes.data?.waiterCalls.length, 2, 'foreign waiter call excluded');

  // استدعاء الويتر مرتبط بطاولة 1 عبر session_id
  const linkedWc = snapRes.data?.waiterCalls.find((w) => w.id === waiterCallId);
  assert.equal(linkedWc?.tableId, tableId);
  assert.equal(linkedWc?.tableNumber, '1');
  assert.equal(linkedWc?.tableName, 'الداخلية 1');
  // الاستدعاء غير المرتبط لا يُنسب إلى طاولة أخرى
  const unlinkedWc = snapRes.data?.waiterCalls.find((w) => w.sessionId === null);
  assert.equal(unlinkedWc?.tableId, null);
  assert.equal(unlinkedWc?.tableNumber, '—');

  const mainSession = snapRes.data?.openSessions.find((s) => s.id === sessionId);
  assert.ok(mainSession);
  // ترتيب الدفعات زمنيًا عبر submitted_at مع ترتيب محلي للعرض
  assert.equal(mainSession.batches.length, 2);
  assert.equal(mainSession.batches[0].id, batchEarlyId);
  assert.equal(mainSession.batches[0].displayOrder, 1);
  assert.equal(mainSession.batches[1].id, batchLateId);
  assert.equal(mainSession.batches[1].displayOrder, 2);
  // قراءة أعمدة snapshot الصحيحة
  assert.equal(mainSession.batches[0].items[0].itemName, 'كفتة مشوية');
  assert.equal(mainSession.batches[0].items[0].unitPrice, 120);
  assert.equal(mainSession.batches[0].items[0].lineTotal, 240);
  assert.equal(mainSession.batches[0].items[0].customerNote, 'بدون بصل');
  assert.equal(mainSession.batches[1].items[0].itemName, 'ليمون بالنعناع');
  assert.equal(mainSession.batches[1].items[0].customerNote, 'سكر خفيف');
  // طلبات الفاتورة مرتبطة بالطاولة عبر session_id ومرتبة حسب requested_at من الأحدث للأقدم
  assert.equal(mainSession.billRequests.length, 2);
  assert.equal(mainSession.billRequests[0].id, billReqId);
  assert.equal(mainSession.billRequests[0].tableId, tableId);
  assert.equal(mainSession.billRequests[0].requestedAt, '2026-12-27T12:20:00Z');
  // الفاتورة المشتركة تتضمن بند الكاشير (مياه 10 ج.م) وبنود العميل المعتمدة دون تكرار أو جمع مزدوج
  assert.equal(mainSession.sharedInvoiceError, null);
  assert.ok(mainSession.sharedInvoice);
  assert.equal(mainSession.sharedInvoice.approvedTotal, 250);
  assert.equal(mainSession.sharedInvoice.pendingTotal, 45);
  assert.equal(mainSession.sharedInvoice.grandTotal, 295);
  assert.equal(mainSession.sharedInvoice.approvedItems.length, 2);
  assert.equal(mainSession.sharedInvoice.approvedItems[1].name, 'مياه');
  assert.equal(mainSession.sharedInvoice.approvedItems[1].lineTotal, 10);
  assert.equal(mainSession.sharedInvoice.pendingItems.length, 1);
  assert.deepEqual(rpcInvoicesRequested.sort(), [emptyOpenSessionId, sessionId].sort());

  // جلسة مفتوحة بلا طلبات
  const emptySession = snapRes.data?.openSessions.find((s) => s.id === emptyOpenSessionId);
  assert.ok(emptySession);
  assert.equal(emptySession.batches.length, 0);
  assert.equal(emptySession.billRequests.length, 0);
  assert.ok(emptySession.sharedInvoice);
  assert.equal(emptySession.sharedInvoice.grandTotal, 0);

  // عند فشل get_shared_invoice_v1 لجلسة مفتوحة: يظهر خطأ صريح ولا يُعرض صفر مضلل
  const invErrSnap = await loadOpenRestaurantSessions(restId, testTables, {
    skipConfigCheck: true,
    db: fullDbAdapter,
    rpc: {
      async callRpc() {
        return { data: null, error: { code: '50000', message: 'invoice rpc failed' } };
      },
    },
  });
  assert.equal(invErrSnap.ok, true);
  const failedSession = invErrSnap.data?.openSessions.find((s) => s.id === sessionId);
  assert.ok(failedSession);
  assert.equal(failedSession.sharedInvoice, null, 'must NOT substitute 0 on RPC failure');
  assert.ok(failedSession.sharedInvoiceError, 'must expose clear invoice error message');
  results.push('PASS #12: تحميل الجلسات الكامل + ظهور بند الكاشير في الفاتورة + إظهار الخطأ عند فشل get_shared_invoice_v1');

  // 13. مطعم بلا جلسات لا ينفذ استعلامات الدفعات/البنود/طلبات الفاتورة
  let unnecessaryCalled = false;
  const emptyRestRes = await loadOpenRestaurantSessions(restId, testTables, {
    skipConfigCheck: true,
    db: {
      async selectSessions() {
        return { data: [], error: null };
      },
      async selectWaiterCalls() {
        return { data: [], error: null };
      },
      async selectOrderBatches() {
        unnecessaryCalled = true;
        return { data: [], error: null };
      },
      async selectOrderItems() {
        unnecessaryCalled = true;
        return { data: [], error: null };
      },
      async selectBillRequests() {
        unnecessaryCalled = true;
        return { data: [], error: null };
      },
    },
  });
  assert.equal(emptyRestRes.ok, true);
  assert.equal(emptyRestRes.data?.openSessions.length, 0);
  assert.equal(emptyRestRes.data?.closedSessions.length, 0);
  assert.equal(emptyRestRes.data?.waiterCalls.length, 0);
  assert.equal(unnecessaryCalled, false, 'must skip child queries when restaurant has zero sessions');
  results.push('PASS #13: مطعم بلا جلسات يعود بقوائم فارغة دون استعلامات غير ضرورية');

  // 14. فشل RLS أو الشبكة في أي استعلام أساسي يُفشل التحميل بالكامل دون تسريب بيانات جزئية
  const rlsErr = { code: '42501', message: 'permission denied' };
  const failingKeys: Array<keyof SessionDbAdapter> = [
    'selectSessions',
    'selectWaiterCalls',
    'selectOrderBatches',
    'selectOrderItems',
    'selectBillRequests',
  ];
  for (const key of failingKeys) {
    const failRes = await loadOpenRestaurantSessions(restId, testTables, {
      skipConfigCheck: true,
      db: {
        ...fullDbAdapter,
        [key]: async () => ({ data: null, error: rlsErr }),
      },
      rpc: {
        async callRpc() {
          return {
            data: {
              invoice_id: null,
              session_id: sessionId,
              status: 'open',
              currency_code: 'EGP',
              totals: { approved: 0, pending: 0, all: 0 },
              approved_items: [],
              pending_items: [],
            },
            error: null,
          };
        },
      },
    });
    assert.equal(failRes.ok, false, `must fail closed when ${key} returns RLS error`);
    assert.equal(failRes.data, undefined, `must not leak partial data when ${key} fails`);
  }
  results.push('PASS #14: فشل مغلق (Fail closed) عند خطأ RLS في أي استعلام من الاستعلامات الخمسة الأساسية');

  for (const line of results) console.log(line);
  console.log(`SUMMARY: ${results.length}/${results.length} passed`);
}

runRestaurantSessionTests().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
