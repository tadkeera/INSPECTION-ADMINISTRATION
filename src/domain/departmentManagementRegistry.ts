import type { DepartmentId } from './types';
import {
  createDefaultDepartmentManagementSettings,
  getDepartmentDisplayName,
  getDepartmentShortName,
  normalizeDepartmentManagementSettings,
  type DepartmentManagementSettings,
} from './departmentManagement';

let currentSettings = createDefaultDepartmentManagementSettings();
const listeners = new Set<() => void>();

export function getCurrentDepartmentManagementSettings(): DepartmentManagementSettings {
  return currentSettings;
}

export function getCurrentDepartmentDisplayName(id: DepartmentId): string {
  return getDepartmentDisplayName(currentSettings, id);
}

export function getCurrentDepartmentShortName(id: DepartmentId): string {
  return getDepartmentShortName(currentSettings, id);
}

export function subscribeToDepartmentManagementSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function publishDepartmentManagementSettings(settings: DepartmentManagementSettings): DepartmentManagementSettings {
  currentSettings = normalizeDepartmentManagementSettings(settings);
  listeners.forEach((listener) => listener());
  return currentSettings;
}
