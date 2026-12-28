import type {
  Category,
  ItemSize,
  MenuItem,
  ModifierGroup,
  ModifierOption,
  TableInfo,
} from './admin';
import type { RestaurantAccountStatus, RestaurantAccountSummary } from './auth';

/**
 * أنواع صفوف قاعدة البيانات الفعلية لمشروع Supabase (upelseojppxdafoahudi)
 * مطابقة حرفيًا للأعمدة الفعلية بدون أي أسماء بديلة أو أعمدة مفترضة.
 */

export interface ServiceRow {
  id: string;
  service_code: string;
}

export interface RestaurantRow {
  id: string;
  owner_user_id: string;
  service_id: string;
  restaurant_name: string;
  legal_name: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  logo_url: string | null;
  banner_url: string | null;
  registration_status: string;
  admin_notes: string | null;
  approved_by: string | null;
  approved_at: string | null;
}

export interface RestaurantInsert {
  owner_user_id: string;
  service_id: string;
  restaurant_name: string;
  legal_name?: string | null;
  description?: string | null;
  phone: string;
  email: string;
  address: string;
  logo_url?: string | null;
  banner_url?: string | null;
  registration_status: 'pending';
}

export interface MenuCategoryRow {
  id: string;
  restaurant_id: string;
  title_ar: string;
  title_en: string;
  icon: string;
  sort_order: number;
  is_active: boolean;
  archived_at: string | null;
}

export interface MenuCategoryInsert {
  restaurant_id: string;
  title_ar: string;
  title_en: string;
  icon: string;
  sort_order: number;
  is_active?: boolean;
  archived_at?: string | null;
}

export type MenuCategoryUpdate = Partial<
  Pick<MenuCategoryRow, 'title_ar' | 'title_en' | 'icon' | 'sort_order' | 'is_active' | 'archived_at'>
>;

export interface MenuItemRow {
  id: string;
  restaurant_id: string;
  category_id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  prep_time_minutes: number | null;
  is_available: boolean;
  is_out_of_stock: boolean;
  available_hours: string | null;
  sort_order: number;
  archived_at: string | null;
}

export interface MenuItemInsert {
  restaurant_id: string;
  category_id: string;
  name: string;
  description?: string | null;
  price: number;
  image_url?: string | null;
  prep_time_minutes?: number | null;
  is_available?: boolean;
  is_out_of_stock?: boolean;
  available_hours?: string | null;
  sort_order?: number;
  archived_at?: string | null;
}

export type MenuItemUpdate = Partial<
  Pick<
    MenuItemRow,
    | 'category_id'
    | 'name'
    | 'description'
    | 'price'
    | 'image_url'
    | 'prep_time_minutes'
    | 'is_available'
    | 'is_out_of_stock'
    | 'available_hours'
    | 'sort_order'
    | 'archived_at'
  >
>;

export interface ItemSizeRow {
  id: string;
  restaurant_id: string;
  item_id: string;
  name: string;
  price: number;
  sort_order: number;
  is_active: boolean;
  archived_at: string | null;
}

export interface ItemSizeInsert {
  restaurant_id: string;
  item_id: string;
  name: string;
  price: number;
  sort_order?: number;
  is_active?: boolean;
  archived_at?: string | null;
}

export type ItemSizeUpdate = Partial<
  Pick<ItemSizeRow, 'name' | 'price' | 'sort_order' | 'is_active' | 'archived_at'>
>;

export interface ModifierGroupRow {
  id: string;
  restaurant_id: string;
  name: string;
  is_required: boolean;
  min_selections: number;
  max_selections: number;
  is_active: boolean;
  sort_order: number;
  archived_at: string | null;
}

export interface ModifierGroupInsert {
  restaurant_id: string;
  name: string;
  is_required: boolean;
  min_selections: number;
  max_selections: number;
  is_active?: boolean;
  sort_order?: number;
  archived_at?: string | null;
}

export type ModifierGroupUpdate = Partial<
  Pick<
    ModifierGroupRow,
    | 'name'
    | 'is_required'
    | 'min_selections'
    | 'max_selections'
    | 'is_active'
    | 'sort_order'
    | 'archived_at'
  >
>;

export interface ModifierOptionRow {
  id: string;
  restaurant_id: string;
  modifier_group_id: string;
  name: string;
  price: number;
  is_active: boolean;
  sort_order: number;
  archived_at: string | null;
}

export interface ModifierOptionInsert {
  restaurant_id: string;
  modifier_group_id: string;
  name: string;
  price: number;
  is_active?: boolean;
  sort_order?: number;
  archived_at?: string | null;
}

export type ModifierOptionUpdate = Partial<
  Pick<ModifierOptionRow, 'name' | 'price' | 'is_active' | 'sort_order' | 'archived_at'>
>;

export interface ItemModifierGroupRow {
  restaurant_id: string;
  item_id: string;
  modifier_group_id: string;
  sort_order: number;
}

export interface RestaurantTableRow {
  id: string;
  restaurant_id: string;
  table_number: string;
  table_name: string | null;
  seats: number;
  qr_card_id: string | null;
  sort_order: number;
  is_active: boolean;
  service_status?: string | null;
  archived_at: string | null;
}

export interface RestaurantTableInsert {
  restaurant_id: string;
  table_number: string;
  table_name?: string | null;
  seats: number;
  qr_card_id?: string | null;
  sort_order?: number;
  is_active?: boolean;
  service_status?: string | null;
  archived_at?: string | null;
}

export type RestaurantTableUpdate = Partial<
  Pick<
    RestaurantTableRow,
    | 'table_number'
    | 'table_name'
    | 'seats'
    | 'qr_card_id'
    | 'sort_order'
    | 'is_active'
    | 'service_status'
    | 'archived_at'
  >
>;

export interface RestaurantStaffMemberRow {
  id: string;
  restaurant_id: string;
  user_id: string;
  role: string;
  is_active: boolean;
}

/* ========================
 * دوال التحويل الصريحة بين قاعدة البيانات وأنواع التطبيق
 * ======================== */

const KNOWN_STATUSES = new Set<RestaurantAccountStatus>([
  'pending',
  'approved',
  'rejected',
  'suspended',
]);

export function normalizeRegistrationStatus(raw: string | null | undefined): RestaurantAccountStatus {
  const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (KNOWN_STATUSES.has(normalized as RestaurantAccountStatus)) {
    return normalized as RestaurantAccountStatus;
  }
  // إغلاق آمن: أي قيمة غير معروفة تُعامل كـ pending ولا يُسمح لها بدخول اللوحة
  return 'pending';
}

export function isSafeHttpUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
    return '';
  } catch {
    return '';
  }
}

export function formatPrepTime(minutes: number | null | undefined): string {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    return '';
  }
  return `${Math.round(minutes)} دقيقة`;
}

export function parsePrepTimeMinutes(
  value: string | number | null | undefined,
): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
  }
  const match = value.trim().match(/\d+/);
  if (!match) return null;
  const parsed = Number.parseInt(match[0], 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function mapRestaurantRowToAccount(
  row: RestaurantRow,
  ownerNameFromAuthMetadata?: string | null,
  fallbackEmail?: string | null,
): RestaurantAccountSummary {
  const status = normalizeRegistrationStatus(row.registration_status);
  const notes = row.admin_notes?.trim() || null;

  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    serviceId: row.service_id,
    restaurantName: row.restaurant_name,
    legalName: row.legal_name,
    description: row.description,
    logoUrl: isSafeHttpUrl(row.logo_url) || null,
    bannerUrl: isSafeHttpUrl(row.banner_url) || null,
    ownerName: ownerNameFromAuthMetadata?.trim() || '',
    email: row.email || fallbackEmail || '',
    phone: row.phone || '',
    address: row.address || '',
    status,
    adminNotes: notes,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    rejectionReason: status === 'rejected' ? notes : null,
    suspensionMessage: status === 'suspended' ? notes : null,
    submittedAtDisplay: row.approved_at
      ? new Date(row.approved_at).toLocaleDateString('ar-EG')
      : null,
    isPreviewOnly: false,
  };
}

export function mapCategoryRow(row: MenuCategoryRow): Category {
  return {
    id: row.id,
    titleAr: row.title_ar,
    titleEn: row.title_en,
    icon: row.icon || 'fa-utensils',
    order: Number(row.sort_order ?? 0),
    isActive: row.is_active,
    archivedAt: row.archived_at,
  };
}

export function mapItemSizeRow(row: ItemSizeRow): ItemSize {
  return {
    id: row.id,
    name: row.name,
    price: Number(row.price ?? 0),
    sortOrder: Number(row.sort_order ?? 0),
    isActive: row.is_active,
    archivedAt: row.archived_at,
  };
}

export function mapMenuItemRow(
  row: MenuItemRow,
  sizes: ItemSize[],
  modifierGroupIds: string[],
): MenuItem {
  return {
    id: row.id,
    categoryId: row.category_id,
    order: Number(row.sort_order ?? 0),
    name: row.name,
    desc: row.description || '',
    price: Number(row.price ?? 0),
    prepTime: formatPrepTime(row.prep_time_minutes),
    prepTimeMinutes: row.prep_time_minutes,
    available: Boolean(row.is_available),
    outOfStock: Boolean(row.is_out_of_stock),
    availableHours: row.available_hours || 'طوال اليوم',
    img: isSafeHttpUrl(row.image_url),
    archivedAt: row.archived_at,
    sizes,
    modifierGroupIds,
  };
}

export function mapModifierOptionRow(row: ModifierOptionRow): ModifierOption {
  return {
    id: row.id,
    name: row.name,
    price: Number(row.price ?? 0),
    sortOrder: Number(row.sort_order ?? 0),
    isActive: row.is_active,
    archivedAt: row.archived_at,
  };
}

export function mapModifierGroupRow(
  row: ModifierGroupRow,
  options: ModifierOption[],
): ModifierGroup {
  return {
    id: row.id,
    name: row.name,
    required: Boolean(row.is_required),
    min: Number(row.min_selections ?? 0),
    max: Number(row.max_selections ?? 1),
    active: Boolean(row.is_active),
    sortOrder: Number(row.sort_order ?? 0),
    archivedAt: row.archived_at,
    options,
  };
}

export function normalizeTableServiceStatus(
  raw: string | null | undefined,
): TableInfo['serviceStatus'] {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'open') return 'open';
  if (normalized === 'closed') return 'closed';
  return null;
}

export function mapTableRow(
  row: RestaurantTableRow,
  existingStatus: TableInfo['status'] = 'available',
): TableInfo {
  return {
    id: row.id,
    number: row.table_number,
    name: row.table_name?.trim() || `طاولة ${row.table_number}`,
    seats: Number(row.seats ?? 4),
    // الحالة التشغيلية المحلية تظل منفصلة عن service_status وعن حالة الجلسة
    status: existingStatus,
    serviceStatus: normalizeTableServiceStatus(row.service_status),
    qrCardId: row.qr_card_id,
    sortOrder: Number(row.sort_order ?? 0),
    isActive: Boolean(row.is_active),
    archivedAt: row.archived_at,
  };
}
