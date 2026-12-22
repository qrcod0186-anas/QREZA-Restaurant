import {
  authService,
  buildStatusPreviewAccount,
  canAccessRestaurantDashboard,
} from '../services/authService';
import type { RestaurantAccountStatus, RestaurantAccountSummary } from '../types/auth';
import {
  validateForgotPasswordForm,
  validateLoginForm,
  validateRegistrationForm,
} from '../utils/authValidation';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} | expected=${String(expected)} actual=${String(actual)}`);
  }
}

function assertTrue(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

function createRealAccount(
  status: RestaurantAccountStatus,
  id: string | null = 'rest_001',
): RestaurantAccountSummary {
  return {
    id,
    restaurantName: 'مطعم النخيل',
    ownerName: 'أحمد محمد',
    email: 'owner@nakheel.example',
    phone: '+201001234567',
    address: 'القاهرة - مدينة نصر',
    status,
    rejectionReason: status === 'rejected' ? 'بيانات غير مكتملة' : null,
    suspensionMessage: status === 'suspended' ? 'الحساب موقوف مؤقتًا' : null,
    submittedAtDisplay: '12:00 م',
    isPreviewOnly: false,
  };
}

export async function runAuthTests(): Promise<void> {
  const results: string[] = [];

  // 1. رفض null
  assertEqual(canAccessRestaurantDashboard(null), false, 'null must be rejected');
  assertEqual(authService.canAccessDashboard(null), false, 'adapter null must be rejected');
  results.push('PASS #1: رفض null');

  // 2. رفض Approved Preview
  const approvedPreview = buildStatusPreviewAccount('approved');
  assertEqual(approvedPreview.status, 'approved', 'preview status should stay approved for UI');
  assertEqual(approvedPreview.isPreviewOnly, true, 'preview must set isPreviewOnly=true');
  assertEqual(
    canAccessRestaurantDashboard(approvedPreview),
    false,
    'Approved Preview must be rejected',
  );
  // حتى لو كان لحساب المعاينة id غير فارغ، يجب رفضه طالما isPreviewOnly=true
  const approvedPreviewWithId: RestaurantAccountSummary = {
    ...createRealAccount('approved', 'rest_preview_1'),
    isPreviewOnly: true,
  };
  assertEqual(
    canAccessRestaurantDashboard(approvedPreviewWithId),
    false,
    'Approved Preview with id must still be rejected',
  );
  results.push('PASS #2: رفض Approved Preview حتى مع وجود معرّف');

  // 3. رفض الحساب المعتمد الذي لا يمتلك معرّفًا حقيقيًا
  assertEqual(
    canAccessRestaurantDashboard(createRealAccount('approved', null)),
    false,
    'approved account with null id must be rejected',
  );
  assertEqual(
    canAccessRestaurantDashboard(createRealAccount('approved', '')),
    false,
    'approved account with empty id must be rejected',
  );
  assertEqual(
    canAccessRestaurantDashboard(createRealAccount('approved', '   ')),
    false,
    'approved account with whitespace id must be rejected',
  );
  results.push('PASS #3: رفض الحساب المعتمد بدون معرّف حقيقي (null / فارغ / مسافات)');

  // 4. رفض الحسابات الحقيقية غير المعتمدة
  assertEqual(
    canAccessRestaurantDashboard(createRealAccount('pending', 'rest_002')),
    false,
    'real pending account must be rejected',
  );
  assertEqual(
    canAccessRestaurantDashboard(createRealAccount('rejected', 'rest_003')),
    false,
    'real rejected account must be rejected',
  );
  assertEqual(
    canAccessRestaurantDashboard(createRealAccount('suspended', 'rest_004')),
    false,
    'real suspended account must be rejected',
  );
  results.push('PASS #4: رفض الحسابات الحقيقية غير المعتمدة (pending / rejected / suspended)');

  // 5. قبول الحساب الحقيقي الموثق والمعتمد فقط
  const validRealApproved = createRealAccount('approved', 'rest_verified_100');
  assertEqual(
    canAccessRestaurantDashboard(validRealApproved),
    true,
    'real verified approved account must be allowed',
  );
  assertEqual(
    authService.canAccessDashboard(validRealApproved),
    true,
    'adapter must allow real verified approved account',
  );
  results.push('PASS #5: قبول الحساب الحقيقي الموثق والمعتمد فقط');

  // 6. استمرار توفر جميع حالات المعاينة الأربع دون كشف كلمات مرور
  const statuses: RestaurantAccountStatus[] = ['pending', 'approved', 'rejected', 'suspended'];
  for (const status of statuses) {
    const preview = buildStatusPreviewAccount(status);
    assertEqual(preview.status, status, `preview status mismatch for ${status}`);
    assertEqual(preview.isPreviewOnly, true, `preview flag missing for ${status}`);
    assertEqual(preview.id, null, `preview id must be null for ${status}`);
    assertEqual(
      canAccessRestaurantDashboard(preview),
      false,
      `preview ${status} must never access dashboard`,
    );
    assertEqual('password' in preview, false, `preview ${status} must not contain password`);
    if (status === 'rejected') {
      assertTrue(Boolean(preview.rejectionReason), 'rejected preview must have reason');
    }
    if (status === 'suspended') {
      assertTrue(Boolean(preview.suspensionMessage), 'suspended preview must have message');
    }
  }
  results.push('PASS #6: استمرار عرض جميع حالات المعاينة الأربع ومنعها جميعًا من دخول اللوحة');

  // 7. بقاء خدمات المصادقة غير متصلة بشكل صريح + فحص التحقق من المدخلات
  const emptyReg = validateRegistrationForm({
    restaurantName: '',
    ownerName: '',
    phone: '',
    email: '',
    password: '',
    confirmPassword: '',
    address: '',
    acceptedTerms: false,
  });
  assertEqual(emptyReg.valid, false, 'empty registration must fail validation');

  const validRegInput = {
    restaurantName: 'مطعم النخيل',
    ownerName: 'أحمد محمد',
    phone: '+201001234567',
    email: 'owner@nakheel.example',
    password: 'Password1',
    confirmPassword: 'Password1',
    address: 'القاهرة - مدينة نصر',
    acceptedTerms: true,
  };
  assertEqual(validateRegistrationForm(validRegInput).valid, true, 'valid registration should pass');
  assertEqual((await authService.signUpRestaurant(validRegInput)).errorCode, 'AUTH_NOT_CONFIGURED', 'signup unlinked');
  assertEqual(validateLoginForm({ email: 'bad', password: '' }).valid, false, 'invalid login fails');
  assertEqual((await authService.signIn({ email: 'a@b.co', password: 'secret' })).errorCode, 'AUTH_NOT_CONFIGURED', 'signin unlinked');
  assertEqual(validateForgotPasswordForm({ email: 'bad' }).valid, false, 'invalid reset email fails');
  assertEqual((await authService.requestPasswordReset({ email: 'a@b.co' })).errorCode, 'AUTH_NOT_CONFIGURED', 'reset unlinked');
  results.push('PASS #7: التحقق من النماذج وبقاء المصادقة غير متصلة بـ Supabase بصراحة');

  for (const line of results) {
    console.log(line);
  }
  console.log(`SUMMARY: ${results.length}/${results.length} passed`);
}

runAuthTests().catch((err) => {
  console.error('FAIL:', err instanceof Error ? err.message : String(err));
  throw err;
});
