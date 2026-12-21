import type {
  AppState,
  CalculatedTotals,
  Order,
  OrderItem,
  OrderStatusKey,
  OrderStatusMeta,
  PricingSettings,
  FeatureFlags,
} from '../types/admin';

export const STORAGE_KEY = 'qreza_restaurant_admin_v1';

export const ORDER_STATUSES: OrderStatusMeta[] = [
  { key: 'new', label: 'جديد', color: 'bg-blue-500/20 text-blue-300 border-blue-500/40' },
  { key: 'accepted', label: 'تم استلام الطلب', color: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' },
  { key: 'preparing', label: 'قيد التحضير', color: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  { key: 'ready', label: 'جاهز', color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  { key: 'served', label: 'تم تقديمه', color: 'bg-teal-500/20 text-teal-300 border-teal-500/40' },
  { key: 'bill_requested', label: 'تم طلب الفاتورة', color: 'bg-gold/20 text-gold-light border-gold/50' },
  { key: 'closed', label: 'تم إغلاق الطلب', color: 'bg-neutral-500/20 text-neutral-300 border-neutral-500/40' },
  { key: 'cancelled', label: 'ملغي', color: 'bg-red-500/20 text-red-300 border-red-500/40' },
];

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function nowTimeStr(): string {
  return new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

export function getStatusMeta(key: OrderStatusKey | string): OrderStatusMeta {
  return ORDER_STATUSES.find((s) => s.key === key) || ORDER_STATUSES[0];
}

export function createDefaultState(): AppState {
  return {
    settings: {
      restaurantName: 'كافيه سهرانين',
      restaurantDesc: 'قهوة مختصة، أطباق شهية، وأجواء راقية',
      bannerUrl: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=900&q=80',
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
      { id: 't_7', number: '7', name: 'طاولة 7 (التراس)', seats: 4, status: 'occupied' },
      { id: 't_12', number: '12', name: 'طاولة 12 (الحديقة)', seats: 4, status: 'available' },
    ],
    orders: [
      {
        id: 'ORD-1001',
        tableId: 't_7',
        createdAt: nowTimeStr(),
        status: 'preparing',
        couponCode: null,
        batches: [
          {
            id: 'B-1',
            batchNumber: 1,
            sentAt: nowTimeStr(),
            status: 'preparing',
            items: [
              {
                cartItemId: 'ci_demo_1',
                itemId: 'ff1',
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
              },
            ],
          },
        ],
      },
    ],
    waiterCalls: [],
  };
}

export function loadState(): AppState {
  const defaults = createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      ...defaults,
      ...parsed,
      settings: {
        ...defaults.settings,
        ...(parsed.settings || {}),
        features: {
          ...defaults.settings.features,
          ...(parsed.settings?.features || {}),
        },
        pricing: {
          ...defaults.settings.pricing,
          ...(parsed.settings?.pricing || {}),
        },
      },
    };
  } catch {
    return defaults;
  }
}

export function persistState(state: AppState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function calculateTotals(
  state: AppState,
  itemsArray: OrderItem[],
  couponCode: string | null = null,
): CalculatedTotals {
  const p: PricingSettings = state.settings.pricing;
  const f: FeatureFlags = state.settings.features;

  const subtotal = itemsArray.reduce(
    (sum, it) => sum + Number(it.unitPrice) * Number(it.qty),
    0,
  );

  let discountAmount = 0;
  let couponDiscount = 0;
  if (f.discountEnabled && p.discountValue > 0) {
    discountAmount +=
      p.discountType === 'percent' ? (subtotal * p.discountValue) / 100 : p.discountValue;
  }
  if (f.couponsEnabled && couponCode) {
    const c = state.settings.coupons.find(
      (x) => x.code.toUpperCase() === couponCode.toUpperCase() && x.active,
    );
    if (c) {
      couponDiscount = c.type === 'percent' ? (subtotal * c.value) / 100 : c.value;
      discountAmount += couponDiscount;
    }
  }
  discountAmount = Math.min(discountAmount, subtotal);
  const afterDiscount = Math.max(0, subtotal - discountAmount);

  const feeBase = p.discountScope === 'items' ? afterDiscount : subtotal;

  let serviceFee = 0;
  if (f.serviceFeeEnabled && subtotal > 0) {
    serviceFee =
      p.serviceFeeType === 'percent'
        ? (feeBase * p.serviceFeeValue) / 100
        : p.serviceFeeValue;
  }

  let taxAmount = 0;
  if (f.taxEnabled && subtotal > 0) {
    const taxableBase = afterDiscount + (p.discountScope === 'order' ? serviceFee : 0);
    if (p.taxInclusive) {
      taxAmount = taxableBase - taxableBase / (1 + p.taxPercent / 100);
    } else {
      taxAmount = taxableBase * (p.taxPercent / 100);
    }
  }

  const grandTotal = afterDiscount + serviceFee + (p.taxInclusive ? 0 : taxAmount);

  return {
    subtotal: Math.round(subtotal),
    discountAmount: Math.round(discountAmount),
    couponDiscount: Math.round(couponDiscount),
    serviceFee: Math.round(serviceFee),
    taxAmount: Math.round(taxAmount),
    taxInclusive: p.taxInclusive,
    grandTotal: Math.round(grandTotal),
  };
}

export function getOpenOrderForTable(state: AppState, tableId: string): Order | null {
  return (
    state.orders.find(
      (o) => o.tableId === tableId && o.status !== 'closed' && o.status !== 'cancelled',
    ) || null
  );
}

export function flattenOrderItems(order: Order | null): OrderItem[] {
  if (!order) return [];
  return order.batches.reduce<OrderItem[]>((acc, b) => acc.concat(b.items), []);
}
