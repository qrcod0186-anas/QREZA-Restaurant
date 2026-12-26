import {
  ATOMIC_BIND_ACTIVATE_RPC_NAME,
  VALIDATE_QR_SCAN_RPC_NAME,
  _clearInFlightBindLocksForTests,
  bindAndActivateRestaurantTableCard,
  createRestaurantTable,
  validateRestaurantTableQrScan,
} from '../services/tablesService';
import type { TableQrRpcAdapter } from '../services/tablesService';
import type { TableInfo } from '../types/admin';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} | expected=${String(expected)} actual=${String(actual)}`);
  }
}

async function runTablesQrBindingTests(): Promise<void> {
  const results: string[] = [];
  const restId = '11111111-1111-4111-8111-111111111111';
  const cardUuid = '550e8400-e29b-41d4-a716-446655440000';
  const tableUuid = '22222222-2222-4222-8222-222222222222';
  const otherTableUuid = '33333333-3333-4333-8333-333333333333';
  const hexToken64 = 'f0e1d2c3'.repeat(8); // 64 hex chars
  const fullUrl = `https://qreza.app/q?token=${hexToken64}`;

  const existingTables: TableInfo[] = [
    {
      id: tableUuid,
      number: '1',
      name: 'طاولة 1',
      seats: 4,
      status: 'available',
      qrCardId: cardUuid,
    },
  ];

  // التأكد أن اسم RPC الذرية ما زال null افتراضيًا لمنع نجاح كاذب أو ربط غير ذري
  assertEqual(
    ATOMIC_BIND_ACTIVATE_RPC_NAME,
    null,
    'ATOMIC_BIND_ACTIVATE_RPC_NAME must remain null until server RPC exists',
  );
  assertEqual(
    VALIDATE_QR_SCAN_RPC_NAME,
    'validate_restaurant_table_qr_scan',
    'exact validation RPC name required',
  );

  // 1. مسح QR صحيح لبطاقة مطعم متاحة
  let capturedRpcName = '';
  let capturedArgs: Record<string, unknown> = {};
  const validAdapter: TableQrRpcAdapter = {
    async callRpc(fnName, args) {
      capturedRpcName = fnName;
      capturedArgs = args;
      return {
        data: [
          {
            is_valid: true,
            card_id: cardUuid.toUpperCase(),
            service_code: 'restaurant',
            card_status: 'issued',
            is_already_bound: false,
            bound_table_id: null,
          },
        ],
        error: null,
      };
    },
  };
  const r1 = await validateRestaurantTableQrScan(hexToken64, {
    adapter: validAdapter,
    skipConfigCheck: true,
  });
  assertEqual(capturedRpcName, 'validate_restaurant_table_qr_scan', 'calls exact RPC');
  assertEqual(capturedArgs.p_qr_payload, hexToken64, 'passes p_qr_payload verbatim');
  assertEqual(r1.ok, true, 'valid restaurant card must pass');
  assertEqual(r1.data?.cardId, cardUuid, 'returns strict lowercase UUID from server');
  assertEqual(r1.data?.serviceCode, 'restaurant', 'service restaurant confirmed');
  results.push('PASS #1: التحقق المركزي الصحيح لبطاقة مطعم متاحة واستخراج UUID من الخادم');

  // 2. إدخال QR token خام (64 Hex) مباشرة لعملية الربط — مرفوض قبل الوصول للخادم
  const r2 = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '5',
      tableName: 'طاولة 5',
      seats: 4,
      qrPayload: hexToken64,
      validatedCardId: hexToken64,
      idempotencyKey: 'key_raw_token',
    },
    { atomicBindRpcName: 'mock_atomic_bind', skipConfigCheck: true },
  );
  assertEqual(r2.ok, false, 'raw 64-hex token must be rejected as qr_card_id');
  assertEqual(r2.errorCode, 'INVALID_UUID', 'must return INVALID_UUID');

  const r2Direct = await createRestaurantTable(restId, {
    tableNumber: '5',
    tableName: 'طاولة 5',
    seats: 4,
    qrPayload: hexToken64,
    validatedCardId: hexToken64,
  });
  assertEqual(r2Direct.ok, false, 'direct createRestaurantTable blocks QR bind');
  assertEqual(r2Direct.errorCode, 'UNSAFE_QR_BIND_BLOCKED', 'must block unsafe direct QR bind');
  results.push('PASS #2: منع تمرير QR token الخام (64 Hex) إلى عمود UUID أو عبر الإدراج المباشر');

  // 3. مسح رابط QR كامل وتمريره كما هو للتحقق المركزي
  const r3 = await validateRestaurantTableQrScan(fullUrl, {
    adapter: validAdapter,
    skipConfigCheck: true,
  });
  assertEqual(r3.ok, true, 'full QR url validated via server');
  assertEqual(capturedArgs.p_qr_payload, fullUrl, 'full url passed as p_qr_payload');
  assertEqual(r3.data?.cardId, cardUuid, 'uuid came from server only');
  results.push('PASS #3: تمرير رابط QR الكامل للتحقق المركزي واستخراج card_id من الخادم');

  // 4. خادم يعيد card_id غير صالح (token خام 64 hex أو نص عشوائي)
  const badUuidAdapter: TableQrRpcAdapter = {
    async callRpc() {
      return {
        data: {
          is_valid: true,
          card_id: hexToken64,
          service_code: 'restaurant',
          card_status: 'issued',
          is_already_bound: false,
        },
        error: null,
      };
    },
  };
  const r4 = await validateRestaurantTableQrScan(hexToken64, {
    adapter: badUuidAdapter,
    skipConfigCheck: true,
  });
  assertEqual(r4.ok, false, 'non-UUID card_id from server must be rejected');
  assertEqual(r4.errorCode, 'INVALID_SERVER_CARD_UUID', 'error code INVALID_SERVER_CARD_UUID');
  results.push('PASS #4: رفض أي card_id غير UUID حتى لو عاد من الخادم');

  // 5. مسح QR غير معروف (صف فارغ)
  const unknownAdapter: TableQrRpcAdapter = {
    async callRpc() {
      return { data: [], error: null };
    },
  };
  const r5 = await validateRestaurantTableQrScan(hexToken64, {
    adapter: unknownAdapter,
    skipConfigCheck: true,
  });
  assertEqual(r5.ok, false, 'unknown QR rejected');
  assertEqual(r5.errorCode, 'QR_NOT_FOUND', 'error code QR_NOT_FOUND');
  results.push('PASS #5: رفض كارت QR غير معروف');

  // 6. مسح بطاقة سيارة
  const carAdapter: TableQrRpcAdapter = {
    async callRpc() {
      return {
        data: {
          is_valid: true,
          card_id: cardUuid,
          service_code: 'car',
          card_status: 'issued',
          is_already_bound: false,
        },
        error: null,
      };
    },
  };
  const r6 = await validateRestaurantTableQrScan(hexToken64, {
    adapter: carAdapter,
    skipConfigCheck: true,
  });
  assertEqual(r6.ok, false, 'car card must be rejected');
  assertEqual(r6.errorCode, 'QR_WRONG_SERVICE', 'error code QR_WRONG_SERVICE');
  results.push('PASS #6: رفض بطاقة سيارة في نظام المطاعم');

  // 7. مسح بطاقة شخصية
  const personalAdapter: TableQrRpcAdapter = {
    async callRpc() {
      return {
        data: {
          is_valid: true,
          card_id: cardUuid,
          service_code: 'personal',
          card_status: 'issued',
          is_already_bound: false,
        },
        error: null,
      };
    },
  };
  const r7 = await validateRestaurantTableQrScan(hexToken64, {
    adapter: personalAdapter,
    skipConfigCheck: true,
  });
  assertEqual(r7.ok, false, 'personal card must be rejected');
  assertEqual(r7.errorCode, 'QR_WRONG_SERVICE', 'error code QR_WRONG_SERVICE');
  results.push('PASS #7: رفض بطاقة شخصية في نظام المطاعم');

  // 8. محاولة ربط بطاقة مطعم مرتبطة مسبقًا
  const boundAdapter: TableQrRpcAdapter = {
    async callRpc() {
      return {
        data: {
          is_valid: true,
          card_id: cardUuid,
          service_code: 'restaurant',
          card_status: 'active',
          is_already_bound: true,
          bound_table_id: otherTableUuid,
        },
        error: null,
      };
    },
  };
  const r8 = await validateRestaurantTableQrScan(hexToken64, {
    adapter: boundAdapter,
    skipConfigCheck: true,
  });
  assertEqual(r8.ok, false, 'already bound card must be rejected');
  assertEqual(r8.errorCode, 'QR_ALREADY_BOUND', 'error code QR_ALREADY_BOUND');
  results.push('PASS #8: رفض بطاقة مطعم مرتبطة مسبقًا');

  // 9. محاولة ربط نفس البطاقة بطاولتين ضمن المطعم
  const r9 = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '2',
      tableName: 'طاولة 2',
      seats: 4,
      qrPayload: hexToken64,
      validatedCardId: cardUuid,
      idempotencyKey: 'key_dup_table',
      existingTables,
    },
    { atomicBindRpcName: 'mock_atomic_bind', skipConfigCheck: true },
  );
  assertEqual(r9.ok, false, 'duplicate card across two tables must be rejected');
  assertEqual(r9.errorCode, 'QR_ALREADY_BOUND', 'error code QR_ALREADY_BOUND');
  results.push('PASS #9: منع ربط نفس البطاقة بطاولتين');

  // 10. النقر المزدوج المتزامن (in-flight lock)
  _clearInFlightBindLocksForTests();
  let resolveSlow!: () => void;
  const slowAdapter: TableQrRpcAdapter = {
    callRpc() {
      return new Promise((resolve) => {
        resolveSlow = () =>
          resolve({
            data: {
              table: {
                id: otherTableUuid,
                restaurant_id: restId,
                table_number: '3',
                table_name: 'طاولة 3',
                seats: 4,
                qr_card_id: cardUuid,
                sort_order: 3,
                is_active: true,
                archived_at: null,
              },
              card_id: cardUuid,
              card_status: 'active',
              activated_at: '2026-12-26T10:00:00Z',
            },
            error: null,
          });
      });
    },
  };
  const firstCall = bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '3',
      tableName: 'طاولة 3',
      seats: 4,
      qrPayload: hexToken64,
      validatedCardId: cardUuid,
      idempotencyKey: 'key_double_click',
    },
    { adapter: slowAdapter, atomicBindRpcName: 'mock_atomic_bind', skipConfigCheck: true },
  );
  const secondCall = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '3',
      tableName: 'طاولة 3',
      seats: 4,
      qrPayload: hexToken64,
      validatedCardId: cardUuid,
      idempotencyKey: 'key_double_click',
    },
    { adapter: slowAdapter, atomicBindRpcName: 'mock_atomic_bind', skipConfigCheck: true },
  );
  assertEqual(secondCall.ok, false, 'concurrent double click must be blocked');
  assertEqual(secondCall.errorCode, 'DUPLICATE_IN_FLIGHT', 'DUPLICATE_IN_FLIGHT');
  resolveSlow();
  const firstRes = await firstCall;
  assertEqual(firstRes.ok, true, 'first call completes once server confirms active + activated_at');
  assertEqual(firstRes.data?.cardStatus, 'active', 'card status active');
  results.push('PASS #10: منع النقر المزدوج المتزامن وتأكيد النجاح الكامل مع active + activated_at');

  // 11. فشل التحقق المركزي (خطأ RPC / شبكة)
  const failingValidationAdapter: TableQrRpcAdapter = {
    async callRpc() {
      return { data: null, error: { code: '42501', message: 'permission denied' } };
    },
  };
  const r11 = await validateRestaurantTableQrScan(hexToken64, {
    adapter: failingValidationAdapter,
    skipConfigCheck: true,
  });
  assertEqual(r11.ok, false, 'central validation RPC failure rejected');
  assertEqual(r11.errorCode, 'RLS_DENIED', 'error translated safely');
  results.push('PASS #11: معالجة فشل التحقق المركزي دون تجاوزه');

  // 12. عدم توفر RPC الذرية أو فشلها أو نقص تفعيل البطاقة
  const r12Unavailable = await bindAndActivateRestaurantTableCard(restId, {
    tableNumber: '4',
    tableName: 'طاولة 4',
    seats: 4,
    qrPayload: hexToken64,
    validatedCardId: cardUuid,
    idempotencyKey: 'key_no_rpc',
  });
  assertEqual(r12Unavailable.ok, false, 'must block when atomic RPC unavailable');
  assertEqual(
    r12Unavailable.errorCode,
    'ATOMIC_BIND_RPC_UNAVAILABLE',
    'ATOMIC_BIND_RPC_UNAVAILABLE',
  );

  const failingBindAdapter: TableQrRpcAdapter = {
    async callRpc() {
      return { data: null, error: { code: '23505', details: 'Key (qr_card_id) already exists' } };
    },
  };
  const r12Fail = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '4',
      tableName: 'طاولة 4',
      seats: 4,
      qrPayload: hexToken64,
      validatedCardId: cardUuid,
      idempotencyKey: 'key_fail_rpc',
    },
    { adapter: failingBindAdapter, atomicBindRpcName: 'mock_atomic_bind', skipConfigCheck: true },
  );
  assertEqual(r12Fail.ok, false, 'server bind error fails cleanly');
  assertEqual(r12Fail.errorCode, 'CONFLICT', 'duplicate constraint translated');
  results.push('PASS #12: إيقاف الحفظ عند غياب أو فشل RPC الذرية');

  // 13. منع النجاح الكاذب إذا أنشئت الطاولة دون تأكيد active + activated_at
  const incompleteActivationAdapter: TableQrRpcAdapter = {
    async callRpc() {
      return {
        data: {
          table: {
            id: otherTableUuid,
            restaurant_id: restId,
            table_number: '6',
            table_name: 'طاولة 6',
            seats: 4,
            qr_card_id: cardUuid,
            sort_order: 6,
            is_active: true,
            archived_at: null,
          },
          card_id: cardUuid,
          card_status: 'issued', // لم تُفعّل إلى active!
          activated_at: null,
        },
        error: null,
      };
    },
  };
  const r13 = await bindAndActivateRestaurantTableCard(
    restId,
    {
      tableNumber: '6',
      tableName: 'طاولة 6',
      seats: 4,
      qrPayload: hexToken64,
      validatedCardId: cardUuid,
      idempotencyKey: 'key_incomplete_activation',
    },
    {
      adapter: incompleteActivationAdapter,
      atomicBindRpcName: 'mock_atomic_bind',
      skipConfigCheck: true,
    },
  );
  assertEqual(r13.ok, false, 'incomplete activation must NOT return success');
  assertEqual(r13.errorCode, 'BIND_ACTIVATION_INCOMPLETE', 'BIND_ACTIVATION_INCOMPLETE');
  results.push('PASS #13: منع عرض نجاح كاذب عند غياب تفعيل البطاقة (active + activated_at)');

  for (const line of results) console.log(line);
  console.log(`SUMMARY: ${results.length}/${results.length} passed`);
}

runTablesQrBindingTests().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
