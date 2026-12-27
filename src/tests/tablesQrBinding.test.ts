import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ATOMIC_BIND_ACTIVATE_RPC_NAME,
  BIND_RPC_ERROR_MESSAGES,
  _clearInFlightBindLocksForTests,
  bindAndActivateRestaurantTableCard,
  buildBindRequestFingerprint,
  createRestaurantTable,
  generateBindIdempotencyKey,
  translateBindRpcError,
} from '../services/tablesService';
import type { TableQrRpcAdapter } from '../services/tablesService';
import type { TableInfo } from '../types/admin';

async function runTablesQrBindingTests(): Promise<void> {
  const results: string[] = [];
  const restId = '11111111-1111-4111-8111-111111111111';
  const cardUuid = '550e8400-e29b-41d4-a716-446655440000';
  const existingEmptyTableId = '22222222-2222-4222-8222-222222222222';
  const existingLinkedTableId = '33333333-3333-4333-8333-333333333333';
  const newTableId = '44444444-4444-4444-8444-444444444444';
  const hexToken64 = 'f0e1d2c3'.repeat(8);
  const fullQrUrl = `https://qreza.app/q?token=${hexToken64}`;

  const existingTables: TableInfo[] = [
    {
      id: existingEmptyTableId,
      number: '10',
      name: 'طاولة التراس',
      seats: 6,
      sortOrder: 3,
      isActive: true,
      status: 'available',
      qrCardId: null,
    },
    {
      id: existingLinkedTableId,
      number: '11',
      name: 'طاولة VIP',
      seats: 4,
      sortOrder: 4,
      isActive: true,
      status: 'available',
      qrCardId: cardUuid,
    },
  ];

  // التأكد من اسم RPC الذرية المنشورة بالضبط
  assert.equal(
    ATOMIC_BIND_ACTIVATE_RPC_NAME,
    'bind_and_activate_restaurant_table_qr_v1',
    'ATOMIC_BIND_ACTIVATE_RPC_NAME must match published Supabase RPC',
  );

  // 1. إضافة طاولة جديدة ببطاقة QR صالحة + مطابقة المعاملات التسعة حرفيًا
  let capturedFn = '';
  let capturedArgs: Record<string, unknown> = {};
  let callCount = 0;
  const key1 = generateBindIdempotencyKey();
  const successNewAdapter: TableQrRpcAdapter = {
    async callRpc(fnName, args) {
      callCount += 1;
      capturedFn = fnName;
      capturedArgs = args;
      return {
        data: {
          success: true,
          table_id: newTableId,
          restaurant_id: restId,
          qr_card_id: cardUuid,
          card_status: 'active',
          activated_at: '2026-12-26T12:00:00Z',
          idempotency_key: String(args.p_idempotency_key),
        },
        error: null,
      };
    },
  };

  const r1 = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '5',
      tableName: 'طاولة الحديقة',
      seats: 4,
      sortOrder: 5,
      isActive: true,
      qrPayload: fullQrUrl,
      idempotencyKey: key1,
    },
    { adapter: successNewAdapter, skipConfigCheck: true },
  );
  assert.equal(callCount, 1, 'RPC called exactly once');
  assert.equal(capturedFn, 'bind_and_activate_restaurant_table_qr_v1');
  assert.deepEqual(
    Object.keys(capturedArgs).sort(),
    [
      'p_idempotency_key',
      'p_is_active',
      'p_qr_payload',
      'p_restaurant_id',
      'p_seats',
      'p_sort_order',
      'p_table_id',
      'p_table_name',
      'p_table_number',
    ].sort(),
    'exact 9 RPC arguments with no p_qr_card_id',
  );
  assert.equal(capturedArgs.p_qr_payload, fullQrUrl);
  assert.equal(capturedArgs.p_restaurant_id, restId);
  assert.equal(capturedArgs.p_idempotency_key, key1);
  assert.equal(capturedArgs.p_table_id, null);
  assert.equal(capturedArgs.p_table_number, '5');
  assert.equal(capturedArgs.p_table_name, 'طاولة الحديقة');
  assert.equal(capturedArgs.p_seats, 4);
  assert.equal(capturedArgs.p_sort_order, 5);
  assert.equal(capturedArgs.p_is_active, true);
  assert.equal(r1.ok, true);
  assert.equal(r1.data?.success, true);
  assert.equal(r1.data?.tableId, newTableId);
  assert.equal(r1.data?.qrCardId, cardUuid);
  assert.equal(r1.data?.cardStatus, 'active');
  assert.equal(r1.data?.idempotencyKey, key1);
  results.push('PASS #1: إضافة طاولة جديدة ببطاقة QR صالحة ومطابقة المعاملات التسعة حرفيًا');

  // 2. ربط بطاقة بطاولة موجودة فارغة: p_table_id مُرسَل و p_table_number = null دون تغيير بيانات الطاولة
  capturedArgs = {};
  const key2 = generateBindIdempotencyKey();
  const r2 = await bindAndActivateRestaurantTableCard(
    restId,
    {
      editingTableId: existingEmptyTableId,
      tableNumber: '999', // يجب تجاهله وإرسال null
      tableName: 'اسم معدّل يجب تجاهله',
      seats: 12,
      sortOrder: 99,
      isActive: false,
      qrPayload: hexToken64,
      idempotencyKey: key2,
      existingTables,
    },
    { adapter: successNewAdapter, skipConfigCheck: true },
  );
  assert.equal(r2.ok, true);
  assert.equal(capturedArgs.p_table_id, existingEmptyTableId);
  assert.equal(capturedArgs.p_table_number, null, 'p_table_number must be null for existing table');
  assert.equal(capturedArgs.p_table_name, 'طاولة التراس', 'keeps existing table_name');
  assert.equal(capturedArgs.p_seats, 6, 'keeps existing seats');
  assert.equal(capturedArgs.p_sort_order, 3, 'keeps existing sort_order');
  assert.equal(capturedArgs.p_is_active, true, 'keeps existing is_active');
  assert.equal(capturedArgs.p_qr_payload, hexToken64, 'passes raw QR payload verbatim');
  results.push('PASS #2: ربط بطاقة بطاولة موجودة فارغة مع p_table_number=null وحفظ بياناتها دون تغيير');

  // helper لاختبار أكواد الأخطاء
  const makeErrorAdapter = (code: string): TableQrRpcAdapter => ({
    async callRpc() {
      return { data: null, error: { code: 'P0001', message: code } };
    },
  });

  // 3. رفض بطاقة غير موجودة
  const r3 = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '6',
      tableName: 'طاولة 6',
      seats: 4,
      qrPayload: hexToken64,
      idempotencyKey: generateBindIdempotencyKey(),
    },
    { adapter: makeErrorAdapter('qr_card_not_found'), skipConfigCheck: true },
  );
  assert.equal(r3.ok, false);
  assert.equal(r3.errorCode, 'qr_card_not_found');
  assert.equal(r3.message, BIND_RPC_ERROR_MESSAGES.qr_card_not_found);
  results.push('PASS #3: رفض بطاقة غير موجودة (qr_card_not_found)');

  // 4. رفض بطاقة من خدمة أخرى
  const r4 = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '6',
      tableName: 'طاولة 6',
      seats: 4,
      qrPayload: hexToken64,
      idempotencyKey: generateBindIdempotencyKey(),
    },
    { adapter: makeErrorAdapter('qr_card_service_mismatch'), skipConfigCheck: true },
  );
  assert.equal(r4.ok, false);
  assert.equal(r4.errorCode, 'qr_card_service_mismatch');
  assert.equal(r4.message, BIND_RPC_ERROR_MESSAGES.qr_card_service_mismatch);
  results.push('PASS #4: رفض بطاقة من خدمة أخرى (qr_card_service_mismatch)');

  // 5. رفض بطاقة مستخدمة أو غير متاحة
  const r5 = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '6',
      tableName: 'طاولة 6',
      seats: 4,
      qrPayload: hexToken64,
      idempotencyKey: generateBindIdempotencyKey(),
    },
    { adapter: makeErrorAdapter('qr_card_not_available'), skipConfigCheck: true },
  );
  assert.equal(r5.ok, false);
  assert.equal(r5.errorCode, 'qr_card_not_available');
  assert.equal(r5.message, BIND_RPC_ERROR_MESSAGES.qr_card_not_available);
  results.push('PASS #5: رفض بطاقة مستخدمة أو غير متاحة (qr_card_not_available)');

  // 6. رفض ربط بطاقة مرتبطة بطاولة أخرى
  const r6 = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '7',
      tableName: 'طاولة 7',
      seats: 4,
      qrPayload: hexToken64,
      idempotencyKey: generateBindIdempotencyKey(),
    },
    { adapter: makeErrorAdapter('qr_card_already_assigned'), skipConfigCheck: true },
  );
  assert.equal(r6.ok, false);
  assert.equal(r6.errorCode, 'qr_card_already_assigned');
  assert.equal(r6.message, BIND_RPC_ERROR_MESSAGES.qr_card_already_assigned);
  results.push('PASS #6: رفض ربط بطاقة مرتبطة بطاولة أخرى (qr_card_already_assigned)');

  // 7. رفض ربط بطاقة بطاولة مرتبطة مسبقًا (من الواجهة ومن RPC)
  let linkedRpcCalled = false;
  const spyAdapter: TableQrRpcAdapter = {
    async callRpc() {
      linkedRpcCalled = true;
      return { data: null, error: null };
    },
  };
  const r7Client = await bindAndActivateRestaurantTableCard(
    restId,
    {
      editingTableId: existingLinkedTableId,
      seats: 4,
      qrPayload: hexToken64,
      idempotencyKey: generateBindIdempotencyKey(),
      existingTables,
    },
    { adapter: spyAdapter, skipConfigCheck: true },
  );
  assert.equal(r7Client.ok, false);
  assert.equal(r7Client.errorCode, 'restaurant_table_already_has_qr_card');
  assert.equal(linkedRpcCalled, false, 'must block replacing QR on already linked table');

  const r7Server = await bindAndActivateRestaurantTableCard(
    restId,
    {
      editingTableId: existingEmptyTableId,
      seats: 4,
      qrPayload: hexToken64,
      idempotencyKey: generateBindIdempotencyKey(),
    },
    { adapter: makeErrorAdapter('restaurant_table_already_has_qr_card'), skipConfigCheck: true },
  );
  assert.equal(r7Server.ok, false);
  assert.equal(r7Server.errorCode, 'restaurant_table_already_has_qr_card');
  results.push('PASS #7: رفض ربط بطاقة بطاولة مرتبطة مسبقًا (restaurant_table_already_has_qr_card)');

  // 8. منع النقر المزدوج المتزامن
  _clearInFlightBindLocksForTests();
  let resolveSlow!: () => void;
  const slowKey = generateBindIdempotencyKey();
  const slowAdapter: TableQrRpcAdapter = {
    callRpc(_fn, args) {
      return new Promise((resolve) => {
        resolveSlow = () =>
          resolve({
            data: {
              success: true,
              table_id: newTableId,
              restaurant_id: restId,
              qr_card_id: cardUuid,
              card_status: 'active',
              activated_at: '2026-12-26T12:05:00Z',
              idempotency_key: String(args.p_idempotency_key),
            },
            error: null,
          });
      });
    },
  };
  const firstCall = bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '8',
      tableName: 'طاولة 8',
      seats: 4,
      qrPayload: hexToken64,
      idempotencyKey: slowKey,
    },
    { adapter: slowAdapter, skipConfigCheck: true },
  );
  const secondCall = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '8',
      tableName: 'طاولة 8',
      seats: 4,
      qrPayload: hexToken64,
      idempotencyKey: slowKey,
    },
    { adapter: slowAdapter, skipConfigCheck: true },
  );
  assert.equal(secondCall.ok, false);
  assert.equal(secondCall.errorCode, 'DUPLICATE_IN_FLIGHT');
  resolveSlow();
  const firstRes = await firstCall;
  assert.equal(firstRes.ok, true);
  assert.equal(firstRes.data?.cardStatus, 'active');
  results.push('PASS #8: منع النقر المزدوج المتزامن (DUPLICATE_IN_FLIGHT)');

  // 9. إعادة المحاولة بنفس idempotency key بعد انقطاع الشبكة + تغيير البصمة عند تغيير الطلب
  const retryKey = generateBindIdempotencyKey();
  const sentKeys: string[] = [];
  let attempt = 0;
  const flakyAdapter: TableQrRpcAdapter = {
    async callRpc(_fn, args) {
      attempt += 1;
      sentKeys.push(String(args.p_idempotency_key));
      if (attempt === 1) {
        return { data: null, error: { message: 'Failed to fetch' } };
      }
      return {
        data: {
          success: true,
          table_id: newTableId,
          restaurant_id: restId,
          qr_card_id: cardUuid,
          card_status: 'active',
          activated_at: '2026-12-26T12:10:00Z',
          idempotency_key: String(args.p_idempotency_key),
        },
        error: null,
      };
    },
  };
  const r9Fail = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '9',
      tableName: 'طاولة 9',
      seats: 4,
      qrPayload: hexToken64,
      idempotencyKey: retryKey,
    },
    { adapter: flakyAdapter, skipConfigCheck: true },
  );
  assert.equal(r9Fail.ok, false);
  assert.equal(r9Fail.isAmbiguousNetworkError, true, 'network disconnect flagged ambiguous');

  const r9Retry = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '9',
      tableName: 'طاولة 9',
      seats: 4,
      qrPayload: hexToken64,
      idempotencyKey: retryKey,
    },
    { adapter: flakyAdapter, skipConfigCheck: true },
  );
  assert.equal(r9Retry.ok, true);
  assert.deepEqual(sentKeys, [retryKey, retryKey], 'reused exact same idempotency_key');

  const fpA = buildBindRequestFingerprint({
    restaurantId: restId,
    tableId: null,
    tableNumber: '9',
    tableName: 'طاولة 9',
    seats: 4,
    sortOrder: 1,
    isActive: true,
    qrPayload: hexToken64,
  });
  const fpB = buildBindRequestFingerprint({
    restaurantId: restId,
    tableId: null,
    tableNumber: '10',
    tableName: 'طاولة 9',
    seats: 4,
    sortOrder: 1,
    isActive: true,
    qrPayload: hexToken64,
  });
  assert.notEqual(fpA, fpB, 'changed request produces a different fingerprint');
  results.push('PASS #9: إعادة المحاولة بنفس idempotency key عند انقطاع الشبكة وتوليد بصمة مختلفة عند تغيّر الطلب');

  // 10. تعديل بيانات طاولة دون تغيير QR (التحقق الثابت من عدم لمس qr_card_id)
  const tablesServiceSrc = fs.readFileSync(path.resolve('src/services/tablesService.ts'), 'utf8');
  const updateFnSlice = tablesServiceSrc.slice(
    tablesServiceSrc.indexOf('export async function updateRestaurantTable'),
    tablesServiceSrc.indexOf('export async function setTableArchivedState'),
  );
  assert.equal(
    updateFnSlice.includes('patch.qr_card_id'),
    false,
    'updateRestaurantTable must never mutate qr_card_id',
  );
  assert.equal(
    updateFnSlice.includes("from('qr_cards')"),
    false,
    'updateRestaurantTable must never touch qr_cards',
  );
  results.push('PASS #10: تعديل بيانات طاولة دون تغيير QR (لا يلمس qr_card_id أو qr_cards)');

  // 11. عدم حدوث INSERT أو UPDATE منفصل لربط البطاقة خارج RPC + عدم استدعاء RPC التحقق القديمة من الواجهة
  const r11Direct = await createRestaurantTable(restId, {
    tableNumber: '12',
    tableName: 'طاولة 12',
    seats: 4,
    qrPayload: hexToken64,
  });
  assert.equal(r11Direct.ok, false);
  assert.equal(r11Direct.errorCode, 'UNSAFE_QR_BIND_BLOCKED');

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const tabSrc = fs.readFileSync(path.resolve('src/components/tabs/TablesTab.tsx'), 'utf8');
  for (const [label, src] of [
    ['App.tsx', appSrc],
    ['TablesTab.tsx', tabSrc],
    ['tablesService.ts', tablesServiceSrc],
  ] as const) {
    assert.equal(
      src.includes("from('qr_cards')"),
      false,
      `${label} must not directly query/update qr_cards`,
    );
    assert.equal(
      src.includes("from('card_activations')"),
      false,
      `${label} must not use card_activations`,
    );
  }
  assert.equal(
    appSrc.includes('validateRestaurantTableQrScan'),
    false,
    'App.tsx must not invoke deprecated validation RPC',
  );
  assert.equal(
    appSrc.includes('createRestaurantTable'),
    false,
    'App.tsx must not insert tables outside atomic RPC',
  );
  assert.equal(
    tabSrc.includes('onValidateQrScan'),
    false,
    'TablesTab.tsx must not require deprecated validation RPC',
  );

  // تحقق إضافي: جميع أكواد الأخطاء الـ 13 مترجمة بوضوح + منع نجاح كاذب عند success !== true
  const all13Codes = [
    'authentication_required',
    'restaurant_access_denied',
    'restaurant_not_found',
    'restaurant_not_eligible_for_table_qr_binding',
    'restaurant_service_not_active_or_invalid',
    'invalid_qr_payload',
    'qr_card_not_found',
    'qr_card_service_mismatch',
    'qr_card_not_available',
    'qr_card_already_assigned',
    'restaurant_table_already_has_qr_card',
    'restaurant_table_not_found_or_archived',
    'idempotency_key_reused_with_different_request',
  ];
  for (const code of all13Codes) {
    const t = translateBindRpcError({ message: code });
    assert.equal(t.code, code, `error code ${code} must be recognized`);
    assert.ok(t.message.trim().length > 10, `error code ${code} must have Arabic message`);
  }

  const falseSuccessAdapter: TableQrRpcAdapter = {
    async callRpc() {
      return {
        data: {
          success: false,
          table_id: newTableId,
          restaurant_id: restId,
          qr_card_id: cardUuid,
          card_status: 'active',
          activated_at: '2026-12-26T12:15:00Z',
        },
        error: null,
      };
    },
  };
  const rFalseSuccess = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '13',
      tableName: 'طاولة 13',
      seats: 4,
      qrPayload: hexToken64,
      idempotencyKey: generateBindIdempotencyKey(),
    },
    { adapter: falseSuccessAdapter, skipConfigCheck: true },
  );
  assert.equal(rFalseSuccess.ok, false, 'must reject when data.success !== true');
  results.push('PASS #11: عدم وجود INSERT/UPDATE مباشر أو card_activations أو RPC التحقق القديمة + تحقق جميع الأكواد الـ 13');

  for (const line of results) console.log(line);
  console.log(`SUMMARY: ${results.length}/${results.length} passed`);
}

runTablesQrBindingTests().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
