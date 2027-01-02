import { useState } from 'react';
import type { FormEvent } from 'react';
import { MOCK_DEMO_OWNER_USER_ID, MOCK_DEMO_RESTAURANT_ID } from '../../repositories/mockSubscriptionRepository';
import { authService } from '../../services/authService';
import { restaurantProfileService } from '../../services/restaurantProfileService';
import type { RestaurantRole } from '../../types/auth';
import type { ChangePasswordInput, OwnerProfile, UpdateOwnerProfileInput } from '../../types/subscription';
import { ConfirmDialog } from '../ConfirmDialog';

interface OwnerProfileTabProps {
  role: RestaurantRole;
  accountEmail?: string | null;
  accountRestaurantName?: string | null;
  accountOwnerName?: string | null;
  onNotify: (message: string, icon?: string) => void;
}

export function OwnerProfileTab({
  role,
  accountEmail,
  accountRestaurantName,
  accountOwnerName,
  onNotify,
}: OwnerProfileTabProps) {
  const actor = {
    role,
    restaurantId: MOCK_DEMO_RESTAURANT_ID,
    userId: MOCK_DEMO_OWNER_USER_ID,
  };

  const initialRes = restaurantProfileService.getOwnerProfile(actor, MOCK_DEMO_RESTAURANT_ID);
  const initialProfile: OwnerProfile | null = initialRes.ok && initialRes.data ? initialRes.data : null;

  const [profileForm, setProfileForm] = useState<UpdateOwnerProfileInput>({
    ownerName: initialProfile?.ownerName ?? accountOwnerName ?? '',
    phone: initialProfile?.phone ?? '',
    restaurantName: initialProfile?.restaurantName ?? accountRestaurantName ?? '',
    address: initialProfile?.address ?? '',
  });
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileMessage, setProfileMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [passwordForm, setPasswordForm] = useState<ChangePasswordInput>({
    currentPassword: '',
    newPassword: '',
    confirmNewPassword: '',
  });
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [passwordNotice, setPasswordNotice] = useState<{
    tone: 'info' | 'error' | 'success';
    text: string;
  } | null>(null);
  const [sendingReset, setSendingReset] = useState(false);

  // فصل كامل بين حساب مالك المطعم وحسابات الكاشير والويتر
  if (role !== 'owner') {
    return (
      <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/35 text-sm text-red-200 space-y-2">
        <h3 className="text-base font-extrabold">وصول مرفوض — حساب المالك فقط</h3>
        <p className="leading-relaxed">
          صفحة الملف الشخصي لمالك المطعم مفصولة تمامًا عن حسابات الكاشير والويتر ولا يُسمح
          بعرضها أو تعديلها من أي دور آخر.
        </p>
      </div>
    );
  }

  const readOnlyEmail = initialProfile?.email || accountEmail || 'demo-owner@qreza.example';

  const handleRequestSaveProfile = (e: FormEvent) => {
    e.preventDefault();
    setProfileMessage(null);
    const errors = restaurantProfileService.validateOwnerProfileUpdate(profileForm);
    setProfileErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmSaveProfile = () => {
    setConfirmOpen(false);
    const res = restaurantProfileService.updateOwnerProfile(
      actor,
      MOCK_DEMO_RESTAURANT_ID,
      profileForm,
    );
    if (!res.ok) {
      const msg = res.message || 'تعذر حفظ بيانات الملف الشخصي.';
      setProfileMessage({ tone: 'error', text: msg });
      onNotify(msg, 'fa-triangle-exclamation');
      return;
    }
    const msg =
      res.message ||
      'تم تحديث بيانات الملف الشخصي في المستودع التجريبي فقط دون المساس بقاعدة البيانات الحقيقية.';
    setProfileMessage({ tone: 'success', text: msg });
    onNotify('تم حفظ الملف الشخصي (وضع تجريبي)', 'fa-circle-check');
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordNotice(null);
    const errors = restaurantProfileService.validatePasswordChangeInput(passwordForm);
    setPasswordErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const res = await restaurantProfileService.requestOwnerPasswordChange(
      actor,
      MOCK_DEMO_RESTAURANT_ID,
      passwordForm,
    );
    setPasswordNotice({
      tone: res.errorCode === 'AUTH_PASSWORD_CHANGE_DEFERRED' ? 'info' : 'error',
      text:
        res.message ||
        'يتم تغيير كلمة المرور الحقيقية عبر مسار Supabase Auth الرسمي فقط.',
    });
    setPasswordForm({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
  };

  const handleSendOfficialResetLink = async () => {
    setPasswordNotice(null);
    setSendingReset(true);
    try {
      const res = await authService.requestPasswordReset({ email: readOnlyEmail });
      setPasswordNotice({
        tone: res.ok ? 'success' : 'info',
        text:
          res.message ||
          'مسار استعادة كلمة المرور عبر Supabase Auth جاهز عند ضبط متغيرات البيئة.',
      });
    } finally {
      setSendingReset(false);
    }
  };

  const inputClass = (hasError: boolean) =>
    `w-full min-h-[44px] bg-charcoal border rounded-xl px-4 py-2.5 text-sm text-white outline-none transition-colors ${
      hasError ? 'border-red-500/70 focus:border-red-400' : 'border-gold/30 focus:border-gold'
    }`;

  return (
    <div className="max-w-3xl space-y-8">
      <div className="p-4 rounded-2xl bg-gold/10 border border-gold/30 text-sm text-neutral-200 leading-relaxed">
        <strong className="text-gold-light">صفحة مالك المطعم (بيئة تجريبية): </strong>
        التعديلات أدناه تُحفظ في المستودع التجريبي فقط دون تعديل جداول Supabase الحقيقية.
        البريد الإلكتروني للقراءة فقط ولا يمكن تغييره من هذه الصفحة.
      </div>

      {/* بيانات المالك والمطعم */}
      <form
        onSubmit={handleRequestSaveProfile}
        noValidate
        className="p-5 sm:p-6 rounded-2xl bg-obsidian/80 border border-gold/25 space-y-5"
      >
        <div className="space-y-1">
          <h3 className="text-lg font-extrabold text-white">بيانات المالك والمطعم</h3>
          <p className="text-xs text-neutral-400">
            لا يُسمح بتعديل بيانات مطعم أو مالك آخر. سيُطلب منك التأكيد قبل حفظ أي تعديل.
          </p>
        </div>

        {profileMessage && (
          <div
            role="status"
            className={`p-3.5 rounded-xl border text-sm ${
              profileMessage.tone === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-100'
                : 'bg-red-500/10 border-red-500/40 text-red-100'
            }`}
          >
            {profileMessage.text}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="profileOwnerName" className="block text-sm font-bold text-neutral-200">
              اسم المالك
            </label>
            <input
              id="profileOwnerName"
              type="text"
              value={profileForm.ownerName}
              onChange={(e) => {
                setProfileForm((p) => ({ ...p, ownerName: e.target.value }));
                setProfileErrors((prev) => ({ ...prev, ownerName: '' }));
              }}
              className={inputClass(Boolean(profileErrors.ownerName))}
            />
            {profileErrors.ownerName && (
              <p className="text-xs text-red-300 font-semibold">{profileErrors.ownerName}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profilePhone" className="block text-sm font-bold text-neutral-200">
              رقم الهاتف
            </label>
            <input
              id="profilePhone"
              type="tel"
              dir="ltr"
              value={profileForm.phone}
              onChange={(e) => {
                setProfileForm((p) => ({ ...p, phone: e.target.value }));
                setProfileErrors((prev) => ({ ...prev, phone: '' }));
              }}
              className={`${inputClass(Boolean(profileErrors.phone))} text-right`}
            />
            {profileErrors.phone && (
              <p className="text-xs text-red-300 font-semibold">{profileErrors.phone}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profileRestaurantName" className="block text-sm font-bold text-neutral-200">
              اسم المطعم
            </label>
            <input
              id="profileRestaurantName"
              type="text"
              value={profileForm.restaurantName}
              onChange={(e) => {
                setProfileForm((p) => ({ ...p, restaurantName: e.target.value }));
                setProfileErrors((prev) => ({ ...prev, restaurantName: '' }));
              }}
              className={inputClass(Boolean(profileErrors.restaurantName))}
            />
            {profileErrors.restaurantName && (
              <p className="text-xs text-red-300 font-semibold">
                {profileErrors.restaurantName}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profileEmail" className="block text-sm font-bold text-neutral-200">
              البريد الإلكتروني (للقراءة فقط)
            </label>
            <input
              id="profileEmail"
              type="email"
              dir="ltr"
              value={readOnlyEmail}
              readOnly
              disabled
              className="w-full min-h-[44px] bg-black/40 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-neutral-400 text-right cursor-not-allowed"
            />
            <p className="text-[11px] text-neutral-500">
              لا يمكن تغيير البريد الإلكتروني من صفحة الملف الشخصي.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="profileAddress" className="block text-sm font-bold text-neutral-200">
            عنوان المطعم
          </label>
          <textarea
            id="profileAddress"
            rows={2}
            value={profileForm.address}
            onChange={(e) => {
              setProfileForm((p) => ({ ...p, address: e.target.value }));
              setProfileErrors((prev) => ({ ...prev, address: '' }));
            }}
            className={`${inputClass(Boolean(profileErrors.address))} resize-none`}
          />
          {profileErrors.address && (
            <p className="text-xs text-red-300 font-semibold">{profileErrors.address}</p>
          )}
        </div>

        <button
          type="submit"
          className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gold text-obsidian text-sm font-extrabold hover:bg-gold-light transition-colors"
        >
          حفظ التعديلات
        </button>
      </form>

      {/* قسم كلمة المرور المنفصل */}
      <form
        onSubmit={handlePasswordSubmit}
        noValidate
        className="p-5 sm:p-6 rounded-2xl bg-obsidian/80 border border-gold/25 space-y-5"
      >
        <div className="space-y-1">
          <h3 className="text-lg font-extrabold text-white">كلمة المرور والأمان</h3>
          <p className="text-xs text-neutral-400 leading-relaxed">
            هذا النموذج منفصل تمامًا ويحافظ على مسار Supabase Auth الرسمي. لا يتم تنفيذ أي
            تغيير تجريبي لكلمة المرور الحقيقية.
          </p>
        </div>

        {passwordNotice && (
          <div
            role="status"
            className={`p-3.5 rounded-xl border text-sm leading-relaxed ${
              passwordNotice.tone === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-100'
                : passwordNotice.tone === 'error'
                  ? 'bg-red-500/10 border-red-500/40 text-red-100'
                  : 'bg-blue-500/10 border-blue-500/40 text-blue-100'
            }`}
          >
            {passwordNotice.text}
          </div>
        )}

        <div className="grid sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="pwCurrent" className="block text-xs font-bold text-neutral-200">
              كلمة المرور الحالية
            </label>
            <input
              id="pwCurrent"
              type="password"
              dir="ltr"
              autoComplete="current-password"
              value={passwordForm.currentPassword}
              onChange={(e) => {
                setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }));
                setPasswordErrors((prev) => ({ ...prev, currentPassword: '' }));
              }}
              className={`${inputClass(Boolean(passwordErrors.currentPassword))} text-right`}
            />
            {passwordErrors.currentPassword && (
              <p className="text-xs text-red-300">{passwordErrors.currentPassword}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pwNew" className="block text-xs font-bold text-neutral-200">
              كلمة المرور الجديدة
            </label>
            <input
              id="pwNew"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={passwordForm.newPassword}
              onChange={(e) => {
                setPasswordForm((p) => ({ ...p, newPassword: e.target.value }));
                setPasswordErrors((prev) => ({ ...prev, newPassword: '' }));
              }}
              className={`${inputClass(Boolean(passwordErrors.newPassword))} text-right`}
            />
            {passwordErrors.newPassword && (
              <p className="text-xs text-red-300">{passwordErrors.newPassword}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pwConfirm" className="block text-xs font-bold text-neutral-200">
              تأكيد كلمة المرور
            </label>
            <input
              id="pwConfirm"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={passwordForm.confirmNewPassword}
              onChange={(e) => {
                setPasswordForm((p) => ({ ...p, confirmNewPassword: e.target.value }));
                setPasswordErrors((prev) => ({ ...prev, confirmNewPassword: '' }));
              }}
              className={`${inputClass(Boolean(passwordErrors.confirmNewPassword))} text-right`}
            />
            {passwordErrors.confirmNewPassword && (
              <p className="text-xs text-red-300">{passwordErrors.confirmNewPassword}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-charcoal border border-gold/40 text-gold-light text-sm font-bold hover:bg-gold/10 transition-colors"
          >
            التحقق وتجهيز طلب التغيير
          </button>
          <button
            type="button"
            disabled={sendingReset}
            onClick={handleSendOfficialResetLink}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slatePanel border border-white/15 text-neutral-200 text-sm font-bold hover:border-gold/40 disabled:opacity-50"
          >
            {sendingReset ? 'جاري الإرسال...' : 'إرسال رابط إعادة التعيين الرسمي'}
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmOpen}
        title="تأكيد حفظ تعديلات الملف الشخصي"
        message="هل أنت متأكد من رغبتك في حفظ التعديلات على بيانات المالك والمطعم داخل المستودع التجريبي؟ لن تتغير قاعدة بيانات Supabase أو البريد الإلكتروني."
        confirmLabel="نعم، احفظ التعديلات"
        cancelLabel="مراجعة"
        onConfirm={handleConfirmSaveProfile}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
