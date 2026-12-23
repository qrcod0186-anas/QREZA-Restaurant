import {
  formatPrepTime,
  isSafeHttpUrl,
  mapCategoryRow,
  mapItemSizeRow,
  mapMenuItemRow,
  mapModifierGroupRow,
  mapModifierOptionRow,
  mapRestaurantRowToAccount,
  mapTableRow,
  normalizeRegistrationStatus,
  parsePrepTimeMinutes,
} from '../types/database';
import { buildRestaurantInsertPayload } from '../services/restaurantService';
import { translateSupabaseError } from '../services/supabaseErrors';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} | expected=${String(expected)} actual=${String(actual)}`);
  }
}

function assertTrue(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

function runDbMapperTests(): void {
  const results: string[] = [];

  // 1. حالة التسجيل: الإغلاق الآمن لأي قيمة غير معروفة
  assertEqual(normalizeRegistrationStatus('pending'), 'pending', 'pending status');
  assertEqual(normalizeRegistrationStatus('approved'), 'approved', 'approved status');
  assertEqual(normalizeRegistrationStatus('rejected'), 'rejected', 'rejected status');
  assertEqual(normalizeRegistrationStatus('suspended'), 'suspended', 'suspended status');
  assertEqual(normalizeRegistrationStatus('unknown_val'), 'pending', 'unknown must fail closed');
  assertEqual(normalizeRegistrationStatus(null), 'pending', 'null must fail closed');
  results.push('PASS #1: تطبيع registration_status وإغلاقه الآمن عند أي قيمة غير معروفة');

  // 2. بناء حمولة إدخال restaurants بدون owner_name وبحالة pending وservice_id ديناميكي
  const insertPayload = buildRestaurantInsertPayload(
    {
      ownerUserId: 'user-uuid-1',
      restaurantName: 'مطعم النخيل',
      phone: '+201001234567',
      email: 'OWNER@Example.COM',
      address: 'القاهرة - التجمع الخامس',
      ownerNameFromAuthMetadata: 'أحمد علي',
    },
    'svc-uuid-dynamic',
  );
  assertEqual(insertPayload.owner_user_id, 'user-uuid-1', 'owner_user_id');
  assertEqual(insertPayload.service_id, 'svc-uuid-dynamic', 'dynamic service_id');
  assertEqual(insertPayload.registration_status, 'pending', 'initial status must be pending');
  assertEqual(insertPayload.email, 'owner@example.com', 'email normalized');
  assertEqual('owner_name' in insertPayload, false, 'owner_name must NOT exist in restaurants insert');
  assertEqual('approved_by' in insertPayload, false, 'approved_by must NOT be set by client');
  assertEqual('approved_at' in insertPayload, false, 'approved_at must NOT be set by client');
  results.push('PASS #2: حمولة restaurants مطابقة للمخطط الفعلي دون owner_name أو أعمدة اعتماد');

  // 3. تحويل صف restaurants إلى حساب التطبيق مع قراءة ownerName من Auth metadata
  const account = mapRestaurantRowToAccount(
    {
      id: 'rest-uuid-9',
      owner_user_id: 'user-uuid-1',
      service_id: 'svc-uuid-dynamic',
      restaurant_name: 'مطعم النخيل',
      legal_name: 'شركة النخيل',
      description: 'مأكولات شرقية',
      phone: '+201001234567',
      email: 'owner@example.com',
      address: 'القاهرة',
      logo_url: 'https://example.com/logo.png',
      banner_url: 'javascript:alert(1)',
      registration_status: 'rejected',
      admin_notes: 'يرجى إرفاق بيانات أوضح',
      approved_by: null,
      approved_at: null,
    },
    'أحمد علي',
  );
  assertEqual(account.id, 'rest-uuid-9', 'restaurant id');
  assertEqual(account.ownerName, 'أحمد علي', 'ownerName from auth metadata');
  assertEqual(account.status, 'rejected', 'rejected status');
  assertEqual(account.rejectionReason, 'يرجى إرفاق بيانات أوضح', 'admin_notes mapped');
  assertEqual(account.isPreviewOnly, false, 'real DB row must set isPreviewOnly=false');
  assertEqual(account.logoUrl, 'https://example.com/logo.png', 'safe https logo url');
  assertEqual(account.bannerUrl, null, 'unsafe javascript url must be stripped');
  results.push('PASS #3: تحويل صف restaurants وحظر روابط غير آمنة');

  // 4. فحص URL الآمن ومدة التحضير prep_time_minutes
  assertEqual(isSafeHttpUrl('https://cdn.example.com/a.jpg'), 'https://cdn.example.com/a.jpg', 'https ok');
  assertEqual(isSafeHttpUrl('javascript:alert(1)'), '', 'js scheme blocked');
  assertEqual(isSafeHttpUrl('data:text/html,hi'), '', 'data scheme blocked');
  assertEqual(parsePrepTimeMinutes('15-20 دقيقة'), 15, 'extract leading minutes');
  assertEqual(parsePrepTimeMinutes(25), 25, 'numeric minutes');
  assertEqual(parsePrepTimeMinutes(''), null, 'empty minutes');
  assertEqual(formatPrepTime(15), '15 دقيقة', 'format minutes');
  results.push('PASS #4: التحقق من الروابط الآمنة وتحويل prep_time_minutes');

  // 5. تحويل المنيو والإضافات والأحجام
  const cat = mapCategoryRow({
    id: 'cat-1',
    restaurant_id: 'rest-uuid-9',
    title_ar: 'مقبلات',
    title_en: 'Appetizers',
    icon: 'fa-bowl-food',
    sort_order: 2,
    is_active: true,
    archived_at: null,
  });
  assertEqual(cat.titleAr, 'مقبلات', 'title_ar');
  assertEqual(cat.titleEn, 'Appetizers', 'title_en');
  assertEqual(cat.order, 2, 'sort_order');

  const size = mapItemSizeRow({
    id: 'sz-1',
    restaurant_id: 'rest-uuid-9',
    item_id: 'it-1',
    name: 'كبير',
    price: 150,
    sort_order: 1,
    is_active: true,
    archived_at: null,
  });
  const item = mapMenuItemRow(
    {
      id: 'it-1',
      restaurant_id: 'rest-uuid-9',
      category_id: 'cat-1',
      name: 'بطاطس مقلية',
      description: 'مقرمشة',
      price: 60,
      image_url: 'https://example.com/fries.jpg',
      prep_time_minutes: 10,
      is_available: true,
      is_out_of_stock: false,
      available_hours: 'طوال اليوم',
      sort_order: 1,
      archived_at: null,
    },
    [size],
    ['mg-1'],
  );
  assertEqual(item.prepTimeMinutes, 10, 'prep_time_minutes preserved');
  assertEqual(item.prepTime, '10 دقيقة', 'prepTime display');
  assertEqual(item.sizes.length, 1, 'sizes mapped');
  assertEqual(item.modifierGroupIds[0], 'mg-1', 'modifier links mapped');

  const opt = mapModifierOptionRow({
    id: 'opt-1',
    restaurant_id: 'rest-uuid-9',
    modifier_group_id: 'mg-1',
    name: 'جبنة إضافية',
    price: 15,
    is_active: true,
    sort_order: 0,
    archived_at: null,
  });
  const group = mapModifierGroupRow(
    {
      id: 'mg-1',
      restaurant_id: 'rest-uuid-9',
      name: 'إضافات',
      is_required: false,
      min_selections: 0,
      max_selections: 3,
      is_active: true,
      sort_order: 0,
      archived_at: null,
    },
    [opt],
  );
  assertEqual(group.required, false, 'is_required');
  assertEqual(group.min, 0, 'min_selections');
  assertEqual(group.max, 3, 'max_selections');
  assertEqual(group.options[0].price, 15, 'option price');
  results.push('PASS #5: تحويل الأقسام والأصناف والأحجام والإضافات');

  // 6. تحويل الطاولات مع الحفاظ على الحالة التشغيلية المحلية
  const table = mapTableRow(
    {
      id: 'tbl-uuid-1',
      restaurant_id: 'rest-uuid-9',
      table_number: '5',
      table_name: 'طاولة التراس 5',
      seats: 6,
      qr_card_id: 'qr-uuid-123',
      sort_order: 1,
      is_active: true,
      archived_at: null,
    },
    'occupied',
  );
  assertEqual(table.number, '5', 'table_number');
  assertEqual(table.name, 'طاولة التراس 5', 'table_name');
  assertEqual(table.qrCardId, 'qr-uuid-123', 'qr_card_id');
  assertEqual(table.status, 'occupied', 'local operational status preserved');
  results.push('PASS #6: تحويل الطاولات مع الحفاظ على الحالة التشغيلية المحلية');

  // 7. ترجمة أخطاء RLS / QR / Unique / Trigger
  assertEqual(translateSupabaseError({ code: '42501' }).code, 'RLS_DENIED', 'RLS code');
  assertTrue(
    translateSupabaseError({ code: '23505', details: 'Key (qr_card_id)=(x) already exists' }).message.includes('QR'),
    'QR conflict message',
  );
  assertEqual(translateSupabaseError({ code: 'P0001', message: 'invalid qr service' }).code, 'DB_CONSTRAINT', 'trigger error');
  results.push('PASS #7: ترجمة أخطاء RLS وقيود QR والتفرد والـ Triggers');

  for (const line of results) console.log(line);
  console.log(`SUMMARY: ${results.length}/${results.length} passed`);
}

runDbMapperTests();
