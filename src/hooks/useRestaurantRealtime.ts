import { useEffect, useRef } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import {
  TABLE_BILL_REQUESTS,
  TABLE_ORDER_BATCHES,
  TABLE_ORDER_ITEMS,
  TABLE_RESTAURANT_SESSIONS,
  TABLE_WAITER_CALLS,
} from '../services/restaurantSessionService';

export const REALTIME_SESSION_TABLES = [
  TABLE_RESTAURANT_SESSIONS,
  TABLE_ORDER_BATCHES,
  TABLE_ORDER_ITEMS,
  TABLE_BILL_REQUESTS,
  TABLE_WAITER_CALLS,
] as const;

export type RealtimeChannelState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'error'
  | 'timeout'
  | 'disconnected';

export interface RealtimeChannelHealth {
  state: RealtimeChannelState;
  channelName: string;
  message: string | null;
}

export function buildMenuChannelName(restaurantId: string): string {
  return `restaurant-menu:${restaurantId}`;
}

export function buildRestaurantSessionsChannelName(restaurantId: string): string {
  return `restaurant-sessions:${restaurantId}`;
}

export function buildSessionChannelName(sessionId: string): string {
  return `restaurant-session:${sessionId}`;
}

export function mapSubscribeStatusToHealth(
  channelName: string,
  status: string,
): RealtimeChannelHealth {
  switch (status) {
    case 'SUBSCRIBED':
      return { state: 'connected', channelName, message: null };
    case 'CHANNEL_ERROR':
      return {
        state: 'error',
        channelName,
        message: 'تعذر الاشتراك في التحديثات الفورية. استخدم زر التحديث للتحقق من أحدث البيانات.',
      };
    case 'TIMED_OUT':
      return {
        state: 'timeout',
        channelName,
        message: 'انتهت مهلة الاتصال بالتحديثات الفورية. قد تحتاج للضغط على تحديث البيانات.',
      };
    case 'CLOSED':
      return {
        state: 'disconnected',
        channelName,
        message: 'انقطع الاتصال بالتحديثات الفورية حاليًا.',
      };
    default:
      return { state: 'connecting', channelName, message: null };
  }
}

interface UseRestaurantRealtimeOptions {
  enabled: boolean;
  restaurantId: string | null;
  openSessionIds: string[];
  onMenuUpdated: () => void;
  onSessionUpdated: () => void;
  onStatusChange?: (health: RealtimeChannelHealth) => void;
}

/**
 * يشترك في قنوات Supabase Realtime الخاصة:
 * - restaurant-menu:{restaurant_id}
 * - restaurant-sessions:{restaurant_id} (لرصد الجلسات الجديدة واستدعاءات الويتر فورًا)
 * - restaurant-session:{session_id} (لتحديثات الدفعات والبنود وطلبات الفاتورة والاستدعاءات)
 *
 * يعيد جلب البيانات من قاعدة البيانات عند أي حدث، ويُبلّغ بوضوح عن أخطاء الاشتراك أو انقطاع الاتصال.
 */
export function useRestaurantRealtime({
  enabled,
  restaurantId,
  openSessionIds,
  onMenuUpdated,
  onSessionUpdated,
  onStatusChange,
}: UseRestaurantRealtimeOptions): void {
  const onMenuRef = useRef(onMenuUpdated);
  const onSessionRef = useRef(onSessionUpdated);
  const onStatusRef = useRef(onStatusChange);
  onMenuRef.current = onMenuUpdated;
  onSessionRef.current = onSessionUpdated;
  onStatusRef.current = onStatusChange;

  const menuTimerRef = useRef<number | null>(null);
  const sessionTimerRef = useRef<number | null>(null);

  const scheduleMenuRefresh = () => {
    if (menuTimerRef.current !== null) window.clearTimeout(menuTimerRef.current);
    menuTimerRef.current = window.setTimeout(() => {
      menuTimerRef.current = null;
      onMenuRef.current();
    }, 250);
  };

  const scheduleSessionRefresh = () => {
    if (sessionTimerRef.current !== null) window.clearTimeout(sessionTimerRef.current);
    sessionTimerRef.current = window.setTimeout(() => {
      sessionTimerRef.current = null;
      onSessionRef.current();
    }, 250);
  };

  // قناة تحديثات المنيو الخاصة بالمطعم
  useEffect(() => {
    if (!enabled || !isSupabaseConfigured || !supabase || !restaurantId) return;
    let isDisposed = false;
    const channelName = buildMenuChannelName(restaurantId);
    const channel: RealtimeChannel = supabase
      .channel(channelName, { config: { private: true } })
      .on('broadcast', { event: '*' }, () => scheduleMenuRefresh())
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'restaurant_menu_items',
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        () => scheduleMenuRefresh(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'restaurant_menu_categories',
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        () => scheduleMenuRefresh(),
      )
      .subscribe((status) => {
        if (isDisposed) return;
        const health = mapSubscribeStatusToHealth(channelName, status);
        if (health.state !== 'connected') {
          onStatusRef.current?.(health);
        }
      });

    return () => {
      isDisposed = true;
      if (menuTimerRef.current !== null) {
        window.clearTimeout(menuTimerRef.current);
        menuTimerRef.current = null;
      }
      void supabase?.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, restaurantId]);

  // قناة تحديثات الجلسات واستدعاءات الويتر على مستوى المطعم
  useEffect(() => {
    if (!enabled || !isSupabaseConfigured || !supabase || !restaurantId) return;
    let isDisposed = false;
    const channelName = buildRestaurantSessionsChannelName(restaurantId);
    const channel: RealtimeChannel = supabase
      .channel(channelName, { config: { private: true } })
      .on('broadcast', { event: '*' }, () => scheduleSessionRefresh())
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: TABLE_RESTAURANT_SESSIONS,
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        () => scheduleSessionRefresh(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: TABLE_WAITER_CALLS,
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        () => scheduleSessionRefresh(),
      )
      .subscribe((status) => {
        if (isDisposed) return;
        onStatusRef.current?.(mapSubscribeStatusToHealth(channelName, status));
      });

    return () => {
      isDisposed = true;
      if (sessionTimerRef.current !== null) {
        window.clearTimeout(sessionTimerRef.current);
        sessionTimerRef.current = null;
      }
      void supabase?.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, restaurantId]);

  // قنوات تحديثات الجلسات المفتوحة
  const sessionKey = [...new Set(openSessionIds)].sort().join('|');
  useEffect(() => {
    if (!enabled || !isSupabaseConfigured || !supabase || !sessionKey) return;
    let isDisposed = false;
    const ids = sessionKey.split('|').filter(Boolean);
    const channels: RealtimeChannel[] = ids.map((sessionId) => {
      const channelName = buildSessionChannelName(sessionId);
      return supabase!
        .channel(channelName, { config: { private: true } })
        .on('broadcast', { event: '*' }, () => scheduleSessionRefresh())
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: TABLE_RESTAURANT_SESSIONS,
            filter: `id=eq.${sessionId}`,
          },
          () => scheduleSessionRefresh(),
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: TABLE_ORDER_BATCHES,
            filter: `session_id=eq.${sessionId}`,
          },
          () => scheduleSessionRefresh(),
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: TABLE_ORDER_ITEMS,
            filter: `session_id=eq.${sessionId}`,
          },
          () => scheduleSessionRefresh(),
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: TABLE_BILL_REQUESTS,
            filter: `session_id=eq.${sessionId}`,
          },
          () => scheduleSessionRefresh(),
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: TABLE_WAITER_CALLS,
            filter: `session_id=eq.${sessionId}`,
          },
          () => scheduleSessionRefresh(),
        )
        .subscribe((status) => {
          if (isDisposed) return;
          const health = mapSubscribeStatusToHealth(channelName, status);
          if (health.state === 'connected' || health.state === 'error' || health.state === 'timeout' || health.state === 'disconnected') {
            onStatusRef.current?.(health);
          }
        });
    });

    return () => {
      isDisposed = true;
      if (sessionTimerRef.current !== null) {
        window.clearTimeout(sessionTimerRef.current);
        sessionTimerRef.current = null;
      }
      for (const ch of channels) {
        void supabase?.removeChannel(ch);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, sessionKey]);
}
