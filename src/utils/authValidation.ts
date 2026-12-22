import type {
  FieldErrors,
  ForgotPasswordInput,
  LoginInput,
  RestaurantRegistrationInput,
} from '../types/auth';

export interface ValidationOutcome {
  valid: boolean;
  errors: FieldErrors;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const HAS_LETTER_REGEX = /[A-Za-z\u0600-\u06FF]/;
const HAS_DIGIT_REGEX = /\d/;

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/[\s\-()]/g, '');
}

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function isValidPhone(phone: string): boolean {
  const normalized = normalizePhoneDigits(phone.trim());
  const cleaned = normalized.startsWith('+') ? normalized.slice(1) : normalized;
  return /^\d{8,15}$/.test(cleaned);
}

export function validateRegistrationForm(
  input: RestaurantRegistrationInput,
): ValidationOutcome {
  const errors: FieldErrors = {};

  const restaurantName = input.restaurantName.trim();
  const ownerName = input.ownerName.trim();
  const phone = input.phone.trim();
  const email = input.email.trim();
  const address = input.address.trim();

  if (!restaurantName) {
    errors.restaurantName = 'يرجى إدخال اسم المطعم.';
  } else if (restaurantName.length < 2) {
    errors.restaurantName = 'يجب أن يتكون اسم المطعم من حرفين على الأقل.';
  }

  if (!ownerName) {
    errors.ownerName = 'يرجى إدخال اسم المالك أو المسؤول.';
  } else if (ownerName.length < 3) {
    errors.ownerName = 'يجب أن يتكون اسم المالك أو المسؤول من 3 أحرف على الأقل.';
  }

  if (!phone) {
    errors.phone = 'يرجى إدخال رقم الهاتف.';
  } else if (!isValidPhone(phone)) {
    errors.phone = 'يرجى إدخال رقم هاتف صحيح (من 8 إلى 15 رقمًا).';
  }

  if (!email) {
    errors.email = 'يرجى إدخال البريد الإلكتروني.';
  } else if (!isValidEmail(email)) {
    errors.email = 'صيغة البريد الإلكتروني غير صحيحة.';
  }

  if (!input.password) {
    errors.password = 'يرجى إدخال كلمة المرور.';
  } else if (input.password.length < 8) {
    errors.password = 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.';
  } else if (!HAS_LETTER_REGEX.test(input.password) || !HAS_DIGIT_REGEX.test(input.password)) {
    errors.password = 'يجب أن تحتوي كلمة المرور على حروف وأرقام معًا.';
  }

  if (!input.confirmPassword) {
    errors.confirmPassword = 'يرجى تأكيد كلمة المرور.';
  } else if (input.password !== input.confirmPassword) {
    errors.confirmPassword = 'كلمتا المرور غير متطابقتين.';
  }

  if (!address) {
    errors.address = 'يرجى إدخال عنوان المطعم.';
  } else if (address.length < 5) {
    errors.address = 'يرجى إدخال عنوان واضح ومفصل للمطعم.';
  }

  if (!input.acceptedTerms) {
    errors.acceptedTerms = 'يجب الموافقة على الشروط والأحكام للمتابعة.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateLoginForm(input: LoginInput): ValidationOutcome {
  const errors: FieldErrors = {};
  const email = input.email.trim();

  if (!email) {
    errors.email = 'يرجى إدخال البريد الإلكتروني.';
  } else if (!isValidEmail(email)) {
    errors.email = 'صيغة البريد الإلكتروني غير صحيحة.';
  }

  if (!input.password) {
    errors.password = 'يرجى إدخال كلمة المرور.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateForgotPasswordForm(
  input: ForgotPasswordInput,
): ValidationOutcome {
  const errors: FieldErrors = {};
  const email = input.email.trim();

  if (!email) {
    errors.email = 'يرجى إدخال البريد الإلكتروني المسجل.';
  } else if (!isValidEmail(email)) {
    errors.email = 'صيغة البريد الإلكتروني غير صحيحة.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
