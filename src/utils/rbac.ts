import type { AdminTabKey } from '../types/admin';
import type { RestaurantRole } from '../types/auth';

export interface RolePermissions {
  role: RestaurantRole;
  canViewSummary: boolean;
  canViewOrders: boolean;
  canViewWaiterCalls: boolean;
  canResolveWaiterCalls: boolean;
  canReviewBatches: boolean;
  canAddManualItems: boolean;
  canManageBillRequests: boolean;
  canCloseSessions: boolean;
  canViewTables: boolean;
  canManageTableServiceStatus: boolean;
  canManageTablesCatalog: boolean;
  canBindTableQr: boolean;
  canManageMenu: boolean;
  canManageModifiers: boolean;
  canManageSettings: boolean;
  canViewSubscriptions: boolean;
  canViewOwnerProfile: boolean;
  canEditOwnerProfile: boolean;
}

export const ROLE_LABELS_AR: Record<RestaurantRole, string> = {
  owner: 'مالك المطعم',
  cashier: 'كاشير',
  waiter: 'ويتر',
};

export function normalizeRestaurantRole(raw: string | null | undefined): RestaurantRole | null {
  if (typeof raw !== 'string') return null;
  const val = raw.trim().toLowerCase();
  if (val === 'owner' || val === 'cashier' || val === 'waiter') {
    return val;
  }
  return null;
}

export function getRolePermissions(role: RestaurantRole | null | undefined): RolePermissions {
  const effective: RestaurantRole = role === 'cashier' || role === 'waiter' ? role : 'owner';

  if (effective === 'waiter') {
    return {
      role: 'waiter',
      canViewSummary: false,
      canViewOrders: true,
      canViewWaiterCalls: true,
      canResolveWaiterCalls: true,
      canReviewBatches: false,
      canAddManualItems: false,
      canManageBillRequests: false,
      canCloseSessions: false,
      canViewTables: false,
      canManageTableServiceStatus: false,
      canManageTablesCatalog: false,
      canBindTableQr: false,
      canManageMenu: false,
      canManageModifiers: false,
      canManageSettings: false,
      canViewSubscriptions: false,
      canViewOwnerProfile: false,
      canEditOwnerProfile: false,
    };
  }

  if (effective === 'cashier') {
    return {
      role: 'cashier',
      canViewSummary: true,
      canViewOrders: true,
      canViewWaiterCalls: true,
      canResolveWaiterCalls: true,
      canReviewBatches: true,
      canAddManualItems: true,
      canManageBillRequests: true,
      canCloseSessions: true,
      canViewTables: true,
      canManageTableServiceStatus: true,
      canManageTablesCatalog: false,
      canBindTableQr: false,
      canManageMenu: false,
      canManageModifiers: false,
      canManageSettings: false,
      canViewSubscriptions: false,
      canViewOwnerProfile: false,
      canEditOwnerProfile: false,
    };
  }

  return {
    role: 'owner',
    canViewSummary: true,
    canViewOrders: true,
    canViewWaiterCalls: true,
    canResolveWaiterCalls: true,
    canReviewBatches: true,
    canAddManualItems: true,
    canManageBillRequests: true,
    canCloseSessions: true,
    canViewTables: true,
    canManageTableServiceStatus: true,
    canManageTablesCatalog: true,
    canBindTableQr: true,
    canManageMenu: true,
    canManageModifiers: true,
    canManageSettings: true,
    canViewSubscriptions: true,
    canViewOwnerProfile: true,
    canEditOwnerProfile: true,
  };
}

export function canAccessAdminTab(
  permissions: RolePermissions,
  tab: AdminTabKey,
): boolean {
  switch (tab) {
    case 'summary':
      return permissions.canViewSummary;
    case 'orders':
      return permissions.canViewOrders || permissions.canViewWaiterCalls;
    case 'menu':
      return permissions.canManageMenu;
    case 'modifiers':
      return permissions.canManageModifiers;
    case 'tables':
      return permissions.canViewTables;
    case 'subscriptions':
      return permissions.canViewSubscriptions;
    case 'profile':
      return permissions.canViewOwnerProfile;
    case 'settings':
      return permissions.canManageSettings;
    default:
      return false;
  }
}

export function getDefaultTabForRole(permissions: RolePermissions): AdminTabKey {
  if (permissions.canViewSummary) return 'summary';
  return 'orders';
}
