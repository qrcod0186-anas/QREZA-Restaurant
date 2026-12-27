import { APP_LOGO_URL } from '../utils/sessionBootstrap';

interface SplashScreenProps {
  /** يصبح true بعد مرور 3 ثوانٍ إذا استمر فحص الجلسة بسبب بطء الاتصال */
  isExtendedWait: boolean;
  /** يُملأ عند توقف فحص الجلسة بسبب انقطاع الشبكة أو انتهاء المهلة أو خطأ */
  errorReason: string | null;
  errorCode?: 'OFFLINE' | 'TIMEOUT' | 'NETWORK_ERROR' | 'AUTH_CHECK_FAILED' | null;
  onRetry: () => void;
  onContinueToLogin: () => void;
}

export function SplashScreen({
  isExtendedWait,
  errorReason,
  errorCode,
  onRetry,
  onContinueToLogin,
}: SplashScreenProps) {
  const isError = Boolean(errorReason);

  const errorIcon =
    errorCode === 'OFFLINE'
      ? 'fa-wifi'
      : errorCode === 'TIMEOUT'
        ? 'fa-clock'
        : 'fa-triangle-exclamation';

  const errorTitle =
    errorCode === 'OFFLINE'
      ? 'انقطع الاتصال بالشبكة'
      : errorCode === 'TIMEOUT'
        ? 'انتهت مهلة فحص الجلسة'
        : 'تعذر إكمال فحص الجلسة';

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 text-center select-none overflow-hidden"
      style={{
        background:
          'radial-gradient(circle at 50% 38%, rgba(212, 175, 55, 0.14) 0%, rgba(24, 27, 32, 0.97) 44%, #0f1115 100%)',
      }}
      role={isError ? 'alert' : 'status'}
      aria-live="polite"
    >
      {/* هالات خلفية ناعمة متناغمة مع ألوان الشعار الذهبي */}
      <div
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[460px] h-[460px] rounded-full blur-3xl opacity-25"
        style={{ background: 'radial-gradient(circle, #d4af37 0%, transparent 70%)' }}
      />
      <div
        className="pointer-events-none absolute -bottom-28 right-1/4 w-[360px] h-[360px] rounded-full blur-3xl opacity-15"
        style={{ background: 'radial-gradient(circle, #c98a3b 0%, transparent 70%)' }}
      />

      <div className="relative z-10 w-full max-w-md flex flex-col items-center gap-5">
        {/* الصورة الرسمية المرفقة */}
        <div className="relative">
          <div
            className={`absolute -inset-2 rounded-[2.25rem] blur-xl opacity-45 transition-opacity duration-700 ${
              isError ? 'bg-red-500/30' : 'bg-gold/35 animate-pulse'
            }`}
          />
          <img
            src={APP_LOGO_URL}
            alt="QREZA Restaurant"
            className="relative w-44 h-44 sm:w-52 sm:h-52 object-cover rounded-[2rem] border border-gold/40 shadow-2xl"
          />
        </div>

        {/* اسم التطبيق */}
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-gold-gradient">
            QREZA Restaurant
          </h1>
          <p className="text-xs sm:text-sm text-neutral-300 font-semibold">
            لوحة إدارة المطعم
          </p>
        </div>

        {!isError ? (
          <div className="w-full max-w-xs space-y-3 pt-1">
            {/* شريط تقدم هادئ ومتناغم مع الشعار */}
            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full animate-pulse"
                style={{
                  width: isExtendedWait ? '85%' : '65%',
                  background:
                    'linear-gradient(90deg, #b8862b 0%, #d4af37 55%, #f5d27a 100%)',
                  transition: 'width 0.8s ease-out',
                }}
              />
            </div>

            <div className="flex items-center justify-center gap-2 text-xs text-gold-light/90 font-semibold">
              <i className="fa-solid fa-spinner fa-spin text-gold" />
              <span>
                {isExtendedWait
                  ? 'الاتصال بطيء — ما زال التحقق من الجلسة جاريًا...'
                  : 'جاري التحقق من الجلسة...'}
              </span>
            </div>
          </div>
        ) : (
          <div className="w-full p-4 rounded-2xl bg-slatePanel/90 border border-red-500/40 shadow-xl space-y-3 text-right">
            <div className="flex items-center gap-2 text-sm font-bold text-red-300">
              <i className={`fa-solid ${errorIcon}`} />
              <span>{errorTitle}</span>
            </div>
            <p className="text-xs text-neutral-200 leading-relaxed">{errorReason}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={onRetry}
                className="flex-1 py-2.5 px-4 rounded-xl bg-gold hover:bg-gold-light text-obsidian text-xs font-extrabold transition-colors"
              >
                <i className="fa-solid fa-rotate-right ml-1.5" />
                إعادة المحاولة
              </button>
              <button
                type="button"
                onClick={onContinueToLogin}
                className="flex-1 py-2.5 px-4 rounded-xl bg-charcoal border border-gold/40 text-gold-light text-xs font-bold hover:bg-gold/15 transition-colors"
              >
                <i className="fa-solid fa-right-to-bracket ml-1.5" />
                تسجيل الدخول
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
