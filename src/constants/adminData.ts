import type {
  AppState,
  ClosedInvoiceSnapshot,
  InvoicesSlice,
  LoadResult,
  Order,
  OrderBatch,
  OrderItem,
  OrderStatusKey,
  OrderStatusMeta,
  PersistResult,
  SettingsSlice,
  TableInfo,
} from '../types/admin';
import {
  calculateTotals,
  flattenOrderItems,
  formatTimeAr,
  generateUid,
} from '../utils/invoiceEngine';

export {
  calculateTotals,
  flattenOrderItems,
  getActiveInvoiceForTable as getOpenOrderForTable,
} from '../utils/invoiceEngine';

export const SCHEMA_VERSION = 2;
export const SETTINGS_STORAGE_KEY = 'qreza_restaurant_settings_v2';
export const INVOICES_STORAGE_KEY = 'qreza_restaurant_invoices_v2';
export const LEGACY_STORAGE_KEY = 'qreza_restaurant_admin_v1';

// توافق عكسي إن استُورد الثابت السابق في أي مكان
export const STORAGE_KEY = INVOICES_STORAGE_KEY;

export const ORDER_STATUSES: OrderStatusMeta[] = [
  { key: 'new', label: 'طلب جديد', color: 'bg-blue-500/20 text-blue-300 border-blue-500/40' },
  { key: 'accepted', label: 'تم استلام الطلب', color: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' },
  { key: 'preparing', label: 'جاري التجهيز', color: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  { key: 'ready', label: 'جاهز', color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  { key: 'served', label: 'تم تقديمه', color: 'bg-teal-500/20 text-teal-300 border-teal-500/40' },
  { key: 'bill_requested', label: 'تم طلب الفاتورة', color: 'bg-gold/20 text-gold-light border-gold/50' },
  { key: 'closed', label: 'مغلقة', color: 'bg-neutral-500/20 text-neutral-300 border-neutral-500/40' },
  { key: 'cancelled', label: 'ملغي / غير متوفر', color: 'bg-red-500/20 text-red-300 border-red-500/40' },
];

export function uid(prefix = 'id'): string {
  return generateUid(prefix);
}

export function nowTimeStr(): string {
  return formatTimeAr();
}

export function getStatusMeta(key: OrderStatusKey | string): OrderStatusMeta {
  return ORDER_STATUSES.find((s) => s.key === key) || ORDER_STATUSES[0];
}

export function createDefaultState(): AppState {
  const now = new Date();
  const timeLabel = formatTimeAr(now);
  const isoNow = now.toISOString();

  return {
    schemaVersion: SCHEMA_VERSION,
    settings: {
      restaurantName: 'كافيه سهرانين',
      restaurantDesc: 'قهوة مختصة، أطباق شهية، وأجواء راقية',
      bannerUrl:
        'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=900&q=80',
      isOpen: true,
      workingHours: '10:00 ص - 02:00 ص',
      features: {
        serviceFeeEnabled: true,
        taxEnabled: true,
        discountEnabled: true,
        couponsEnabled: true,
        addonsEnabled: true,
        sizesEnabled: true,
        notesEnabled: true,
        callWaiterEnabled: true,
        requestBillEnabled: true,
        showOrderStatusToCustomer: true,
        showPrepTime: true,
        showFeeBreakdownToCustomer: true,
        minOrderEnabled: false,
        itemAvailabilityTimeEnabled: false,
      },
      afterBillPolicy: 'block',
      pricing: {
        serviceFeeType: 'percent',
        serviceFeeValue: 10,
        taxPercent: 14,
        taxInclusive: false,
        discountType: 'percent',
        discountValue: 0,
        discountScope: 'order',
        minOrderAmount: 100,
      },
      coupons: [
        { code: 'QREZA10', type: 'percent', value: 10, active: true, label: 'خصم 10%' },
        { code: 'VIP50', type: 'fixed', value: 50, active: true, label: 'خصم 50 ج.م' },
        { code: 'WELCOME15', type: 'percent', value: 15, active: true, label: 'خصم ترحيبي 15%' },
      ],
    },
    modifierGroups: [
      {
        id: 'mg_bread',
        name: 'نوع الخبز',
        required: true,
        min: 1,
        max: 1,
        active: true,
        options: [
          { id: 'opt_brioche', name: 'خبز بريوش', price: 0 },
          { id: 'opt_sesame', name: 'خبز بالسمسم', price: 0 },
          { id: 'opt_gf', name: 'خبز خالي من الجلوتين', price: 15 },
        ],
      },
      {
        id: 'mg_addons',
        name: 'إضافات البرجر',
        required: false,
        min: 0,
        max: 3,
        active: true,
        options: [
          { id: 'opt_cheese', name: 'جبنة شيدر إضافية', price: 15 },
          { id: 'opt_mush', name: 'مشروم سوتيه', price: 20 },
          { id: 'opt_jalapeno', name: 'هلابينو حار', price: 0 },
          { id: 'opt_sauce', name: 'صوص سهرانين الخاص', price: 10 },
        ],
      },
      {
        id: 'mg_milk',
        name: 'نوع الحليب',
        required: true,
        min: 1,
        max: 1,
        active: true,
        options: [
          { id: 'opt_full', name: 'حليب كامل الدسم', price: 0 },
          { id: 'opt_skim', name: 'حليب قليل الدسم', price: 0 },
          { id: 'opt_almond', name: 'حليب لوز', price: 20 },
        ],
      },
    ],
    categories: [
      { id: 'fastfood', titleAr: 'أكلات سريعة', titleEn: 'Fast Food', icon: 'fa-burger', order: 1 },
      { id: 'specialties', titleAr: 'أطباق مميزة', titleEn: 'Spécialités', icon: 'fa-utensils', order: 2 },
      { id: 'appetizers', titleAr: 'المقبلات', titleEn: 'Appetizers', icon: 'fa-bowl-food', order: 3 },
      { id: 'drinks', titleAr: 'المشروبات', titleEn: 'Drinks', icon: 'fa-mug-hot', order: 4 },
      { id: 'desserts', titleAr: 'الحلويات', titleEn: 'Desserts', icon: 'fa-cake-candles', order: 5 },
    ],
    items: [
      {
        id: 'ff1',
        categoryId: 'fastfood',
        order: 1,
        name: 'برجر سهرانين خاص',
        desc: 'لحم أنجوس مشوي، جبنة شيدر ذائبة، خس، طماطم وصوص خاص مع بطاطس.',
        price: 120,
        prepTime: '15-20 دقيقة',
        available: true,
        outOfStock: false,
        availableHours: 'طوال اليوم',
        img: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=400&q=80',
        sizes: [
          { id: 'sz_reg', name: 'عادي', price: 120 },
          { id: 'sz_dbl', name: 'دبل', price: 160 },
        ],
        modifierGroupIds: ['mg_bread', 'mg_addons'],
      },
      {
        id: 'ff2',
        categoryId: 'fastfood',
        order: 2,
        name: 'كلوب ساندوتش دجاج',
        desc: 'ثلاث طبقات توست محمص مع دجاج مدخن، جبنة، خس وطماطم مع بطاطس.',
        price: 140,
        prepTime: '12-15 دقيقة',
        available: true,
        outOfStock: false,
        availableHours: 'طوال اليوم',
        img: 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=400&q=80',
        sizes: [],
        modifierGroupIds: [],
      },
      {
        id: 'sp1',
        categoryId: 'specialties',
        order: 1,
        name: 'ستيك ريب آي مشوي',
        desc: 'قطعة ستيك فاخرة تقدم مع بطاطس بيوريه وصوص الفلفل الأسود.',
        price: 360,
        prepTime: '25-30 دقيقة',
        available: true,
        outOfStock: false,
        availableHours: 'من 1:00 م - 12:00 ص',
        img: 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=400&q=80',
        sizes: [
          { id: 'sz_250', name: '250 جرام', price: 360 },
          { id: 'sz_350', name: '350 جرام', price: 450 },
        ],
        modifierGroupIds: [],
      },
      {
        id: 'sp2',
        categoryId: 'specialties',
        order: 2,
        name: 'باستا ألفريدو بالدجاج',
        desc: 'مكرونة فيتوتشيني مع صوص الكريمة الغني وصدور دجاج مشوية وجبنة بارميزان.',
        price: 195,
        prepTime: '18-22 دقيقة',
        available: true,
        outOfStock: true,
        availableHours: 'طوال اليوم',
        img: 'https://images.unsplash.com/photo-1621996346565-e3d5d6281298?auto=format&fit=crop&w=400&q=80',
        sizes: [],
        modifierGroupIds: [],
      },
      {
        id: 'ap1',
        categoryId: 'appetizers',
        order: 1,
        name: 'بطاطس بالجبنة والهلابينو',
        desc: 'بطاطس مقلية مقرمشة مغطاة بصوص الجبنة الشيدر الساخنة وفلفل الهلابينو.',
        price: 85,
        prepTime: '10 دقائق',
        available: true,
        outOfStock: false,
        availableHours: 'طوال اليوم',
        img: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=400&q=80',
        sizes: [],
        modifierGroupIds: [],
      },
      {
        id: 'dr1',
        categoryId: 'drinks',
        order: 1,
        name: 'لاتيه إسباني بارد',
        desc: 'إسبريسو غني مع حليب بارد ولمسة حليب مكثف محلى.',
        price: 75,
        prepTime: '5-7 دقائق',
        available: true,
        outOfStock: false,
        availableHours: 'طوال اليوم',
        img: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=400&q=80',
        sizes: [
          { id: 'sz_sm', name: 'صغير', price: 65 },
          { id: 'sz_md', name: 'متوسط', price: 75 },
          { id: 'sz_lg', name: 'كبير', price: 90 },
        ],
        modifierGroupIds: ['mg_milk'],
      },
      {
        id: 'dr2',
        categoryId: 'drinks',
        order: 2,
        name: 'موهيتو باشن فروت',
        desc: 'مزيج منعش من الباشن فروت، النعناع الطازج، الليمون والصودا.',
        price: 80,
        prepTime: '5 دقائق',
        available: true,
        outOfStock: false,
        availableHours: 'طوال اليوم',
        img: 'https://images.unsplash.com/photo-1551538827-9c037cb4f32a?auto=format&fit=crop&w=400&q=80',
        sizes: [],
        modifierGroupIds: [],
      },
      {
        id: 'ds1',
        categoryId: 'desserts',
        order: 1,
        name: 'مولتن كيك شوكولاتة',
        desc: 'كيك شوكولاتة دافئ بحشوة غنية يقدم مع بولة آيس كريم فانيليا.',
        price: 120,
        prepTime: '12-15 دقيقة',
        available: true,
        outOfStock: false,
        availableHours: 'طوال اليوم',
        img: 'https://images.unsplash.com/photo-1624353365286-3f8d62daad51?auto=format&fit=crop&w=400&q=80',
        sizes: [],
        modifierGroupIds: [],
      },
    ],
    tables: [
      { id: 't_1', number: '1', name: 'طاولة 1 (صالة داخلية)', seats: 2, status: 'available' },
      { id: 't_3', number: '3', name: 'طاولة 3 (VIP)', seats: 6, status: 'reserved' },
      { id: 't_5', number: '5', name: 'طاولة 5 (الصالة الرئيسية)', seats: 4, status: 'available' },
      { id: 't_7', number: '7', name: 'طاولة 7 (التراس)', seats: 4, status: 'occupied' },
      { id: 't_12', number: '12', name: 'طاولة 12 (الحديقة)', seats: 4, status: 'available' },
    ],
    orders: [
      {
        id: 'ORD-1001',
        tableId: 't_7',
        tableNumber: '7',
        tableName: 'طاولة 7 (التراس)',
        cycleNumber: 1,
        createdAt: timeLabel,
        createdAtIso: isoNow,
        closedAt: null,
        closedAtDisplay: null,
        status: 'preparing',
        couponCode: null,
        batches: [
          {
            id: 'B-1',
            batchNumber: 1,
            invoiceId: 'ORD-1001',
            tableId: 't_7',
            tableNumber: '7',
            sentAt: timeLabel,
            sentAtIso: isoNow,
            status: 'preparing',
            idempotencyKey: 'seed_ORD-1001_B-1',
            processedAt: isoNow,
            processedAtDisplay: timeLabel,
            sourceLabel: 'زائر 1',
            replacesNotificationId: null,
            items: [
              {
                cartItemId: 'ci_demo_1',
                itemId: 'ff1',
                batchId: 'B-1',
                invoiceId: 'ORD-1001',
                name: 'برجر سهرانين خاص',
                img: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=400&q=80',
                sizeName: 'دبل',
                unitPrice: 175,
                qty: 1,
                modifiers: [
                  { name: 'خبز بريوش', price: 0 },
                  { name: 'جبنة شيدر إضافية', price: 15 },
                ],
                note: 'بدون بصل',
                status: 'preparing',
                processedAt: isoNow,
                unavailableReason: null,
              },
            ],
          },
        ],
      },
    ],
    closedInvoices: [],
    notifications: [],
    waiterCalls: [],
    processedIdempotencyKeys: ['seed_ORD-1001_B-1'],
  };
}

function normalizeItem(
  raw: Partial<OrderItem>,
  batchId: string,
  invoiceId: string,
  batchStatus: OrderStatusKey,
  batchProcessedAt: string | null,
): OrderItem {
  const inferredStatus =
    raw.status ||
    (batchStatus === 'new' ? 'new' : batchStatus === 'cancelled' ? 'unavailable' : 'preparing');

  return {
    cartItemId: raw.cartItemId || generateUid('ci'),
    itemId: raw.itemId || 'unknown',
    batchId: raw.batchId || batchId,
    invoiceId: raw.invoiceId || invoiceId,
    name: raw.name || 'صنف',
    img: raw.img || '',
    sizeName: raw.sizeName ?? null,
    unitPrice: Number(raw.unitPrice || 0),
    qty: Number(raw.qty || 1),
    modifiers: Array.isArray(raw.modifiers) ? raw.modifiers : [],
    note: raw.note ?? '',
    status: inferredStatus,
    processedAt: raw.processedAt ?? (inferredStatus === 'new' ? null : batchProcessedAt),
    unavailableReason: raw.unavailableReason ?? null,
  };
}

function normalizeBatch(
  raw: Partial<OrderBatch>,
  index: number,
  invoice: { id: string; tableId: string; tableNumber: string; createdAtIso: string },
): OrderBatch {
  const batchId = raw.id || generateUid(`B${index + 1}`);
  const status: OrderStatusKey = raw.status || 'new';
  const sentAtIso = raw.sentAtIso || invoice.createdAtIso || new Date().toISOString();
  const sentAt = raw.sentAt || formatTimeAr(new Date(sentAtIso));
  const processedAt = raw.processedAt ?? (status !== 'new' ? sentAtIso : null);
  const processedAtDisplay =
    raw.processedAtDisplay ?? (processedAt ? formatTimeAr(new Date(processedAt)) : null);

  return {
    id: batchId,
    batchNumber: Number(raw.batchNumber || index + 1),
    invoiceId: raw.invoiceId || invoice.id,
    tableId: raw.tableId || invoice.tableId,
    tableNumber: raw.tableNumber || invoice.tableNumber,
    sentAt,
    sentAtIso,
    status,
    idempotencyKey: raw.idempotencyKey || `migrated_${invoice.id}_${batchId}`,
    processedAt,
    processedAtDisplay,
    sourceLabel: raw.sourceLabel || 'زائر',
    replacesNotificationId: raw.replacesNotificationId ?? null,
    items: Array.isArray(raw.items)
      ? raw.items.map((it) => normalizeItem(it, batchId, invoice.id, status, processedAt))
      : [],
  };
}

function normalizeOrder(raw: Partial<Order>, tables: TableInfo[]): Order {
  const tableId = raw.tableId || 't_unknown';
  const table = tables.find((t) => t.id === tableId);
  const tableNumber = raw.tableNumber || table?.number || tableId.replace(/^t_/, '');
  const tableName = raw.tableName || table?.name || `طاولة ${tableNumber}`;
  const id = raw.id || generateUid('INV');
  const createdAtIso = raw.createdAtIso || new Date().toISOString();
  const createdAt = raw.createdAt || formatTimeAr(new Date(createdAtIso));
  const status: OrderStatusKey = raw.status || 'new';

  const batches = Array.isArray(raw.batches)
    ? raw.batches.map((b, idx) =>
        normalizeBatch(b, idx, { id, tableId, tableNumber, createdAtIso }),
      )
    : [];

  return {
    id,
    tableId,
    tableNumber,
    tableName,
    cycleNumber: Number(raw.cycleNumber || 1),
    createdAt,
    createdAtIso,
    closedAt: raw.closedAt ?? (status === 'closed' ? createdAtIso : null),
    closedAtDisplay:
      raw.closedAtDisplay ?? (status === 'closed' ? createdAt : null),
    status,
    couponCode: raw.couponCode ?? null,
    batches,
  };
}

function buildSettingsSlice(state: AppState): SettingsSlice {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: state.settings,
    modifierGroups: state.modifierGroups,
    categories: state.categories,
    items: state.items,
    tables: state.tables,
  };
}

function buildInvoicesSlice(state: AppState): InvoicesSlice {
  return {
    schemaVersion: SCHEMA_VERSION,
    orders: state.orders,
    closedInvoices: state.closedInvoices,
    notifications: state.notifications,
    waiterCalls: state.waiterCalls,
    processedIdempotencyKeys: state.processedIdempotencyKeys,
  };
}

function safeParseJson<T>(raw: string | null): { ok: true; data: T } | { ok: false; empty: boolean } {
  if (raw === null) return { ok: false, empty: true };
  try {
    return { ok: true, data: JSON.parse(raw) as T };
  } catch {
    return { ok: false, empty: false };
  }
}

function ensureUniqueIdempotencyKeys(
  orders: Order[],
  closedInvoices: ClosedInvoiceSnapshot[],
  existing: string[] = [],
): string[] {
  const keys = new Set(existing);
  for (const o of orders) {
    for (const b of o.batches) {
      if (b.idempotencyKey) keys.add(b.idempotencyKey);
    }
  }
  for (const c of closedInvoices) {
    for (const b of c.batches) {
      if (b.idempotencyKey) keys.add(b.idempotencyKey);
    }
  }
  return Array.from(keys);
}

function migrateClosedOrdersToArchive(
  stateForTotals: AppState,
  orders: Order[],
  existingArchive: ClosedInvoiceSnapshot[],
): ClosedInvoiceSnapshot[] {
  const archivedIds = new Set(existingArchive.map((a) => a.id));
  const migrated: ClosedInvoiceSnapshot[] = [...existingArchive];

  for (const o of orders) {
    if (o.status !== 'closed' || archivedIds.has(o.id)) continue;
    const allItems = flattenOrderItems(o);
    const closedAt = o.closedAt || o.createdAtIso;
    const closedAtDisplay = o.closedAtDisplay || o.createdAt;
    migrated.push({
      id: o.id,
      tableId: o.tableId,
      tableNumber: o.tableNumber,
      tableName: o.tableName,
      cycleNumber: o.cycleNumber || 1,
      createdAt: o.createdAt,
      createdAtIso: o.createdAtIso,
      closedAt,
      closedAtDisplay,
      status: 'closed',
      couponCode: o.couponCode,
      batchCount: o.batches.length,
      itemCount: allItems.length,
      unavailableCount: allItems.filter((it) => it.status === 'unavailable').length,
      totals: calculateTotals(stateForTotals, allItems, o.couponCode),
      batches: JSON.parse(JSON.stringify(o.batches)),
      notifications: stateForTotals.notifications.filter((n) => n.invoiceId === o.id),
    });
  }

  return migrated;
}

export function loadState(): LoadResult {
  const defaults = createDefaultState();
  const warnings: string[] = [];

  try {
    const rawSettings = localStorage.getItem(SETTINGS_STORAGE_KEY);
    const rawInvoices = localStorage.getItem(INVOICES_STORAGE_KEY);

    // إذا كان هناك بيانات v2 مفصولة نقرأ كل قسم باستقلالية تامة حتى لا يؤثر تلف أحدهما على الآخر
    if (rawSettings !== null || rawInvoices !== null) {
      let mergedSettings: SettingsSlice = buildSettingsSlice(defaults);
      let mergedInvoices: InvoicesSlice = buildInvoicesSlice(defaults);

      if (rawSettings !== null) {
        const parsedSettings = safeParseJson<Partial<SettingsSlice>>(rawSettings);
        if (parsedSettings.ok && parsedSettings.data) {
          const d = parsedSettings.data;
          mergedSettings = {
            schemaVersion: SCHEMA_VERSION,
            settings: {
              ...defaults.settings,
              ...(d.settings || {}),
              features: {
                ...defaults.settings.features,
                ...(d.settings?.features || {}),
              },
              pricing: {
                ...defaults.settings.pricing,
                ...(d.settings?.pricing || {}),
              },
              coupons: Array.isArray(d.settings?.coupons)
                ? d.settings.coupons
                : defaults.settings.coupons,
            },
            modifierGroups: Array.isArray(d.modifierGroups)
              ? d.modifierGroups
              : defaults.modifierGroups,
            categories: Array.isArray(d.categories) ? d.categories : defaults.categories,
            items: Array.isArray(d.items) ? d.items : defaults.items,
            tables: Array.isArray(d.tables) ? d.tables : defaults.tables,
          };
        } else {
          warnings.push('تعذرت قراءة قسم إعدادات المطعم المحفوظة؛ تم استخدام القيم الافتراضية للإعدادات فقط مع الاحتفاظ ببيانات الفواتير.');
        }
      }

      if (rawInvoices !== null) {
        const parsedInvoices = safeParseJson<Partial<InvoicesSlice>>(rawInvoices);
        if (parsedInvoices.ok && parsedInvoices.data) {
          const d = parsedInvoices.data;
          const normalizedOrders = Array.isArray(d.orders)
            ? d.orders.map((o) => normalizeOrder(o, mergedSettings.tables))
            : [];
          const rawClosed = Array.isArray(d.closedInvoices) ? d.closedInvoices : [];
          const notifications = Array.isArray(d.notifications) ? d.notifications : [];
          const waiterCalls = Array.isArray(d.waiterCalls) ? d.waiterCalls : [];

          const tempState: AppState = {
            ...mergedSettings,
            orders: normalizedOrders,
            closedInvoices: rawClosed,
            notifications,
            waiterCalls,
            processedIdempotencyKeys: [],
          };

          const closedInvoices = migrateClosedOrdersToArchive(
            tempState,
            normalizedOrders,
            rawClosed,
          );
          const processedIdempotencyKeys = ensureUniqueIdempotencyKeys(
            normalizedOrders,
            closedInvoices,
            Array.isArray(d.processedIdempotencyKeys) ? d.processedIdempotencyKeys : [],
          );

          mergedInvoices = {
            schemaVersion: SCHEMA_VERSION,
            orders: normalizedOrders,
            closedInvoices,
            notifications,
            waiterCalls,
            processedIdempotencyKeys,
          };
        } else {
          warnings.push('تعذرت قراءة قسم الفواتير المحفوظة؛ تم الاحتفاظ بإعدادات المطعم والمنيو دون تعديل.');
        }
      }

      return {
        state: {
          schemaVersion: SCHEMA_VERSION,
          settings: mergedSettings.settings,
          modifierGroups: mergedSettings.modifierGroups,
          categories: mergedSettings.categories,
          items: mergedSettings.items,
          tables: mergedSettings.tables,
          orders: mergedInvoices.orders,
          closedInvoices: mergedInvoices.closedInvoices,
          notifications: mergedInvoices.notifications,
          waiterCalls: mergedInvoices.waiterCalls,
          processedIdempotencyKeys: mergedInvoices.processedIdempotencyKeys,
        },
        warnings,
        migratedFromLegacy: false,
      };
    }

    // ترقية البيانات القديمة من v1 دون فقدان أي طلب أو إعداد
    const rawLegacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawLegacy !== null) {
      const parsedLegacy = safeParseJson<Partial<AppState>>(rawLegacy);
      if (parsedLegacy.ok && parsedLegacy.data) {
        const d = parsedLegacy.data;
        const tables = Array.isArray(d.tables) ? d.tables : defaults.tables;
        const normalizedOrders = Array.isArray(d.orders)
          ? d.orders.map((o) => normalizeOrder(o, tables))
          : defaults.orders;

        const migratedState: AppState = {
          schemaVersion: SCHEMA_VERSION,
          settings: {
            ...defaults.settings,
            ...(d.settings || {}),
            features: {
              ...defaults.settings.features,
              ...(d.settings?.features || {}),
            },
            pricing: {
              ...defaults.settings.pricing,
              ...(d.settings?.pricing || {}),
            },
            coupons: Array.isArray(d.settings?.coupons)
              ? d.settings.coupons
              : defaults.settings.coupons,
          },
          modifierGroups: Array.isArray(d.modifierGroups)
            ? d.modifierGroups
            : defaults.modifierGroups,
          categories: Array.isArray(d.categories) ? d.categories : defaults.categories,
          items: Array.isArray(d.items) ? d.items : defaults.items,
          tables,
          orders: normalizedOrders,
          closedInvoices: [],
          notifications: [],
          waiterCalls: Array.isArray(d.waiterCalls) ? d.waiterCalls : [],
          processedIdempotencyKeys: [],
        };

        migratedState.closedInvoices = migrateClosedOrdersToArchive(
          migratedState,
          normalizedOrders,
          [],
        );
        migratedState.processedIdempotencyKeys = ensureUniqueIdempotencyKeys(
          normalizedOrders,
          migratedState.closedInvoices,
        );

        // حفظ النسخة المرقّاة في المفاتيح المفصولة مع الإبقاء على المفتاح القديم دون حذفه
        persistState(migratedState);

        return {
          state: migratedState,
          warnings: [],
          migratedFromLegacy: true,
        };
      } else {
        warnings.push('تعذرت قراءة البيانات القديمة؛ تم تهيئة نموذج افتراضي دون حذف المفتاح القديم.');
      }
    }

    return { state: defaults, warnings, migratedFromLegacy: false };
  } catch {
    warnings.push('حدث خطأ أثناء الوصول إلى LocalStorage؛ تم تحميل البيانات الافتراضية مؤقتاً.');
    return { state: defaults, warnings, migratedFromLegacy: false };
  }
}

export function loadSettingsSlice(fallback: AppState): { slice: SettingsSlice; ok: boolean } {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { slice: buildSettingsSlice(fallback), ok: true };
    const parsed = safeParseJson<Partial<SettingsSlice>>(raw);
    if (!parsed.ok) return { slice: buildSettingsSlice(fallback), ok: false };
    const d = parsed.data;
    const defaults = createDefaultState();
    return {
      ok: true,
      slice: {
        schemaVersion: SCHEMA_VERSION,
        settings: {
          ...defaults.settings,
          ...(d.settings || {}),
          features: {
            ...defaults.settings.features,
            ...(d.settings?.features || {}),
          },
          pricing: {
            ...defaults.settings.pricing,
            ...(d.settings?.pricing || {}),
          },
          coupons: Array.isArray(d.settings?.coupons)
            ? d.settings.coupons
            : fallback.settings.coupons,
        },
        modifierGroups: Array.isArray(d.modifierGroups)
          ? d.modifierGroups
          : fallback.modifierGroups,
        categories: Array.isArray(d.categories) ? d.categories : fallback.categories,
        items: Array.isArray(d.items) ? d.items : fallback.items,
        tables: Array.isArray(d.tables) ? d.tables : fallback.tables,
      },
    };
  } catch {
    return { slice: buildSettingsSlice(fallback), ok: false };
  }
}

export function loadInvoicesSlice(fallback: AppState): { slice: InvoicesSlice; ok: boolean } {
  try {
    const raw = localStorage.getItem(INVOICES_STORAGE_KEY);
    if (!raw) return { slice: buildInvoicesSlice(fallback), ok: true };
    const parsed = safeParseJson<Partial<InvoicesSlice>>(raw);
    if (!parsed.ok) return { slice: buildInvoicesSlice(fallback), ok: false };
    const d = parsed.data;
    const normalizedOrders = Array.isArray(d.orders)
      ? d.orders.map((o) => normalizeOrder(o, fallback.tables))
      : fallback.orders;
    const closedInvoices = Array.isArray(d.closedInvoices)
      ? d.closedInvoices
      : fallback.closedInvoices;
    const notifications = Array.isArray(d.notifications)
      ? d.notifications
      : fallback.notifications;
    const waiterCalls = Array.isArray(d.waiterCalls)
      ? d.waiterCalls
      : fallback.waiterCalls;
    const processedIdempotencyKeys = ensureUniqueIdempotencyKeys(
      normalizedOrders,
      closedInvoices,
      Array.isArray(d.processedIdempotencyKeys)
        ? d.processedIdempotencyKeys
        : fallback.processedIdempotencyKeys,
    );

    return {
      ok: true,
      slice: {
        schemaVersion: SCHEMA_VERSION,
        orders: normalizedOrders,
        closedInvoices,
        notifications,
        waiterCalls,
        processedIdempotencyKeys,
      },
    };
  } catch {
    return { slice: buildInvoicesSlice(fallback), ok: false };
  }
}

export function persistSettingsSlice(state: AppState): PersistResult {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(buildSettingsSlice(state)));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر حفظ إعدادات المطعم محلياً',
    };
  }
}

export function persistInvoicesSlice(state: AppState): PersistResult {
  try {
    localStorage.setItem(INVOICES_STORAGE_KEY, JSON.stringify(buildInvoicesSlice(state)));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر حفظ الفواتير والدفعات محلياً',
    };
  }
}

export function persistState(state: AppState): PersistResult {
  const settingsRes = persistSettingsSlice(state);
  const invoicesRes = persistInvoicesSlice(state);
  if (!settingsRes.ok || !invoicesRes.ok) {
    return {
      ok: false,
      error: settingsRes.error || invoicesRes.error || 'تعذر حفظ البيانات في LocalStorage',
    };
  }
  return { ok: true };
}
