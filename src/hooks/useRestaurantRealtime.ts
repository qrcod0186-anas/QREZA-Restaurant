import { useEffect, useRef } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';

export function buildMenuChannelName(restaurantId: string): string {
  return `restaurant-menu:${restaurantId}`;
}

export function buildSessionChannelName(sessionId: string): string {
  return `restaurant-session:${sessionId}`;
}

interface UseRestaurantRealtimeOptions {
  enabled: boolean;
  restaurantId: string | null;
  openSessionIds: string[];
  onMenuUpdated: () => void;
  onSessionUpdated: () => void;
}

/**
 * يشترك في قنوات Supabase Realtime الخاصة:
 * - restaurant-menu:{restaurant_id}
 * - restaurant-session:{session_id}
 * ولا يعتمد على بيانات الحدث وحدها، بل يطلب إعادة جلب البيانات من قاعدة البيانات.
 */
export function useRestaurantRealtime({
  enabled,
  restaurantId,
  openSessionIds,
  onMenuUpdated,
  onSessionUpdated,
}: UseRestaurantRealtimeOptions): void {
  const onMenuRef = useRef(onMenuUpdated);
  const onSessionRef = useRef(onSessionUpdated);
  onMenuRef.current = onMenuUpdated;
  onSessionRef.current = onSessionUpdated;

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
    const channelName = buildMenuChannelName(restaurantId);
    const channel: RealtimeChannel = supabase
      .channel(channelName, { config: { private: true } })
      .on('broadcast', { event: '*' }, () => scheduleMenuRefresh())
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'restaurant_menu_items', filter: `restaurant_id=eq.${restaurantId}` },
        () => scheduleMenuRefresh(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'restaurant_menu_categories', filter: `restaurant_id=eq.${restaurantId}` },
        () => scheduleMenuRefresh(),
      )
      .subscribe();

    return () => {
      if (menuTimerRef.current !== null) {
        window.clearTimeout(menuTimerRef.current);
        menuTimerRef.current = null;
      }
      void supabase?.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, restaurantId]);

  // قنوات تحديثات الجلسات المفتوحة
  const sessionKey = [...new Set(openSessionIds)].sort().join('|');
  useEffect(() => {
    if (!enabled || !isSupabaseConfigured || !supabase || !sessionKey) return;
    const ids = sessionKey.split('|').filter(Boolean);
    const channels: RealtimeChannel[] = ids.map((sessionId) => {
      const channelName = buildSessionChannelName(sessionId);
      return supabase!
        .channel(channelName, { config: { private: true } })
        .on('broadcast', { event: '*' }, () => scheduleSessionRefresh())
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'order_batches', filter: `session_id=eq.${sessionId}` },
          () => scheduleSessionRefresh(),
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'order_batch_items', filter: `session_id=eq.${sessionId}` },
          () => scheduleSessionRefresh(),
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'bill_requests', filter: `session_id=eq.${sessionId}` },
          () => scheduleSessionRefresh(),
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'waiter_calls', filter: `session_id=eq.${sessionId}` },
          () => scheduleSessionRefresh(),
        )
        .subscribe();
    });

    return () => {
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
