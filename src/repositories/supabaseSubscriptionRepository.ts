import type {
  CustomSubscriptionOffer,
  OwnerProfile,
  RestaurantSubscription,
  SelectedPlanIntent,
  SubscriptionRequestRecord,
  SubscriptionTableCard,
} from '../types/subscription';
import type { SubscriptionRepository } from './subscriptionRepository';

/**
 * هيكل محوّل Supabase المستقبلي (Placeholder فقط).
 * لا ينفّذ أي استعلامات أو RPCs ولا يفترض وجود أي جداول في المرحلة الأولى.
 * سيُفعّل فقط بعد اعتماد وتنفيذ مخطط قاعدة البيانات في مرحلة لاحقة.
 */
export const supabaseSubscriptionRepository: SubscriptionRepository = {
  mode: 'supabase',
  isConfigured: false,

  getSelectedPlanIntent(): SelectedPlanIntent | null {
    return null;
  },
  saveSelectedPlanIntent(): void {
    throw new Error('SUPABASE_SUBSCRIPTIONS_NOT_CONNECTED');
  },

  getSubscription(): RestaurantSubscription | null {
    return null;
  },
  saveSubscription(): void {
    throw new Error('SUPABASE_SUBSCRIPTIONS_NOT_CONNECTED');
  },
  clearSubscription(): void {
    throw new Error('SUPABASE_SUBSCRIPTIONS_NOT_CONNECTED');
  },

  getCustomOffers(): CustomSubscriptionOffer[] {
    return [];
  },
  saveCustomOffers(): void {
    throw new Error('SUPABASE_SUBSCRIPTIONS_NOT_CONNECTED');
  },

  getRequests(): SubscriptionRequestRecord[] {
    return [];
  },
  getRequestById(): SubscriptionRequestRecord | null {
    return null;
  },
  saveRequest(): void {
    throw new Error('SUPABASE_SUBSCRIPTIONS_NOT_CONNECTED');
  },

  getCards(): SubscriptionTableCard[] {
    return [];
  },
  saveCards(): void {
    throw new Error('SUPABASE_SUBSCRIPTIONS_NOT_CONNECTED');
  },

  getOwnerProfile(): OwnerProfile | null {
    return null;
  },
  saveOwnerProfile(): void {
    throw new Error('SUPABASE_SUBSCRIPTIONS_NOT_CONNECTED');
  },
};
