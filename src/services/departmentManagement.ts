import { db, type InspectionDatabase } from '../db/database';
import { nowIso } from '../utils/date';
import {
  DEPARTMENT_MANAGEMENT_SETTINGS_KEY,
  normalizeDepartmentManagementSettings,
  type DepartmentManagementSettings,
} from '../domain/departmentManagement';
import type { DepartmentId } from '../domain/types';
import { publishDepartmentManagementSettings } from '../domain/departmentManagementRegistry';

export async function readDepartmentManagementSettings(database: InspectionDatabase = db): Promise<DepartmentManagementSettings> {
  const setting = await database.applicationSettings.get(DEPARTMENT_MANAGEMENT_SETTINGS_KEY);
  return normalizeDepartmentManagementSettings(setting?.value);
}

export async function loadDepartmentManagementSettings(database: InspectionDatabase = db): Promise<DepartmentManagementSettings> {
  return publishDepartmentManagementSettings(await readDepartmentManagementSettings(database));
}

export async function saveDepartmentManagementSettings(
  settings: DepartmentManagementSettings,
  database: InspectionDatabase = db,
): Promise<DepartmentManagementSettings> {
  const normalized = normalizeDepartmentManagementSettings(settings);
  await database.applicationSettings.put({
    key: DEPARTMENT_MANAGEMENT_SETTINGS_KEY,
    value: normalized,
    updatedAt: nowIso(),
  });
  return publishDepartmentManagementSettings(normalized);
}

export async function assertDepartmentEnabledForNewRecord(
  department: DepartmentId,
  database: InspectionDatabase = db,
): Promise<void> {
  const settings = await readDepartmentManagementSettings(database);
  if (!settings.departments[department].enabled) {
    throw new Error(`القسم «${settings.departments[department].displayName}» معطّل؛ لا يمكن إنشاء معاملة جديدة له.`);
  }
}
