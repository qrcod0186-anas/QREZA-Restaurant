import { isSupabaseConfigured, requireSupabase } from '../lib/supabaseClient';
import type { ModifierGroup, ModifierOption } from '../types/admin';
import type {
  ModifierGroupInsert,
  ModifierGroupRow,
  ModifierGroupUpdate,
  ModifierOptionInsert,
  ModifierOptionRow,
  ModifierOptionUpdate,
} from '../types/database';
import { mapModifierGroupRow, mapModifierOptionRow } from '../types/database';
import { translateSupabaseError } from './supabaseErrors';
import type { DbServiceResult } from './supabaseErrors';

export async function fetchModifierGroups(
  restaurantId: string,
  includeArchived = false,
): Promise<DbServiceResult<ModifierGroup[]>> {
  if (!isSupabaseConfigured) {
    return { ok: false, errorCode: 'AUTH_NOT_CONFIGURED', message: 'Supabase غير مهيأ.' };
  }

  try {
    const client = requireSupabase();

    let groupsQuery = client
      .from('restaurant_modifier_groups')
      .select(
        'id, restaurant_id, name, is_required, min_selections, max_selections, is_active, sort_order, archived_at',
      )
      .eq('restaurant_id', restaurantId)
      .order('sort_order', { ascending: true });

    let optionsQuery = client
      .from('restaurant_modifier_options')
      .select(
        'id, restaurant_id, modifier_group_id, name, price, is_active, sort_order, archived_at',
      )
      .eq('restaurant_id', restaurantId)
      .order('sort_order', { ascending: true });

    if (!includeArchived) {
      groupsQuery = groupsQuery.is('archived_at', null);
      optionsQuery = optionsQuery.is('archived_at', null);
    }

    const [groupsRes, optionsRes] = await Promise.all([groupsQuery, optionsQuery]);

    if (groupsRes.error) {
      const t = translateSupabaseError(groupsRes.error, 'تعذر تحميل مجموعات الإضافات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    if (optionsRes.error) {
      const t = translateSupabaseError(optionsRes.error, 'تعذر تحميل خيارات الإضافات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    const optionsByGroup = new Map<string, ModifierOption[]>();
    for (const row of (optionsRes.data || []) as ModifierOptionRow[]) {
      const list = optionsByGroup.get(row.modifier_group_id) || [];
      list.push(mapModifierOptionRow(row));
      optionsByGroup.set(row.modifier_group_id, list);
    }

    const groups = ((groupsRes.data || []) as ModifierGroupRow[]).map((row) =>
      mapModifierGroupRow(row, optionsByGroup.get(row.id) || []),
    );

    return { ok: true, data: groups };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر تحميل مجموعات الإضافات.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export interface ModifierGroupFormInput {
  name: string;
  required: boolean;
  min: number;
  max: number;
  active: boolean;
  sortOrder?: number;
}

export async function createModifierGroup(
  restaurantId: string,
  input: ModifierGroupFormInput,
): Promise<DbServiceResult<ModifierGroup>> {
  try {
    const client = requireSupabase();
    const payload: ModifierGroupInsert = {
      restaurant_id: restaurantId,
      name: input.name.trim(),
      is_required: input.required,
      min_selections: Math.max(0, Number(input.min ?? 0)),
      max_selections: Math.max(1, Number(input.max ?? 1)),
      is_active: input.active,
      sort_order: Number(input.sortOrder ?? 0),
    };

    const { data, error } = await client
      .from('restaurant_modifier_groups')
      .insert(payload)
      .select(
        'id, restaurant_id, name, is_required, min_selections, max_selections, is_active, sort_order, archived_at',
      )
      .single<ModifierGroupRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر إنشاء مجموعة الإضافات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    return { ok: true, data: mapModifierGroupRow(data, []) };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر إنشاء مجموعة الإضافات.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function updateModifierGroup(
  restaurantId: string,
  groupId: string,
  input: Partial<ModifierGroupFormInput>,
  preserveOptions: ModifierOption[] = [],
): Promise<DbServiceResult<ModifierGroup>> {
  try {
    const client = requireSupabase();
    const patch: ModifierGroupUpdate = {};
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.required !== undefined) patch.is_required = input.required;
    if (input.min !== undefined) patch.min_selections = Math.max(0, Number(input.min));
    if (input.max !== undefined) patch.max_selections = Math.max(1, Number(input.max));
    if (input.active !== undefined) patch.is_active = input.active;
    if (input.sortOrder !== undefined) patch.sort_order = Number(input.sortOrder);

    const { data, error } = await client
      .from('restaurant_modifier_groups')
      .update(patch)
      .eq('id', groupId)
      .eq('restaurant_id', restaurantId)
      .select(
        'id, restaurant_id, name, is_required, min_selections, max_selections, is_active, sort_order, archived_at',
      )
      .single<ModifierGroupRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر تحديث مجموعة الإضافات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    return { ok: true, data: mapModifierGroupRow(data, preserveOptions) };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر تحديث مجموعة الإضافات.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function archiveModifierGroup(
  restaurantId: string,
  groupId: string,
): Promise<DbServiceResult<void>> {
  try {
    const client = requireSupabase();
    const { error } = await client
      .from('restaurant_modifier_groups')
      .update({
        is_active: false,
        archived_at: new Date().toISOString(),
      } satisfies ModifierGroupUpdate)
      .eq('id', groupId)
      .eq('restaurant_id', restaurantId);

    if (error) {
      const t = translateSupabaseError(error, 'تعذر أرشفة مجموعة الإضافات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر أرشفة مجموعة الإضافات.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function createModifierOption(
  restaurantId: string,
  modifierGroupId: string,
  name: string,
  price: number,
  sortOrder = 0,
): Promise<DbServiceResult<ModifierOption>> {
  try {
    const client = requireSupabase();
    const payload: ModifierOptionInsert = {
      restaurant_id: restaurantId,
      modifier_group_id: modifierGroupId,
      name: name.trim(),
      price: Number(price),
      is_active: true,
      sort_order: sortOrder,
    };

    const { data, error } = await client
      .from('restaurant_modifier_options')
      .insert(payload)
      .select(
        'id, restaurant_id, modifier_group_id, name, price, is_active, sort_order, archived_at',
      )
      .single<ModifierOptionRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر إضافة خيار الإضافة.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    return { ok: true, data: mapModifierOptionRow(data) };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر إضافة خيار الإضافة.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function archiveModifierOption(
  restaurantId: string,
  optionId: string,
): Promise<DbServiceResult<void>> {
  try {
    const client = requireSupabase();
    const { error } = await client
      .from('restaurant_modifier_options')
      .update({
        is_active: false,
        archived_at: new Date().toISOString(),
      } satisfies ModifierOptionUpdate)
      .eq('id', optionId)
      .eq('restaurant_id', restaurantId);

    if (error) {
      const t = translateSupabaseError(error, 'تعذر أرشفة خيار الإضافة.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر أرشفة خيار الإضافة.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function replaceItemModifierGroups(
  restaurantId: string,
  itemId: string,
  modifierGroupIds: string[],
): Promise<DbServiceResult<void>> {
  try {
    const client = requireSupabase();
    const delRes = await client
      .from('restaurant_item_modifier_groups')
      .delete()
      .eq('restaurant_id', restaurantId)
      .eq('item_id', itemId);

    if (delRes.error) {
      const t = translateSupabaseError(delRes.error, 'تعذر تحديث ربط مجموعات الإضافات بالصنف.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    const uniqueIds = Array.from(new Set(modifierGroupIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      return { ok: true };
    }

    const rows = uniqueIds.map((groupId, idx) => ({
      restaurant_id: restaurantId,
      item_id: itemId,
      modifier_group_id: groupId,
      sort_order: idx,
    }));

    const insRes = await client.from('restaurant_item_modifier_groups').insert(rows);
    if (insRes.error) {
      const t = translateSupabaseError(insRes.error, 'تعذر حفظ ربط مجموعات الإضافات بالصنف.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر ربط مجموعات الإضافات بالصنف.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}
