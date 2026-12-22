export type RestaurantAccountStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'suspended';

export type AuthView =
  | 'login'
  | 'register'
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

export interface LoginInput {
  email: string;
  password: string;
}

export interface ForgotPasswordInput {
  email: string;
}

export interface RestaurantAccountSummary {
  id: string | null;
  restaurantName: string;
  ownerName: string;
  email: string;
  phone: string;
  address: string;
  status: RestaurantAccountStatus;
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
  signIn(input: LoginInput): Promise<AuthResult<RestaurantAccountSummary>>;
  requestPasswordReset(input: ForgotPasswordInput): Promise<AuthResult<void>>;
  signOut(): Promise<AuthResult<void>>;
  getCurrentAccount(): Promise<AuthResult<RestaurantAccountSummary | null>>;
  canAccessDashboard(account: RestaurantAccountSummary | null): boolean;
}
