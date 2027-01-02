import type {
  CustomSubscriptionOffer,
  OwnerProfile,
  RestaurantSubscription,
  SelectedPlanIntent,
  SubscriptionRequestRecord,
  SubscriptionTableCard,
} from '../types/subscription';
import type { SubscriptionRepository } from './subscriptionRepository';

const SELECTED_PLAN_STORAGE_KEY = 'qreza_mock_selected_plan_v1';

/**
 * بيانات تجريبية معزولة تمامًا (Mock) للمطعم التجريبي فقط.
 * لا تتداخل مع جداول Supabase أو بيانات المطاعم الحقيقية.
 */
export const MOCK_DEMO_RESTAURANT_ID = 'mock-restaurant-demo-001';
export const MOCK_DEMO_OWNER_USER_ID = 'mock-owner-user-001';

function addDaysIso(baseIso: string, days: number): string {
  const date = new Date(baseIso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}

function addMonthsIso(baseIso: string, months: number): string {
  const date = new Date(baseIso);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString();
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function createInitialMockCards(restaurantId: string): SubscriptionTableCard[] {
  // 8 طاولات تجريبية لتوضيح التخفيض والترقية والتمييز بين سبب الإيقاف بالحد وسبب الإيقاف الإداري
  return [1, 2, 3, 4, 5, 6, 7, 8].map((num) => ({
    id: `mock-table-${num}`,
    restaurantId,
    tableNumber: num,
    tableLabel: `طاولة ${num}`,
    qrCodeLabel: `QR-${String(num).padStart(3, '0')}`,
    qrBound: true,
    isActive: true,
    deactivationReason: null,
    deactivatedAt: null,
    deactivationNote: null,
  }));
}

function createInitialSeedData(nowIso: string) {
  const startedAt = addDaysIso(nowIso, -18);
  const endsAt = addMonthsIso(startedAt, 1);
  const graceEndsAt = addDaysIso(endsAt, 3);

  const initialSubscription: RestaurantSubscription = {
    id: 'mock-sub-active-001',
    restaurantId: MOCK_DEMO_RESTAURANT_ID,
    nominalPlanCode: 'tier_2',
    nominalPlanNameAr: 'الثانية',
    source: 'standard_plan',
    customOfferId: null,
    maxCards: 8,
    durationMonths: 1,
    pricePaidEgp: 60,
    currency: 'EGP',
    currencyLabelAr: 'ج.م',
    startedAt,
    endsAt,
    graceEndsAt,
    activatedByAdminAt: startedAt,
    isSuspendedByAdmin: false,
    adminSuspensionReason: null,
    isMockData: true,
  };

  // مثال التخصيص الإداري الخاص الموضح في المواصفات
  const initialCustomOffers: CustomSubscriptionOffer[] = [
    {
      id: 'mock-offer-special-001',
      restaurantId: MOCK_DEMO_RESTAURANT_ID,
      titleAr: 'تخصيص إداري خاص بمطعمك',
      nominalPlanCode: 'tier_1',
      nominalPlanNameAr: 'الأولى',
      customMaxCards: 8,
      durationMonths: 3,
      customPriceEgp: 120,
      currency: 'EGP',
      currencyLabelAr: 'ج.م',
      adminNotes:
        'عرض استثنائي مخصص لهذا المطعم فقط من قِبل الإدارة: 8 بطاقات لمدة 3 شهور بسعر 120 ج.م دون أي تغيير على أسعار الخطط العامة.',
      assignedAt: addDaysIso(nowIso, -4),
      validUntil: addDaysIso(nowIso, 20),
      status: 'active',
      isReadOnlyForOwner: true,
      isMockData: true,
    },
  ];

  const initialRequests: SubscriptionRequestRecord[] = [
    {
      id: 'mock-req-001',
      restaurantId: MOCK_DEMO_RESTAURANT_ID,
      restaurantName: 'مطعم النخيل التجريبي',
      ownerEmail: 'demo-owner@qreza.example',
      requestType: 'new_registration',
      nominalPlanCode: 'tier_2',
      nominalPlanNameAr: 'الثانية',
      durationMonths: 1,
      requestedMaxCards: 8,
      quotedPriceEgp: 60,
      customOfferId: null,
      accountDecision: 'approved',
      planDecision: 'approved',
      status: 'approved',
      adminNote: 'تم اعتماد حساب المطعم وتفعيل الخطة الثانية (سجل تجريبي للمعاينة).',
      createdAt: addDaysIso(nowIso, -19),
      decidedAt: startedAt,
      activatedSubscriptionId: initialSubscription.id,
      isMockData: true,
    },
    {
      id: 'mock-req-002',
      restaurantId: MOCK_DEMO_RESTAURANT_ID,
      restaurantName: 'مطعم النخيل التجريبي',
      ownerEmail: 'demo-owner@qreza.example',
      requestType: 'renewal',
      nominalPlanCode: 'tier_2',
      nominalPlanNameAr: 'الثانية',
      durationMonths: 3,
      requestedMaxCards: 8,
      quotedPriceEgp: 150,
      customOfferId: null,
      accountDecision: 'approved',
      planDecision: 'pending',
      status: 'pending',
      adminNote: 'طلب تجديد قيد المراجعة الإدارية (سجل تجريبي).',
      createdAt: addDaysIso(nowIso, -2),
      decidedAt: null,
      activatedSubscriptionId: null,
      isMockData: true,
    },
  ];

  const initialProfile: OwnerProfile = {
    restaurantId: MOCK_DEMO_RESTAURANT_ID,
    ownerUserId: MOCK_DEMO_OWNER_USER_ID,
    ownerName: 'أحمد محمود (بيانات تجريبية)',
    phone: '+20 100 555 0199',
    email: 'demo-owner@qreza.example',
    restaurantName: 'مطعم النخيل التجريبي',
    address: 'القاهرة — التجمع الخامس، شارع التسعين الشمالي',
    role: 'owner',
    updatedAt: startedAt,
    isMockData: true,
  };

  return {
    initialSubscription,
    initialCustomOffers,
    initialRequests,
    initialCards: createInitialMockCards(MOCK_DEMO_RESTAURANT_ID),
    initialProfile,
  };
}

function readPersistedIntent(): SelectedPlanIntent | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(SELECTED_PLAN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SelectedPlanIntent>;
    if (!parsed.planCode || !parsed.durationMonths || typeof parsed.priceEgp !== 'number') {
      return null;
    }
    return parsed as SelectedPlanIntent;
  } catch {
    return null;
  }
}

function writePersistedIntent(intent: SelectedPlanIntent | null): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    if (!intent) {
      window.sessionStorage.removeItem(SELECTED_PLAN_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(SELECTED_PLAN_STORAGE_KEY, JSON.stringify(intent));
    }
  } catch {
    // تجاهل قيود التخزين في المتصفح مع بقاء النسخة داخل الذاكرة
  }
}

class InMemoryMockSubscriptionRepository implements SubscriptionRepository {
  readonly mode = 'mock' as const;
  readonly isConfigured = true;

  private selectedIntent: SelectedPlanIntent | null = null;
  private subscriptions = new Map<string, RestaurantSubscription>();
  private customOffers = new Map<string, CustomSubscriptionOffer[]>();
  private requests = new Map<string, SubscriptionRequestRecord>();
  private cards = new Map<string, SubscriptionTableCard[]>();
  private profiles = new Map<string, OwnerProfile>();

  constructor() {
    this.seedDefaults();
  }

  private seedDefaults(): void {
    const seed = createInitialSeedData(new Date().toISOString());
    this.selectedIntent = readPersistedIntent();
    this.subscriptions.set(MOCK_DEMO_RESTAURANT_ID, seed.initialSubscription);
    this.customOffers.set(MOCK_DEMO_RESTAURANT_ID, seed.initialCustomOffers);
    this.requests.clear();
    for (const req of seed.initialRequests) {
      this.requests.set(req.id, req);
    }
    this.cards.set(MOCK_DEMO_RESTAURANT_ID, seed.initialCards);
    this.profiles.set(MOCK_DEMO_RESTAURANT_ID, seed.initialProfile);
  }

  getSelectedPlanIntent(): SelectedPlanIntent | null {
    const fromStorage = readPersistedIntent();
    if (fromStorage) {
      this.selectedIntent = fromStorage;
    }
    return this.selectedIntent ? clone(this.selectedIntent) : null;
  }

  saveSelectedPlanIntent(intent: SelectedPlanIntent | null): void {
    this.selectedIntent = intent ? clone(intent) : null;
    writePersistedIntent(this.selectedIntent);
  }

  getSubscription(restaurantId: string): RestaurantSubscription | null {
    const sub = this.subscriptions.get(restaurantId);
    return sub ? clone(sub) : null;
  }

  saveSubscription(subscription: RestaurantSubscription): void {
    this.subscriptions.set(subscription.restaurantId, clone(subscription));
  }

  clearSubscription(restaurantId: string): void {
    this.subscriptions.delete(restaurantId);
  }

  getCustomOffers(restaurantId: string): CustomSubscriptionOffer[] {
    return clone(this.customOffers.get(restaurantId) ?? []);
  }

  saveCustomOffers(restaurantId: string, offers: CustomSubscriptionOffer[]): void {
    this.customOffers.set(restaurantId, clone(offers));
  }

  getRequests(restaurantId: string): SubscriptionRequestRecord[] {
    const list: SubscriptionRequestRecord[] = [];
    for (const item of this.requests.values()) {
      if (item.restaurantId === restaurantId) {
        list.push(clone(item));
      }
    }
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getRequestById(requestId: string): SubscriptionRequestRecord | null {
    const found = this.requests.get(requestId);
    return found ? clone(found) : null;
  }

  saveRequest(request: SubscriptionRequestRecord): void {
    this.requests.set(request.id, clone(request));
  }

  getCards(restaurantId: string): SubscriptionTableCard[] {
    const list = this.cards.get(restaurantId) ?? [];
    return clone(list).sort((a, b) => a.tableNumber - b.tableNumber);
  }

  saveCards(restaurantId: string, cards: SubscriptionTableCard[]): void {
    const sorted = clone(cards).sort((a, b) => a.tableNumber - b.tableNumber);
    this.cards.set(restaurantId, sorted);
  }

  getOwnerProfile(restaurantId: string): OwnerProfile | null {
    const profile = this.profiles.get(restaurantId);
    return profile ? clone(profile) : null;
  }

  saveOwnerProfile(profile: OwnerProfile): void {
    this.profiles.set(profile.restaurantId, clone(profile));
  }

  resetForTesting(): void {
    this.selectedIntent = null;
    writePersistedIntent(null);
    this.subscriptions.clear();
    this.customOffers.clear();
    this.requests.clear();
    this.cards.clear();
    this.profiles.clear();
    this.seedDefaults();
  }
}

export const mockSubscriptionRepository: SubscriptionRepository =
  new InMemoryMockSubscriptionRepository();

export function createMockSubscriptionRepository(): SubscriptionRepository {
  return new InMemoryMockSubscriptionRepository();
}
