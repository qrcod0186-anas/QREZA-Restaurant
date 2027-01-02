import type {
  CustomSubscriptionOffer,
  OwnerProfile,
  RestaurantSubscription,
  SelectedPlanIntent,
  SubscriptionRequestRecord,
  SubscriptionTableCard,
} from '../types/subscription';

/**
 * عقد المستودع (Repository Contract) لنظام الخطط والاشتراكات والملف الشخصي.
 * يفصل بين المستودع التجريبي (Mock Repository) وبين ربط Supabase المستقبلي
 * دون أي تعديل على الواجهات أو الخدمات عند الانتقال للمرحلة الثانية.
 */
export interface SubscriptionRepository {
  readonly mode: 'mock' | 'supabase';
  readonly isConfigured: boolean;

  getSelectedPlanIntent(): SelectedPlanIntent | null;
  saveSelectedPlanIntent(intent: SelectedPlanIntent | null): void;

  getSubscription(restaurantId: string): RestaurantSubscription | null;
  saveSubscription(subscription: RestaurantSubscription): void;
  clearSubscription(restaurantId: string): void;

  getCustomOffers(restaurantId: string): CustomSubscriptionOffer[];
  saveCustomOffers(restaurantId: string, offers: CustomSubscriptionOffer[]): void;

  getRequests(restaurantId: string): SubscriptionRequestRecord[];
  getRequestById(requestId: string): SubscriptionRequestRecord | null;
  saveRequest(request: SubscriptionRequestRecord): void;

  getCards(restaurantId: string): SubscriptionTableCard[];
  saveCards(restaurantId: string, cards: SubscriptionTableCard[]): void;

  getOwnerProfile(restaurantId: string): OwnerProfile | null;
  saveOwnerProfile(profile: OwnerProfile): void;

  resetForTesting?(): void;
}
