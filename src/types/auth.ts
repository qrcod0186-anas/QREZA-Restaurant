export type RestaurantAccountStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'suspended';

export type AuthView =
  | 'landing'
  | 'pricing'
  | 'login'
  | 'register'
  | 'complete_profile'
  | 'forgot_password'
  | 'status'
  | 'dashboard';

export interface RestaurantRegistrationInput {
  restaurantName: string;
  ownerName: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  address: string;
  acceptedTerms: boolean;
}

export interface CompleteRestaurantProfileInput {
  restaurantName: string;
  phone: string;
  address: string;
  legalName?: string;
  description?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface ForgotPasswordInput {
  email: string;
}

export type RestaurantRole = 'owner' | 'cashier' | 'waiter';

export interface RestaurantAccountSummary {
  id: string | null;
  ownerUserId?: string | null;
  serviceId?: string | null;
  role?: RestaurantRole;
  staffMemberId?: string | null;
  restaurantName: string;
  legalName?: string | null;
  description?: string | null;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  ownerName: string;
  email: string;
  phone: string;
  address: string;
  status: RestaurantAccountStatus;
  adminNotes?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  suspensionMessage?: string | null;
  submittedAtDisplay?: string | null;
  isPreviewOnly: boolean;
}

export type AuthErrorCode =
  | 'AUTH_NOT_CONFIGURED'
  | 'VALIDATION_ERROR'
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_NOT_APPROVED'
  | 'EMAIL_CONFIRMATION_REQUIRED'
  | 'RESTAURANT_PROFILE_MISSING'
  | 'SERVICE_NOT_FOUND'
  | 'RLS_DENIED'
  | 'CONFLICT'
  | 'NETWORK_ERROR'
  | 'UNKNOWN_ERROR';

export interface AuthResult<T = void> {
  ok: boolean;
  data?: T;
  errorCode?: AuthErrorCode;
  message?: string;
}

export interface FieldErrors<T extends string = string> {
  [key: string]: string | undefined;
  _form?: string;
}

export interface AuthServiceAdapter {
  readonly isConfigured: boolean;
  readonly providerName: string;
  signUpRestaurant(
    input: RestaurantRegistrationInput,
  ): Promise<AuthResult<RestaurantAccountSummary>>;
  completeRestaurantProfile(
    input: CompleteRestaurantProfileInput,
  ): Promise<AuthResult<RestaurantAccountSummary>>;
  signIn(input: LoginInput): Promise<AuthResult<RestaurantAccountSummary>>;
  requestPasswordReset(input: ForgotPasswordInput): Promise<AuthResult<void>>;
  signOut(): Promise<AuthResult<void>>;
  getCurrentAccount(): Promise<AuthResult<RestaurantAccountSummary | null>>;
  canAccessDashboard(account: RestaurantAccountSummary | null): boolean;
}
