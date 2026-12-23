import { isSupabaseConfigured, requireSupabase } from '../lib/supabaseClient';
import type { Category, ItemSize, MenuItem } from '../types/admin';
import type {
  ItemModifierGroupRow,
  ItemSizeInsert,
  ItemSizeRow,
  ItemSizeUpdate,
  MenuCategoryInsert,
  MenuCategoryRow,
  MenuCategoryUpdate,
  MenuItemInsert,
  MenuItemRow,
  MenuItemUpdate,
} from '../types/database';
import {
  isSafeHttpUrl,
  mapCategoryRow,
  mapItemSizeRow,
  mapMenuItemRow,
  parsePrepTimeMinutes,
} from '../types/database';
import { translateSupabaseError } from './supabaseErrors';
import type { DbServiceResult } from './supabaseErrors';

export interface LoadedMenuPayload {
  categories: Category[];
  items: MenuItem[];
}

export async function fetchRestaurantMenu(
  restaurantId: string,
  includeArchived = false,
): Promise<DbServiceResult<LoadedMenuPayload>> {
  if (!isSupabaseConfigured) {
    return { ok: false, errorCode: 'AUTH_NOT_CONFIGURED', message: 'Supabase غير مهيأ.' };
  }

  try {
    const client = requireSupabase();

    let catQuery = client
      .from('restaurant_menu_categories')
      .select('id, restaurant_id, title_ar, title_en, icon, sort_order, is_active, archived_at')
      .eq('restaurant_id', restaurantId)
      .order('sort_order', { ascending: true });

    let itemQuery = client
      .from('restaurant_menu_items')
      .select(
        'id, restaurant_id, category_id, name, description, price, image_url, prep_time_minutes, is_available, is_out_of_stock, available_hours, sort_order, archived_at',
      )
      .eq('restaurant_id', restaurantId)
      .order('sort_order', { ascending: true });

    let sizeQuery = client
      .from('restaurant_item_sizes')
      .select('id, restaurant_id, item_id, name, price, sort_order, is_active, archived_at')
      .eq('restaurant_id', restaurantId)
      .order('sort_order', { ascending: true });

    const linkQuery = client
      .from('restaurant_item_modifier_groups')
      .select('restaurant_id, item_id, modifier_group_id, sort_order')
      .eq('restaurant_id', restaurantId)
      .order('sort_order', { ascending: true });

    if (!includeArchived) {
      catQuery = catQuery.is('archived_at', null);
      itemQuery = itemQuery.is('archived_at', null);
      sizeQuery = sizeQuery.is('archived_at', null);
    }

    const [catRes, itemRes, sizeRes, linkRes] = await Promise.all([
      catQuery,
      itemQuery,
      sizeQuery,
      linkQuery,
    ]);

    if (catRes.error) {
      const t = translateSupabaseError(catRes.error, 'تعذر تحميل أقسام المنيو.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    if (itemRes.error) {
      const t = translateSupabaseError(itemRes.error, 'تعذر تحميل أصناف المنيو.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    if (sizeRes.error) {
      const t = translateSupabaseError(sizeRes.error, 'تعذر تحميل أحجام الأصناف.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    if (linkRes.error) {
      const t = translateSupabaseError(linkRes.error, 'تعذر تحميل ربط الإضافات بالأصناف.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    const sizesByItem = new Map<string, ItemSize[]>();
    for (const row of (sizeRes.data || []) as ItemSizeRow[]) {
      const list = sizesByItem.get(row.item_id) || [];
      list.push(mapItemSizeRow(row));
      sizesByItem.set(row.item_id, list);
    }

    const modGroupsByItem = new Map<string, string[]>();
    for (const row of (linkRes.data || []) as ItemModifierGroupRow[]) {
      const list = modGroupsByItem.get(row.item_id) || [];
      list.push(row.modifier_group_id);
      modGroupsByItem.set(row.item_id, list);
    }

    const categories = ((catRes.data || []) as MenuCategoryRow[]).map(mapCategoryRow);
    const items = ((itemRes.data || []) as MenuItemRow[]).map((row) =>
      mapMenuItemRow(
        row,
        sizesByItem.get(row.id) || [],
        modGroupsByItem.get(row.id) || [],
      ),
    );

    return { ok: true, data: { categories, items } };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر تحميل بيانات المنيو من قاعدة البيانات.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

/* ===== الأقسام (restaurant_menu_categories) ===== */

export interface CategoryFormInput {
  titleAr: string;
  titleEn: string;
  icon: string;
  order: number;
  isActive?: boolean;
}

export async function createCategory(
  restaurantId: string,
  input: CategoryFormInput,
): Promise<DbServiceResult<Category>> {
  try {
    const client = requireSupabase();
    const payload: MenuCategoryInsert = {
      restaurant_id: restaurantId,
      title_ar: input.titleAr.trim(),
      title_en: input.titleEn.trim(),
      icon: input.icon.trim() || 'fa-utensils',
      sort_order: Number(input.order ?? 0),
      is_active: input.isActive ?? true,
    };

    const { data, error } = await client
      .from('restaurant_menu_categories')
      .insert(payload)
      .select('id, restaurant_id, title_ar, title_en, icon, sort_order, is_active, archived_at')
      .single<MenuCategoryRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر إنشاء القسم في قاعدة البيانات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true, data: mapCategoryRow(data) };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر إنشاء القسم.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function updateCategory(
  restaurantId: string,
  categoryId: string,
  input: Partial<CategoryFormInput>,
): Promise<DbServiceResult<Category>> {
  try {
    const client = requireSupabase();
    const patch: MenuCategoryUpdate = {};
    if (input.titleAr !== undefined) patch.title_ar = input.titleAr.trim();
    if (input.titleEn !== undefined) patch.title_en = input.titleEn.trim();
    if (input.icon !== undefined) patch.icon = input.icon.trim() || 'fa-utensils';
    if (input.order !== undefined) patch.sort_order = Number(input.order);
    if (input.isActive !== undefined) patch.is_active = input.isActive;

    const { data, error } = await client
      .from('restaurant_menu_categories')
      .update(patch)
      .eq('id', categoryId)
      .eq('restaurant_id', restaurantId)
      .select('id, restaurant_id, title_ar, title_en, icon, sort_order, is_active, archived_at')
      .single<MenuCategoryRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر تحديث القسم.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true, data: mapCategoryRow(data) };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر تحديث القسم.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function archiveCategory(
  restaurantId: string,
  categoryId: string,
): Promise<DbServiceResult<void>> {
  try {
    const client = requireSupabase();
    const { error } = await client
      .from('restaurant_menu_categories')
      .update({
        is_active: false,
        archived_at: new Date().toISOString(),
      } satisfies MenuCategoryUpdate)
      .eq('id', categoryId)
      .eq('restaurant_id', restaurantId);

    if (error) {
      const t = translateSupabaseError(error, 'تعذر أرشفة القسم.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر أرشفة القسم.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

/* ===== الأصناف (restaurant_menu_items) ===== */

export interface MenuItemFormInput {
  categoryId: string;
  name: string;
  desc: string;
  price: number;
  imageUrl: string;
  prepTimeInput: string | number;
  available: boolean;
  outOfStock: boolean;
  availableHours: string;
  order: number;
}

export async function createMenuItem(
  restaurantId: string,
  input: MenuItemFormInput,
): Promise<DbServiceResult<MenuItem>> {
  try {
    const client = requireSupabase();
    const payload: MenuItemInsert = {
      restaurant_id: restaurantId,
      category_id: input.categoryId,
      name: input.name.trim(),
      description: input.desc.trim() || null,
      price: Number(input.price),
      image_url: isSafeHttpUrl(input.imageUrl) || null,
      prep_time_minutes: parsePrepTimeMinutes(input.prepTimeInput),
      is_available: input.available,
      is_out_of_stock: input.outOfStock,
      available_hours: input.availableHours.trim() || null,
      sort_order: Number(input.order ?? 0),
    };

    const { data, error } = await client
      .from('restaurant_menu_items')
      .insert(payload)
      .select(
        'id, restaurant_id, category_id, name, description, price, image_url, prep_time_minutes, is_available, is_out_of_stock, available_hours, sort_order, archived_at',
      )
      .single<MenuItemRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر إضافة الصنف في قاعدة البيانات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true, data: mapMenuItemRow(data, [], []) };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر إضافة الصنف.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function updateMenuItem(
  restaurantId: string,
  itemId: string,
  input: Partial<MenuItemFormInput>,
  preserveSizes: ItemSize[] = [],
  preserveModifierGroupIds: string[] = [],
): Promise<DbServiceResult<MenuItem>> {
  try {
    const client = requireSupabase();
    const patch: MenuItemUpdate = {};
    if (input.categoryId !== undefined) patch.category_id = input.categoryId;
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.desc !== undefined) patch.description = input.desc.trim() || null;
    if (input.price !== undefined) patch.price = Number(input.price);
    if (input.imageUrl !== undefined) patch.image_url = isSafeHttpUrl(input.imageUrl) || null;
    if (input.prepTimeInput !== undefined) {
      patch.prep_time_minutes = parsePrepTimeMinutes(input.prepTimeInput);
    }
    if (input.available !== undefined) patch.is_available = input.available;
    if (input.outOfStock !== undefined) patch.is_out_of_stock = input.outOfStock;
    if (input.availableHours !== undefined) {
      patch.available_hours = input.availableHours.trim() || null;
    }
    if (input.order !== undefined) patch.sort_order = Number(input.order);

    const { data, error } = await client
      .from('restaurant_menu_items')
      .update(patch)
      .eq('id', itemId)
      .eq('restaurant_id', restaurantId)
      .select(
        'id, restaurant_id, category_id, name, description, price, image_url, prep_time_minutes, is_available, is_out_of_stock, available_hours, sort_order, archived_at',
      )
      .single<MenuItemRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر تحديث بيانات الصنف.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return {
      ok: true,
      data: mapMenuItemRow(data, preserveSizes, preserveModifierGroupIds),
    };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر تحديث بيانات الصنف.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function archiveMenuItem(
  restaurantId: string,
  itemId: string,
): Promise<DbServiceResult<void>> {
  try {
    const client = requireSupabase();
    const { error } = await client
      .from('restaurant_menu_items')
      .update({
        is_available: false,
        archived_at: new Date().toISOString(),
      } satisfies MenuItemUpdate)
      .eq('id', itemId)
      .eq('restaurant_id', restaurantId);

    if (error) {
      const t = translateSupabaseError(error, 'تعذر أرشفة الصنف.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر أرشفة الصنف.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

/* ===== أحجام الأصناف (restaurant_item_sizes) ===== */

export async function createItemSize(
  restaurantId: string,
  itemId: string,
  name: string,
  price: number,
  sortOrder = 0,
): Promise<DbServiceResult<ItemSize>> {
  try {
    const client = requireSupabase();
    const payload: ItemSizeInsert = {
      restaurant_id: restaurantId,
      item_id: itemId,
      name: name.trim(),
      price: Number(price),
      sort_order: sortOrder,
      is_active: true,
    };

    const { data, error } = await client
      .from('restaurant_item_sizes')
      .insert(payload)
      .select('id, restaurant_id, item_id, name, price, sort_order, is_active, archived_at')
      .single<ItemSizeRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر إضافة الحجم للصنف.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true, data: mapItemSizeRow(data) };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر إضافة الحجم.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function archiveItemSize(
  restaurantId: string,
  sizeId: string,
): Promise<DbServiceResult<void>> {
  try {
    const client = requireSupabase();
    const { error } = await client
      .from('restaurant_item_sizes')
      .update({
        is_active: false,
        archived_at: new Date().toISOString(),
      } satisfies ItemSizeUpdate)
      .eq('id', sizeId)
      .eq('restaurant_id', restaurantId);

    if (error) {
      const t = translateSupabaseError(error, 'تعذر أرشفة الحجم.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر أرشفة الحجم.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}
