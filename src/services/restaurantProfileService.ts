import {
  MOCK_DEMO_RESTAURANT_ID,
  mockSubscriptionRepository,
} from '../repositories/mockSubscriptionRepository';
import type { SubscriptionRepository } from '../repositories/subscriptionRepository';
import type { RestaurantRole } from '../types/auth';
import type {
  ChangePasswordInput,
  OwnerProfile,
  ServiceResult,
  UpdateOwnerProfileInput,
} from '../types/subscription';
import { isValidPhone } from '../utils/authValidation';

export interface ProfileActorContext {
  role: RestaurantRole;
  restaurantId: string;
  userId: string;
}

const HAS_LETTER_REGEX = /[A-Za-z\u0600-\u06FF]/;
const HAS_DIGIT_REGEX = /\d/;

/**
 * خدمة الملف الشخصي لمالك المطعم (Restaurant Profile Service):
 * - تفصل تمامًا حساب مالك المطعم عن حسابات الكاشير والويتر.
 * - تمنع أي تعديل على بيانات مطعم أو مالك آخر.
 * - تحفظ البريد الإلكتروني للقراءة فقط ولا تسمح بتغييره من هذه الصفحة.
 * - تفصل واجهة تغيير كلمة المرور مع الحفاظ على مسار Supabase Auth دون تغيير تجريبي لكلمة مرور حقيقية.
 */

export function canAccessOwnerProfile(
  actor: ProfileActorContext,
  targetRestaurantId: string,
): ServiceResult<true> {
  if (actor.role !== 'owner') {
    return {
      ok: false,
      errorCode: 'OWNER_ONLY_FORBIDDEN',
      message:
        'صفحة الملف الشخصي مخصصة لمالك المطعم فقط ولا يمكن لحساب الكاشير أو الويتر الوصول إليها أو تعديلها.',
    };
  }

  if (!actor.restaurantId || actor.restaurantId !== targetRestaurantId) {
    return {
      ok: false,
      errorCode: 'CROSS_RESTAURANT_FORBIDDEN',
      message: 'غير مصرح بعرض أو تعديل بيانات مطعم أو مالك آخر.',
    };
  }

  return { ok: true, data: true };
}

export function getOwnerProfile(
  actor: ProfileActorContext,
  targetRestaurantId: string = MOCK_DEMO_RESTAURANT_ID,
  repo: SubscriptionRepository = mockSubscriptionRepository,
): ServiceResult<OwnerProfile> {
  const access = canAccessOwnerProfile(actor, targetRestaurantId);
  if (!access.ok) {
    return { ok: false, errorCode: access.errorCode, message: access.message };
  }

  const profile = repo.getOwnerProfile(targetRestaurantId);
  if (!profile) {
    return {
      ok: false,
      errorCode: 'PROFILE_NOT_FOUND',
      message: 'لم يتم العثور على الملف الشخصي التجريبي لهذا المطعم.',
    };
  }

  if (profile.ownerUserId !== actor.userId && actor.restaurantId !== profile.restaurantId) {
    return {
      ok: false,
      errorCode: 'CROSS_OWNER_FORBIDDEN',
      message: 'غير مصرح بالوصول إلى بيانات مالك آخر.',
    };
  }

  return { ok: true, data: profile };
}

export function validateOwnerProfileUpdate(
  input: UpdateOwnerProfileInput,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.ownerName.trim().length < 3) {
    errors.ownerName = 'يجب أن يتكون اسم المالك من 3 أحرف على الأقل.';
  }
  if (!isValidPhone(input.phone.trim())) {
    errors.phone = 'يرجى إدخال رقم هاتف صحيح (8 إلى 15 رقمًا).';
  }
  if (input.restaurantName.trim().length < 2) {
    errors.restaurantName = 'يجب أن يتكون اسم المطعم من حرفين على الأقل.';
  }
  if (input.address.trim().length < 5) {
    errors.address = 'يرجى إدخال عنوان واضح ومفصل للمطعم.';
  }
  return errors;
}

export function updateOwnerProfile(
  actor: ProfileActorContext,
  targetRestaurantId: string,
  input: UpdateOwnerProfileInput & { email?: string },
  repo: SubscriptionRepository = mockSubscriptionRepository,
): ServiceResult<OwnerProfile> {
  const access = canAccessOwnerProfile(actor, targetRestaurantId);
  if (!access.ok) {
    return { ok: false, errorCode: access.errorCode, message: access.message };
  }

  const existing = repo.getOwnerProfile(targetRestaurantId);
  if (!existing) {
    return {
      ok: false,
      errorCode: 'PROFILE_NOT_FOUND',
      message: 'لم يتم العثور على بيانات الملف الشخصي المطلوبة.',
    };
  }

  const fieldErrors = validateOwnerProfileUpdate(input);
  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      message: firstError,
    };
  }

  // البريد الإلكتروني للقراءة فقط دائمًا — يُتجاهل أي تغيير مُمرّر له
  const updated: OwnerProfile = {
    ...existing,
    ownerName: input.ownerName.trim(),
    phone: input.phone.trim(),
    restaurantName: input.restaurantName.trim(),
    address: input.address.trim(),
    email: existing.email,
    updatedAt: new Date().toISOString(),
  };

  repo.saveOwnerProfile(updated);
  return {
    ok: true,
    data: updated,
    message:
      'تم حفظ تعديلات الملف الشخصي في الوضع التجريبي فقط دون المساس بقاعدة بيانات Supabase.',
  };
}

export function validatePasswordChangeInput(
  input: ChangePasswordInput,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.currentPassword) {
    errors.currentPassword = 'يرجى إدخال كلمة المرور الحالية.';
  }
  if (!input.newPassword) {
    errors.newPassword = 'يرجى إدخال كلمة المرور الجديدة.';
  } else if (input.newPassword.length < 8) {
    errors.newPassword = 'يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.';
  } else if (
    !HAS_LETTER_REGEX.test(input.newPassword) ||
    !HAS_DIGIT_REGEX.test(input.newPassword)
  ) {
    errors.newPassword = 'يجب أن تحتوي كلمة المرور الجديدة على حروف وأرقام معًا.';
  } else if (input.newPassword === input.currentPassword) {
    errors.newPassword = 'يجب أن تختلف كلمة المرور الجديدة عن الحالية.';
  }

  if (!input.confirmNewPassword) {
    errors.confirmNewPassword = 'يرجى تأكيد كلمة المرور الجديدة.';
  } else if (input.newPassword !== input.confirmNewPassword) {
    errors.confirmNewPassword = 'كلمتا المرور غير متطابقتين.';
  }

  return errors;
}

/**
 * خدمة منفصلة لتغيير كلمة المرور:
 * تتحقق من المدخلات وصلاحية المالك فقط، ولا تنفّذ أي تغيير تجريبي لكلمة المرور الحقيقية.
 */
export async function requestOwnerPasswordChange(
  actor: ProfileActorContext,
  targetRestaurantId: string,
  input: ChangePasswordInput,
): Promise<ServiceResult<void>> {
  const access = canAccessOwnerProfile(actor, targetRestaurantId);
  if (!access.ok) {
    return { ok: false, errorCode: access.errorCode, message: access.message };
  }

  const errors = validatePasswordChangeInput(input);
  const firstError = Object.values(errors)[0];
  if (firstError) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      message: firstError,
    };
  }

  return {
    ok: false,
    errorCode: 'AUTH_PASSWORD_CHANGE_DEFERRED',
    message:
      'تم التحقق من صحة المدخلات بنجاح. تنفيذ تغيير كلمة المرور الحقيقية يتم عبر مسار Supabase Auth الرسمي أو رابط الاستعادة دون محاكاة تجريبية لكلمة المرور الفعلية.',
  };
}

export const restaurantProfileService = {
  canAccessOwnerProfile,
  getOwnerProfile,
  validateOwnerProfileUpdate,
  updateOwnerProfile,
  validatePasswordChangeInput,
  requestOwnerPasswordChange,
};
