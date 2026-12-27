import type { AuthResult, RestaurantAccountSummary } from '../types/auth';

export const APP_LOGO_URL = '/assets/aistudio/1798287983087_f5a44d22.jpg';
export const MIN_SPLASH_DURATION_MS = 3000;
export const SESSION_CHECK_TIMEOUT_MS = 12000;

export type SessionBootstrapOutcome =
  | { status: 'authenticated_approved'; account: RestaurantAccountSummary }
  | { status: 'authenticated_status'; account: RestaurantAccountSummary }
  | { status: 'profile_missing' }
  | { status: 'unauthenticated' }
  | {
      status: 'error';
      errorCode: 'OFFLINE' | 'TIMEOUT' | 'NETWORK_ERROR' | 'AUTH_CHECK_FAILED';
      reason: string;
    };

export interface SessionBootstrapDeps {
  isConfigured: boolean;
  getCurrentAccount: () => Promise<AuthResult<RestaurantAccountSummary | null>>;
  canAccessDashboard: (account: RestaurantAccountSummary | null) => boolean;
  isOnline?: () => boolean;
  minDurationMs?: number;
  timeoutMs?: number;
  onMinDurationElapsed?: () => void;
  signal?: AbortSignal;
}

function defaultIsOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

function classifyFailureReason(
  res: AuthResult<RestaurantAccountSummary | null>,
): {
  errorCode: 'OFFLINE' | 'NETWORK_ERROR' | 'AUTH_CHECK_FAILED';
  reason: string;
} {
  if (res.errorCode === 'NETWORK_ERROR') {
    return {
      errorCode: 'NETWORK_ERROR',
      reason:
        res.message?.trim() ||
        'تعذر الاتصال بخادم المصادقة للتحقق من الجلسة. تحقق من اتصال الإنترنت ثم أعد المحاولة.',
    };
  }
  return {
    errorCode: 'AUTH_CHECK_FAILED',
    reason:
      res.message?.trim() ||
      'حدث خطأ غير متوقع أثناء التحقق من حالة الجلسة.',
  };
}

/**
 * ينفّذ فحص الجلسة بالتوازي مع الحد الأدنى لمدة شاشة البداية (Splash):
 * - لا ينتهي قبل مرور minDurationMs (افتراضيًا 3 ثوانٍ).
 * - إذا استغرق فحص الجلسة وقتًا أطول من 3 ثوانٍ، يستمر الانتظار حتى ينتهي الفحص الفعلي.
 * - إذا تعذر الاتصال أو تجاوز الفحص الحد الأقصى timeoutMs (افتراضيًا 12 ثانية)،
 *   يُنهي شاشة البداية ويعيد سبب التوقف بوضوح حتى لا تعلق الشاشة أبدًا.
 */
export async function runSplashSessionBootstrap(
  deps: SessionBootstrapDeps,
): Promise<SessionBootstrapOutcome> {
  const minDurationMs = Math.max(0, deps.minDurationMs ?? MIN_SPLASH_DURATION_MS);
  const timeoutMs = Math.max(1, deps.timeoutMs ?? SESSION_CHECK_TIMEOUT_MS);
  const checkOnline = deps.isOnline ?? defaultIsOnline;

  let minTimer: ReturnType<typeof setTimeout> | null = null;
  let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

  const minWaitPromise = new Promise<void>((resolve) => {
    if (minDurationMs === 0) {
      resolve();
      return;
    }
    minTimer = setTimeout(() => {
      minTimer = null;
      deps.onMinDurationElapsed?.();
      resolve();
    }, minDurationMs);
  });

  const cleanupTimers = () => {
    if (minTimer !== null) {
      clearTimeout(minTimer);
      minTimer = null;
    }
    if (timeoutTimer !== null) {
      clearTimeout(timeoutTimer);
      timeoutTimer = null;
    }
  };

  try {
    // 1) إذا لم تكن متغيرات Supabase مضبوطة ننتظر الحد الأدنى ثم نحوّل لشاشة الدخول
    if (!deps.isConfigured) {
      await minWaitPromise;
      return { status: 'unauthenticated' };
    }

    // 2) اكتشاف انقطاع الشبكة فورًا مع احترام الحد الأدنى لمدة شاشة البداية
    if (!checkOnline()) {
      await minWaitPromise;
      return {
        status: 'error',
        errorCode: 'OFFLINE',
        reason:
          'لا يوجد اتصال بالإنترنت حاليًا. تعذر فحص حالة الجلسة — تحقق من الشبكة ثم أعد المحاولة.',
      };
    }

    // 3) تنفيذ فحص الجلسة مع حد أقصى للانتظار (Timeout) لمنع تعليق شاشة البداية
    let checkSettled = false;

    const timeoutPromise = new Promise<SessionBootstrapOutcome>((resolve) => {
      timeoutTimer = setTimeout(() => {
        timeoutTimer = null;
        if (checkSettled) return;
        resolve({
          status: 'error',
          errorCode: 'TIMEOUT',
          reason:
            'انتهت مهلة التحقق من الجلسة بسبب بطء أو انقطاع الاتصال بالخادم. أعد المحاولة أو انتقل لتسجيل الدخول.',
        });
      }, timeoutMs);
    });

    const sessionCheckPromise = (async (): Promise<SessionBootstrapOutcome> => {
      try {
        const res = await deps.getCurrentAccount();
        checkSettled = true;
        if (timeoutTimer !== null) {
          clearTimeout(timeoutTimer);
          timeoutTimer = null;
        }

        if (res.ok && res.data) {
          return deps.canAccessDashboard(res.data)
            ? { status: 'authenticated_approved', account: res.data }
            : { status: 'authenticated_status', account: res.data };
        }

        if (res.ok && !res.data) {
          return { status: 'unauthenticated' };
        }

        if (res.errorCode === 'RESTAURANT_PROFILE_MISSING') {
          return { status: 'profile_missing' };
        }

        if (!checkOnline()) {
          return {
            status: 'error',
            errorCode: 'OFFLINE',
            reason:
              'انقطع الاتصال بالإنترنت أثناء فحص الجلسة. تحقق من الشبكة ثم أعد المحاولة.',
          };
        }

        const failure = classifyFailureReason(res);
        return { status: 'error', ...failure };
      } catch (err) {
        checkSettled = true;
        if (timeoutTimer !== null) {
          clearTimeout(timeoutTimer);
          timeoutTimer = null;
        }

        if (!checkOnline()) {
          return {
            status: 'error',
            errorCode: 'OFFLINE',
            reason:
              'انقطع الاتصال بالإنترنت أثناء فحص الجلسة. تحقق من الشبكة ثم أعد المحاولة.',
          };
        }

        const message = err instanceof Error ? err.message.trim() : '';
        const looksNetwork =
          /fetch|network|timeout|offline|abort/i.test(message);
        return {
          status: 'error',
          errorCode: looksNetwork ? 'NETWORK_ERROR' : 'AUTH_CHECK_FAILED',
          reason: looksNetwork
            ? 'تعذر الاتصال بخادم المصادقة أثناء فحص الجلسة. تحقق من الاتصال ثم أعد المحاولة.'
            : message || 'حدث خطأ غير متوقع أثناء فحص الجلسة.',
        };
      }
    })();

    const outcome = await Promise.race([sessionCheckPromise, timeoutPromise]);

    // نضمن عدم الخروج من Splash قبل مرور الحد الأدنى (3 ثوانٍ)
    if (!deps.signal?.aborted) {
      await minWaitPromise;
    }

    return outcome;
  } finally {
    cleanupTimers();
  }
}
