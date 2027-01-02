import { useState } from 'react';
import { plansService } from '../../services/plansService';
import { APP_LOGO_URL } from '../../utils/sessionBootstrap';
import { PWAInstallButton } from '../PWAInstallButton';

interface PublicLandingViewProps {
  onNavigatePricing: () => void;
  onNavigateRegister: () => void;
  onNavigateLogin: () => void;
}

const LANDING_HERO_IMAGE = '/src/assets/images/qreza_landing_hero_1798881522812.jpg';

const CAPABILITIES = [
  {
    number: '01.',
    title: 'منيو رقمي وطلبات طاولات فورية',
    description:
      'يعرض العميل المنيو مباشرة عبر بطاقة QR الخاصة بطاولته، ويرسل الطلبات فتصل فورًا إلى شاشة الكاشير مع مراجعة مستقلة لكل صنف.',
  },
  {
    number: '02.',
    title: 'فاتورة مشتركة واحدة لكل جلسة طاولة',
    description:
      'تُجمع طلبات العميل وبنود الكاشير في فاتورة واحدة موحّدة بالأسعار المجمّدة، مع فصل الأصناف المعلّقة عن البنود المعتمدة قبل التحصيل.',
  },
  {
    number: '03.',
    title: 'استدعاءات النادل وطلبات الحساب',
    description:
      'تنبيهات لحظية لفريق الصالة عند طلب النادل أو طلب الفاتورة، مع صلاحيات مفصولة بوضوح بين المالك والكاشير والويتر.',
  },
  {
    number: '04.',
    title: 'تحكم كامل ببطاقات QR وباقات مرنة',
    description:
      'اختر عدد البطاقات والمدة المناسبة لمطعمك مع احتفاظ دائم ببياناتك وسجلاتك وروابط الطاولات عند الترقية أو التجديد.',
  },
];

const ACTIVATION_STEPS = [
  {
    step: '1',
    title: 'اختر الخطة المناسبة',
    desc: 'استعرض الأسعار والمدد وحد البطاقات بحرية قبل التسجيل، واحفظ اختيارك تلقائيًا.',
  },
  {
    step: '2',
    title: 'سجّل بيانات مطعمك',
    desc: 'قدّم طلب إنشاء الحساب عبر مسار التسجيل الرسمي مع بقاء الخطة المختارة مرتبطة بالطلب.',
  },
  {
    step: '3',
    title: 'مراجعة واعتماد الإدارة',
    desc: 'تعتمد الإدارة الحساب والخطة بشكل منفصل: عند قبول الخطة تُفعّل مباشرة، وعند رفضها تُفعّل المجانية تلقائيًا.',
  },
];

export function PublicLandingView({
  onNavigatePricing,
  onNavigateRegister,
  onNavigateLogin,
}: PublicLandingViewProps) {
  const [heroImageFailed, setHeroImageFailed] = useState(false);
  const plans = plansService.getAllPlans();

  return (
    <div className="w-full min-h-screen bg-obsidian text-neutral-100 flex flex-col">
      {/* شريط علوي موحد من 3 مناطق فقط */}
      <header className="w-full border-b border-gold/20 bg-obsidian/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="text-lg font-extrabold text-gold-gradient whitespace-nowrap shrink-0"
          >
            QREZA Restaurant
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-neutral-300">
            <a
              href="#features"
              className="hover:text-gold-light transition-colors whitespace-nowrap shrink-0"
            >
              المميزات
            </a>
            <button
              type="button"
              onClick={onNavigatePricing}
              className="hover:text-gold-light transition-colors whitespace-nowrap shrink-0"
            >
              الخطط والأسعار
            </button>
            <a
              href="#activation"
              className="hover:text-gold-light transition-colors whitespace-nowrap shrink-0"
            >
              آلية التفعيل
            </a>
            <button
              type="button"
              onClick={onNavigateLogin}
              className="hover:text-gold-light transition-colors whitespace-nowrap shrink-0"
            >
              تسجيل الدخول
            </button>
          </nav>

          <button
            type="button"
            onClick={onNavigateRegister}
            className="px-4 py-2 rounded-xl bg-gold text-obsidian text-xs sm:text-sm font-extrabold hover:bg-gold-light transition-colors whitespace-nowrap shrink-0"
          >
            إنشاء حساب مطعم
          </button>
        </div>
      </header>

      <main className="flex-grow">
        {/* القسم الرئيسي (Hero) */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-12 lg:pt-16 lg:pb-16">
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="flex items-center gap-3">
                <img
                  src={APP_LOGO_URL}
                  alt="شعار QREZA Restaurant"
                  className="w-12 h-12 rounded-2xl object-cover border border-gold/40 shrink-0"
                />
                <div className="text-xs text-neutral-400">
                  نظام إدارة المطاعم الذكي عبر بطاقات QR
                </div>
              </div>

              <h1
                className="text-3xl sm:text-4xl lg:text-5xl font-extrabold leading-tight text-white"
                style={{ textWrap: 'balance' }}
              >
                أدر صالة مطعمك والمنيو والطلبات من{' '}
                <span className="text-gold-gradient">لوحة واحدة واضحة</span>
              </h1>

              <p className="text-sm sm:text-base text-neutral-300 leading-relaxed max-w-xl">
                منصة <strong className="text-white">QREZA Restaurant</strong> تربط طاولات مطعمك
                ببطاقات QR موثوقة لاستقبال الطلبات، متابعة الفاتورة المشتركة، وتنظيم عمل
                المالك والكاشير والويتر بواجهة عربية سهلة تعمل على الجوال والويب.
              </p>

              <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={onNavigateRegister}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-gold text-obsidian text-sm font-extrabold hover:bg-gold-light transition-colors whitespace-nowrap"
                >
                  إنشاء حساب مطعم
                </button>
                <button
                  type="button"
                  onClick={onNavigatePricing}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-slatePanel border border-gold/45 text-gold-light text-sm font-bold hover:border-gold hover:bg-gold/10 transition-colors whitespace-nowrap"
                >
                  الخطط والأسعار
                </button>
                <button
                  type="button"
                  onClick={onNavigateLogin}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-charcoal border border-white/15 text-neutral-100 text-sm font-bold hover:border-gold/50 hover:text-gold-light transition-colors whitespace-nowrap"
                >
                  تسجيل الدخول
                </button>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-neutral-400">
                <span>5 خطط مرنة بالجنيه المصري</span>
                <span aria-hidden="true">·</span>
                <span>مهلة سماح 3 أيام دون حذف البيانات</span>
                <span aria-hidden="true">·</span>
                <PWAInstallButton />
              </div>
            </div>

            <div className="lg:col-span-6 min-h-[260px] sm:min-h-[340px] lg:min-h-[420px]">
              <div className="relative w-full h-full rounded-3xl overflow-hidden border border-gold/25 bg-slatePanel">
                {!heroImageFailed ? (
                  <img
                    src={LANDING_HERO_IMAGE}
                    alt="طاولة مطعم حديثة مع بطاقة QR ذهبية من QREZA"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImageFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slatePanel via-charcoal to-obsidian space-y-4">
                    <img
                      src={APP_LOGO_URL}
                      alt="QREZA Restaurant"
                      className="w-24 h-24 rounded-3xl object-cover border border-gold/40"
                    />
                    <p className="text-base font-bold text-gold-light">QREZA Restaurant</p>
                    <p className="text-xs text-neutral-400 max-w-xs">
                      إدارة المنيو الذكي والطاولات والفواتير المشتركة في واجهة واحدة.
                    </p>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent flex items-end p-5 sm:p-6">
                  <div className="space-y-1">
                    <p className="text-xs text-gold-light font-bold">
                      تشغيل موحّد للصالة والكاشير
                    </p>
                    <p className="text-sm text-white font-semibold">
                      من مسح بطاقة الطاولة حتى إغلاق الفاتورة المشتركة دون تعقيد.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* شريط أرقام موجز بعرض كامل أسفل القسم الرئيسي */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-10 pt-8 border-t border-gold/15">
            <div>
              <div className="text-2xl font-extrabold text-gold-light tabular-nums">5</div>
              <div className="text-xs text-neutral-400 mt-1">خطط واضحة ومعلنة</div>
            </div>
            <div>
              <div className="text-2xl font-extrabold text-white tabular-nums">4 – 32</div>
              <div className="text-xs text-neutral-400 mt-1">بطاقة QR لكل مطعم</div>
            </div>
            <div>
              <div className="text-2xl font-extrabold text-white tabular-nums">3 أيام</div>
              <div className="text-xs text-neutral-400 mt-1">مهلة سماح بعد الانتهاء</div>
            </div>
            <div>
              <div className="text-2xl font-extrabold text-white tabular-nums">3 أدوار</div>
              <div className="text-xs text-neutral-400 mt-1">مالك · كاشير · ويتر</div>
            </div>
          </div>
        </section>

        {/* المميزات الرئيسية */}
        <section id="features" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 border-t border-gold/15">
          <div className="max-w-2xl mb-8 space-y-2">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
              كل ما يحتاجه مطعمك لإدارة الطلبات اليومية
            </h2>
            <p className="text-sm text-neutral-400 leading-relaxed">
              واجهات واضحة تناسب جميع الأعمار والمستويات التقنية على الهاتف والكمبيوتر.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {CAPABILITIES.map((item) => (
              <div
                key={item.number}
                className="p-6 rounded-2xl bg-slatePanel/80 border border-gold/20 space-y-2.5"
              >
                <div className="text-sm font-bold text-gold tabular-nums">{item.number}</div>
                <h3 className="text-lg font-bold text-white">{item.title}</h3>
                <p className="text-sm text-neutral-300 leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* آلية التسجيل واعتماد الخطط */}
        <section id="activation" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 border-t border-gold/15">
          <div className="max-w-2xl mb-8 space-y-2">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
              خطوات بسيطة لبدء التشغيل
            </h2>
            <p className="text-sm text-neutral-400 leading-relaxed">
              لا يتم تفعيل أي خطة مدفوعة قبل موافقة إدارة المنصة، مع فصل كامل بين اعتماد الحساب
              واعتماد الخطة.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {ACTIVATION_STEPS.map((s) => (
              <div
                key={s.step}
                className="p-6 rounded-2xl bg-charcoal border border-white/10 space-y-3"
              >
                <div className="w-9 h-9 rounded-xl bg-gold/15 border border-gold/35 text-gold-light font-extrabold text-sm flex items-center justify-center tabular-nums">
                  {s.step}
                </div>
                <h3 className="text-base font-bold text-white">{s.title}</h3>
                <p className="text-sm text-neutral-400 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* لمحة سريعة عن الخطط والأسعار */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 border-t border-gold/15">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div className="space-y-1.5">
              <h2 className="text-2xl font-extrabold text-white">ملخص الخطط والأسعار</h2>
              <p className="text-sm text-neutral-400">
                الأسعار بالجنيه المصري — تصفّح التفاصيل الكاملة والمدد المتاحة دون تسجيل دخول.
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigatePricing}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gold text-obsidian text-sm font-extrabold hover:bg-gold-light transition-colors whitespace-nowrap self-start sm:self-auto"
            >
              عرض جميع الخطط والأسعار
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-gold/25 bg-slatePanel/70">
            <table className="w-full text-right text-sm min-w-[560px]">
              <thead className="bg-obsidian/90 text-gold-light border-b border-gold/20">
                <tr>
                  <th className="px-4 py-3 font-bold">الخطة</th>
                  <th className="px-4 py-3 font-bold">البطاقات</th>
                  <th className="px-4 py-3 font-bold">شهر</th>
                  <th className="px-4 py-3 font-bold">3 شهور</th>
                  <th className="px-4 py-3 font-bold">6 شهور</th>
                  <th className="px-4 py-3 font-bold">12 شهر</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-neutral-200">
                {plans.map((plan) => (
                  <tr key={plan.code} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-bold text-white">{plan.nameAr}</td>
                    <td className="px-4 py-3 tabular-nums">{plan.maxCards}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {plan.pricesByDuration[1] === 0
                        ? '0 ج.م'
                        : `${plan.pricesByDuration[1]} ج.م`}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-neutral-300">
                      {plan.pricesByDuration[3] !== undefined
                        ? `${plan.pricesByDuration[3]} ج.م`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-neutral-300">
                      {plan.pricesByDuration[6] !== undefined
                        ? `${plan.pricesByDuration[6]} ج.م`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-gold-light font-semibold">
                      {plan.pricesByDuration[12] !== undefined
                        ? `${plan.pricesByDuration[12]} ج.م`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="border-t border-gold/15 bg-obsidian/90">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-neutral-400">
          <div className="font-bold text-gold-light">QREZA Restaurant</div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={onNavigatePricing}
              className="hover:text-gold-light transition-colors"
            >
              الخطط والأسعار
            </button>
            <button
              type="button"
              onClick={onNavigateRegister}
              className="hover:text-gold-light transition-colors"
            >
              إنشاء حساب مطعم
            </button>
            <button
              type="button"
              onClick={onNavigateLogin}
              className="hover:text-gold-light transition-colors"
            >
              تسجيل الدخول
            </button>
          </div>
          <div>جميع الحقوق محفوظة — QREZA Restaurant</div>
        </div>
      </footer>
    </div>
  );
}
